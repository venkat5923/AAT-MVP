FROM node:24-slim

WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json ./
COPY packages/config/package.json ./packages/config/
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/observability/package.json ./packages/observability/
COPY packages/database/package.json ./packages/database/
COPY packages/domain/package.json ./packages/domain/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/

RUN npm ci

# Copy backend source files
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/worker ./apps/worker

# Build shared packages, API, and Worker
RUN npm run build:packages && npm run build:api && npm run build:worker

# Ensure uploads directory exists
RUN mkdir -p /app/uploads

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

# Default command runs the API server; worker overrides CMD in render.yaml / Railway
CMD ["node", "apps/api/dist/src/index.js"]
