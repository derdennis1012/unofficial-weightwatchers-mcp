# Runs the stdio MCP server in a container: docker build -t unofficial-weightwatchers-mcp .
# For servers: pass WW_EMAIL and WW_PASSWORD (and WW_REGION) as environment variables and mount a
# volume on /data so the session survives restarts. See docs/configuration.md.
# Digest of node:24-slim (multi-arch index); Dependabot (docker) proposes updates.
FROM node:24-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f

ENV NODE_ENV=production \
    WW_HOME=/data

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY src ./src
COPY bin ./bin

RUN install -d -m 700 -o node -g node /data
USER node
VOLUME ["/data"]

# stdio transport: start with `docker run -i --rm ...`
ENTRYPOINT ["node", "src/index.js"]
