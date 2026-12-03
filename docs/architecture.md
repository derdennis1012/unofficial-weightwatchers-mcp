# Architecture

```
bin/ww.js                 CLI
src/index.js              stdio entry  -> src/mcp/stdio.js
src/lib.js                Node library entry: core + file storage + keychain defaults
src/lib.web.js            platform-neutral entry (no node:* imports); exports "./web" and the browser/worker/edge conditions
src/core/                 platform-neutral: no node: imports
  config.js               region validation, local date
  errors.js               WWError, WWAuthError, WWApiError
  storage.js              session storage interface, MemoryStorage
  auth.js                 Auth: sign-in, token renewal, credentials, session via storage
  net.js                  fetch wrapper (network errors, CORS hint)
  client.js               WeightWatchers: transport (call), host allowlist, 401 retry, login/resume
src/node/                 Node defaults
  file-storage.js         FileStorage ($WW_HOME/auth.json, mode 600)
  keychain.js             system credential store through platform tools (execFile, no shell)
  auth.js, client.js      Auth and WeightWatchers with those defaults (used by CLI and MCP server)
src/http/                 local HTTP API: server, routes, OpenAPI, MCP over HTTP, API key, rate limit
types/                    hand-written .d.ts (checked against the class by test/types.test.js)
src/api/<area>.js         client methods per area, installed onto WeightWatchers.prototype
src/tools/<area>.js       MCP tool definitions (zod), one file per area
src/mcp/server.js         tool listing, call wrapper, error mapping, result packing
src/login/                local sign-in page for ww_login
examples/                 library examples (basic, Express, Next.js), runnable offline against a mock
```

## Sign-in flow

1. `POST https://auth.weightwatchers.<region>/login-apis/v1/authenticate` with e-mail and password gives a `tokenId` (the WW session).
2. `GET https://auth.weightwatchers.<region>/openam/oauth2/authorize?response_type=id_token&client_id=webCMX...` with the cookie `wwAuth2=<tokenId>` answers with a redirect; the `id_token` (a JWT) is in the URL fragment of the `Location` header.
3. API calls send the JWT as a bearer token to `cmx.weightwatchers.<region>` or `api.ww.com`.

`Auth.token()` returns the stored JWT while it is valid (one minute of slack), otherwise renews it
from the `tokenId` (step 2). If the session itself is dead, it signs in again (steps 1 and 2) when it
can find a password: `WW_EMAIL`/`WW_PASSWORD` first, then the credential store. Concurrent calls
share one renewal. The password is passed to `Auth.login()` and not kept; `auth.json` never contains it.

## Transport

`WeightWatchers.call(path, { method, body, query })` builds the URL, refuses any host other than
`cmx.weightwatchers.<region>` and `api.ww.com` (and non-https, and URLs with credentials), adds the
bearer token and browser-like headers, and on a 401 renews the token once and repeats the call. Non-2xx
answers become `WwError`. Bodies are parsed as JSON when possible.

## Areas

Methods for each area live in `src/api/<area>.js` as `Object.assign(WeightWatchers.prototype, {...})`.
`client.js` imports none of them, and `api/index.js` imports them all, so the class is complete
wherever it is loaded through `lib.js` or `tools/`. Adding an area (recipes, own foods, meals, favorites, water, weight and activity were added this way) means a
new file there, a new file in `src/tools/`, and an entry in `TOOL_AREAS`. Nothing else changes.

## Composed operations and safety rules

Some tools are more than one request, and the tool description says so:

- Updates of recipes, foods and meals read the current version, merge the given fields into it and send the
  whole object (WW replaces the whole object on PUT; the merge is done by the tool).
- `ww_update_tracked` looks up the entry on the day before it patches it.
- `ww_copy_tracked` has no WW endpoint behind it: it reads a day and tracks the entries again (not atomic).
- `ww_log_activity` reads the week before and after, because WW answers `{}` even when nothing was stored.
- `ww_set_water` reads the previous value and returns it, because the POST replaces the day's water.

Activity dates in the future are refused before any request. Weight has no write method. Deleting is soft at WW.

## Tools

A tool is `defineTool({ name, kind, description, schema, handler, example })`. The `kind` sets the MCP
annotations; the schema is strict (unknown parameters are rejected) and is converted to JSON Schema for
`tools/list`. `callTool` validates, runs the handler, and returns text plus `structuredContent`, or an
`isError` result with a readable message. Nothing throws to the transport, and error messages never
contain credentials.

## Local sign-in page

`ww_login` and `ww login --browser` start a short-lived HTTP server on `127.0.0.1:<random port>`. It
serves a form only for the URL with the random key, checks Host and Origin, accepts at most 5 failed
attempts and 10 minutes, and calls `Auth.login()` with the typed values. It has no scripts and a strict
Content-Security-Policy. See [SECURITY.md](../SECURITY.md).

## Credential store

`src/core/keychain.js` calls `security` (macOS), `secret-tool` (Linux) or PowerShell (Windows) with
`execFile` and fixed argument lists. Passwords go over stdin, not argv. The tests replace the process
runner, so no real store is touched.

## Tests

`node --test test/*.test.js`: offline, mocked `fetch`, temporary `WW_HOME`, invented data. Response and
request shapes come from `test/fixtures/` (anonymised samples of the verified calls; `test/fixtures.test.js`
checks that they hold no e-mail, token or non-invented ID). `test/live/` is an opt-in scaffold for a real
session, outside CI; it only creates objects named `zz-mcp-test ...`, removes them again and never logs an activity.
