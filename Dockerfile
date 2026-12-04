FROM node:20-bookworm-slim AS base

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
  ffmpeg \
  fontconfig \
  fonts-dejavu-core \
  fonts-noto-core \
  fonts-noto-extra \
  openssl \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./

RUN npm ci

COPY . .

RUN npx prisma generate --schema=prisma/schema.render.prisma

RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["sh", "-c", "node scripts/prepare-db.mjs && npm run start"]
