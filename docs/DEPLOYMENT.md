# CampusOS Deployment Guide (Free-Tier Blueprint)

> [!CAUTION]
> **Do not deploy to any external cloud provider or incur costs without explicit user approval.** This document is a planning reference verified against published free-tier limits as of late 2026. Providers adjust quotas periodically—always verify your dashboard limits before provisioning.

## 1. Free-Tier Architecture Overview

Local Docker Compose runs 6 containers (`client`, `server`, `worker`, `mongo`, `redis`, `chroma`). For a $0/month cloud deployment, map each role to managed free tiers:

| Component | Recommended Free Target | Key Free-Tier Limits (late 2026) | Caveats & Alternatives |
|---|---|---|---|
| **Client** (`client/`) | Vercel (Hobby) | Personal/non-commercial use only; 100 GB/mo bandwidth; 1M edge requests/mo; 100 deploys/day; 1 concurrent build | Set `VITE_API_BASE_URL` to your backend URL (or configure Vercel rewrite). |
| **API + Worker** (`server/`) | Render Free Web Service | **512 MB RAM**, 750 free instance hours/mo, **spins down after 15 minutes of inactivity** (30–60s cold start) | Set `EMBEDDED_WORKER=true` since there is no free background worker service. See embedding memory caveat below. |
| **Database** (`mongo`) | MongoDB Atlas M0 | **512 MB storage** (data + indexes), **~100 ops/sec**, **auto-pauses after 30 days of inactivity** | No automated snapshots/backups on M0; resume manually from Atlas UI if paused. |
| **Cache & Queue** (`redis`) | Redis Cloud Free (recommended) *or* Upstash Redis Free | Redis Cloud: **30 MB fixed RAM**, 100 ops/sec, $0 forever, no card, **deletes after 14 days of zero activity**. Upstash: **500,000 commands/mo** free (250 MB). | **BullMQ polling exhausts Upstash in ~1.5 days 24/7 (measured 227 cmds/min idle).** See Section 2.1. |
| **Vector DB** (`chroma`) | Chroma Cloud Starter *or* Atlas Vector Search | Chroma Cloud Starter: **$0 base + $5 one-time non-expiring credit** (not monthly), 5M records/collection, max 10 concurrent reads/writes | Render free disk is ephemeral—self-hosted Chroma on Render loses 100% of vectors on restart. |
| **Embeddings** | Local `all-MiniLM-L6-v2` (`q8`) *or* external API | Runs in-process via `@huggingface/transformers` | **512 MB RAM caveat below.** |
| **LLM (Chat, MCQs, Flashcards)** | Groq Free Tier | Per-model org limits (see Section 3) | Keep answers concise and rely on Redis answer caching. |
| **LLM (Document Summaries)** | NVIDIA NIM Free Serverless API (`https://integrate.api.nvidia.com/v1`) | ~40 RPM (dynamic, no fixed credit wallet; no card required) | **Dev/prototyping terms only** (see Section 3.1). Optional `SUMMARY_FALLBACK=groq`. |
| **Auth** | Firebase Authentication | Spark free tier covers email/password & Google sign-in | Add deployed client domain to Firebase Authorized Domains. |

---

## 2. Critical Free-Tier Caveats

### 2.1 BullMQ Polling vs. Upstash Free (500k commands/month)
Measured empirically against `redis:7.4-alpine` (`docs/RESOURCE_REPORT.md`):
- **Idle:** **227 commands/min** (`3.78 cmds/s`, `13,620/hr` across 2 BullMQ queues).
- **24/7 idle monthly total:** **9,806,400 commands/mo** — exhausts Upstash's 500k cap in **1.53 days**.
- **Even 4 h/day active:** **1,634,400 commands/mo** (327% of cap).
- **Recommended free option:** **Redis Cloud Free (30 MB fixed, $0 forever, no card, 100 ops/sec)** as a drop-in `REDIS_URL` (keep job retention bounded; note 14-day zero-activity deletion policy).

### 2.2 Local `all-MiniLM-L6-v2` Memory in 512 MB RAM
Measured empirically on a **9.80 MB, 100-page PDF (313 chunks)** inside `node:22-bookworm-slim` (`docs/RESOURCE_REPORT.md`):
- **Unbatched `embedTexts()`:** **1,747.95 MB peak RSS** → **OOMKilled (exit 137)** under `--memory=512m`.
- **Batched `EMBEDDING_BATCH_SIZE=8` (now default!) + `concurrency=1`:** **332.30 MB peak RSS** (`291.92 MB` combined API+Worker container test — **passes 512 MB with ~140 MB headroom**) and **31% faster** (`2.36s` vs `3.45s`).
- `pdfjs-dist` extraction alone is NOT the bottleneck (205 MB peak RSS even on a 2,800-page dense text PDF).
- Note: Hugging Face Inference Providers no longer grants automated monthly free inference credits on unfunded free accounts as of late 2026.

### 2.3 Ephemeral Disk for ChromaDB
Render Free web services use ephemeral filesystems—verified empirically that recreating Chroma without a persistent volume drops vectors from `count: 1` → `count: 0` (100% loss). With Docker named volume `chroma_data`, all 50 × 384-dim test vectors survived both restart and container recreate.
- **Free cloud alternatives behind `chroma.service.js`:**
  - **Chroma Cloud Starter** (`$0/mo` base + `$5` **one-time** non-expiring credit). On Render, set `CHROMA_API_KEY`, `CHROMA_TENANT`, `CHROMA_DATABASE`, and `CHROMA_COLLECTION` (`CHROMA_URL` automatically defaults to `https://api.trychroma.com` when `CHROMA_API_KEY` is set; override it only for regional hosts).
  - **MongoDB Atlas M0 Vector Search** (512 MB shared storage, max 3 vector/search indexes, $0 ongoing).

---

## 3. Groq Free-Tier Limits (Late 2026)

Groq enforces limits **per model, per organization** (all API keys under an account share the pool). Baseline free-tier limits for currently supported open-weight text models:

| Model ID | RPM | RPD | TPM | TPD |
|---|---:|---:|---:|---:|
| `openai/gpt-oss-20b` (default) | 10 | 100 | 8,000 | 200,000 |
| `openai/gpt-oss-120b` | 10 | 100 | 8,000 | 200,000 |
| `qwen/qwen3.8-27b` | 10 | 100 | 8,000 | 200,000 |

> Some older accounts may see legacy quotas (e.g., 30 RPM / 1,000 RPD). Always check **Groq Console → Limits** for your exact organization quota. Exceeding a threshold returns HTTP `429`, which CampusOS maps to `LLM_RATE_LIMITED`.

### 3.1 NVIDIA API Free Tier (Document Summaries Only)
CampusOS routes background **Document Summaries** to NVIDIA's OpenAI-compatible endpoint (`https://integrate.api.nvidia.com/v1`) with its own separate RPM limiter (`NVIDIA_RPM_LIMIT`, default `30`), leaving Groq free-tier quota reserved for Chat, MCQs, and Flashcards.

- **Default Model (verified against live `/v1/models` catalog):** `nvidia/nemotron-3.5-lightning-30b-a3b` (supports `response_format: { type: "json_schema" }`).
- **No credit card required:** Free NVIDIA Developer Program signup provides serverless API access without a card. Legacy fixed trial credit wallets (e.g., 1,000 credits) have been replaced by dynamic rate limits (~**40 RPM**, varying by model and traffic; no free-tier increases).
- **Terms of Use:** The free hosted `integrate.api.nvidia.com` endpoints are strictly for **development, testing, evaluation, and personal prototyping** — **not** commercial/public production apps. For production, move to paid partner endpoints or self-hosted NVIDIA NIM containers.
- **Env variables:** `SUMMARY_PROVIDER=nvidia`, `NVIDIA_API_KEY` (keep secret in `.env`), `NVIDIA_BASE_URL`, `NVIDIA_MODEL`, `NVIDIA_RPM_LIMIT=30`, `NVIDIA_CONCURRENCY=2`, `NVIDIA_TIMEOUT_MS=45000`, `SUMMARY_FALLBACK=none` (set `groq` to explicitly allow falling back to Groq).
- **Exhausted credits / access denied (`402`/`403`):** Reported clearly without silent fallback unless `SUMMARY_FALLBACK=groq`.

---

## 4. Production Environment Checklist

Before deploying anywhere (with approval):
1. Set `NODE_ENV=production` and `ALLOW_TEST_STUBS=false` (the server refuses to start otherwise).
2. Configure `CORS_ORIGINS` and `CLIENT_URL` to your exact HTTPS client origin (no wildcard `*`).
3. Provide real `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (or `FIREBASE_SERVICE_ACCOUNT_JSON`) via platform secret stores—never commit them.
4. Set `VITE_API_BASE_URL` and `VITE_FIREBASE_*` build variables in Vercel.
5. Set `EMBEDDED_WORKER=true` if not running a separate worker instance.
6. Verify `GET /api/v1/health` and `GET /api/v1/ready` return `200` after deployment.
7. Set `ADMIN_EMAILS` to comma-separated **verified** Firebase admin email addresses (leave blank in `.env.example`), or grant/revoke manually via `node server/scripts/set-admin.js <grant|revoke> <email>`.
8. Set `DEFAULT_DAILY_AI_LIMIT` (default `100`) to cap per-user daily AI requests on free-tier APIs.
