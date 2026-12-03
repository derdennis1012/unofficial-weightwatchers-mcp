# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) once it reaches 1.0.

## [Unreleased]

### Security

- `WW_REGION` accepts only a fixed list of WW markets (`de`, `com`, `co.uk`, `fr`, `nl`, `be`, `ch`,
  `com.au`, `ca`); before, a pattern let look-alike domains such as `co.de` receive the credentials.
- `ww_api_call` allows POST, PUT and DELETE only with `WW_ALLOW_RAW_WRITES=1`; its description marks
  responses as data. The update tools are annotated `destructiveHint: true`.
- Sign-in and API requests fail on redirects instead of following them; the config directory is set to mode 700.
- Keychain: e-mail addresses with control characters, quotes or backslashes are refused.
- API methods validate dates (`YYYY-MM-DD`) and encode IDs themselves.
- Workflows: actions pinned by commit SHA, npm and `mcp-publisher` pinned (sha256), publish job in the
  `npm` environment; the Docker base image is pinned by digest.
- Docs: data-flow wording corrected (tool results go to the AI assistant's provider), keychain limit documented.

## [0.1.0] - unreleased

First public version, extracted from a private tool and rebuilt as a standalone project.

### Added

- MCP server (stdio) with 42 tools. Read-only tools carry `readOnlyHint`, deleting and overwriting tools
  `destructiveHint`.
  - Diary: `ww_day`, `ww_tracked`, `ww_track`, `ww_untrack`, `ww_frequent_and_recent`, plus
    `ww_update_tracked` (change amount or slot) and `ww_copy_tracked` (copy a day or meal; a composed
    read-then-track operation, not atomic). `ww_track` tracks own recipes (`MEMBERRECIPE`, no portion,
    `portionSize` = servings).
  - Food: `ww_search_food`, `ww_calculate_points`, `ww_search_recipes` (WW recipes).
  - Own recipes: `ww_list_my_recipes`, `ww_get_my_recipe`, `ww_create_my_recipe`, `ww_update_my_recipe`,
    `ww_delete_my_recipe`, `ww_calculate_recipe_points`. The create description guides an assistant from a
    recipe in text or in Samsung Food to a WW recipe with WW-computed points and on to `ww_track`.
  - Own foods: `ww_list_my_foods`, `ww_get_my_food`, `ww_create_my_food`, `ww_update_my_food`,
    `ww_delete_my_food`. Saved meals: `ww_list_my_meals`, `ww_create_my_meal`, `ww_update_my_meal`,
    `ww_delete_my_meal`. Favorite foods: `ww_list_favorite_foods`, `ww_add_favorite_food`,
    `ww_remove_favorite_food`.
  - Water: `ww_get_water`, `ww_set_water` (overwrites the day and returns the previous value),
    `ww_delete_water`.
  - Activity (api.ww.com): `ww_search_activity`, `ww_calculate_activity_points`, `ww_activity_week`,
    `ww_log_activity`, `ww_update_activity`, `ww_delete_activity`. Future dates are refused, because WW
    accepts them and stores nothing; `ww_log_activity` reads the week back and reports `stored`.
  - Weight, read only: `ww_weight_entries`, `ww_weight_status`.
  - Account: `ww_status`, `ww_login`; raw access: `ww_api_call`.
  - Deleting recipes, foods and meals is a soft delete at WW (`isActive: false`, still readable by ID).
- `ww` CLI: `login`, `logout`, `status`, `refresh`, `day`, `tracked`, `search`, `get`, `tools`, and read-only
  `recipes`, `foods`, `meals`, `favorites`, `water`, `weight`, `activity`.
- Library export `WeightWatchers` with area modules under `src/api/` (diary, foods, account, recipes, own foods,
  meals, favorites, water, weight, activity).
- Anonymised response samples in `test/fixtures/` with a test that checks they hold no real data.
- Region setting `WW_REGION` / `--region` (default `de`; `de` is tested, other regions are experimental).
- Sign-in without a plaintext password file: the password is stored only in the system credential
  store on request (macOS Keychain, Linux `secret-tool`, Windows Credential Manager, no native
  dependencies), or supplied as `WW_EMAIL` and `WW_PASSWORD` for servers. Automatic re-login uses the
  environment first, then the credential store.
- `ww_login` tool and `ww login --browser`: a local sign-in page on 127.0.0.1 with a random key, so the
  password does not pass through the chat.
- Claude Desktop extension (`.mcpb`), `server.json` for the MCP registry, Dockerfile, project website.
- Offline test suite with mocked network and invented data, opt-in live test scaffold (creates only
  `zz-mcp-test` objects and removes them again), generated tool reference (`docs/tools.md`).

### Changed

- Everything is in English; the earlier private version was German.
- Requests are only sent to `cmx.weightwatchers.<region>` and `api.ww.com`; other hosts are refused,
  so the bearer token cannot be sent elsewhere.
- Config files are written atomically with mode 600 in a mode 700 directory (`WW_HOME`, default
  `~/.weightwatchers`).

### Removed

- `--save-password` as a plaintext password in `auth.json`. An existing `password` field is no longer
  read from the file, is moved into the credential store when possible, and is dropped the next time
  the file is written; a notice is printed.
- The ingredient matcher (`ww_match_ingredient`). Use `ww_search_food` and let the assistant choose.
