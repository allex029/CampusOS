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
| **Cache & Queue** (`redis`) | Upstash Redis Free *or* Redis Cloud Free | Upstash: **500,000 commands/mo** free (250 MB). Redis Cloud: **30 MB RAM**, 100 ops/sec | **Important BullMQ warning below.** |
| **Vector DB** (`chroma`) | Chroma Cloud Starter *or* Atlas Vector Search | Chroma Cloud Starter: **$0 base + $5 free monthly credits**, 5M records/collection, max 10 concurrent reads/writes | Render free disk is ephemeral—self-hosted Chroma on Render will lose vectors on restart. |
| **Embeddings** | Local `all-MiniLM-L6-v2` (`q8`) *or* external API | Runs in-process via `@huggingface/transformers` | **512 MB RAM caveat below.** |
| **LLM** | Groq Free Tier | Per-model org limits (see Section 3) | Keep answers concise and rely on Redis answer caching. |
| **Auth** | Firebase Authentication | Spark free tier covers email/password & Google sign-in | Add deployed client domain to Firebase Authorized Domains. |

---

## 2. Critical Free-Tier Caveats

### 2.1 BullMQ Polling vs. Upstash Free (500k commands/month)
BullMQ continuously polls Redis (`XREADGROUP`, `EVALSHA`, `ZRANGEBYSCORE`, etc.) even when queues are idle. An always-on worker can exhaust **Upstash's 500,000 free monthly commands in just a few days**.
- **Alternatives:**
  1. Use **Redis Cloud Free (30 MB)** for low-volume personal demos (no per-command billing, but watch the 30 MB cap and 100 ops/sec limit—prune completed/failed jobs aggressively!).
  2. Disable continuous idle polling or upgrade to a fixed-price Redis plan if running 24/7.
  3. On Render Free, when the service sleeps after 15 minutes of inactivity, BullMQ stops polling until woken—which reduces commands during idle hours, at the cost of delayed reminders firing only after wake-up.

### 2.2 Local `all-MiniLM-L6-v2` Memory in 512 MB RAM
Loading Node.js, Express, Mongoose, `pdfjs-dist`, BullMQ workers, and the quantized `Xenova/all-MiniLM-L6-v2` ONNX model together inside **512 MB RAM** (Render Free) risks **OOM crashes** during PDF ingestion spikes.
- **Options:**
  - Keep `EMBEDDED_WORKER=true` with low concurrency and small PDFs only, or monitor RSS closely.
  - **Free/low-cost alternative:** Offload embeddings to an external API—note that **Hugging Face Inference Providers no longer grants automated monthly free inference credits** on unfunded free accounts as of late 2026 (HF PRO is $9/mo with $2 credits, or pay-as-you-go). Alternatively, self-host on a VPS/Oracle Always Free VM with more RAM, or use a free-tier embedding provider that fits your budget.

### 2.3 Ephemeral Disk for ChromaDB
Render Free web services use ephemeral filesystems—any local ChromaDB storage is wiped on restart or redeploy.
- **Alternatives:**
  - **Chroma Cloud Starter** (`$0/mo` with `$5` monthly free credits).
  - **MongoDB Atlas Vector Search** (avoids running a separate vector service by storing embeddings alongside your Atlas M0 data, subject to the 512 MB M0 storage ceiling).

---

## 3. Groq Free-Tier Limits (Late 2026)

Groq enforces limits **per model, per organization** (all API keys under an account share the pool). Baseline free-tier limits for currently supported open-weight text models:

| Model ID | RPM | RPD | TPM | TPD |
|---|---:|---:|---:|---:|
| `openai/gpt-oss-20b` (default) | 10 | 100 | 8,000 | 200,000 |
| `openai/gpt-oss-120b` | 10 | 100 | 8,000 | 200,000 |
| `qwen/qwen3.8-27b` | 10 | 100 | 8,000 | 200,000 |

> Some older accounts may see legacy quotas (e.g., 30 RPM / 1,000 RPD). Always check **Groq Console → Limits** for your exact organization quota. Exceeding a threshold returns HTTP `429`, which CampusOS maps to `LLM_RATE_LIMITED`.

---

## 4. Production Environment Checklist

Before deploying anywhere (with approval):
1. Set `NODE_ENV=production` and `ALLOW_TEST_STUBS=false` (the server refuses to start otherwise).
2. Configure `CORS_ORIGINS` and `CLIENT_URL` to your exact HTTPS client origin (no wildcard `*`).
3. Provide real `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (or `FIREBASE_SERVICE_ACCOUNT_JSON`) via platform secret stores—never commit them.
4. Set `VITE_API_BASE_URL` and `VITE_FIREBASE_*` build variables in Vercel.
5. Set `EMBEDDED_WORKER=true` if not running a separate worker instance.
6. Verify `GET /api/v1/health` and `GET /api/v1/ready` return `200` after deployment.
