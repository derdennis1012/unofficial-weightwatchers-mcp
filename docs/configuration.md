# Configuration

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `WW_REGION` | `de` (or the region of the stored sign-in) | Domain suffix of the WW site. Allowed: `de`, `com`, `co.uk`, `fr`, `nl`, `be`, `ch`, `com.au`, `ca` (a fixed list of WW-owned domains, so credentials can never go to a look-alike domain). `de` is tested, the others are experimental. |
| `WW_EMAIL` | none | Account e-mail for unattended sign-in. Needs `WW_PASSWORD`. |
| `WW_PASSWORD` | none | Account password for unattended re-login on servers. Never written to disk. Takes precedence over the credential store. |
| `WW_ALLOW_RAW_WRITES` | unset | Set to `1` to let `ww_api_call` send POST, PUT and DELETE. Without it the tool only does GET. |
| `WW_API_KEY` | generated | API key of `ww serve` (at least 16 characters); overrides `$WW_HOME/api-key`. See [HTTP API](http-api.md). |
| `WW_HOME` | `~/.weightwatchers` | Config directory (`auth.json`, `api-key`). |

Order for the region: `--region` / constructor option, then `WW_REGION`, then the stored sign-in, then `de`.

## Files

`$WW_HOME/auth.json`, mode 600, directory mode 700, written atomically:

| Field | Meaning |
|---|---|
| `region` | Region of the sign-in (older files call this `tld`, still understood) |
| `email` | Account e-mail |
| `tokenId` | WW session; renews the JWT; lasts a few hours |
| `jwt`, `jwtExpiresAt` | Current access token and its expiry |
| `memberId` | Member ID from the token |
| `savedAt` | When the file was written |

There is **no password field**. A `password` field in a file from an older version is ignored, moved
to the credential store when possible, and dropped the next time the file is written.

Delete the file or run `ww logout` to sign out. `ww logout --keychain` also removes the stored password.

## Password handling

| Source | How it gets there | Used when |
|---|---|---|
| Environment | `WW_EMAIL` and `WW_PASSWORD` set by you | first choice for re-login; also signs in when no session is stored |
| Credential store | `ww login --save-password`, or the checkbox on the `ww_login` page | second choice for re-login |

`ww status` and `ww_status` show which source would be used (`env`, `keychain`, or `null`) without reading the password.

## Docker

```bash
docker build -t unofficial-weightwatchers-mcp .
docker run -i --rm -v ww-data:/data \
  -e WW_EMAIL -e WW_PASSWORD -e WW_REGION unofficial-weightwatchers-mcp
```

The image runs the stdio server as an unprivileged user and keeps its session in `/data`. Pass the
password through your orchestrator's secret mechanism, not in an image or a compose file in a repository.

## Client settings

MCP clients can pass these variables in the `env` block of the server entry, see [MCP clients](mcp-clients.md).
