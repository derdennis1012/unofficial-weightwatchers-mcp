# Contributing

Thanks for helping. This is a small project; issues and pull requests are welcome. By taking part
you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

> **Never** put tokens, passwords, `auth.json` content, HAR captures or real health data into
> issues, pull requests or test fixtures. See [SECURITY.md](SECURITY.md).

## Where to start

- Browse issues labelled **good first issue**. They are small and have a clear scope.
- The [ROADMAP](ROADMAP.md) lists candidate work. Open an issue before starting anything larger, so
  we can agree on the approach.
- Typos, unclear docs and missing troubleshooting entries are always welcome.
- For questions and ideas use GitHub Discussions; for bugs use the issue templates.

CI for a first-time contributor's pull request needs a maintainer's approval before it runs. That is
a GitHub setting, not a judgement about your change. Run `npm run check` locally first.

## Repository layout

```
bin/          ww CLI entry point
src/
  index.js    stdio entry point (bin), delegates to mcp/stdio.js
  lib.js      public package export (Node); lib.web.js without node: modules
  core/       platform-neutral: config, errors, storage, auth, client (no node: imports)
  node/       file storage, keychain, Node defaults
  http/       local HTTP API (ww serve)
  api/        client methods per area (diary, foods, account); new areas go here
  tools/      MCP tool definitions per area (zod schemas)
  mcp/        MCP server wrapper (tool listing and calls) and stdio entry
  login/      local sign-in page for ww_login
types/        hand-written TypeScript declarations (npm run typecheck)
examples/     library examples
test/         offline tests, opt-in live suite in test/live/
docs/         documentation (tools.md is generated)
site/         project website (ww-mcp.qadsoft.dev)
assets/       logos
scripts/      maintenance scripts (tool docs generator, .mcpb packer)
mcpb/         Claude Desktop extension manifest template
```

## Setup

Requires Node.js 20 or newer (`.nvmrc` pins the version used for development).

```bash
git clone https://github.com/derdennis1012/unofficial-weightwatchers-mcp.git
cd unofficial-weightwatchers-mcp
npm install
npm run check
```

| Command | What it does |
|---|---|
| `npm test` | Offline tests. No network, no account, no token. |
| `npm run lint` | ESLint. `npm run lint:fix` fixes what it can. |
| `npm run check` | Lint, tool docs check and tests, as CI does. |
| `npm run docs:tools` | Regenerates `docs/tools.md` from the tool definitions. |
| `npm run mcp` | Starts the MCP server over stdio. |
| `npm run mcpb:pack` | Builds the Claude Desktop extension into `dist/`. |

Code style: ES modules, two-space indentation, LF line endings (see `.editorconfig`), English in
code, comments and docs.

## Tests

The offline tests mock `fetch`, the credential store and the platform tools. They use a temporary
`WW_HOME` and invented data only (member `member-0001`, `member@example.test`, made-up foods), so they
never touch your real `~/.weightwatchers`. **Use invented values in new tests too.** Never copy real
responses into fixtures.

### Live tests

```bash
npm run test:live            # read-only sweep plus one write round trip on a throwaway entry
npm run test:live:cleanup    # removes leftover "mcp-test-" entries
```

The live suite runs against a **real WW account** using the sign-in in your config directory. It is
opt-in, never part of `npm test` or CI, and it is currently a scaffold that has not been run
against a live session yet. It creates one quick entry named `mcp-test-<timestamp>` on a day one year
ahead (override with `--date`) and removes it in a `finally` block. Do not make live tests part of a
pull request's required checks, and do not paste their output if it shows personal data.

## Adding a new tool or area

Tools live in `src/tools/<area>.js`; they call methods of the client in `src/api/<area>.js`.

1. **Client method.** Add it in `src/api/<area>.js` with `Object.assign(WeightWatchers.prototype, {...})`
   and import the file in `src/api/index.js`. A new area is a new file. Methods use `this.call(path, ...)`
   and return tidy data.
2. **Tool.** In `src/tools/<area>.js` use `defineTool`: `name` starts with `ww_`, `kind` is `read`,
   `write`, `update` or `destructive` (sets the MCP annotations; pick the most cautious fit), a
   `description` written for the model, a strict zod `schema` with `.describe(...)` on every parameter,
   and an `example` that validates. Register the file in `src/tools/index.js` and, for a new area, in
   `TOOL_AREAS`.
3. **Tests.** Add the tool to the `EXPECTED` map in `test/tools.test.js` and a client or tool test with
   the mocked fetch.
4. **Docs.** `npm run docs:tools`, then `npm run check`. Add a line to [CHANGELOG.md](CHANGELOG.md)
   under "Unreleased".

## Releasing

Releases are cut by pushing a tag `vX.Y.Z` that matches `package.json`. The publish job runs in the
GitHub environment `npm` and publishes through npm trusted publishing (OIDC, no token). One-time setup
by the maintainer:

1. **Environment.** Repository Settings, Environments, New environment `npm`. Enable **Required
   reviewers** (the maintainer) and, under deployment branches and tags, allow only `v*` tags.
2. **Trusted publisher.** On npmjs.com, package settings, Trusted Publisher: repository
   `derdennis1012/unofficial-weightwatchers-mcp`, workflow `release.yml`, and set the **Environment**
   field to `npm`, so only a run that passed the approval can publish.
3. **Tag protection.** Settings, Rules, Rulesets: new tag ruleset for the pattern `v*` that restricts
   creation, updates and deletion to maintainers.
4. **Repository variable** `NPM_PUBLISH=true` turns the publish job on.

Third-party actions are pinned to commit SHAs (the version is in the comment), npm in the publish job and
`mcp-publisher` are pinned to fixed versions (`mcp-publisher` additionally by sha256). Dependabot proposes
updates; check the new SHA belongs to the tag before merging.

## Documentation

- `docs/tools.md` is generated. Never edit it by hand.
- Every statement in the docs must match the code. If you change behaviour, change the docs in the
  same pull request.
- Plain, direct English. No marketing language.

## Commit style

- Short imperative subject line, around 70 characters: "Add ww_favorites tool".
- Explain the why in the body when it is not obvious.
- One logical change per commit and per pull request.

## Pull requests

Fill in the pull request template. Before opening one: `npm run check` passes, the docs are
regenerated, and you have not committed secrets, HAR files or real health data. If you cannot test
against a real account, say so in the description.

## Legal

This is an unofficial project. Do not contribute material taken from WW (code, bundles, data) beyond
what the project already does at runtime on the user's machine. Contributions are licensed under the
MIT license of this repository.
