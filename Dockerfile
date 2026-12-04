# A single Node service; no framework, installation, or compilation is needed.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node Draft/concepts/index.html Draft/concepts/styles.css Draft/concepts/app.js Draft/concepts/terms.html Draft/concepts/privacy.html ./Draft/concepts/
COPY --chown=node:node Draft/concepts/assets/go-pro-logo.png ./Draft/concepts/assets/
# Run without root privileges. Railway injects PORT when the container starts.
USER node
CMD ["node", "server.js"]
