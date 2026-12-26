FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY api/requirements.txt api/
RUN python3 -m venv /venv && /venv/bin/pip install --no-cache-dir -r api/requirements.txt
COPY web/package.json web/package-lock.json web/
RUN npm ci --prefix web --no-audit --no-fund
COPY . .
RUN npm run build --prefix web && npm prune --omit=dev --prefix web
ENV NODE_ENV=production PYTHON=/venv/bin/python PORT=10000
EXPOSE 10000
CMD ["node", "scripts/serve.mjs"]
