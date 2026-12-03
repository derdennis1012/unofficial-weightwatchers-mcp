# Roadmap

This is a list of candidate work, not a promise or a schedule. If you want to work on something,
open an issue first so we can agree on the approach. Items marked **good first issue** are small and
well-bounded.

## Before 1.0

- Publish to npm so `npx -y unofficial-weightwatchers-mcp` works, and list the server in the MCP
  Registry (`server.json` is prepared).
- Run the live test suite against a real session and fix what it finds (`npm run test:live`).
- Stabilise the library API of `WeightWatchers`: documented in [docs/library.md](docs/library.md) with types; the 1.0 promise comes after the live run.
- Verify other regions (`com`, `co.uk`, ...). `de` is the only tested one.

## Candidate features

Recipes (own and WW catalogue search), own foods, saved meals, favorite foods, water, activity and
weight (read) are built; see the [changelog](CHANGELOG.md). The rest needs an endpoint that has been
verified against a real account first (see the status column in [docs/api.md](docs/api.md)):

| Item | Notes |
|---|---|
| Write weight | `POST/PUT/DELETE /api/v1/cmx/members/~/weightEntries` is known but untested. Weight is read only until it has been tried on a throwaway weigh-in. |
| Steps | `POST /v1/health-tracking/steps` and `calculate-points/steps` (unverified). |
| Sleep | Reading is verified, `POST` and `DELETE /api/v1/cmx/members/~/sleep` are not. Needs a read tool first. |
| Barcode lookup | `GET /api/v3/cmx/operations/composed/scanned-foods/{barcode}` (unverified). |
| Points for a meal | `POST .../calculate-points/meal` (unverified). Meal points are known to be the sum of the item points. |
| Track a saved meal as one unit | Items are tracked one by one today; the `mealId` fields of the track body are untested. |
| Favorite recipes, meals and activities | Only favorite foods are built. The activity favorites endpoints are verified but have no tool. |
| Tracking WW catalogue recipes | Tracking a `WWRECIPE` through `ww_track` is not verified; own recipes (`MEMBERRECIPE`) are. |
| Recipe albums and recommendations | Editorial albums are verified (read); recommendations are unverified. |
| Profile and settings | Water goal and serving size live in the profile (`PUT`, unverified); out of scope for now. |
| Other login methods | Social logins have no password; a token hand-over like the Samsung Food project's would be needed. |
| Direct browser use | Not possible: the WW API sends no CORS headers and the sign-in needs a `Cookie` header and a manual redirect. Browser apps go through their own backend or `ww serve` (see [docs/library.md](docs/library.md#browser-and-bundlers)). A CORS proxy would have to relay passwords and tokens and is out of scope. |
| OAuth for the HTTP API | `ww serve` uses a static API key. Clients that only support OAuth (for example the ChatGPT connector UI) need a hosted design first. |
| Hosted connector | Deliberately later, if at all. A hosted service would hold other people's WW passwords and health data (special category data under GDPR Art. 9). Until there is a design with end-to-end protection and a clear legal basis, this project stays local-only. |

## Quality and tooling

- Run the Windows credential store path on a real machine and add a CI job for it. **good first issue**
- CLI shell completion (bash, zsh, fish). **good first issue**
- More offline tests around token renewal edge cases. **good first issue**
- Demo animation and screenshots for the README (stylised, not real data).
- Published JSON Schema or fixtures for tool outputs, so clients can rely on them.

## Done

See [CHANGELOG.md](CHANGELOG.md).
