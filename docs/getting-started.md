# Getting started

This page takes you from nothing to a connected AI client and your first commands.
For the MCP client setup see [MCP clients](mcp-clients.md).

> **Unofficial.** This project is not affiliated with WW International or WeightWatchers. It uses a
> private, undocumented API and may violate the WeightWatchers Terms of Service. Read the
> [FAQ](faq.md) before using it on an account you care about.

## Requirements

- Node.js 20 or newer
- A WeightWatchers account that signs in with e-mail and password
- Region `de` (weightwatchers.de) is the tested one; see [Region](#region)

## Sign in

```bash
npx --package unofficial-weightwatchers-mcp ww login --email you@example.com
```

From a checkout: `node bin/ww.js login --email you@example.com`.

The password is asked without echo and sent only to `auth.weightwatchers.<region>`. It is **not
stored** unless you ask for it (below). The command stores the session, a token and not the password, in
`~/.weightwatchers/auth.json` (mode 600).

Other ways to sign in:

| How | When |
|---|---|
| `ww login --browser` | No terminal prompt wanted: a local page on 127.0.0.1 opens in your browser |
| `ww login --password-stdin` | Scripts: `printf '%s' "$PW" \| ww login --email ... --password-stdin` |
| The `ww_login` tool | From an AI client; opens the same local page, the password never passes through the chat |
| `WW_PASSWORD` in the environment | Used by `ww login` instead of the prompt, and for unattended renewal |

### Staying signed in

The WW session lasts a few hours. When it expires, the client signs in again by itself if it can
find your password, in this order:

1. `WW_EMAIL` and `WW_PASSWORD` in the environment (for servers; the e-mail may also come from the stored sign-in)
2. the system credential store, if you signed in with `--save-password` or ticked the box on the login page

| OS | Store | Needs |
|---|---|---|
| macOS | Keychain | the `security` tool (built in) |
| Linux | libsecret | `secret-tool` (package `libsecret-tools`) and a running keyring |
| Windows | Credential Manager | Windows PowerShell 5.1 (least tested) |

If neither exists, the next call after expiry fails with a clear message and you sign in again.

## Region

`WW_REGION` or `--region` sets the domain suffix of your WW site: `de` (default), `com`, `co.uk`, ...
Only `de` is tested. Other regions are experimental: they use the same endpoints, but nobody has
confirmed they behave the same. The region you sign in with is stored and reused.

## First commands

```bash
ww status                 # who is signed in, when the token expires
ww day                    # points used and left today
ww tracked                # what you tracked today
ww search "basmati rice"  # food search
```

## Connect an AI client

Use the configuration from [MCP clients](mcp-clients.md), restart the client and ask: "How many
points do I have left today?" Claude Desktop users can install the [extension](claude-desktop.md).

## Writing data

`ww_track` and `ww_untrack` add and remove real diary entries, and the recipe, food, meal, water and
activity tools change real account data. Let your client ask before running them. To try them safely, track a quick entry with 0 points on a day you do not care about and remove
it again.

## Next

- [Tool reference](tools.md)
- [Configuration](configuration.md)
- [Troubleshooting](troubleshooting.md)
