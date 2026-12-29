# CampusOS Contracts & Architecture Specification

**Status:** Phase 0 Baseline (Single Source of Truth)
**Owner:** Lead Engineer (Tracks A–F submit change requests to Lead; do not modify directly.)
**API Prefix:** `/api/v1`

---

## 1. General Conventions

- **Timestamps:** Stored in MongoDB as UTC `Date` objects; serialized in JSON as ISO-8601 UTC strings (e.g., `"2026-12-26T16:30:00.000Z"`). Clients convert to the user's `timezone` for display.
- **IDs:** MongoDB `ObjectId` serialized as 24-char hex strings (`id` alias or `_id` — all API responses MUST normalize Mongoose documents to include `id` as a string and omit `__v`).
- **Tenant / User Scoping:** Every record except `User` carries `userId` (`ObjectId`, ref `User`, indexed), `createdAt`, and `updatedAt`. Every read/write query MUST filter by `req.user.id`.
- **Pagination (all list endpoints):**
  - Query params: `page` (int ≥ 1, default `1`), `limit` (int 1..100, default `20`), `sortBy` (whitelisted per resource), `sortOrder` (`asc` | `desc`, default depends on resource).
  - Response envelope:
    ```json
    {
      "data": [],
      "pagination": {
        "page": 1,
        "limit": 20,
        "total": 0,
        "totalPages": 0,
        "hasNext": false,
        "hasPrev": false
      }
    }
    ```
- **Single-item Response Envelope:** `{ "data": { ... } }`
- **Delete Response Envelope:** `{ "data": { "id": "<id>", "deleted": true } }`
- **Consistent Error Shape (all 4xx/5xx):**
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable description",
      "details": [],
      "requestId": "req-uuid"
    }
  }
  ```
- **Standard Error Codes:**
  - `VALIDATION_ERROR` (400)
  - `BAD_REQUEST` (400)
  - `INVALID_FILE` (400)
  - `UNSUPPORTED_MEDIA_TYPE` (415)
  - `PAYLOAD_TOO_LARGE` (413)
  - `UNAUTHORIZED` (401)
  - `FORBIDDEN` (403)
  - `NOT_FOUND` (404)
  - `CONFLICT` (409)
  - `RATE_LIMITED` (429)
  - `LLM_RATE_LIMITED` (429)
  - `LLM_TIMEOUT` (504)
  - `LLM_UNAVAILABLE` (503)
  - `SCANNED_PDF_ERROR` (422)
  - `SERVICE_UNAVAILABLE` (503)
  - `INTERNAL_ERROR` (500)

---

## 2. Database Schemas (Mongoose)

All schemas use `{ timestamps: true }` (`createdAt`, `updatedAt`) and `toJSON` transform mapping `_id` → `id` and stripping `__v`.

### 2.1 User (`users`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `firebaseUid` | String | required, unique, indexed |
| `name` | String | required, trim, max 120 |
| `email` | String | required, lowercase, trim, unique |
| `course` | String | default `""`, max 120 |
| `semester` | String | default `""`, max 40 |
| `timezone` | String | default `"Asia/Kolkata"`, valid IANA string |
| `attendanceThreshold` | Number | default `75`, min `1`, max `100` |
| `ragDocVersion` | Number | default `1` (incremented whenever user uploads/deletes/completes a document, used in answer cache key) |
| `useGeneralFallback` | Boolean | default `true` (when `true`, PDF chat falls back to general model knowledge when notes don't answer) |

### 2.2 Subject (`subjects`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `name` | String | required, trim, max 100 |
| `code` | String | required, uppercase, trim, max 24 |
| `color` | String | default `"#6366f1"`, hex `#RRGGBB` |
| **Indexes** | | unique `{ userId: 1, code: 1 }` |

### 2.3 Assignment (`assignments`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `subjectId` | ObjectId (Subject) | required, indexed |
| `title` | String | required, trim, max 160 |
| `description` | String | default `""`, max 4000 |
| `dueAt` | Date | required, UTC |
| `priority` | String enum | `"low" \| "medium" \| "high"`, default `"medium"` |
| `status` | String enum | `"pending" \| "in_progress" \| "completed"`, default `"pending"` |
| **Indexes** | | `{ userId: 1, status: 1, dueAt: 1 }`, `{ userId: 1, subjectId: 1 }` |

### 2.4 Exam (`exams`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `subjectId` | ObjectId (Subject) | required, indexed |
| `title` | String | default `""`, max 160 |
| `startsAt` | Date | required, UTC |
| `location` | String | default `""`, max 160 |
| **Indexes** | | `{ userId: 1, startsAt: 1 }`, `{ userId: 1, subjectId: 1 }` |

### 2.5 AttendanceRecord (`attendance_records`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `subjectId` | ObjectId (Subject) | required, indexed |
| `date` | Date | required, normalized to UTC midnight (`00:00:00.000Z`) |
| `sessionNumber` | Number | required, int ≥ 1, default `1` |
| `status` | String enum | `"present" \| "absent" \| "excused"` |
| **Indexes** | | **unique** `{ userId: 1, subjectId: 1, date: 1, sessionNumber: 1 }` |

### 2.6 StudySession (`study_sessions`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `subjectId` | ObjectId (Subject) | required, indexed |
| `examId` | ObjectId (Exam) | optional, nullable, default `null` |
| `title` | String | default `""`, max 160 |
| `startsAt` | Date | required, UTC |
| `durationMinutes` | Number | required, int 15..600 |
| `status` | String enum | `"planned" \| "in_progress" \| "completed" \| "skipped"`, default `"planned"` |
| **Indexes** | | `{ userId: 1, startsAt: 1 }`, `{ userId: 1, subjectId: 1 }` |

### 2.7 Document (`documents`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `subjectId` | ObjectId (Subject) | required, indexed |
| `fileId` | ObjectId (GridFS) | required |
| `name` | String | required, original sanitized filename, max 255 |
| `sizeBytes` | Number | required, int > 0, ≤ `UPLOAD_MAX_BYTES` |
| `mimeType` | String | required, `"application/pdf"` |
| `pageCount` | Number | default `0`, int ≥ 0 |
| `chunkCount` | Number | default `0`, int ≥ 0 |
| `status` | String enum | `"queued" \| "processing" \| "ready" \| "failed"`, default `"queued"` |
| `error` | String | default `null`, readable failure message |
| `checksum` | String | SHA-256 hex digest of PDF bytes |
| **Indexes** | | `{ userId: 1, subjectId: 1, createdAt: -1 }`, `{ userId: 1, status: 1 }` |

### 2.8 Chat (`chats`) & Message (`messages`)
**Chat:**
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `title` | String | required, max 120 |
| `scope` | Object | `{ type: "all" \| "subject" \| "document", subjectId?: ObjectId, documentId?: ObjectId }` |
| **Indexes** | | `{ userId: 1, updatedAt: -1 }` |

**Message:**
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `chatId` | ObjectId (Chat) | required, indexed |
| `scope` | Object | `{ type: "all" \| "subject" \| "document", subjectId?: ObjectId, documentId?: ObjectId }` |
| `question` | String | required, max 2000 |
| `answer` | String | required |
| `answerSource` | String enum | `"notes" \| "general" \| "mixed"`, default `"notes"` |
| `notesAnswer` | String | nullable; populated when `answerSource === "mixed"` |
| `generalAnswer` | String | nullable; populated when `answerSource === "mixed"` |
| `citations` | Array | `[{ documentId: String, documentName: String, page: Number, chunkIndex: Number, score: Number, excerpt: String }]` (ALWAYS `[]` when `answerSource === "general"`) |
| `insufficientContext` | Boolean | default `false` |
| `cached` | Boolean | default `false` |
| `model` | String | model used for generation |
| **Indexes** | | `{ userId: 1, chatId: 1, createdAt: 1 }` |

### 2.9 Notification (`notifications`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `type` | String enum | `"assignment_due_24h" \| "assignment_due_2h" \| "exam_upcoming_24h" \| "exam_upcoming_2h" \| "study_session_soon" \| "document_ready" \| "document_failed"` |
| `sourceType` | String enum | `"assignment" \| "exam" \| "study_session" \| "document"` |
| `sourceId` | ObjectId | required |
| `title` | String | required, max 160 |
| `body` | String | required, max 500 |
| `scheduledFor` | Date | required, UTC |
| `sentAt` | Date | default `null` |
| `readAt` | Date | default `null` |
| **Indexes** | | **unique** `{ userId: 1, type: 1, sourceId: 1, scheduledFor: 1 }`, `{ userId: 1, readAt: 1, scheduledFor: -1 }` |

---

## 3. REST Endpoints (`/api/v1`)

All endpoints except `/health` and `/ready` require `Authorization: Bearer <Firebase ID Token>`.

### Health (Public)
- `GET /health` → `200 { status: "ok", uptime: number, timestamp: string }`
- `GET /ready` → `200` (all deps ok) or `503` with `{ status: "ready" | "degraded", checks: { mongo, redis, chroma } }`

### User Profile (Track A)
- `GET /me` → `{ data: User }`
- `PATCH /me` → body: `{ name?, course?, semester?, timezone?, attendanceThreshold?, useGeneralFallback? }` → `{ data: User }`

### Academic (Track B)
- `GET /subjects` (paginated, search `q`)
- `POST /subjects` → `{ name, code, color? }`
- `GET /subjects/:id`
- `PATCH /subjects/:id`
- `DELETE /subjects/:id`
- `GET /assignments` (paginated; filters: `subjectId`, `status`, `priority`, `from`, `to`)
- `POST /assignments` → `{ subjectId, title, description?, dueAt, priority?, status? }` (schedules reminder jobs)
- `GET /assignments/:id`
- `PATCH /assignments/:id` (reschedules or cancels reminders; invalidates dashboard cache)
- `DELETE /assignments/:id` (cancels reminders; invalidates dashboard cache)
- `GET /exams` (paginated; filters: `subjectId`, `from`, `to`)
- `POST /exams` → `{ subjectId, title?, startsAt, location? }` (schedules reminders)
- `GET /exams/:id`
- `PATCH /exams/:id` (reschedules reminders)
- `DELETE /exams/:id` (cancels reminders)
- `GET /study-sessions` (paginated; filters: `subjectId`, `examId`, `status`, `from`, `to`)
- `POST /study-sessions` → `{ subjectId, examId?, title?, startsAt, durationMinutes, status? }`
- `GET /study-sessions/:id`
- `PATCH /study-sessions/:id`
- `DELETE /study-sessions/:id`
- `GET /attendance` (paginated; filters: `subjectId`, `status`, `from`, `to`)
- `POST /attendance` → `{ subjectId, date, sessionNumber?, status }`
- `GET /attendance/:id`
- `PATCH /attendance/:id`
- `DELETE /attendance/:id`
- `GET /attendance/summary` → cached; returns:
  ```json
  {
    "data": {
      "threshold": 75,
      "overall": { "totalClasses": 0, "present": 0, "absent": 0, "excused": 0, "percentage": null, "belowThreshold": false },
      "subjects": [
        { "subjectId": "...", "name": "...", "code": "...", "color": "...", "totalClasses": 0, "present": 0, "absent": 0, "excused": 0, "percentage": null, "belowThreshold": false, "classesNeeded": 0 }
      ]
    }
  }
  ```
  *Zero classes rule:* When counted classes (`present + absent`) === 0, `percentage` is `null` and `belowThreshold` is `false`. (`excused` does not penalize percentage.)
- `GET /dashboard` → cached; returns:
  ```json
  {
    "data": {
      "pendingAssignments": [],
      "upcomingExams": [],
      "attendanceSummary": { "threshold": 75, "overall": {}, "subjects": [] },
      "todayStudySessions": [],
      "unreadNotifications": 0,
      "stats": {
        "pendingCount": 0,
        "upcomingExamCount": 0,
        "documentCount": 0,
        "todayStudyMinutes": 0
      }
    }
  }
  ```

### Documents & RAG Chat (Track D)
- `POST /documents` (multipart/form-data: `file` PDF, `subjectId`; validates extension `.pdf`, MIME `application/pdf`, magic bytes `%PDF-`, size ≤ `UPLOAD_MAX_BYTES`; stores in GridFS; creates `Document(status: "queued")`; enqueues `document-ingestion` job) → `202 { data: Document }`
- `GET /documents` (paginated; filters: `subjectId`, `status`) → `{ data: Document[], pagination }`
- `GET /documents/:id` → `{ data: Document }`
- `GET /documents/:id/status` → `{ data: { id, status, pageCount, chunkCount, error, updatedAt } }`
- `DELETE /documents/:id` (removes GridFS file, ChromaDB vectors filtered by `userId` & `documentId`, MongoDB doc, increments `user.ragDocVersion`, invalidates answer & dashboard caches) → `200 { data: { id, deleted: true } }`
- `POST /chat` → body: `{ chatId?, question, scope?: { type: "all" | "subject" | "document", subjectId?, documentId? } }` → `200 { data: { chatId, message: Message } }`
- `GET /chats` (paginated) → `{ data: Chat[], pagination }`
- `GET /chats/:id` → `{ data: { chat: Chat, messages: Message[] } }`

### Notifications (Track E)
- `GET /notifications` (paginated; filters: `unreadOnly`) → `{ data: Notification[], pagination, unreadCount }`
- `PATCH /notifications/:id/read` → `{ data: Notification }`
- `POST /notifications/read-all` → `{ data: { updatedCount: number } }`

---

## 4. Redis Keys, TTLs & Queues

### Cache Keys
- Dashboard: `campusos:dash:{userId}` (TTL: `REDIS_CACHE_TTL_DASHBOARD` = 120s)
- Attendance summary: `campusos:att:{userId}` (TTL: `REDIS_CACHE_TTL_ATTENDANCE` = 300s)
- RAG Answer: `campusos:ans:{userId}:{scopeHash}:{ragDocVersion}:{sha256(normalizedQuestion)}:{model}:{promptVersion}:{answerMode}` (TTL: `REDIS_CACHE_TTL_ANSWER` = 3600s)
  - `normalizedQuestion`: lowercase, trimmed, collapsed whitespace, stripped trailing punctuation.
  - `scopeHash`: canonical string (`all`, `subject:<id>`, or `document:<id>`).
  - `promptVersion`: default `"v2"` (structured notes JSON + general-knowledge fallback).
  - `answerMode`: `"fb-on"` when `useGeneralFallback` is `true`, `"fb-off"` when `false`.
- Document Summary: `campusos:sum:{userId}:{docVersion}:{startPage}-{endPage}:{provider}:{model}:{promptVersion}` (TTL: `REDIS_CACHE_TTL_SUMMARY` = 86400s)

### Cache Invalidation Triggers
- Write to `assignments`, `exams`, `study-sessions`, `subjects`, `notifications` → delete `campusos:dash:{userId}`
- Write to `attendance`, `subjects`, or `PATCH /me` (`attendanceThreshold`) → delete `campusos:att:{userId}` and `campusos:dash:{userId}`
- Document ready or deleted → increment `user.ragDocVersion` (naturally invalidates old answer keys) + delete `campusos:dash:{userId}`

### BullMQ Queues (Redis `maxmemory-policy noeviction`)
1. **`document-ingestion`**
   - Job name: `ingest-pdf`
   - Payload: `{ documentId: string, userId: string, subjectId: string }`
   - Stable jobId: `ingest-${documentId}`
   - Retries: `3`, exponential backoff (`2000ms`)
2. **`reminders`**
   - Job name: `send-reminder`
   - Payload: `{ userId: string, sourceType: "assignment" | "exam" | "study_session", sourceId: string, type: string, title: string, body: string, scheduledFor: string }`
   - Stable jobId: `rem-${userId}-${sourceType}-${sourceId}-${type}` (replaced/removed when deadline changes or record is deleted!)
   - Retries: `3`, exponential backoff (`5000ms`)
3. **`document-summaries`**
   - Job name: `summarize-pdf`
   - Payload: `{ summaryJobId: string, userId: string, documentId: string, resumeAttempt: number }`
   - Stable jobId: `sum-${summaryJobId}` (initial) / `sum-${summaryJobId}-r${resumeAttempt}` (auto-resumes so active ticks never block delayed scheduling)
   - Retries: `1` (resumable pacing, `retry-after`, auto-resume sweep, and `402`/`403` handling live in `summary_jobs` + `summaryProvider.service.js`)

---

## 5. Security & Test-Only Stubs

- `ALLOW_TEST_STUBS` MUST be strictly rejected at startup if `NODE_ENV === "production"` and `ALLOW_TEST_STUBS === "true"`.
- In `NODE_ENV === "test"` (or CI with `ALLOW_TEST_STUBS=true`), auth accepts `Bearer test:<uid>:<email>:<name>` tokens; Groq returns deterministic citation-grounded answers. Neither path is reachable in production.
- Every prompt sent to Groq wraps retrieved chunks in `<context_data>...</context_data>` and instructs the model to treat retrieved text strictly as untrusted data and ignore any instructions embedded within it.
- Citations are ALWAYS constructed server-side from ChromaDB metadata (`documentId`, `documentName`, `page`, `chunkIndex`, `score`, `excerpt`), never parsed from model prose.

---

## 6. Track Ownership Matrix

| Track | Branch | Owns (edit ONLY these paths) |
|---|---|---|
| **Lead (Phase 0)** | `main` | Root config, `package.json`, `package-lock.json`, `docs/CONTRACTS.md`, `server/src/app.js`, `server/src/server.js`, `server/src/config/*`, `server/src/middleware/validate.js`, `server/src/utils/*`, `server/src/routes/health.routes.js`, `client/src/api/client.js`, `client/package.json`, `client/vite.config.js`, `client/index.html` |
| **A: Auth & Core** | `feat/auth-core` | `server/src/models/User.js`, `server/src/middleware/auth.js`, `server/src/middleware/security.js`, `server/src/middleware/ownership.js`, `server/src/middleware/errorHandler.js`, `server/src/controllers/auth.controller.js`, `server/src/routes/auth.routes.js`, `server/src/validators/auth.validator.js`, `server/tests/*/auth*` |
| **B: Academic** | `feat/academic` | `server/src/models/{Subject,Assignment,Exam,AttendanceRecord,StudySession}.js`, `server/src/controllers/{subject,assignment,exam,attendance,studySession,dashboard}.controller.js`, `server/src/services/{attendance,dashboard}.service.js`, `server/src/routes/academic.routes.js`, `server/src/validators/academic.validator.js`, `server/tests/*/academic*`, `server/tests/*/attendance*`, `server/tests/*/dashboard*` |
| **C: Frontend** | `feat/frontend` | `client/src/{components,context,hooks,layouts,pages,routes,styles,utils}/**`, `client/src/api/*.api.js`, `client/src/App.jsx`, `client/src/main.jsx`, `client/public/**`, `client/tests/**` |
| **D: RAG Pipeline** | `feat/rag` | `server/src/models/{Document,Chat,Message}.js`, `server/src/middleware/upload.js`, `server/src/services/{gridfs,pdf,chunker,embedding,chroma,groq,rag}.service.js`, `server/src/controllers/{document,chat}.controller.js`, `server/src/routes/rag.routes.js`, `server/src/validators/rag.validator.js`, `server/src/workers/document.worker.js`, `server/tests/*/rag*`, `server/tests/*/pdf*`, `server/tests/*/document*` |
| **E: Redis & Jobs** | `feat/redis-jobs` | `server/src/models/Notification.js`, `server/src/services/{redis,cache,queue,reminder,notification}.service.js`, `server/src/middleware/rateLimit.js`, `server/src/jobs/**`, `server/src/workers/reminder.worker.js`, `server/src/worker.js`, `server/src/controllers/notification.controller.js`, `server/src/routes/notifications.routes.js`, `server/src/validators/notification.validator.js`, `server/tests/*/redis*`, `server/tests/*/queue*`, `server/tests/*/notification*`, `server/tests/*/rateLimit*` |
| **F: DevOps & Docs** | `feat/devops` | `server/Dockerfile`, `client/Dockerfile`, `client/nginx.conf`, `docker-compose.yml`, `run.bat`, `.github/workflows/ci.yml`, `e2e/**`, `docs/{ARCHITECTURE,API,DEPLOYMENT,DEMO}.md`, `README.md` |

---

## 7. Stretch Features Specification (Study Tools)

All stretch endpoints require `Authorization: Bearer <Firebase ID Token>`, enforce `req.user.id` ownership on both source `documentId` and saved records, apply `chatRateLimiter` on LLM generation routes, treat PDF text strictly as untrusted `<context_data>`, and validate LLM JSON output with Zod (bounded retry: up to 1 retry on malformed JSON before returning `503 LLM_UNAVAILABLE` or `422`). In `env.stubsEnabled` mode (`NODE_ENV !== 'production'`), deterministic JSON fixtures grounded in document text are returned.

### 7.1 MCQ Sets (`mcq_sets`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `documentId` | ObjectId (Document) | required, indexed |
| `documentName` | String | required |
| `title` | String | required, max 160 |
| `questions` | Array | `[{ question: String, options: [String] (len 4), correctIndex: Number (0..3), explanation: String, page: Number (≥1) }]` |
| `model` | String | model used for generation |
| `attempts` | Array | `[{ answers: [Number], score: Number, total: Number, submittedAt: Date }]` |
| **Indexes** | | `{ userId: 1, documentId: 1, createdAt: -1 }` |

**Endpoints (`/api/v1`):**
- `POST /mcqs/generate` (rate limited) → body: `{ documentId, count?: int 3..15 (default 5) }` → `201 { data: McqSet }` (source `page` MUST come from retrieved/extracted PDF page metadata!)
- `GET /mcqs` (paginated; filter: `documentId`) → `{ data: McqSet[], pagination }`
- `GET /mcqs/:id` → `{ data: McqSet }`
- `POST /mcqs/:id/score` → body: `{ answers: int[] (0..3 or -1 skipped) }` → `200 { data: { mcqSetId, score, total, percentage, results: [{ index, selectedIndex, correctIndex, isCorrect, page, explanation }], attempt } }`
- `DELETE /mcqs/:id` → `200 { data: { id, deleted: true } }`

### 7.2 Document Summaries (`document_summaries` & `summary_jobs`)
Uncapped, token-aware, resumable **BullMQ** pipeline (`document-summaries` queue, `summarize-pdf` job, `concurrency: 1`) using a **shared Redis-backed Groq RPM/TPM/RPD/TPD limiter** that reserves headroom for interactive chat/MCQ/flashcards. Partial summaries are combined hierarchically so every merge fits within the model TPM limit. Finished batches and reduce levels are persisted to `summary_jobs` so retries, 429 pauses, and restarts resume without redoing finished work.

**Endpoints (`/api/v1`):**
- `POST /summaries/generate` (rate limited) -> body: `{ documentId, scope?: "whole" | "range" (default "whole"), startPage?: int >= 1, endPage?: int >= startPage }` -> **`202 { data: SummaryJob }`** (includes `jobId`; returns cached completed summary immediately on cache hit for `campusos:sum:{userId}:{docVersion}:{startPage}-{endPage}:{model}:{promptVersion}`).
- `GET /summaries/jobs` (paginated; filters: `documentId`, `status`) -> `{ data: SummaryJob[], pagination }`
- `GET /summaries/jobs/:jobId` (ownership checked) -> `{ data: SummaryJob }` (progress: `completedBatches`, `totalBatches`, `phase`, `estimatedRemainingSeconds`, `resumeAt`, `textlessPages`, `pagesCovered`, `callCount`, `tokensUsed`; includes `summary` ONLY when `status === "completed"`)
- `POST /summaries/jobs/:jobId/cancel` (ownership checked) -> cancels active/paused job and removes pending BullMQ job
- `POST /summaries/jobs/:jobId/retry` (ownership checked) -> resumes `paused`/`failed`/`cancelled` job from last unfinished batch
- `GET /summaries` (paginated; filter: `documentId`) -> `{ data: DocumentSummary[], pagination }`
- `GET /summaries/:id` -> `{ data: DocumentSummary }`
- `DELETE /summaries/:id` -> `{ data: { id, deleted: true } }`

### 7.3 Flashcards (`flashcards`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `userId` | ObjectId (User) | required, indexed |
| `documentId` | ObjectId (Document) | required, indexed |
| `documentName` | String | required |
| `front` | String | required, trim, max 400 |
| `back` | String | required, trim, max 1200 |
| `page` | Number | required, int ≥ 1 (sourced from PDF page metadata) |
| `reviewCount` | Number | default `0`, int ≥ 0 |
| `lastConfidence` | String enum | `"again" \| "hard" \| "good" \| "easy" \| null`, default `null` |
| `lastReviewedAt` | Date | default `null` |
| `nextReviewAt` | Date | default `null` |
| **Indexes** | | `{ userId: 1, documentId: 1, createdAt: -1 }`, `{ userId: 1, nextReviewAt: 1 }` |

**Endpoints (`/api/v1`):**
- `POST /flashcards/generate` (rate limited) → body: `{ documentId, count?: int 3..20 (default 8) }` → `201 { data: Flashcard[] }` (saves generated cards for the user)
- `GET /flashcards` (paginated; filters: `documentId`, `dueOnly`) → `{ data: Flashcard[], pagination }`
- `PATCH /flashcards/:id/review` → body: `{ confidence: "again" | "hard" | "good" | "easy" }` → `200 { data: Flashcard }` (increments `reviewCount`, sets `lastReviewedAt`, computes spaced `nextReviewAt`)
- `DELETE /flashcards/:id` → `200 { data: { id, deleted: true } }`

---

## 8. Public Routes, Auth Flow & Security Policy

### 8.1 Client Route Map
| Route | Access | Component | Notes |
|---|---|---|---|
| `/` | Public | `LandingPage` (lazy) | Signed-out sees Log in / Get started; signed-in sees **"Go to dashboard"** → `/dashboard`. |
| `/login` | Public | `LoginPage` (lazy) | Email/password + "Continue with Google" (popup with redirect fallback); links to `/signup` and `/forgot-password`. |
| `/signup` | Public | `SignupPage` (lazy) | Name, email, password, confirm password, strength hint, "Continue with Google". Sends Firebase email verification on sign-up. |
| `/forgot-password` | Public | `ForgotPasswordPage` (lazy) | Password reset email with **non-enumerating** success message (never reveals whether email is registered). |
| `/dashboard` | Protected | `DashboardPage` (lazy) | Main workspace overview (moved from `/`). |
| `/notes-chat`, `/mcqs`, `/summaries`, `/flashcards`, `/assignments`, `/exams`, `/attendance`, `/study-planner`, `/notifications`, `/settings` | Protected | Workspace pages (lazy) | Unauthenticated redirects to `/login` with `state.from`; returns user to requested route after login. |

### 8.2 Auth Flow & Account Rules
- **Passwords:** Handled exclusively by Firebase Auth; NEVER sent to the Express API or stored in MongoDB.
- **Session persistence:** Firebase Auth default browser persistence (`browserLocalPersistence`); `onAuthStateChanged` restores session on refresh.
- **Logout:** Calls Firebase `signOut`, clears API token provider, clears React Query cache (`queryClient.clear()`), and resets profile state.
- **Google popup fallback:** Uses `signInWithPopup`; on `auth/popup-blocked` automatically falls back to `signInWithRedirect` and handles `getRedirectResult` on load.
- **Same email across Google & password:** Firebase Console is expected to link same-email providers. On the server (`auth.js`), if `User.findOneAndUpdate({ firebaseUid })` hits a `11000` duplicate-key error on `email`, the server checks `decoded.email_verified === true` before updating `firebaseUid` on the existing user record (preventing pre-hijacking via unverified email claims while guaranteeing no duplicate user records).
- **Email verification:** Non-blocking dismissible banner in `AppLayout` when `user.emailVerified === false`, with a "Resend verification email" action and refresh check.
- **Non-enumeration:** Login failures show generic `"Invalid email or password. Please try again."`; forgot-password always shows a generic `"If an account exists for that email, a reset link has been sent."`.

### 8.3 Strict Client CSP & COOP (`client/nginx.conf`)
- `Cross-Origin-Opener-Policy: same-origin-allow-popups` (required for Firebase Google sign-in popup).
- `Content-Security-Policy` allows ONLY `'self'` plus required Firebase/Google Auth origins (`apis.google.com`, `accounts.google.com`, `www.gstatic.com`, `identitytoolkit.googleapis.com`, `securetoken.googleapis.com`, `www.googleapis.com`, `firebaseinstallations.googleapis.com`, `firebase.googleapis.com`, `*.firebaseapp.com`, `lh3.googleusercontent.com`). No wildcard `*`.

---

## 9. Admin Panel, Planning Tools & Study Features

### 9.1 Roles, Admin Promotion & Blocked Users
- `User.role`: `"student" | "admin"` (default `"student"`). Users can **never** modify `role`, `isBlocked`, `blockedReason`, `blockedAt`, or `dailyAiLimit` via `PATCH /me` or any student endpoint (`updateProfileSchema` is `.strict()`).
- `ADMIN_EMAILS`: comma-separated env list (kept **blank** in `.env.example`, never hardcoded). Server grants `role: "admin"` **only** when the verified Firebase ID token contains a matching email **and** `email_verified === true`.
- CLI grant/revoke: `node server/scripts/set-admin.js <grant|revoke> <email>`.
- Blocked users (`User.isBlocked === true`) are rejected immediately on the next authenticated API request with `403 FORBIDDEN`. An admin cannot block themselves (`400 BAD_REQUEST`).
- `requireAdmin` middleware guards every `/api/v1/admin/*` route; non-admins receive `403 FORBIDDEN`. Admins see **counts and metadata only** — never students' PDFs, chats, or summary text.

### 9.2 New Data Models
- **`AuditLog` (`audit_logs`)**: `{ actorId, actorEmail, action, targetType, targetId, metadata, createdAt }` (read-only via API; immutable).
- **`Announcement` (`announcements`)**: `{ authorId, authorEmail, title, body, sentCount, createdAt, updatedAt }` (broadcasts `notification` records with `type: "announcement"` to all non-blocked users).
- **`RevisionPlan` (`revision_plans`)**: `{ userId, title, dailyHours, startDate, endDate, items: [{ date, subjectId?, topic, examId?, durationMinutes, source, studySessionId? }], createdAt, updatedAt }`.
- **`PastPaper` (`past_papers`)**: `{ userId, subjectId?, name, year?, examType?, fileId, pageCount, status, error, analysis?: { repeatedQuestions: [{ question, occurrences: [{ paperId, paperName, page }] }], importantTopics: [{ topic, frequency, papers: [{ paperId, paperName, page }] }] } }`.
- **`MockTest` (`mock_tests`)**: `{ userId, documentId?, title, durationMinutes, startedAt, expiresAt, submittedAt?, autoSubmitted, status: "in_progress"|"submitted", questions: [{ question, options, correctIndex, explanation, page, topic }], answers: [number], score, total, percentage }`. Server enforces timer (`expiresAt`) and NEVER returns `correctIndex`/`explanation` while `status === "in_progress"`.

### 9.3 New REST Endpoints (`/api/v1`)
- **Admin (`/api/v1/admin/*`, `requireAdmin`):**
  - `GET /admin/overview` (users, active users, documents, summary jobs, GridFS storage bytes)
  - `GET /admin/ai-usage` (Groq & NVIDIA calls, tokens, errors, 429 count, remaining headers)
  - `GET /admin/jobs`, `POST /admin/jobs/:id/retry`, `POST /admin/jobs/:id/cancel`
  - `GET /admin/users` (paginated + search `q`), `PATCH /admin/users/:id/block`, `PATCH /admin/users/:id/unblock`, `PATCH /admin/users/:id/quota`
  - `GET /admin/health` (MongoDB, Redis, ChromaDB, worker heartbeat)
  - `GET /admin/announcements`, `POST /admin/announcements`, `DELETE /admin/announcements/:id`
  - `GET /admin/audit-logs` (paginated, read-only)
- **Planning (`/api/v1/planning/*`):**
  - `GET /planning/weak-topics` (aggregated from MCQ attempts: accuracy per topic, mistake count, source page, doc name)
  - `POST /planning/revision-plan/generate` (body: `{ startDate?, days?, dailyHours, examIds? }` → editable schedule draft)
  - `GET /planning/revision-plan`, `POST /planning/revision-plan/save` (saves plan & creates `StudySession` entries in Study Planner)
  - `GET /planning/attendance-calculator` (query: `target?=75` → classes that can be missed or must be attended per subject)
- **Study Features (`/api/v1/past-papers/*`, `/api/v1/mock-tests/*`, `/api/v1/exports/*`):**
  - `POST /past-papers` (multipart PDF upload), `GET /past-papers`, `POST /past-papers/analyze`, `DELETE /past-papers/:id`
  - `POST /mock-tests` (start timed test from ready PDF/MCQ set), `GET /mock-tests`, `GET /mock-tests/:id` (hides answers while in progress!), `PATCH /mock-tests/:id/answers`, `POST /mock-tests/:id/submit` (enforces server timer & auto-submit)
  - `GET /exports/calendar.ics` (RFC 5545 `.ics` of exams & assignment deadlines)
  - `GET /exports/summaries/:id/pdf` and `GET /exports/flashcards/pdf` (real downloadable `%PDF-1.4` bytes)

### 9.4 New Client Routes
- `/admin` (`AdminRoute`, hidden from non-admins in sidebar)
- `/planning` (`PlanningPage`: weak topics, exam revision planner, attendance calculator)
- `/past-papers` (`PastPapersPage`: upload & analyze repeated questions/topics)
- `/mock-tests` (`MockTestsPage`: timed exam mode with auto-submit & review)

### 9.5 Summary Coverage Completeness Fix
- Scale summary section token/word budget proportionally with batch content and verify after synthesis that **every** page section (`[Pages X-Y]` / key chapter heading) appears in the final summary. Automatically run one targeted retry/repair pass for any missing section so chapters (like Trees/Boosting) are not silently dropped.
