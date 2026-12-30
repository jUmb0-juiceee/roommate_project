FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && npm install -g pnpm@10.28.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile
COPY prisma/schema.prisma prisma/
RUN pnpm exec prisma generate
COPY . .
ENV API_INTERNAL=http://api:4000 NEXT_TELEMETRY_DISABLED=1
RUN pnpm build && mkdir -p media && chown -R node:node media apps/web/.next
USER node
CMD ["node","dist/apps/api/main.js"]
