FROM node:22-bookworm-slim AS web
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM golang:1.26-bookworm AS native
WORKDIR /src
COPY agent/go.mod agent/*.go ./
RUN set -eu; mkdir /out; \
    for os in windows linux darwin; do for arch in amd64 arm64; do \
      file="/out/$os-$arch"; if [ "$os" = windows ]; then file="$file.exe"; fi; \
      CGO_ENABLED=0 GOOS=$os GOARCH=$arch go build -trimpath -ldflags="-s -w" -o "$file" .; \
    done; done

FROM node:22-bookworm-slim
WORKDIR /srv/studio
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core python3 python3-venv && rm -rf /var/lib/apt/lists/*
COPY backend/ ./backend/
COPY media-worker/ ./media-worker/
COPY scripts/backup.mjs ./scripts/backup.mjs
COPY --from=web /build/dist ./frontend/dist
COPY --from=native /out ./agent/dist
RUN node --input-type=module -e "import fs from 'node:fs';import{createHash}from'node:crypto';const d='agent/dist/';const s={};for(const f of fs.readdirSync(d)){s[f.replace(/\\.exe$/,'')]=createHash('sha256').update(fs.readFileSync(d+f)).digest('hex')}fs.writeFileSync(d+'checksums.json',JSON.stringify(s))" && mkdir -p data && chown node:node data
USER node
EXPOSE 4317
ENTRYPOINT ["node","backend/main.mjs"]
CMD ["--host","0.0.0.0","--port","4317","--origin","http://127.0.0.1:4317"]

