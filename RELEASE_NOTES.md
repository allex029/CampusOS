# Release Notes

## v1.0.0 — Production Release (2027-01-02)

### Highlights
- **Dual Vector Database Architecture:** First-class support for **Weaviate Cloud** (native REST Search API `POST /v1/search/{collection}/near-vector` with deterministic UUIDs and strict `userId` isolation) alongside **ChromaDB** (local Docker & Chroma Cloud), selected automatically via `WEAVIATE_URL` or `VECTOR_DB_PROVIDER`.
- **Resilient AI Chat & PDF Ingestion:**
  - Citation-grounded RAG Q&A powered by local quantized `Xenova/all-MiniLM-L6-v2` embeddings and Groq (`openai/gpt-oss-20b`).
  - Graceful fallback to general AI when general fallback is enabled and the vector store is temporarily unavailable.
  - Extended BullMQ `lockDuration` (180s) and `stalledInterval` (60s) for reliable free-tier PDF ingestion.
- **UI & Design System:**
  - **Liquid Sculpture Hero** on the landing and login pages with theme-adaptive readability.
  - **Corbel UI** design system across all authenticated pages with `ocean`, `sage`, `pastel`, and `mono` palettes in light/dark mode.
- **Production Deployment & Monitoring:**
  - Live frontend on Vercel (`https://campus-os-mgnb.vercel.app/`) with SPA rewrite rules in `client/vercel.json`.
  - Live backend API on Render (`https://campusos11.onrender.com`) with embedded BullMQ workers (`EMBEDDED_WORKER=true`).
  - Public **UptimeRobot Status Page**: [https://stats.uptimerobot.com/SR67lXWA4F](https://stats.uptimerobot.com/SR67lXWA4F)

### Known Notes
- On Redis Cloud free tiers, set the eviction policy to `noeviction` to prevent BullMQ job eviction warnings.
