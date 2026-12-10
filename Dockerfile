# ---- build the web app ----
FROM node:22-bookworm-slim AS build
WORKDIR /app
# The Electron binary is only needed for the desktop app, not in the container.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- serve it, with native pdflatex for fast compiles ----
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      texlive-latex-base texlive-latex-recommended texlive-latex-extra texlive-fonts-recommended lmodern \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server ./server
COPY --from=build /app/dist ./dist
ENV PORT=8080 DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "server/index.mjs"]
