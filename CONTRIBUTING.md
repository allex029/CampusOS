# Contributing to CampusOS

Thank you for your interest in contributing to **CampusOS**!

## Ways to Contribute

- Report bugs or suggest features via GitHub Issues
- Improve documentation, tests, or UI/UX
- Submit bug fixes or new features through Pull Requests

## Local Development Setup

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/shubhranshumohanty2005-art/CampusOS.git
   cd CampusOS
   ```
2. Copy the example environment file and configure local values (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
3. Start the stack with Docker Compose (or `run.bat` on Windows):
   ```bash
   docker compose up --build -d
   ```
   - Frontend: `http://localhost:3000`
   - API Health: `http://localhost:5000/api/v1/health`
   - API Readiness: `http://localhost:5000/api/v1/ready`

## Running Checks Before Opening a PR

```bash
# Server
cd server
npm run lint
npm run test:unit
npm run test:integration

# Client
cd ../client
npm run lint
npm test
npm run build
```

## Pull Request Guidelines

1. Create a focused branch (`feat/...`, `fix/...`, `docs/...`, `chore/...`).
2. Keep changes minimal, well-scoped, and strictly avoid committing secrets or `.env` files.
3. Add or update unit/integration tests when changing backend or frontend behavior.
4. Ensure all GitHub Actions CI checks pass before merging into `main`.

## Code of Conduct

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md).
