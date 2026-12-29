# CampusOS REST API Reference

**Base URL:** `/api/v1`
**Authentication:** `Authorization: Bearer <Firebase ID Token>` on all endpoints except `/health` and `/ready`.

## 1. Conventions

### Timestamps & IDs
- Dates are stored in MongoDB as UTC `Date` objects and serialized as ISO-8601 UTC strings (e.g., `"2026-12-26T16:30:00.000Z"`).
- All documents expose `id` (24-char hex string) and omit `__v`.

### Response Envelopes

**Single Item:**
```json
{ "data": { ... } }
```

**Paginated List:**
Query parameters: `page` (int >= 1, default `1`), `limit` (int `1..100`, default `20`), `sortBy` (resource whitelist), `sortOrder` (`asc` | `desc`).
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

**Delete:**
```json
{ "data": { "id": "<objectId>", "deleted": true } }
```

**Error (all 4xx / 5xx):**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description",
    "details": [],
    "requestId": "uuid"
  }
}
```

### Standard Error Codes
| Code | HTTP Status | Description |
|---|---|---|
| `VALIDATION_ERROR` | `400` | Invalid request body, params, or query |
| `BAD_REQUEST` | `400` | Malformed JSON or invalid request |
| `INVALID_FILE` | `400` | Invalid file extension or `%PDF-` signature |
| `UNAUTHORIZED` | `401` | Missing, malformed, expired, or invalid token |
| `FORBIDDEN` | `403` | Disallowed CORS origin or forbidden action |
| `NOT_FOUND` | `404` | Resource missing or owned by another user |
| `CONFLICT` | `409` | Unique constraint violation (e.g., duplicate subject code) |
| `PAYLOAD_TOO_LARGE` | `413` | Upload exceeds `UPLOAD_MAX_BYTES` |
| `UNSUPPORTED_MEDIA_TYPE` | `415` | Non-PDF MIME type |
| `SCANNED_PDF_ERROR` | `422` | PDF contains no extractable text |
| `RATE_LIMITED` | `429` | API rate limit exceeded |
| `LLM_RATE_LIMITED` | `429` | Groq rate limit exceeded |
| `SERVICE_UNAVAILABLE` | `503` | Dependency unavailable |
| `LLM_UNAVAILABLE` | `503` | Groq API missing key or unreachable |
| `LLM_TIMEOUT` | `504` | Groq request exceeded `GROQ_TIMEOUT_MS` |
| `INTERNAL_ERROR` | `500` | Unhandled server error |

---

## 2. Health (Public)

| Method | Path | Response |
|---|---|---|
| `GET` | `/health` | `200` `{ "status": "ok", "uptime": 12.3, "timestamp": "..." }` |
| `GET` | `/ready` | `200` / `503` `{ "status": "ready" \| "degraded", "checks": { "mongo": "up" \| "down", "redis": "up" \| "down", "chroma": "up" \| "down" }, "timestamp": "..." }` |

---

## 3. User Profile

| Method | Path | Description |
|---|---|---|
| `GET` | `/me` | Returns authenticated user profile (`{ data: User }`). Upserts user on first verified sign-in. |
| `PATCH` | `/me` | Updates profile fields: `{ name?, course?, semester?, timezone?, attendanceThreshold? }`. `timezone` must be a valid IANA string; `attendanceThreshold` must be `1..100`. Invalidates attendance and dashboard caches when threshold changes. |

---

## 4. Academic Resources

### Subjects
| Method | Path | Notes |
|---|---|---|
| `GET` | `/subjects` | Paginated; optional search `q`. |
| `POST` | `/subjects` | Body: `{ name, code, color? }`. `code` is uppercased and unique per user (`409` on duplicate). |
| `GET` | `/subjects/:id` | Single subject. |
| `PATCH` | `/subjects/:id` | Update `name`, `code`, or `color`. |
| `DELETE` | `/subjects/:id` | Deletes subject and invalidates caches. |

### Assignments
| Method | Path | Notes |
|---|---|---|
| `GET` | `/assignments` | Paginated; filters: `subjectId`, `status`, `priority`, `from`, `to`. |
| `POST` | `/assignments` | Body: `{ subjectId, title, description?, dueAt, priority?, status? }`. Schedules 24h & 2h reminders. |
| `GET` | `/assignments/:id` | Single assignment. |
| `PATCH` | `/assignments/:id` | Updates fields; reschedules or cancels reminders. |
| `DELETE` | `/assignments/:id` | Deletes assignment and cancels scheduled reminders. |

### Exams
| Method | Path | Notes |
|---|---|---|
| `GET` | `/exams` | Paginated; filters: `subjectId`, `from`, `to`. |
| `POST` | `/exams` | Body: `{ subjectId, title?, startsAt, location? }`. Schedules 24h & 2h reminders. |
| `GET` | `/exams/:id` | Single exam. |
| `PATCH` | `/exams/:id` | Updates fields and reschedules reminders. |
| `DELETE` | `/exams/:id` | Deletes exam and cancels reminders. |

### Study Sessions
| Method | Path | Notes |
|---|---|---|
| `GET` | `/study-sessions` | Paginated; filters: `subjectId`, `examId`, `status`, `from`, `to`. |
| `POST` | `/study-sessions` | Body: `{ subjectId, examId?, title?, startsAt, durationMinutes (15..600), status? }`. Schedules 15m reminder. |
| `GET` | `/study-sessions/:id` | Single study session. |
| `PATCH` | `/study-sessions/:id` | Updates fields and reschedules/cancels reminder. |
| `DELETE` | `/study-sessions/:id` | Deletes study session and cancels reminder. |

### Attendance
| Method | Path | Notes |
|---|---|---|
| `GET` | `/attendance` | Paginated; filters: `subjectId`, `status`, `from`, `to`. |
| `POST` | `/attendance` | Body: `{ subjectId, date, sessionNumber?, status }`. `date` normalized to UTC midnight. Unique on `(userId, subjectId, date, sessionNumber)`. |
| `GET` | `/attendance/:id` | Single record. |
| `PATCH` | `/attendance/:id` | Update attendance record. |
| `DELETE` | `/attendance/:id` | Delete attendance record. |
| `GET` | `/attendance/summary` | Cached summary with overall and per-subject stats. |

**`GET /attendance/summary` Response:**
```json
{
  "data": {
    "threshold": 75,
    "overall": {
      "totalClasses": 0,
      "present": 0,
      "absent": 0,
      "excused": 0,
      "percentage": null,
      "belowThreshold": false
    },
    "subjects": [
      {
        "subjectId": "...",
        "name": "Algorithms",
        "code": "CS301",
        "color": "#3b82f6",
        "totalClasses": 10,
        "present": 7,
        "absent": 3,
        "excused": 1,
        "percentage": 70,
        "belowThreshold": true,
        "classesNeeded": 2
      }
    ]
  }
}
```
> **Zero-classes & excused rule:** When `present + absent === 0`, `percentage` is `null` and `belowThreshold` is `false`. `excused` classes are excluded from the denominator.

### Dashboard
`GET /dashboard` (cached) returns:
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
"Today" bounds are calculated using the user's `timezone` and queried in UTC.

---

## 5. Documents & RAG Chat

| Method | Path | Notes |
|---|---|---|
| `POST` | `/documents` | `multipart/form-data` with `file` (PDF <= `UPLOAD_MAX_BYTES`) and `subjectId`. Returns `202 { data: Document }` with `status: "queued"`. Rate-limited. |
| `GET` | `/documents` | Paginated; filters: `subjectId`, `status`. |
| `GET` | `/documents/:id` | Document metadata. |
| `GET` | `/documents/:id/status` | Polling endpoint: `{ data: { id, status, pageCount, chunkCount, error, updatedAt } }`. |
| `DELETE` | `/documents/:id` | Deletes GridFS file, ChromaDB vectors (`userId` + `documentId`), MongoDB doc, increments `user.ragDocVersion`, invalidates caches. |
| `POST` | `/chat` | Body: `{ chatId?, question, scope?: { type: "all" \| "subject" \| "document", subjectId?, documentId? } }`. Returns `200 { data: { chatId, message } }`. Message includes `answerSource` (`"notes" \| "general" \| "mixed"`), optional `notesAnswer`/`generalAnswer` (for `"mixed"`), `citations` (`[]` when `"general"`), and `insufficientContext` (`true` only when `useGeneralFallback` is `false` and notes cannot answer). At most 1 extra Groq call per question when fallback is enabled. Rate-limited. |
| `GET` | `/chats` | Paginated list of chat threads. |
| `GET` | `/chats/:id` | Returns `{ data: { chat, messages } }`. |

**`Message.citations` Element Shape:**
```json
{
  "documentId": "...",
  "documentName": "lecture-01.pdf",
  "page": 4,
  "chunkIndex": 2,
  "score": 0.82,
  "excerpt": "Snippet from the retrieved PDF chunk..."
}
```

---

## 6. Notifications

| Method | Path | Notes |
|---|---|---|
| `GET` | `/notifications` | Paginated; filter `unreadOnly=true`. Response includes top-level `unreadCount`. |
| `PATCH` | `/notifications/:id/read` | Marks one notification as read. |
| `POST` | `/notifications/read-all` | Marks all unread notifications as read; returns `{ data: { updatedCount } }`. |

---

## 7. AI Study Tools (MCQs, Summaries, Flashcards)

All endpoints require authentication, enforce `req.user.id` ownership (`404` on mismatch), apply `chatRateLimiter` on generation routes, treat PDF text strictly as untrusted `<context_data>`, and validate LLM JSON output with Zod (bounded max 1 retry).

| Method | Path | Notes |
|---|---|---|
| `POST` | `/mcqs/generate` | Body: `{ documentId, count?: 3..15 }`. Returns `201 { data: McqSet }`. Source `page` grounded in PDF pages. |
| `GET` | `/mcqs` | Paginated; filter `documentId`. |
| `GET` | `/mcqs/:id` | Single MCQ set. |
| `POST` | `/mcqs/:id/score` | Body: `{ answers: int[] }`. Appends attempt, returns score/percentage + per-question `isCorrect`, `page`, `explanation`. |
| `DELETE` | `/mcqs/:id` | Deletes MCQ set. |
| `POST` | `/summaries/generate` | Body: `{ documentId, scope?: "whole" \| "range", startPage?, endPage? }`. Queues an uncapped, token-aware, resumable BullMQ background job (`document-summaries`) using `SUMMARY_PROVIDER` (`nvidia` default via `https://integrate.api.nvidia.com/v1`, optional fallback to Groq ONLY when `SUMMARY_FALLBACK=groq`). Deduplicates active jobs for the same user/document/version/page range (`200` with `deduplicated: true`). Returns `202 { data: SummaryJob }` for newly queued or cache-hit jobs (`campusos:sum:{userId}:{docVersion}:{startPage}-{endPage}:{provider}:{model}:{promptVersion}`). |
| `GET` | `/summaries/jobs` | Paginated list of user's summary jobs; filters: `documentId`, `status`. |
| `GET` | `/summaries/jobs/:jobId` | Job status/progress (`provider`, `model`, `completedBatches`, `totalBatches`, `estimatedRemainingSeconds`, `resumeAt`, `pagesCovered`, `textlessPages`, `callCount`, `tokensUsed`; includes `summary` only when `completed`). Paused jobs auto-resume at `resumeAt`, including after worker restarts. |
| `POST` | `/summaries/jobs/:jobId/cancel` | Cancels an active/paused job and stops further LLM calls. |
| `POST` | `/summaries/jobs/:jobId/retry` | Manually resumes a paused/failed/cancelled job from its last finished batch or reduce step. |
| `GET` | `/summaries` | Paginated; filter `documentId`. |
| `GET` | `/summaries/:id` | Single summary (includes `provider`, `model`, `pagesCovered`, `textlessPages`, `callCount`, `tokensUsed`). |
| `DELETE` | `/summaries/:id` | Deletes summary. |
| `POST` | `/flashcards/generate` | Body: `{ documentId, count?: 3..20 }`. Saves cards grounded in PDF pages. Returns `201 { data: Flashcard[] }`. |
| `GET` | `/flashcards` | Paginated; filters: `documentId`, `dueOnly=true`. |
| `PATCH` | `/flashcards/:id/review` | Body: `{ confidence: "again" \| "hard" \| "good" \| "easy" }`. Updates spaced `nextReviewAt`. |
| `DELETE` | `/flashcards/:id` | Deletes flashcard. |

---

## 8. Admin Panel, Planning & Study Tools

### Admin (`/api/v1/admin/*`, `requireAdmin` — non-admins receive `403`, metadata only)
- `GET /admin/overview` — counts (users, active 7d, blocked, documents, summary jobs, GridFS storage bytes).
- `GET /admin/ai-usage` — Groq & NVIDIA calls, tokens, errors, 429 count, remaining rate-limit headers.
- `GET /admin/jobs`, `POST /admin/jobs/:id/retry`, `POST /admin/jobs/:id/cancel` — monitor/control summary jobs (no PDF/summary text exposed).
- `GET /admin/users` (paginated, search `q`), `PATCH /admin/users/:id/block` (self-block returns `400`), `PATCH /admin/users/:id/unblock`, `PATCH /admin/users/:id/quota`.
- `GET /admin/health` — MongoDB, Redis, ChromaDB, and worker heartbeat.
- `GET /admin/announcements`, `POST /admin/announcements` (broadcasts `Notification` records to non-blocked users), `DELETE /admin/announcements/:id`.
- `GET /admin/audit-logs` — paginated, read-only audit trail.

### Planning (`/api/v1/planning/*`)
- `GET /planning/weak-topics` — MCQ mistake aggregation with accuracy, source document, and page.
- `GET /planning/attendance-calculator?target=75` — classes that can be missed or must be attended per subject.
- `POST /planning/revision-plan/generate` — editable daily schedule draft from exams, weak topics, and pending assignments.
- `GET /planning/revision-plan`, `POST /planning/revision-plan/save` — saves plan & creates `StudySession` entries.

### Study Tools (`/api/v1/past-papers/*`, `/api/v1/mock-tests/*`, `/api/v1/exports/*`)
- `POST /past-papers`, `GET /past-papers`, `POST /past-papers/analyze`, `DELETE /past-papers/:id` — upload and analyze past exam PDFs for repeated questions & important topics with verified paper/page citations.
- `POST /mock-tests`, `GET /mock-tests`, `GET /mock-tests/:id`, `PATCH /mock-tests/:id/answers`, `POST /mock-tests/:id/submit` — server-timed mock exams (`expiresAt`, auto-submit on expiry, answers hidden while `in_progress`).
- `GET /exports/summaries/:id/pdf` — downloadable `%PDF-1.4` summary export.
- `GET /exports/flashcards/pdf?documentId=...` — downloadable `%PDF-1.4` flashcards export.
- `GET /exports/calendar.ics` — RFC 5545 `.ics` calendar export of exams & deadlines.
