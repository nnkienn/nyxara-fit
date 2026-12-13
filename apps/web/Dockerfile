# nnkienn: image web chạy thật, build Next một lần rồi chạy server.mjs không có mã nguồn dev
FROM docker.io/library/node:22-bookworm-slim AS build
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/
COPY packages/shared/package.json ./packages/shared/
RUN pnpm --filter @nyxara-fit/web... install --frozen-lockfile
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web
# Rewrite /api được ghi vào manifest lúc build nên URL nội bộ của API phải có ở đây.
# robots.txt và sitemap đọc URL công khai lúc build.
ARG FIT_API_URL=http://api:8000
ARG AUTH_PUBLIC_WEB_URL
ENV FIT_API_URL=$FIT_API_URL AUTH_PUBLIC_WEB_URL=$AUTH_PUBLIC_WEB_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @nyxara-fit/web build

FROM docker.io/library/node:22-bookworm-slim
WORKDIR /workspace
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
COPY --from=build --chown=node:node /workspace /workspace
WORKDIR /workspace/apps/web
USER node
EXPOSE 3000
CMD ["node", "server.mjs", "--hostname", "0.0.0.0"]
