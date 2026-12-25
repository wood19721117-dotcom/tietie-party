FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# 项目没有第三方依赖，不需要 npm install。
COPY package.json ./
COPY server.js ./
COPY src ./src
COPY public ./public

RUN mkdir -p /app/data
ENV PORT=8787
ENV HOST=0.0.0.0
EXPOSE 8787
VOLUME ["/app/data"]

CMD ["node", "server.js"]
