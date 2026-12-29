# ==============================================================================
# CampusOS API & Worker Dockerfile
# Build context MUST be the repository root (so root .dockerignore applies):
#   docker build -f server/Dockerfile -t campusos-server:local .
#
# Uses node:22-bookworm-slim (glibc) rather than Alpine (musl) for reliable
# native addon compatibility with onnxruntime-node (@huggingface/transformers)
# and pdfjs-dist.
# ==============================================================================

FROM node:22-bookworm-slim AS deps

WORKDIR /app

# Skip mongodb-memory-server binary download during production installs
ENV MONGOMS_DISABLE_POSTINSTALL=1

COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    PORT=5000 \
    HOME=/home/node \
    HF_HOME=/home/node/.cache/huggingface \
    TRANSFORMERS_CACHE=/home/node/.cache/huggingface

# Pre-create writable HuggingFace model cache directory for the non-root user
RUN mkdir -p /home/node/.cache/huggingface && \
    chown -R node:node /home/node/.cache /app

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node server/package.json ./package.json
COPY --chown=node:node server/scripts ./scripts
COPY --chown=node:node server/src ./src

USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:' + (process.env.PORT || 5000) + '/api/v1/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
