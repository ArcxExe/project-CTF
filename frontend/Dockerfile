FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./

RUN --mount=type=cache,target=/root/.npm \
    npm ci

COPY . .
RUN npm run build

FROM nginx:1.27-alpine

RUN mkdir -p /etc/nginx/certs
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY 40-enable-tls.sh /docker-entrypoint.d/40-enable-tls.sh
RUN chmod +x /docker-entrypoint.d/40-enable-tls.sh
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80 443
