FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY ssrf-guard.mjs server.mjs ./
USER node
EXPOSE 8085
CMD ["node", "server.mjs"]
