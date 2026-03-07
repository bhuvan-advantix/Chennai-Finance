# ── Stage 1: Install dependencies ──────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@9.0.0 --activate

# Copy workspace root
COPY package.json pnpm-workspace.yaml turbo.json ./

# Copy packages needed by web
COPY packages/database/package.json packages/database/
COPY apps/web/package.json apps/web/

# Install dependencies
RUN pnpm install --frozen-lockfile || pnpm install

# ── Stage 2: Build ─────────────────────────────────────────
FROM deps AS builder
WORKDIR /app

# Accept build-time API URL
ARG VITE_API_URL=http://localhost:4000/api/v1

# Set it as env var for Vite build
ENV VITE_API_URL=$VITE_API_URL

# Copy source code
COPY packages/database/ packages/database/
COPY apps/web/ apps/web/

# Generate Prisma client (web imports types from database package)
RUN cd packages/database && npx prisma generate

# Build web app
RUN cd apps/web && npx vite build

# ── Stage 3: Serve with Nginx ─────────────────────────────
FROM nginx:alpine AS runner

# Copy built files
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

# Copy nginx config
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
