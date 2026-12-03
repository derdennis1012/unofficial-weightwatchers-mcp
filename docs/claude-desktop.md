# Claude Desktop extension (.mcpb)

Every release includes `unofficial-weightwatchers-mcp.mcpb`, an MCP Bundle that Claude Desktop installs
with one click. Download:
`https://github.com/derdennis1012/unofficial-weightwatchers-mcp/releases/latest/download/unofficial-weightwatchers-mcp.mcpb`
(a file with the version in its name, `unofficial-weightwatchers-mcp-<version>.mcpb`, is attached as well).
The first release is not published yet.

## Install

1. Open the downloaded `.mcpb` file, or drag it into Claude Desktop (Settings, Extensions).
2. Review the details, optionally set the region (default `de`, the tested one), and click Install.
   Claude Desktop runs the server with its built-in Node.js.
3. Ask Claude to sign in (below).

## Sign in

1. Ask Claude: "Log in to WeightWatchers". Claude calls the `ww_login` tool.
2. A page on `127.0.0.1` opens in your default browser. Type your WW e-mail and password there. Tick
   the box only if you want the password in the system credential store, so the session renews itself.
3. Claude checks with `ww_status`. The session is stored in `~/.weightwatchers/auth.json` (mode 600).

The password goes from your browser to WeightWatchers; it never passes through the chat. The page
runs only until the sign-in is done and only on your computer. Do not type your password into the chat.

## Build it yourself

```bash
npm ci
npm run mcpb:pack      # writes dist/unofficial-weightwatchers-mcp-<version>.mcpb
```

`scripts/mcpb-pack.js` stages `src/` with production dependencies only, fills `manifest.json` from
`mcpb/manifest.template.json` (version from `package.json`, tool list from the tool registry), then
validates and packs it with the pinned `@anthropic-ai/mcpb` CLI. The release workflow does the same and
attaches the result to the GitHub release.

## Directory listing

This project is not submitted to any extension directory: it is unofficial and uses a private WW
API. The `.mcpb` download works without a listing.
