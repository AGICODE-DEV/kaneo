# Build stage
# Run the TypeScript toolchain natively, including during cross-builds.
FROM --platform=$BUILDPLATFORM node:24.22.1-alpine@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53 AS builder

RUN corepack enable && \
  corepack prepare pnpm@12.15.0 --activate

WORKDIR /app

# Copy only package files first for better caching
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml vite.config.ts ./
COPY patches ./patches
COPY packages/typescript-config/package.json ./packages/typescript-config/
COPY packages/email/package.json ./packages/email/
COPY packages/libs/package.json ./packages/libs/
COPY packages/permissions/package.json ./packages/permissions/
COPY packages/importers/package.json ./packages/importers/
COPY packages/mcp/package.json ./packages/mcp/
COPY apps/api/package.json ./apps/api/

# Install dependencies
# Keep the same CPU selection through compilation so pnpm does not reinstall.
# The production workspace uses the original configuration from the context.
ARG BUILDARCH
RUN --mount=type=cache,id=kaneo-pnpm12-node24-musl-${BUILDARCH},target=/pnpm/store,sharing=locked \
  --mount=type=cache,id=kaneo-pnpm12-registry-metadata,target=/root/.cache/pnpm,sharing=locked \
  printf '\nsupportedArchitectures:\n  cpu: [current, x64, arm64]\n' >> pnpm-workspace.yaml && \
  pnpm install --prefer-offline --frozen-lockfile --store-dir=/pnpm/store

# Copy source files
COPY packages/typescript-config ./packages/typescript-config
COPY packages/email ./packages/email
COPY packages/libs ./packages/libs
COPY packages/permissions ./packages/permissions
COPY packages/importers ./packages/importers
COPY packages/mcp ./packages/mcp
COPY i18n ./i18n
COPY apps/api ./apps/api

# Build email package first
WORKDIR /app/packages/email
RUN --network=none pnpm run build

# Build permissions package
WORKDIR /app/packages/permissions
RUN --network=none pnpm run build

# Build importers package
WORKDIR /app/packages/importers
RUN --network=none pnpm run build

WORKDIR /app/apps/api
RUN --network=none pnpm run build

ARG TARGETARCH
RUN --mount=type=bind,source=deploy/stage-esbuild.mjs,target=/app/apps/api/stage-esbuild.mjs \
  node stage-esbuild.mjs

# Install native transitive dependencies under the target Node ABI and musl.
FROM node:24.22.1-alpine@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53 AS prod-deps

WORKDIR /app

# Keep the production inputs identical to Dockerfile.kaneo for layer reuse.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --from=builder /app/patches ./patches
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/packages/typescript-config/package.json ./packages/typescript-config/
COPY --from=builder /app/packages/libs/package.json ./packages/libs/
COPY --from=builder /app/packages/email/package.json ./packages/email/
COPY --from=builder /app/packages/permissions/package.json ./packages/permissions/
COPY --from=builder /app/packages/importers/package.json ./packages/importers/
COPY --from=builder /app/packages/mcp/package.json ./packages/mcp/

# Avoid optional database adapters and UI frameworks. Disable lifecycle downloads
# and supply the one required platform package from the frozen build above.
ARG TARGETARCH
RUN --mount=type=cache,id=kaneo-pnpm12-node24-musl-${TARGETARCH},target=/pnpm/store,sharing=locked \
  --mount=type=cache,id=kaneo-pnpm12-registry-metadata,target=/root/.cache/pnpm,sharing=locked \
  corepack enable && \
  corepack prepare pnpm@12.15.0 --activate && \
  NODE_ENV=production pnpm install --prod --prefer-offline --frozen-lockfile --no-optional --ignore-scripts --store-dir=/pnpm/store
COPY --from=builder /native/ ./node_modules/

# Production stage
FROM node:24.22.1-alpine@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53 AS runtime

# Set up user in a single layer
RUN addgroup -g 1001 appuser && \
  adduser -u 1001 -G appuser -D appuser && \
  mkdir -p /app/apps/api/data && \
  chown -R appuser:appuser /app

WORKDIR /app
ENV NODE_ENV=production

# Production node_modules for the target platform
COPY --from=prod-deps --chown=appuser:appuser /app ./

# Built application and workspace packages
COPY --from=builder --chown=appuser:appuser /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=appuser:appuser /app/apps/api/drizzle ./apps/api/drizzle
COPY --from=builder --chown=appuser:appuser /app/packages/email/dist ./packages/email/dist
COPY --from=builder --chown=appuser:appuser /app/packages/permissions/dist ./packages/permissions/dist
COPY --from=builder --chown=appuser:appuser /app/packages/importers/dist ./packages/importers/dist
COPY --from=builder --chown=appuser:appuser /app/packages/mcp/dist ./packages/mcp/dist

# Exercise the same package resolution as the running API on each platform.
RUN --mount=type=bind,source=deploy/check-api-runtime.mjs,target=/app/apps/api/check-runtime.mjs \
  node /app/apps/api/check-runtime.mjs

# Switch to non-root user
USER appuser
WORKDIR /app/apps/api
EXPOSE 1337

# Local Compose waits for this probe while the API applies migrations.
HEALTHCHECK --interval=30s --timeout=5s --start-period=3m --retries=3 \
  CMD wget -Y off --no-verbose --tries=1 --spider http://127.0.0.1:1337/api/health || exit 1

CMD ["node", "--enable-source-maps", "dist/index.js"]
