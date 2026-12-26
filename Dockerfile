FROM node:22-alpine
WORKDIR /app
COPY package.json agent.js server.js tms.js sandbox.js brands.js voice.js backup.js ./
COPY public ./public
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/rescue.db
EXPOSE 3000
CMD ["node", "--no-warnings", "server.js"]
