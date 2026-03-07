# ── Stage 1: Install dependencies ──────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate

# Copy workspace root
COPY package.json pnpm-workspace.yaml turbo.json ./

# Copy only the packages needed by the API
COPY packages/database/package.json packages/database/
COPY apps/api/package.json apps/api/

# Install all dependencies
RUN pnpm install --frozen-lockfile || pnpm install

# ── Stage 2: Build ─────────────────────────────────────────
FROM deps AS builder
WORKDIR /app

# Copy source code
COPY packages/database/ packages/database/
COPY apps/api/ apps/api/

# Generate Prisma client
RUN cd packages/database && npx prisma generate

# Build API
RUN cd apps/api && pnpm exec tsc

# ── Stage 3: Production runtime ───────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@9.0.0 --activate

# Copy workspace config
COPY --from=builder /app/package.json /app/pnpm-workspace.yaml /app/turbo.json ./

# Copy built API
COPY --from=builder /app/apps/api/dist apps/api/dist
COPY --from=builder /app/apps/api/package.json apps/api/

# Copy database package (Prisma client)
COPY --from=builder /app/packages/database/ packages/database/

# Copy node_modules
COPY --from=builder /app/node_modules node_modules
COPY --from=builder /app/apps/api/node_modules apps/api/node_modules
COPY --from=builder /app/packages/database/node_modules packages/database/node_modules

# Copy Prisma schema for migrations
COPY packages/database/prisma packages/database/prisma

EXPOSE 4000

# Start the API
CMD ["node", "apps/api/dist/index.js"]
