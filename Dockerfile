FROM node:24-slim

WORKDIR /app

COPY package.json ./
COPY server.mjs db.mjs ./
COPY src ./src
COPY public ./public
COPY admin ./admin

RUN mkdir -p /app/data/uploads

ENV NODE_ENV=production
ENV JPF_DB_PATH=/app/data/jpf.sqlite
ENV JPF_UPLOAD_DIR=/app/data/uploads
ENV JPF_SECURE_COOKIE=1

EXPOSE 4173

CMD ["node", "server.mjs"]
