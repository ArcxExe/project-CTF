FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir /data && chown node:node /data
COPY local-adapter.mjs ./
COPY server/ ./server/
COPY tgcloud/lib/chat.js tgcloud/lib/broadcast.js tgcloud/lib/markdown.js ./tgcloud/lib/
USER node
CMD ["node", "server/main.mjs"]
