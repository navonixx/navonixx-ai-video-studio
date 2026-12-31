# Two programs from one source: "web" (the site and its API) and "worker" (makes one video, then stops).
FROM node:24-slim AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-slim AS web
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=8080 NEXT_TELEMETRY_DISABLED=1
COPY --from=web-build --chown=node:node /app/.next/standalone ./
COPY --from=web-build --chown=node:node /app/.next/static ./.next/static
COPY --from=web-build --chown=node:node /app/public ./public
USER node
EXPOSE 8080
CMD ["node", "server.js"]

FROM node:24-slim AS worker
# Chromium photographs websites and draws the film; it keeps its own sandbox, so it needs the helper package.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates chromium chromium-headless-shell chromium-sandbox ffmpeg fonts-liberation fonts-noto-core fonts-noto-color-emoji && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY assets ./assets
ENV NODE_ENV=production DATA_DIR=/tmp/studio FFMPEG_PATH=/usr/bin/ffmpeg FFPROBE_PATH=/usr/bin/ffprobe CHROME_PATH=/usr/bin/chromium HEADLESS_SHELL_PATH=/usr/bin/chromium-headless-shell
USER node
ENTRYPOINT ["node"]
CMD ["src/worker.ts"]
