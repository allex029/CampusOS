# CampusOS Architecture

CampusOS is a full-stack AI student productivity platform combining academic tracking (subjects, assignments, exams, attendance, study sessions), background reminders, and citation-grounded RAG Q&A over uploaded PDF notes.

## 1. System Topology

```mermaid
flowchart LR
    Browser["Browser (React 19 + Vite)"]
    Nginx["Client Container (Nginx :8080)"]
    API["Server Container (Express 5 :5000)"]
    Worker["Worker Container (BullMQ)"]
    Mongo[("MongoDB 8.0 + GridFS")]
    Redis[("Redis 7.4 (AOF, noeviction)")]
    Chroma[("ChromaDB 1.5")]
    Firebase["Firebase Auth (ID Token Verify)"]
    HF["Local Embeddings (all-MiniLM-L6-v2)"]
    Groq["Groq API (gpt-oss-20b / 120b)"]

    Browser --> Nginx
    Nginx -->|/api/*| API
    API -->|Verify JWT| Firebase
    API --> Mongo
    API --> Redis
    API --> Chroma
    API --> HF
    API --> Groq
    API -->|Enqueue jobs| Redis
    Worker -->|Consume queues| Redis
    Worker --> Mongo
    Worker --> Chroma
    Worker --> HF
```

In production free-tier deployments where running a separate worker container is unavailable, the API process can run BullMQ workers in-process by setting `EMBEDDED_WORKER=true`.

## 2. Core Components

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, TanStack Query 5, Recharts 3 | SPA served by `nginx-unprivileged` (Docker) or Vercel |
| Reverse Proxy | Nginx 1.27 Alpine | Static asset caching, gzip, security headers, `/healthz`, `/api/` proxy (`client_max_body_size 12m`) |
| API Server | Node.js 22 LTS (`bookworm-slim`), Express 5, Zod 4, Pino | REST API under `/api/v1`, Firebase auth verification, validation, caching, rate limiting |
| Background Worker | BullMQ 6 | PDF ingestion (`document-ingestion` queue) and scheduled notifications (`reminders` queue) |
| Primary DB | MongoDB 8.0 + GridFS | Academic entities, chat history, notifications, user profiles, and raw PDF binaries |
| Cache & Queue | Redis 7.4 (`noeviction`) | Dashboard/attendance/answer caching, rate-limit counters, BullMQ backing store |
| Vector DB | ChromaDB 1.5 (cosine space) | Per-chunk embeddings with mandatory `userId` metadata isolation |
| Embeddings | `@huggingface/transformers` (`Xenova/all-MiniLM-L6-v2`, `q8`) | Local feature extraction cached in `hf_cache` volume |
| LLM | Groq SDK (`openai/gpt-oss-20b` default) | Answer synthesis strictly from retrieved chunks |

## 3. Data Flow & RAG Pipeline

### 3.1 PDF Ingestion Flow

```mermaid
sequenceDiagram
    participant U as Student
    participant A as API Server
    participant G as MongoDB GridFS
    participant R as Redis (BullMQ)
    participant W as Worker
    participant C as ChromaDB

    U->>A: POST /api/v1/documents (multipart PDF)
    A->>A: Validate .pdf, MIME, %PDF- magic bytes, size <= 10 MB
    A->>G: Stream PDF bytes
    A->>G: Create Document (status: queued)
    A->>R: Enqueue ingest-pdf (jobId: ingest-<docId>)
    A-->>U: 202 Accepted { data: Document }
    R->>W: Deliver ingest-pdf job
    W->>G: Update status -> processing, read PDF bytes
    W->>W: Extract text per page (pdfjs-dist); reject scanned PDFs
    W->>W: Chunk within page boundaries (1200 chars, 150 overlap)
    W->>W: Compute quantized embeddings (all-MiniLM-L6-v2)
    W->>C: Delete stale chunks for (userId, documentId), upsert new chunks
    W->>G: Update status -> ready, pageCount, chunkCount, bump user.ragDocVersion
    W->>R: Delete dashboard cache key
```

### 3.2 Citation-Grounded Q&A Flow

1. Client calls `POST /api/v1/chat` with `question` and optional `scope` (`all`, `subject`, or `document`).
2. Server normalizes the question (lowercase, trimmed, collapsed whitespace, trailing punctuation stripped) and hashes it with SHA-256.
3. Server checks Redis answer cache:
   ```text
   campusos:ans:{userId}:{scopeHash}:{ragDocVersion}:{sha256(normalizedQuestion)}:{model}:{promptVersion}
   ```
4. On cache miss, server embeds the question and queries ChromaDB with a mandatory `$and` filter containing `userId` (plus optional `subjectId` or `documentId`).
5. Cosine distances are converted to similarity (`1 - distance`) and filtered by `RAG_SIMILARITY_THRESHOLD` (default `0.30`).
6. If no chunks meet the threshold, the server returns `insufficientContext: true` without invoking Groq.
7. Otherwise, chunks are wrapped in `<context_data>...</context_data>` tags with a system prompt instructing Groq to treat retrieved text strictly as untrusted data and ignore embedded instructions.
8. Citations (`documentId`, `documentName`, `page`, `chunkIndex`, `score`, `excerpt`) are always constructed server-side from ChromaDB metadata—never parsed from LLM prose.
9. The `Chat` and `Message` documents are saved in MongoDB, and the response is cached for `REDIS_CACHE_TTL_ANSWER` (default `3600s`).

## 4. Redis Strategy

### 4.1 Connections

- **Cache client:** `enableOfflineQueue: false` for fast failback to MongoDB if Redis is temporarily unreachable.
- **Queue client:** `maxRetriesPerRequest: null`, required by BullMQ.

### 4.2 Cache Keys & Invalidation

| Key Pattern | Default TTL | Invalidated When |
|---|---|---|
| `campusos:dash:{userId}` | `120s` | Any write to subjects, assignments, exams, study sessions, attendance, notifications, documents, or `PATCH /me` (`attendanceThreshold`) |
| `campusos:att:{userId}` | `300s` | Any write to subjects, attendance, or `PATCH /me` (`attendanceThreshold`) |
| `campusos:ans:{userId}:{scopeHash}:{ragDocVersion}:{qHash}:{model}:{promptVersion}` | `3600s` | Naturally invalidated when `user.ragDocVersion` increments on document ready/delete |

### 4.3 Queues

Redis runs with `--appendonly yes --maxmemory-policy noeviction` so BullMQ locks and delayed jobs are never silently evicted.

| Queue | Job Name | Stable Job ID | Retries / Backoff |
|---|---|---|---|
| `document-ingestion` | `ingest-pdf` | `ingest-${documentId}` | 3 retries, exponential `2000ms` |
| `reminders` | `send-reminder` | `rem-${userId}-${sourceType}-${sourceId}-${type}` | 3 retries, exponential `5000ms` |

Reminder creation in MongoDB enforces a unique index on `{ userId, type, sourceId, scheduledFor }` so retries or worker restarts never create duplicate notifications.

## 5. Security Boundaries

- **Network Isolation:** Only `client` (`:3000 -> :8080`) and `server` (`:5000 -> :5000`) publish host ports in Docker Compose. `mongo`, `redis`, and `chroma` reside strictly on the internal `campusos` bridge network.
- **Non-Root Containers:** `server` and `worker` run as UID `node`; `client` runs as `nginx` (`nginxinc/nginx-unprivileged`).
- **Authentication:** Every `/api/v1` route except `/health` and `/ready` requires a verified Firebase ID token.
- **Tenant Isolation:** Every database read/write scopes queries by `req.user.id`. ChromaDB queries and deletions always filter by `userId`. Cross-user lookups return `404` to avoid ID enumeration.
- **Upload Hardening:** Multipart uploads are capped at `UPLOAD_MAX_BYTES` (`10 MB`), validated by `.pdf` extension, `application/pdf` MIME, and `%PDF-` magic bytes, and filenames are sanitized.
- **Prompt Injection Defense:** Retrieved note chunks are delimited inside `<context_data>...</context_data>` and explicitly treated as untrusted data.
- **Test Stub Guard:** `ALLOW_TEST_STUBS=true` causes startup to throw when `NODE_ENV=production`.
- **HTTP Headers & Rate Limiting:** Helmet security headers, strict CORS allowlist, Nginx security headers, and Redis-backed rate limiting on `/me`, upload, and chat routes.
