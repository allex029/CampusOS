# CampusOS Demo Walkthrough

Use this guide for a 5–7 minute end-to-end demo of CampusOS running locally via Docker Compose.

## Prerequisites
- Docker Desktop running
- `.env` configured with valid `GROQ_API_KEY` and Firebase Web/Admin credentials (see [README.md](../README.md))
- A text-searchable PDF of lecture notes (<= 10 MB; avoid scanned image-only PDFs)
- Stack started via `run.bat` (Windows) or `docker compose up --build -d`

Verify all services are ready:
```powershell
curl.exe http://localhost:5000/api/v1/ready
```
Expected: `"status": "ready"` with `mongo`, `redis`, and `chroma` all `"up"`.

---

## Demo Steps

### 1. Landing Page & Sign In (`/`, `/login`, `/signup`, `/forgot-password`)
1. Open `http://localhost:3000` to view the public **Landing Page** with the interactive Workspace preview, features, Upload/Ask/Revise steps, privacy summary, and FAQ.
2. Click **Get started** (`/signup`) or **Log in** (`/login`) to sign in with Firebase (Email/Password or Google). Note popup-blocked redirect fallback, password strength indicator, non-enumerating password reset (`/forgot-password`), and the email verification banner.
3. On first login, CampusOS automatically creates your profile in MongoDB (`GET /api/v1/me`) and routes you to **`/dashboard`**. (Signed-in users visiting `/` see **Go to dashboard**.)
4. Optional: Open **Settings** (`/settings`) to confirm your **timezone** (e.g., `Asia/Kolkata`) and **attendance threshold** (default `75%`).

### 2. Add a Subject & Assignment (`/assignments`)
1. Create a subject (e.g., Name: `Operating Systems`, Code: `CS302`, Color: `#3b82f6`).
2. Add an assignment due **within the next 2–24 hours** (e.g., `Virtual Memory Lab`, Priority: `High`).
3. Saving automatically invalidates the dashboard cache and schedules BullMQ reminder jobs (`assignment_due_24h` / `assignment_due_2h`).

### 3. Show Exams & Attendance (`/exams`, `/attendance`, `/`)
1. Open **Exam Timetable** (`/exams`) and add an upcoming exam linked to `CS302`.
2. Open **Attendance** (`/attendance`):
   - Note that a subject with zero marked classes cleanly shows `—` (never `0%` or a false warning).
   - Mark 3 sessions `Present` and 2 sessions `Absent` (`60%`), plus 1 `Excused` (verify `Excused` does not penalize percentage).
   - Highlight the below-threshold warning badge and the computed **classes needed** count to recover to `75%`.
3. Return to **Dashboard** (`/`) to show the updated stat cards, attendance bar chart with the threshold reference line, pending assignment, and upcoming exam.

### 4. Upload a PDF Note (`/notes-chat`)
1. Navigate to **My Notes & AI Chat** (`/notes-chat`).
2. Select subject `CS302` and upload your text-searchable PDF (<= 10 MB).
3. Watch the status badge poll in real time: `queued` → `processing` → `ready` (showing page count and chunk count).
   - *Tip:* Uploading a corrupt/non-PDF file is rejected immediately via extension, MIME, and `%PDF-` magic-byte checks; a scanned image-only PDF fails gracefully with a readable message.

### 5. Ask a Question & Inspect Cited Page (`/notes-chat`)
1. Scope the chat to your uploaded document (or subject / all notes).
2. Ask a specific question answered in the PDF (e.g., *"How does demand paging handle a page fault?"*).
3. Point out the **citation chips** below the answer displaying the **document name**, **page number**, similarity score, and retrieved **excerpt**—constructed server-side from ChromaDB metadata.
4. Ask an unrelated question (e.g., *"What is the recipe for sourdough bread?"*) to show the **insufficient context** safeguard—CampusOS refuses to hallucinate and skips the Groq call.

### 6. Show Reminders & Notifications (`/notifications`)
1. Open **Notifications** (`/notifications`) or check the unread badge in the sidebar.
2. Show the scheduled/delivered reminder notification (e.g., for the assignment or study session you created).
3. Filter by **Unread**, click **Mark as read**, or click **Mark all read**.

### 7. AI Study Tools (`/mcqs`, `/summaries`, `/flashcards`)
1. **MCQ Quiz (`/mcqs`):** Pick your ready PDF and question count (3–15), generate questions, answer them, submit to view score percentage, explanations, and source page badges.
2. **Summaries (`/summaries`):** Summarize the whole document or a specific page range (processed in chunked batches to stay within Groq free-tier TPM limits) and view extracted key points.
3. **Flashcards (`/flashcards`):** Generate flashcards grounded in PDF pages, filter **Due only**, flip cards with Space/Enter or click, and rate `Again` / `Hard` / `Good` / `Easy` for spaced review scheduling.

### 8. Planning, Study Tools & Admin Panel (`/planning`, `/past-papers`, `/mock-tests`, `/admin`)
1. **Exam Planner (`/planning`):** Inspect weak MCQ topics (accuracy & source page), generate & edit a daily revision schedule saved to Study Planner, and adjust the Attendance Calculator target percentage.
2. **Past Papers (`/past-papers`) & Mock Tests (`/mock-tests`):** Upload past exam PDFs to extract repeated questions & important topics with paper/page citations. Start a server-timed mock test (answers hidden until submit, auto-submit on expiry).
3. **Exports:** Click **Export PDF** on Summaries/Flashcards (real `%PDF-1.4`) and **Export .ics** on Exam Timetable (RFC 5545 calendar file).
4. **Admin Panel (`/admin`, verified `ADMIN_EMAILS` users only):** Review Overview counts, Groq/NVIDIA AI usage, summary job monitor (retry/cancel), user search/block/quota controls, system health + worker heartbeat, announcements, and read-only audit logs.

### 9. Optional: Reset Demo State
To wipe all demo data and volumes afterwards:
```powershell
run.bat reset
```
Confirm `Y` when prompted.
