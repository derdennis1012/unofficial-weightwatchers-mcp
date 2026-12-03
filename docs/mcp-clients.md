# MCP clients

The MCP server speaks stdio. Every client needs the same things: a command, its arguments, and
optionally environment variables. The server reads the session that `ww login` stored, so sign in
first ([Getting started](getting-started.md)), or give `WW_EMAIL` and `WW_PASSWORD` in `env`.

| Variant | command | args |
|---|---|---|
| npx (after the npm release) | `npx` | `["-y", "unofficial-weightwatchers-mcp"]` |
| Node and a checkout | `node` | `["/absolute/path/to/unofficial-weightwatchers-mcp/src/index.js"]` |

Use an absolute path for the checkout: clients usually start servers with a different working
directory than your shell. If `node` is not found (common with version managers such as nvm), use
the absolute path of the node binary (`which node`, or `where node` on Windows).

The variables in [Configuration](configuration.md) can go into the client's `env` block; none are
required. After changing a client configuration, restart the client. The server logs to stderr only;
stdout carries the protocol.

## Claude Desktop

One click: the `.mcpb` extension, see [claude-desktop.md](claude-desktop.md). Manual configuration:
edit the file (Settings, Developer, Edit Config), then quit and restart Claude Desktop completely.

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "weightwatchers": {
      "command": "npx",
      "args": ["-y", "unofficial-weightwatchers-mcp"],
      "env": { "WW_REGION": "de" }
    }
  }
}
```

On Windows, if a client cannot launch `npx` directly, use `"command": "cmd"` with
`"args": ["/c", "npx", "-y", "unofficial-weightwatchers-mcp"]`.

## Claude Code

```bash
claude mcp add weightwatchers -- npx -y unofficial-weightwatchers-mcp
```

With an environment variable, put `-e` before the server command (everything after `--` is the command):

```bash
claude mcp add weightwatchers -e WW_REGION=de -- npx -y unofficial-weightwatchers-mcp
```

From a checkout: `claude mcp add weightwatchers -- node /absolute/path/to/unofficial-weightwatchers-mcp/src/index.js`.

Check with `claude mcp list`. The default scope is `local` (this project, only you); `--scope user`
makes it available in all projects. Remove it with `claude mcp remove weightwatchers`.

## Cursor

Global: `~/.cursor/mcp.json`. Per project: `.cursor/mcp.json`.

```json
{
  "mcpServers": {
    "weightwatchers": { "command": "npx", "args": ["-y", "unofficial-weightwatchers-mcp"] }
  }
}
```

## VS Code

Create `.vscode/mcp.json` in the workspace. This file uses the key `servers`, not `mcpServers`, and needs `type`:

```json
{
  "servers": {
    "weightwatchers": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "unofficial-weightwatchers-mcp"]
    }
  }
}
```

## Any other client (generic stdio)

Run this command and speak MCP over its standard input and output:

```bash
npx -y unofficial-weightwatchers-mcp
```

The server name in the handshake is `unofficial-weightwatchers-mcp`. It supports the `tools`
capability only. To inspect it by hand:

```bash
npx @modelcontextprotocol/inspector npx -y unofficial-weightwatchers-mcp
```

## Signing in from the chat

The `ww_login` tool takes no password. It opens a local page where you type it in the browser, so the
password does not pass through the AI client. `ww_status` shows the state without revealing any secret.

## Tool permissions

Every tool carries MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`). Clients that
support per-tool approval can auto-approve read-only tools and ask before every write or destructive
tool, for example `ww_track`, `ww_untrack`, `ww_create_my_recipe`, `ww_set_water` and `ww_api_call`. See the [tool reference](tools.md) for the flag of each tool.
