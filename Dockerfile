# Runs the stdio MCP server (default) or the local HTTP API in a container:
#   docker build -t unofficial-weightwatchers-mcp .
#   docker run -i --rm ... unofficial-weightwatchers-mcp                 # stdio MCP server
#   docker run -d -p 127.0.0.1:8787:8787 -e WW_API_KEY=... ... \
#     --entrypoint node unofficial-weightwatchers-mcp src/http/main.js --host 0.0.0.0 --read-only
# For servers: pass WW_EMAIL and WW_PASSWORD (and WW_REGION) as environment variables and mount a
# volume on /data so the session survives restarts. See docs/configuration.md and docs/http-api.md.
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

# HTTP mode only: the API listens on 8787 inside the container. Publish it on loopback
# (-p 127.0.0.1:8787:8787) unless TLS and a firewall sit in front.
EXPOSE 8787

# stdio transport: start with `docker run -i --rm ...`
ENTRYPOINT ["node", "src/index.js"]
