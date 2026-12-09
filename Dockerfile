# ---- build the static web app ----
FROM node:22-alpine AS build
WORKDIR /app
# The Electron binary is only needed for the desktop app, not in the container.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- serve it ----
FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
