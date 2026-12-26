# CampusOS Resource & Deployment Readiness Report

**Track:** Hardening Track D (Resources & Deployment Readiness)  
**Branch:** `hardening/resources`  
**Environment:** Docker Desktop (WSL2, Linux cgroup v2, 16 vCPU, 11.50 GiB Docker RAM), `campusos-server:local` (`node:22-bookworm-slim`, image size **1.88 GB**), `mongo:8.0`, `redis:7.4-alpine` (`--appendonly yes --maxmemory-policy noeviction`), `chromadb/chroma:1.5.0` (`IS_PERSISTENT=TRUE`).  
**Isolation:** All benchmarks ran under isolated Compose project `campusos-bench` with no host port bindings; all containers, volumes, and networks were removed after testing (`Containers: 0, Volumes: 0, Networks: 0`).  
**Note:** No external cloud resources were provisioned or modified.

---

## Executive Summary

| Area | Current Production Behavior | Free-Tier Verdict | Key Action |
|---|---|---|---|
| **Memory (Render Free 512 MB)** | Unbatched `embedTexts()` spikes to **1,747.95 MB RSS** on a 9.8 MB PDF (313 chunks); **OOM-killed (`exit 137`, `OOMKilled=true`)** under `--memory=512m` | **FAIL (as-is)** | Batch `embedTexts()` in `embedding.service.js` (`batchSize=8` cuts peak RSS **5.26×** to **332.30 MB** and runs **31% faster**; `batchSize=1` cuts to **219.59 MB** inside a live 512 MB combined container) |
| **Redis / BullMQ (Upstash Free 500k/mo)** | Idle workers emit **227 cmds/min** (**13,620/hr**, **9.81M/mo** 24/7); exhausts Upstash 500k/mo in **1.53 days** | **FAIL (24/7)**; fragile with sleep | Use **Redis Cloud Free (30 MB, no card required, 100 ops/sec)** — measured RAM is only **2.18 MB** (`2.32 MB` peak) — or keep Upstash only with strict idle sleep (<1 hr/day active) |
| **ChromaDB Persistence (Render/Vercel)** | Named volume `chroma_data` survives both `restart` and full container recreate (50/50 vectors, bit-identical scores). Without a volume, **100% data loss** (`count: 0`). | **PASS (Docker)** / **FAIL (ephemeral disk)** | Back `chroma.service.js` with **Chroma Cloud Starter** (`$0` base, `$5` one-time credit) or **MongoDB Atlas M0 Vector Search** (512 MB shared, max 3 indexes) |
| **HF Model Cache (`hf_cache` volume)** | `@huggingface/transformers` v4.3.2 ignored `HF_HOME` / `TRANSFORMERS_CACHE` and wrote the **22.97 MB** `model_quantized.onnx` to `/app/node_modules/@huggingface/transformers/.cache` while `/home/node/.cache/huggingface` stayed empty (`4.0K`) | **Bug confirmed** | Fixed in `hardening/live-e2e` commit `50b4840` (`@verify-live-e2e`) by setting `transformersEnv.cacheDir` explicitly |

---

## 1. API & Worker Memory Benchmark (vs. Render Free 512 MB RAM)

### 1.1 Idle Memory Footprint

Measured ~10 s after startup inside `campusos-bench` (`NODE_ENV=production`, `ALLOW_TEST_STUBS=false`, `LOG_LEVEL=warn`). Both `docker stats --no-stream` (cgroup v2 anon/cache usage) and `/proc/1/status` (`VmRSS` / `VmHWM`, including mapped shared libraries) are reported:

| Container / Role | `docker stats` MemUsage | `/proc/1/status` `VmRSS` | `/proc/1/status` `VmHWM` |
|---|---:|---:|---:|
| `server` (`src/server.js`, `EMBEDDED_WORKER=false`) | 78.08 MiB | 128.45 MB | 159.21 MB |
| `worker` (`src/worker.js`) | 65.93 MiB | 115.96 MB | 132.49 MB |
| `combined` (`src/server.js`, `EMBEDDED_WORKER=true`) | 75.57 MiB | 125.40 MB | 155.24 MB |
| `mongo` (`mongo:8.0`) | 107.70 MiB | — | — |
| `redis` (`redis:7.4-alpine`) | 5.25 MiB | — | — |
| `chroma` (`chromadb/chroma:1.5.0`) | 16.37 MiB | — | — |

*`campusos-server:local` image size on disk: **1.88 GB**.*

### 1.2 PDF Extraction, Chunking & Local `Xenova/all-MiniLM-L6-v2` (`dtype: 'q8'`) Embedding

All runs executed inside `campusos-server:local` using the real `extractPdfPages()`, `chunkPages()`, and `embedTexts()` modules with `process.memoryUsage()` sampled every 150 ms. The quantized model file `onnx/model_quantized.onnx` is **22,972,370 bytes (21.91 MiB)** (`22.59 MB` total cache including tokenizer/config).

| Workload | PDF Size | Pages / Chunks | Extract + Chunk Time | Embed Time | Peak RSS | Peak HeapUsed | Peak ArrayBuffers |
|---|---:|---:|---:|---:|---:|---:|---:|
| `text-20p` (unbatched, prod code; includes cold model download) | 0.07 MB | 20 / 63 | 126.2 ms | 22,279.5 ms | **505.93 MB** | 46.62 MB | 27.93 MB |
| `dense-text-10mb-extract-only` (no embedding) | 11.09 MB | 2,800 / 11,200 | 4,155.5 ms | — (skipped) | **205.06 MB** | 63.08 MB | 25.75 MB |
| `realistic-10mb` (unbatched, prod code) | **9.80 MB** | 100 / 313 | 227.9 ms | 3,453.8 ms | **1,747.95 MB** | 39.54 MB | 88.93 MB |
| `realistic-10mb` (`batchSize = 32`) | **9.80 MB** | 100 / 313 | 220.4 ms | 2,992.6 ms | **584.24 MB** | 48.36 MB | 56.42 MB |
| `realistic-10mb` (`batchSize = 16`) | **9.80 MB** | 100 / 313 | 220.3 ms | 3,351.9 ms | **421.43 MB** | 49.64 MB | 52.20 MB |
| `realistic-10mb` (`batchSize = 8`) | **9.80 MB** | 100 / 313 | 219.4 ms | **2,358.9 ms** | **332.30 MB** | 49.47 MB | 38.97 MB |
| `realistic-10mb` (`batchSize = 1`) | **9.80 MB** | 100 / 313 | 212.5 ms | 2,524.7 ms | **256.24 MB** | 51.11 MB | 32.04 MB |

- **Exact kernel cgroup v2 peak** on `campusos-bench-worker-1` after the unbatched `realistic-10mb` run: **`1,866,199,040 bytes` (`1,779.75 MiB`)** — **3.48× Render Free's 512 MB cap**.
- **Root cause:** `server/src/services/embedding.service.js` passes the entire `cleanTexts` array into `model(cleanTexts, { pooling: 'mean', normalize: true })` in a single unbatched forward pass. Because V8 `heapUsed` stays under **52 MB**, nearly **100% of the spike is native ONNX Runtime C++ tensor/attention buffers** outside the V8 heap.
- By contrast, even an **11.09 MB pure-text PDF (2,800 pages, 8,893,093 chars, 11,200 chunks)** only reached **205.06 MB peak RSS** during `pdfjs-dist` extraction + chunking. `pdfjs-dist` is **not** the memory bottleneck.

### 1.3 Empirical Render Free 512 MB Container Test (`--memory=512m --memory-swap=512m`)

Tested inside a single container running live `node src/server.js` with `EMBEDDED_WORKER=true`, connected to `mongo`/`redis`/`chroma` (~79.66 MiB / 83,529,728 B baseline container usage):

| Test (`realistic-10mb`, 9.80 MB, 313 chunks) | Exit Code | Kernel OOM Status | Peak Process RSS | Embed Time | Headroom vs 512 MB |
|---|---:|---|---:|---:|---:|
| Unbatched (current prod code) | **137** | **`OOMKilled=true`** (`oom 8`, `oom_kill 1`, `max 368`) | > 512 MB | killed | **FAIL (OOM)** |
| `batchSize = 8` (alongside live API+Worker) | **0** | No new OOM (`oom 8`, `oom_kill 1`) | **291.92 MB** | 3,087.8 ms | **~140 MB headroom** *(108.4M B = 103.4 MiB post-run cgroup usage)* |
| `batchSize = 1` (alongside live API+Worker) | **0** | No new OOM (`oom 8`, `oom_kill 1`) | **219.59 MB** | 3,434.4 ms | **~212 MB headroom** |

*Note: During this test, `realistic-10mb` was run in a second Node process inside the same 512 MB cgroup as the live `EMBEDDED_WORKER=true` server, so the `batchSize=8` and `batchSize=1` runs actually paid ~40–80 MB of **extra** overhead compared to running in-process! Note also that `tar` piped via PowerShell 5.1 failed to copy `.cache` prior to Test A, so `oom512` downloaded the 22.59 MB model cleanly into `/home/node/.cache/huggingface` during Test B (so `batchSize=8` and `batchSize=1` ran with warm cache). All three tests enforced hard `--memory=512m --memory-swap=512m`.*

### 1.4 Verdict & Memory Note on Pure-Text Worst Case
- **Unbatched production code (`embedding.service.js`) is guaranteed to OOM on Render Free (512 MB)** even for modest PDFs (70 KB / 20 pages already hit 505.93 MB RSS).
- **Recommended fix (not applied in Track D):** Add a configurable batch loop in `embedTexts()` (e.g., `EMBEDDING_BATCH_SIZE=8`, yielding **291.92–332.30 MB** peak RSS and faster throughput than unbatched). Set `document.worker.js` concurrency to `1` on 512 MB hosts (currently `2`), because two concurrent `batchSize=8` jobs would double peak native tensor memory.
- **Not verified:** Full end-to-end embedding of the 11.09 MB / 2,800-page / 11,200-chunk pure-text PDF (`dense-text-10mb`) was not run to completion with `batchSize=8`; only extract+chunk (`205.06 MB`, `4.16 s`) was measured. At `~2.36 s` per 313 chunks, 11,200 chunks would take roughly ~85 s CPU-bound (acceptable for async worker, though RAM should remain bounded once batched — worth verifying after batching lands).

---

## 2. Redis & BullMQ Command Benchmark (vs. Upstash Free 500k/month)

Measured against isolated `redis:7.4-alpine` (`maxmemory-policy: noeviction`, `appendonly: yes`) with zero other clients connected, running the real `startWorkers()` (`document-ingestion` + `reminders` BullMQ workers).

### 2.1 Measured Command Rates

| Phase | Duration | Total Commands (excl. observer `INFO`) | Rate | Notes |
|---|---:|---:|---:|---|
| Baseline (no worker) | 3 s | **0** | 0 cmd/s | Observer `ping`/`config|resetstat`/`info` only |
| Cold worker startup | 5 s | **34** | 6.8 cmd/s | `client|setinfo` (6), `info` (4 excl. observer), `hello` (3), initial poll |
| **Pure idle steady-state** (2 queues) | **60 s** | **227** | **3.783 cmd/s** (**227/min**, **13,620/hr**) | Exact 2 queues × 12 polls/min (5s `bzpopmin` drain cycle) |
| Cold `pingRedis()` (`cache` client) | <1 s | **4** | — | `hello` (1), `client|setinfo` (2), `ping` (1); warm `pingRedis()` = 1 |
| **Active burst** (1 real `ingest-pdf` + 2 real `send-reminder`) | 14.09 s | **290** (`~53` idle share + **`~237` net job cmds**) | — | `docFinalStatus: "ready"`, `chunkCount: 1`, `notificationsCreated: 2` (`~79` net cmds/job) |

**Exact 60 s idle `INFO commandstats` breakdown** (total 229 incl. `config|resetstat: 1` and `info: 1` = **227 worker cmds**):
- `evalsha`: 28
- `hmget`: 24, `zrangebyscore`: 24, `zpopmin`: 24, `zrange`: 24, `rpoplpush`: 24, `del`: 24, `bzpopmin`: 24
- `ping`: 12
- `exists`: 4
- `set`: 3, `lrange`: 3, `smembers`: 3, `xtrim`: 3, `hget`: 3

> **Upstash billing check (verified late 2026):** Upstash bills `EVAL` / `EVALSHA` as **1 command + 1 command per internal `redis.call`/`redis.pcall` inside the Lua script**. Therefore Redis's `INFO commandstats` total (**227 cmds/min**) closely matches **actual Upstash billable command count** — Lua scripting does **not** reduce Upstash command billing.

**Measured Redis RAM** (after idle + 1 doc + 2 reminders): **`2.18 MB` used** (`2.32 MB` peak).

### 2.2 Extrapolation vs. Upstash Free Tier (500,000 cmds/month)

| Usage Profile (Render 15-min Sleep vs 24/7) | Idle Commands / Month | % of Upstash 500k Cap | Verdict |
|---|---:|---:|---|
| **24/7 always-on** (Docker / VPS / paid Render) | **9,806,400** | **1,961%** (exhausted in **1.53 days**) | **FAIL** |
| **4 hr/day active** | **1,634,400** | **327%** (exhausted in **9.2 days**) | **FAIL** |
| **2 hr/day active** | **817,200** | **163%** (exhausted in **18.4 days**) | **FAIL** |
| **1 hr/day active** | **408,600** | **81.7%** (only 91.4k left for API/cache/jobs/cold-starts) | **MARGINAL / RISKY** |
| **30 min/day active** | **204,300** | **40.9%** | Fits demo only |

### 2.3 Recommended Free Redis Alternative (No Interface Changes Required)

| Provider | Price | Credit Card? | Key Limits (verified late 2026) | BullMQ Fit |
|---|---|---|---|---|
| **Upstash Free** | $0 | No | **500,000 cmds/mo**, 250 MB, 10 GB/mo bandwidth | **Poor** for BullMQ (227 idle cmds/min burns cap in 1.53 days 24/7) |
| **Redis Cloud Free (Fixed)** | **$0 forever** | **No** | **30 MB RAM**, 30 concurrent conns, **100 ops/sec**, 5 GB/mo bandwidth; deleted after **14 days zero activity** | **BEST free fit** — zero per-command billing, `2.18 MB` measured footprint (<8% of 30 MB), drop-in `REDIS_URL` behind `redis.service.js`! |

*Caution for Redis Cloud Free:* Confirm eviction policy is `noeviction` (required by BullMQ) and keep the existing job retention policies (`removeOnComplete` / `removeOnFail` in `jobs/constants.js` — tighten `count` to e.g. `100`–`200` if scaling up) so Redis stays well under 30 MB. Also note that on Render Free, sleeping stops BullMQ polling — scheduled reminders only fire once the web service wakes up.

---

## 3. ChromaDB Persistence & Ephemeral Cloud Disk Verification

### 3.1 Local Docker Compose Persistence (`chroma_data` Named Volume)

Using `chromadb/chroma:1.5.0` with `IS_PERSISTENT=TRUE` mounted to named volume `campusos-bench_chroma_data:/data`, we inserted 50 normalized 384-dim vectors (25 `user-a`, 25 `user-b`) into `campusos_chunks`:

| Step | Collection ID | Vector Count | Top-3 IDs (`userId: "user-a"`) | Top-3 Cosine Distances |
|---|---|---:|---|---|
| Initial write | `596b2a22-2701-4d3f-9733-d466aeebcabb` | **50** | `["persist-a:p6:c5","persist-a:p22:c21","persist-a:p23:c22"]` | `[-1.1920929e-7, 0.9971862, 0.99723613]` |
| After `docker compose restart chroma` | `596b2a22-2701-4d3f-9733-d466aeebcabb` | **50** | `["persist-a:p6:c5","persist-a:p22:c21","persist-a:p23:c22"]` | `[-1.1920929e-7, 0.9971862, 0.99723613]` |
| After `stop` + `rm -f` + `up -d chroma` (same volume) | `596b2a22-2701-4d3f-9733-d466aeebcabb` | **50** | `["persist-a:p6:c5","persist-a:p22:c21","persist-a:p23:c22"]` | `[-1.1920929e-7, 0.9971862, 0.99723613]` |

- Volume disk footprint for 50 × 384-dim vectors + metadata: **516 KB** (`chroma.sqlite3`: 344,064 B + HNSW segment directory).
- Persistence and `userId` tenant filtering survived both restart and full container recreation with **bit-for-bit identical** scores and IDs.

### 3.2 Ephemeral Filesystem Simulation (Render Free / Vercel Redeploy)

Using `chromadb/chroma:1.5.0` with `IS_PERSISTENT=TRUE` and **no volume mount** (matching Render Free's ephemeral disk, which resets on every restart, redeploy, or 15-minute spin-down):

| Step | Collections | Vector Count |
|---|---:|---:|
| After write | `["ephem_test"]` | **1** |
| After container remove & recreate | `[]` | **0** (**100% data loss**) |

On Render Free or Vercel, self-hosted ChromaDB **cannot persist vectors**. MongoDB `Document` records would still report `status: "ready"`, silently breaking RAG retrieval until documents are re-ingested.

### 3.3 Free External Vector Alternatives (Behind `chroma.service.js` Interface)

All callers depend only on `addChunks`, `queryChunks`, `deleteDocumentChunks`, and `pingChroma` in `server/src/services/chroma.service.js`.

| Option | Published Free Limits (late 2026) | Code Change Required | Trade-offs |
|---|---|---|---|
| **Chroma Cloud Starter** | **$0/mo base + $5 one-time non-expiring credit** *(note: `docs/DEPLOYMENT.md` currently states "$5 free monthly credits" — verify dashboard; published pricing in late 2026 is one-time $5, then $2.50/GiB written, $0.33/GiB-mo storage, $0.0075/TiB queried, $0.09/GiB returned)* | Minimal (`CHROMA_URL`, `apiKey` / tenant / database headers in `chroma.service.js`) | Preserves exact Chroma SDK/API; usage-billed after $5 credit is consumed |
| **MongoDB Atlas M0 Vector Search** | **$0 forever**, **512 MB** shared storage (data + indexes), max **3 total search/vector indexes**, max 8,192 dims, 100 ops/sec, pauses after 30 days inactive | Adapter replacing `chroma.service.js` internals (store `embedding` array in Mongo + `$vectorSearch` aggregation) | Zero extra vendor/network hop; truly $0 ongoing; shares 512 MB M0 cap |

*(A 384-dim float32 vector takes ~1.5 KB raw; 10,000 chunks ≈ 15 MB vector payload + text/metadata/HNSW index overhead — comfortably within both Chroma Cloud's $5 credit and Atlas M0's 512 MB limit for personal/student workloads.)*

---

## 4. Prioritized Action Items (No Unapproved Architecture Changes Made)

1. **Batch `embedTexts()` in `server/src/services/embedding.service.js` (High Impact, Small Fix):** Process chunks in batches of `8` (configurable via env, default `8`). Empirically drops 9.8 MB PDF peak RSS from **1,747.95 MB → 332.30 MB (5.26× less RAM)** and improves speed **31%** (`3.45s → 2.36s`), enabling `EMBEDDED_WORKER=true` to survive **Render Free 512 MB** with ~140 MB headroom.
2. **Lower document worker concurrency to `1` on 512 MB hosts:** Avoids overlapping ONNX Runtime forward passes (`server/src/workers/document.worker.js`, currently defaults to `2`).
3. **Merge HF cacheDir fix (`50b4840` on `hardening/live-e2e`):** Ensures `@huggingface/transformers` v4 honors `TRANSFORMERS_CACHE || HF_HOME` so the `hf_cache` volume actually caches the 22.97 MB model.
4. **Use Redis Cloud Free (30 MB, no card) instead of Upstash Free for BullMQ:** Eliminates the 1.53-day command cap exhaustion with zero code changes (`REDIS_URL`).
5. **Use Chroma Cloud Starter or MongoDB Atlas M0 Vector Search for cloud deployments:** Update `docs/DEPLOYMENT.md` to clarify Chroma Cloud Starter's **$5 one-time** (not monthly) free credit and Redis Cloud's **14-day zero-activity deletion** policy.
6. **Optional image-size hygiene:** `campusos-server:local` is **1.88 GB** — acceptable on local Docker/Render, though worth auditing `node_modules` bloat (e.g., unused `onnxruntime-node` GPU/platform binaries) if cold pull times become slow.
