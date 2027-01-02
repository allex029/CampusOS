# CampusOS

[![CI](https://github.com/shubhranshumohanty2005-art/CampusOS/actions/workflows/ci.yml/badge.svg)](https://github.com/shubhranshumohanty2005-art/CampusOS/actions/workflows/ci.yml)
[![Status](https://img.shields.io/badge/status-live-brightgreen)](https://stats.uptimerobot.com/SR67lXWA4F)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## About

CampusOS is a full-stack AI student productivity platform that combines academic planning (subjects, assignments, exams, attendance tracking, study planner, and reminders) with citation-grounded RAG Q&A and study tools (MCQ quizzes, chunked summaries, and spaced-review flashcards) over your uploaded PDF lecture notes.

## Architecture Summary

- **Client:** React 19, Vite 8, Tailwind CSS 4, TanStack Query 5, Recharts 3, served by unprivileged Nginx (`:8080`, mapped to `:3000`).
- **API Server:** Node.js 22 (`bookworm-slim`), Express 5, Zod 4, Firebase Admin auth verification, Helmet/CORS security, Redis caching & rate limiting (`:5000`).
- **Background Worker:** BullMQ 6 handling asynchronous PDF ingestion (`document-ingestion`) and idempotent reminders (`reminders`).
- **Data & AI Stack:** MongoDB 8.0 + GridFS (primary store & PDF bytes), Redis 7.4 (`appendonly`, `noeviction`), ChromaDB 1.5 (vector store with strict `userId` isolation), local quantized `Xenova/all-MiniLM-L6-v2` embeddings, **Groq** (`openai/gpt-oss-20b` default) for Chat, MCQs, and Flashcards, and **NVIDIA NIM** (`nvidia/nemotron-3.5-lightning-30b-a3b` default) for uncapped background Document Summaries.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for system diagrams, RAG pipeline details, Redis caching keys, and security boundaries.

## Quick Start

### Option A: Windows (`run.bat`)
1. Ensure [Docker Desktop](https://www.docker.com/products/docker-desktop/) is installed and running.
2. Run:
   ```bat
   run.bat
   ```
   On first run, `run.bat` copies `.env.example` to `.env`, opens it in Notepad, and exits so you can add your Groq API key and Firebase configuration.
3. Save `.env` and run `run.bat` again. It builds and starts the stack, waits for health checks, and opens `http://localhost:3000`.

Other `run.bat` commands:
- `run.bat stop` — stop containers without deleting data
- `run.bat logs` — stream container logs
- `run.bat status` — show container health/status
- `run.bat test` — run server and client lint + test suites locally
- `run.bat reset` — stop containers and delete all named volumes (prompts `Y/N`)

### Option B: Docker Compose (Any OS)
```bash
cp .env.example .env
# Edit .env with your Groq API key and Firebase settings
docker compose up --build -d
docker compose ps
```
- Client: `http://localhost:3000`
- API Health: `http://localhost:5000/api/v1/health`
- API Readiness: `http://localhost:5000/api/v1/ready`

Only `client` and `server` expose host ports; `mongo`, `redis`, and `chroma` stay on the internal Docker network.

## Environment Variables

Copy `.env.example` to `.env` and never commit `.env` or service account JSON files.

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | Runtime mode (`development`, `test`, `production`) |
| `PORT` / `SERVER_PORT` | `5000` | Backend API port |
| `CLIENT_PORT` | `3000` | Host port mapped to Nginx `:8080` |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:3000` | Comma-separated allowed CORS origins |
| `DEFAULT_TIMEZONE` | `Asia/Kolkata` | Default IANA timezone for new users |
| `ALLOW_TEST_STUBS` | `false` | Enables CI/test auth & LLM stubs (strictly forbidden when `NODE_ENV=production`) |
| `EMBEDDED_WORKER` | `false` | Run BullMQ workers inside the API process (for single-service free-tier deploys) |
| `MONGO_URI` / `MONGO_DB_NAME` | `mongodb://mongo:27017/campusos` | MongoDB connection string and database name |
| `REDIS_URL` | `redis://redis:6379` | Redis URL for caching, rate limiting, and BullMQ |
| `REDIS_CACHE_TTL_*` | `120` / `300` / `3600` | TTL (seconds) for dashboard, attendance, and RAG answer caches |
| `CHROMA_URL` | `http://chroma:8000` | ChromaDB server URL |
| `GROQ_API_KEY` | *(required for live RAG)* | Groq API key (Chat, MCQs, Flashcards) |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Default Groq model (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`) |
| `SUMMARY_PROVIDER` | `nvidia` | Summary LLM provider (`nvidia` or `groq`) |
| `SUMMARY_FALLBACK` | `none` | Optional fallback provider (`groq` to fall back if primary fails) |
| `NVIDIA_API_KEY` | *(required for NVIDIA summaries)* | NVIDIA Build API key (free dev/prototyping tier, never commit) |
| `NVIDIA_BASE_URL` | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible NVIDIA endpoint |
| `NVIDIA_MODEL` | `nvidia/nemotron-3.5-lightning-30b-a3b` | Default NVIDIA summary model |
| `NVIDIA_RPM_LIMIT` / `NVIDIA_CONCURRENCY` | `30` / `2` | Separate RPM limiter and BullMQ worker concurrency for NVIDIA |
| `EMBEDDING_MODEL` | `Xenova/all-MiniLM-L6-v2` | Local HuggingFace embedding model |
| `RAG_TOP_K` / `RAG_SIMILARITY_THRESHOLD` | `5` / `0.30` | Retrieval count and minimum cosine similarity |
| `UPLOAD_MAX_BYTES` | `10485760` | Max PDF upload size (10 MB) |
| `ATTENDANCE_WARN_THRESHOLD` | `75` | Default attendance warning threshold (%) |
| `ADMIN_EMAILS` | *(blank)* | Comma-separated verified Firebase email addresses granted admin role |
| `DEFAULT_DAILY_AI_LIMIT` | `100` | Default per-user daily AI request cap enforced across AI endpoints |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | — | Firebase Admin credentials (or `FIREBASE_SERVICE_ACCOUNT_JSON`) |
| `VITE_API_BASE_URL`, `VITE_FIREBASE_*` | `/api/v1` / — | Build-time public web config for Vite |

## Testing

### Unit & Integration Tests
```bash
# Server
cd server && npm run lint && npm run test:unit && npm run test:integration

# Client
cd client && npm run lint && npm test && npm run build
```

### End-to-End Smoke Tests (Playwright)
With the Docker stack running (optionally with `ALLOW_TEST_STUBS=true` in non-production):
```bash
cd e2e
npm install
npx playwright install chromium
E2E_BASE_URL=http://localhost:3000 E2E_API_URL=http://localhost:5000/api/v1 E2E_ENABLE_STUBS=true npx playwright test
```

## Live Deployment & UptimeRobot Monitoring

- **Frontend (Vercel):** `https://campus-os-mgnb.vercel.app/`
- **Backend API (Render):** `https://campusos11.onrender.com`
- **Vector DB:** Weaviate Cloud (`VECTOR_DB_PROVIDER=weaviate`) or ChromaDB (`chroma`)

### UptimeRobot Monitors
| Friendly Name | Type | URL | Interval | Keyword |
|---|---|---|---|---|
| `CampusOS Backend Health` | HTTP(s) | `https://campusos11.onrender.com/api/v1/health` | 5 min | — |
| `CampusOS Backend Health (Keyword)` | Keyword | `https://campusos11.onrender.com/api/v1/ready` | 5 min | `ready` (exists) |
| `CampusOS Frontend (Vercel)` | HTTP(s) | `https://campus-os-mgnb.vercel.app/` | 5 min | — |

### Status Page
- **Live Status Page:** [https://stats.uptimerobot.com/SR67lXWA4F](https://stats.uptimerobot.com/SR67lXWA4F)

## Community & Governance

- [Release Notes](RELEASE_NOTES.md)
- [MIT License](LICENSE)
- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)

## Documentation

- [Architecture & Security](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Deployment Guide (Free-Tier Limits)](docs/DEPLOYMENT.md)
- [Demo Walkthrough](docs/DEMO.md)
- [Contracts & Baseline Spec](docs/CONTRACTS.md)
- [Live E2E Verification Report](docs/LIVE_E2E_REPORT.md)
- [Live Groq API Verification Report](docs/LIVE_GROQ_REPORT.md)
- [Resource & Free-Tier Benchmark Report](docs/RESOURCE_REPORT.md)
