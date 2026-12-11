# StudyPlanner API. Serveris neturi npm priklausomybių: Node.js 22 pats vykdo
# TypeScript (type stripping) ir turi įtaisytus node:sqlite, node:crypto, fetch.
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY src ./src

# Duomenų bazė saugoma tome /data (ne konteinerio sluoksnyje).
RUN mkdir -p /data && chown node:node /data
USER node

EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.ts"]
