# heyhuman-local — imagine minimă Node 22 (aplicația nu are bază de date).
# Portul e publicat DOAR pe 127.0.0.1 de docker-compose.yml; în container ascultăm pe 0.0.0.0
# (altfel port-forward-ul Docker nu ar ajunge la proces).

FROM node:22-alpine

WORKDIR /app

# Mai întâi dependențele (layer caching mai bun).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src

# /data = HEYHUMAN_HOME: cheia de acces auto-generată persistă într-un volum.
RUN mkdir -p /data && chown node:node /data
VOLUME /data

ENV NODE_ENV=production \
    MCP_TRANSPORT=http \
    HOST=0.0.0.0 \
    PORT=3000 \
    HEYHUMAN_HOME=/data

EXPOSE 3000 3939

# 503 până când botul e pornit → container marcat unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

USER node

CMD ["node", "src/index.js"]
