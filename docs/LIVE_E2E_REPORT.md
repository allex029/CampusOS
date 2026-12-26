# CampusOS Live End-to-End Verification Report

- **Date:** 2026-12-26 (UTC)
- **Branch:** `hardening/live-e2e`
- **Stack:** Full 6-service Docker Compose stack (`mongo:8.0`, `redis:7.4-alpine`, `chromadb/chroma:1.5.0`, `server`, `worker`, `client`)
- **Project Isolation:** `-p campusos-live`, `CLIENT_PORT=3100`, `SERVER_PORT=5100`, `NODE_ENV=test`, `ALLOW_TEST_STUBS=true`
- **Auth Mode:** Stub token (`Bearer test:e2e-live-user-1:e2e-live@campusos.test:LiveE2EStudent`) because Firebase Admin credentials are not configured.

## Not Verified (Missing External Credentials)

The following items are **not verified** in this run because the required secrets are absent from the environment:

- **Live Firebase JWT verification** — *not verified — missing `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` (and `FIREBASE_SERVICE_ACCOUNT_JSON`).* Protected routes were exercised using `ALLOW_TEST_STUBS=true` (`Bearer test:...`).
- **Live Groq LLM prose generation** — *not verified — missing `GROQ_API_KEY`.* During `POST /chat`, PDF extraction, chunking, `Xenova/all-MiniLM-L6-v2` embeddings, ChromaDB vector retrieval, similarity thresholding, and server-side citation building all executed against live services; only the final prose step in `groq.service.js` returned the built-in stub (`stubbed: true`).
- **Firebase client-side browser login flow** — *not verified — requires Firebase Admin creds for matching backend JWT verification.*

---

## Real Bug Found & Fixed During Live Docker Verification

### `@huggingface/transformers` ignored `HF_HOME` / `TRANSFORMERS_CACHE` (Fixed)

- **Symptom:** After `worker` ingested a 3-page PDF (`17,262 ms`) and `server` answered the first chat query (`20,183 ms`), the shared named volume `hf_cache` mounted at `/home/node/.cache/huggingface` remained empty (`4.0K`).
- **Root Cause:** Although `server/Dockerfile` sets `HF_HOME=/home/node/.cache/huggingface` and `TRANSFORMERS_CACHE=/home/node/.cache/huggingface`, `@huggingface/transformers` ignores both variables and writes to `/app/node_modules/@huggingface/transformers/.cache/`. Each container downloaded its own `23M` copy into an ephemeral container layer and lost it on recreation.
- **Evidence (before fix):**
  - `du -sh /home/node/.cache/huggingface` -> `4.0K`
  - `env.cacheDir` reported by `@huggingface/transformers` -> `'/app/node_modules/@huggingface/transformers/.cache/'`
  - `du -sh /app/node_modules/@huggingface/transformers/.cache/Xenova/all-MiniLM-L6-v2` -> `23M` (in both `server` and `worker` separately)
  - First `POST /chat` in `server` -> **`20,183 ms`**
- **Fix (`server/src/services/embedding.service.js`):** Configured `transformersEnv.cacheDir = process.env.TRANSFORMERS_CACHE || process.env.HF_HOME` before calling `pipeline(...)`.
- **Evidence (after rebuilding `server` & `worker` and re-running live E2E):**
  - `du -sh /home/node/.cache/huggingface` -> **`23M`** (persisted and shared via `hf_cache`)
  - `/app/node_modules/@huggingface/transformers/.cache` -> **does not exist** (`no node_modules cache`)
  - First `POST /chat` in fresh `server` container -> **`268 ms`** (**~75x faster**, reused cached model from `worker`)

---

## Live End-to-End Results (Post-Fix Run)

All 6 services booted healthy:
- `mongo` (`mongo:8.0`) — healthy
- `redis` (`redis:7.4-alpine --appendonly yes --maxmemory-policy noeviction`) — healthy
- `chroma` (`chromadb/chroma:1.5.0`) — healthy
- `server` (`campusos-server:local`, port `5100->5000`) — healthy
- `worker` (`campusos-server:local`, `node src/worker.js`) — healthy
- `client` (`campusos-client:local`, port `3100->8080`) — healthy (`GET /` returned HTTP `200`)

Initial full Docker image build + startup time: `364,517 ms` (~6m 05s, dominated by first-time `npm ci --omit=dev` of `onnxruntime-node` and dependencies). Note: `npm` emitted `EBADENGINE` warnings for `@firebase/*` packages declaring `node >=24.12.0` against `node:22-bookworm-slim` (`v22.24.0`); runtime worked cleanly.

| Step | HTTP Status | Time (ms) | Result / Key Snippet |
| --- | ---: | ---: | --- |
| `GET /api/v1/health` | `200` | 46 | `{"status":"ok"}` |
| `GET /api/v1/ready` | `200` | 21 | `{"status":"ready","checks":{"mongo":"up","redis":"up","chroma":"up"}}` |
| `GET client /healthz` | `200` | 6 | `ok` |
| `GET client /api/v1/health` (Nginx proxy) | `200` | 6 | `{"status":"ok"}` |
| `GET /me` (unauthenticated) | `401` | 6 | `{"error":{"code":"UNAUTHORIZED","message":"Missing or malformed Authorization header"}}` |
| `GET /me` (stub upsert) | `200` | 14 | Returned normalized user (`firebaseUid: "e2e-live-user-1"`) |
| `PATCH /me` | `200` | — | Updated `timezone: "UTC"`, `attendanceThreshold: 80`, `course: "B.Tech CS"`, `semester: "Sem 5"` |
| `POST /subjects` | `201` | — | Created `Database Systems` (`CS3059`) |
| `GET /attendance/summary` (zero classes) | `200` | — | `percentage: null`, `belowThreshold: false`, `classesNeeded: 0` |
| `POST /subjects` (duplicate code) | `409` | — | `{"error":{"code":"CONFLICT","message":"A subject with this code already exists"}}` |
| `POST /assignments` | `201` | 18 | Created `Normalization Worksheet` |
| `POST /exams` | `201` | 9 | Created `DBMS Midterm` |
| `POST /attendance` (2 present, 2 absent) | `201` | — | Created 4 slots across 2 UTC days |
| `POST /attendance` (duplicate slot, different UTC time same day) | `409` | 7 | `{"error":{"code":"CONFLICT","message":"An attendance record already exists for this subject, date, and session number"}}` |
| `GET /attendance/summary` (50% < 80%) | `200` | 6 | `{"totalClasses":4,"present":2,"absent":2,"excused":0,"percentage":50,"belowThreshold":true,"classesNeeded":6}` |
| `POST /study-sessions` | `201` | 9 | Created `Revise 3NF and BCNF` (60 min, linked to exam) |
| `GET /dashboard` | `200` | 23 | `{"stats":{"pendingCount":1,"upcomingExamCount":1,"documentCount":0,"todayStudyMinutes":60},"overallAttendance":{"totalClasses":4,"present":2,"absent":2,"excused":0,"percentage":50,"belowThreshold":true}}` |
| `POST /documents` (renamed non-PDF `fake.pdf`) | `415` | 48 | `{"error":{"code":"UNSUPPORTED_MEDIA_TYPE","message":"File content is not a valid PDF (missing %PDF- signature)."}}` |
| `POST /documents` (10.5 MB oversized) | `413` | 30 | `{"error":{"code":"PAYLOAD_TOO_LARGE","message":"PDF exceeds maximum allowed size of 10 MB."}}` |
| `POST /documents` (scanned empty-page PDF) | `202` → `failed` | 1,014 | `{"status":"failed","pageCount":0,"chunkCount":0,"error":"This PDF appears to be scanned and contains no extractable text. Please upload a text-searchable PDF."}` |
| `POST /documents` (3-page text PDF `cs-study-guide.pdf`, 2,779 bytes) | `202` | 51 | Queued to GridFS + BullMQ (`document-ingestion`) |
| `GET /documents/:id/status` (poll until `ready`) | `200` | 14,226 | `{"status":"ready","pageCount":3,"chunkCount":3,"error":null}` (includes first-time `Xenova/all-MiniLM-L6-v2` download into `hf_cache`) |
| `POST /chat` (answerable: `"What is Third Normal Form 3NF?"`, scoped to doc) | `200` | 268 | `insufficientContext: false`, top citation exact match (see below) |
| `POST /chat` (unanswerable: `"What is the boiling point of liquid helium in Kelvin?"`) | `200` | 31 | `insufficientContext: true`, `citations: []` |
| `DELETE /documents/:id` → `GET /documents/:id` | `200` → `404` | 51 | `{"deleted":true}` then `{"error":{"code":"NOT_FOUND","message":"Document not found."}}` |

### PDF Page Citation Verification

The uploaded 3-page PDF (`cs-study-guide.pdf`) placed distinct topics on each page:
- **Page 1:** Binary Search Trees (BST)
- **Page 2:** Database Normalization (3NF and BCNF)
- **Page 3:** Deadlock Coffman Conditions

Query: `"What is Third Normal Form 3NF?"` (document-scoped):
```json
{
  "insufficientContext": false,
  "citations": [
    {
      "documentId": "6b2ff7a839c7b9104c130af6",
      "documentName": "cs-study-guide.pdf",
      "page": 2,
      "chunkIndex": 1,
      "score": 0.6584,
      "excerpt": "Page 2: Database Normalization (3NF and BCNF) Third Normal Form (3NF) eliminates transitive functional dependencies in relational schemas. A relation R is in Third Normal Form 3NF if and only if it is already in Second Normal Form 2NF and..."
    }
  ]
}
```
Exact filename (`cs-study-guide.pdf`) and exact page (**page 2**) matched on both pre-fix and post-fix runs (`score: 0.6584`).

Unanswerable query: `"What is the boiling point of liquid helium in Kelvin?"`:
```json
{
  "insufficientContext": true,
  "citations": [],
  "answer": "I could not find enough relevant information in your uploaded documents to answer this question. Try uploading relevant notes or broadening your search scope."
}
```

### Pre-Fix vs Post-Fix Timings Summary

| Metric | Pre-Fix (ephemeral cache) | Post-Fix (shared `hf_cache`) |
| --- | ---: | ---: |
| `/home/node/.cache/huggingface` size | `4.0K` | `23M` |
| `worker` 3-page PDF ingest (cold HF download) | 17,262 ms | 14,226 ms |
| `server` first `POST /chat` (answerable) | 20,183 ms | **268 ms** |
| `server` warm `POST /chat` (unanswerable) | 32 ms | 31 ms |

---

## Static Audit of `run.bat`

Inspected `run.bat` (196 lines) statically without executing `reset` against default volumes:

- **Checks & safety:** Verifies `docker` CLI (`where docker`) and daemon (`docker info`) before running stack commands. `run.bat test` runs before the Docker checks so local lint/tests work without Docker Desktop. `run.bat reset` prompts `Y/N` before `docker compose down -v --remove-orphans`.
- **`.env` handling:** `:ensure_env` copies `.env.example` → `.env` if missing, opens Notepad, and exits cleanly (`exit /b 0`) so the user can fill in credentials.
- **Startup path (`:start`):** Runs `docker compose up --build -d`, loads optional `CLIENT_PORT`/`SERVER_PORT` from `.env` (defaulting to `3000`/`5000`), polls with `curl.exe -fsS --max-time 3` for up to `180s`, prints logs on timeout, and opens the browser on success.
- **Minor observations (no blocker):**
  1. `:wait_loop` polls `/api/v1/health` and `/healthz`, not `/api/v1/ready` (though `server`'s `depends_on` already waits for `mongo`, `redis`, and `chroma` healthchecks).
  2. `:load_ports` does not strip quotes or inline comments around `CLIENT_PORT`/`SERVER_PORT` if a user manually edits `.env` with `CLIENT_PORT="3000"`.
  3. `CLIENT_PORT` and `SERVER_PORT` are not listed in `.env.example` (intentional default fallback works, matches `docker-compose.yml`).
  4. `run.bat` relies on `curl.exe` (included in Windows 10/11).
  5. `server/src/config/logger.js` sets Pino level to `silent` when `NODE_ENV=test`, so `docker compose logs server`/`worker` are silent under `NODE_ENV=test` (expected for tests; normal `development`/`production` log at `LOG_LEVEL`).

## Cleanup

All `campusos-live` containers, network, and volumes were removed via `docker compose -p campusos-live down -v`.
