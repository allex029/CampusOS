# Security Policy

## Supported Versions

Only the latest commit on the `main` branch receives security updates.

| Version | Supported |
|---|---|
| `main` (v1.0.x) | Yes |

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities in public GitHub Issues.

Instead, report them privately via GitHub **Security → Advisories → Report a vulnerability**, or contact the repository maintainers directly. Include:

- A clear description of the vulnerability and its potential impact
- Steps to reproduce or a proof-of-concept
- Affected endpoints, files, or configurations (if known)

We aim to acknowledge reports within **72 hours** and coordinate a fix before public disclosure.

## Security Hygiene

- Never commit `.env`, API keys (`GROQ_API_KEY`, `NVIDIA_API_KEY`, `CHROMA_API_KEY`, `WEAVIATE_API_KEY`), MongoDB connection strings, or Firebase service account JSON files.
- Keep `ALLOW_TEST_STUBS=false` in production (the server enforces this automatically when `NODE_ENV=production`).
- All vector database queries and deletions are strictly isolated by authenticated `userId`.
