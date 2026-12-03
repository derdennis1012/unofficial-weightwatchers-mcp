# WeightWatchers private API

What is known about the API behind the WeightWatchers (WW) apps, as used by this
project. Nothing here is official. WW can change or remove any of it without notice.

All identifiers and values in the examples below are invented.

## Status legend

| Status | Meaning |
|---|---|
| **verified** | Called against the live API (DE market) and the response matched what is documented here. Write calls were made only on test objects that were deleted afterwards. |
| **verified (read)** | The read side was verified, the write side was not executed. |
| **unverified** | Observed from official WW clients (method, path, request shape), but not called by this project. |

## Where the endpoints come from

The browser tracker on `cmx.weightwatchers.<tld>` is gone: every page route there
answers with `302` to the account portal (`www.weightwatchers.com/<cc>/<lang>/account`),
only `/auth` and `/api/...` are still served. The account portal itself is a separate
Next.js app for subscriptions and contains none of the tracking calls.

The endpoints below were observed from official WW clients and verified against the live API
(status column). Request field names follow what the API accepted; response shapes were taken
from live calls.

## Hosts

| Host | Used for |
|---|---|
| `https://cmx.weightwatchers.<tld>` | Food, recipes, meals, tracking, points, water, weight entries, sleep, search. `<tld>` is the market domain (`de`, `com`, `co.uk`, `fr`, …). |
| `https://api.ww.com` | Health tracking service (activities, exercises, steps), weight statistics, account and subscription services. Same host for all markets. |
| `https://auth.weightwatchers.<tld>` | Sign-in (see [Auth](#auth)). |

Paths on the cmx host start with `/api/v<n>/`. `~` in a path stands for the signed-in
member and is resolved server-side from the token; official clients also use the explicit
member UUID (`{uuid}`) in a few places.

## Auth

Two steps, both on `auth.weightwatchers.<tld>`:

1. `POST /login-apis/v1/authenticate`

   ```json
   { "username": "member@example.com", "password": "…", "rememberMe": true, "usernameEncoded": false, "retry": false }
   ```

   Response: `{ "data": { "tokenId": "AQIC5w…" } }`. The `tokenId` is the session
   (cookie `wwAuth2`). It lasts hours, not days.

2. `GET /openam/oauth2/authorize?response_type=id_token&client_id=webCMX&scope=openid%20session&redirect_uri=https://cmx.weightwatchers.<tld>/auth&nonce=<random>`
   with `Cookie: wwAuth2=<tokenId>`, without following redirects.

   Response: `302`, the `Location` fragment carries `id_token=<JWT>`. Repeatable as long
   as the session lives. The JWT `sub` claim is the member UUID.

Every API call then sends:

```
Authorization: Bearer <JWT>
Accept: application/json
Content-Type: application/json        (with a body)
```

The same JWT is accepted on `api.ww.com`. In a browser the cmx `/auth` page stores
the JWT as cookie `wwSession`; API calls do not need it.

A `401` means the JWT expired: fetch a new one from the `tokenId`. If step 2 no longer
returns `302`, the session is gone and step 1 has to be repeated.

### Common query parameters and headers

| Name | Where | Meaning |
|---|---|---|
| `program` | query | Points program used for computed values, e.g. `maxpointsSimple` (the current program; the member's plan is in `my-day-summary.pointsDetails.plan`). |
| `fullDetails=true` | query | Full object instead of the summary on food and recipe GETs. |
| `x-meal-date`, `x-meal-time` | headers | Context official clients send with list and detail GETs (`YYYY-MM-DD`, `morning`…). Optional. |

### Enums

| Name | Values |
|---|---|
| `sourceType` | `WWFOOD`, `WWVENDORFOOD`, `WWRECIPE`, `WWMEAL`, `MEMBERFOOD`, `MEMBERRECIPE`, `MEMBERMEAL` (quick adds use `isQuickAdd: true` instead, see below) |
| `timeOfDay` | `morning`, `midday`, `evening`, `anytime` |
| weight `units` | `kgs`, `lbs`, `stones` |

### Objects and versions

Foods, recipes and meals are versioned. Every object has a stable `_id` and a
`versionId` that changes on every update. References from recipes, meals, favorites
and tracked entries carry both. A GET by `_id` returns the latest version.

Deleting a member food, recipe or meal is a soft delete: the object disappears from
all lists, but a GET by `_id` still returns it with `"isActive": false`.

---

## Member recipes

Base: `https://cmx.weightwatchers.<tld>`

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v3/cmx/members/~/custom-foods/recipes` | All active member recipes, full objects | verified |
| GET | `/api/v3/cmx/operations/composed/members/~/lists/memberrecipes?program=&limit=&offset=` | Paginated list | verified |
| GET | `/api/v3/cmx/members/~/custom-foods/recipes/{recipeId}` | Latest version | verified |
| GET | `/api/v3/cmx/members/~/custom-foods/recipes/{recipeId}/{versionId}` | Specific version (returned the latest version in tests) | verified |
| POST | `/api/v3/cmx/members/~/custom-foods/recipes` | Create | verified |
| PUT | `/api/v3/cmx/members/~/custom-foods/recipes/{recipeId}` | Update (full replacement) | verified |
| DELETE | `/api/v3/cmx/members/~/custom-foods/recipes/{recipeId}` | Delete (soft) | verified |
| POST | `/api/v3/cmx/operations/business/~/calculate-points/recipe?program=` | Points preview, nothing stored | verified |

`PATCH` on a recipe returns `404 unknown api endpoint`.

### Create / update body (recipe)

```json
{
  "name": "Oat pancakes",
  "description": "",
  "note": "",
  "servingSize": 4,
  "isBlended": false,
  "preparationTime": 10,
  "cookTime": 15,
  "totalTime": 25,
  "difficultyLevel": "NA",
  "instructions": [
    { "sequenceId": 1, "instruction": "Mix everything." }
  ],
  "ingredients": [
    {
      "itemSequence": 0,
      "itemId": "5a1b2c3d4e5f60718293a4b5",
      "itemVersionId": "6b2c3d4e5f60718293a4b5c6",
      "itemType": "WWFOOD",
      "portionId": "5c3d4e5f60718293a4b5c6d7",
      "quantity": 200,
      "note": ""
    }
  ]
}
```

| Field | Type | Notes |
|---|---|---|
| `name` | string | required |
| `servingSize` | integer | required, number of servings the recipe makes |
| `isBlended` | boolean | required. Blended recipes (smoothies) lose the ZeroPoint status of fruit and vegetables. |
| `ingredients[]` | array | required. `itemId`/`itemVersionId` = `_id`/`versionId` of the food, `itemType` = its `sourceType` (`WWFOOD`, `WWVENDORFOOD`, `MEMBERFOOD`, …), `portionId` = one of the food's `portions[]._id`, `quantity` in units of that portion. |
| `instructions[]` | array | optional, `{ sequenceId, instruction }` |
| `description`, `note` | string | optional |
| `preparationTime`, `cookTime`, `totalTime` | integer | minutes, optional |
| `difficultyLevel` | string | optional, `NA` by default |
| `isAuthor` | boolean | sent by official clients, optional |
| `aiImportedRecipeInfo` | object | only set by the WW AI import, optional |

The minimum accepted body is `name`, `servingSize`, `isBlended`, `ingredients`.
The server answers `400 "recipe should have servingSize, isBlended and ingredients properties"`
if one of the three is missing (seen on the calculate endpoint).

To find ingredients: food search (`/api/v3/search/foods`, see [Search](#search)) or a
food GET; take the food's `_id`, `versionId` and the `_id` of the portion you want.

### Response (create, update, GET)

The full recipe. Abridged:

```json
{
  "_id": "6c0f1e2d3c4b5a6978877665",
  "versionId": "6c0f1e2d3c4b5a6978877666",
  "foodEntityId": "6c0f1e2d3c4b5a697887766a",
  "sourceType": "MEMBERRECIPE",
  "sourceId": 0,
  "market": "DE",
  "memberId": "00000000-0000-4000-8000-00000000c0de",
  "isActive": true,
  "name": "Oat pancakes",
  "servingSize": 4,
  "isBlended": false,
  "points": 3,
  "pointsPrecise": 2.5,
  "pointsInfo": {
    "subItems": {
      "servingSize": 4,
      "subItemsForTotalServings": [ { "maxPoints": 6.4168 }, { "maxPoints": 4.4992 } ]
    },
    "maxPoints": 2.5,
    "maxPointsHigh": 2.5,
    "maxPointsLow": 2.5,
    "proteinGrams": 3.5,
    "fiberGrams": 0.01
  },
  "instructions": [ { "sequenceId": 1, "instruction": "Mix everything." } ],
  "ingredients": [
    {
      "itemId": "5a1b2c3d4e5f60718293a4b5",
      "itemVersionId": "6b2c3d4e5f60718293a4b5c6",
      "itemType": "WWFOOD",
      "portionId": "5c3d4e5f60718293a4b5c6d7",
      "quantity": 200,
      "points": 2,
      "pointsPrecise": 2.2496,
      "isZPF": false,
      "portionName": "ml",
      "itemDetail": { "_id": "5a1b2c3d4e5f60718293a4b5", "name": "Milk, skimmed", "portions": [ … ] }
    }
  ],
  "_servingDesc": "1 Portion(en)",
  "isFavorite": false,
  "favoriteEntryId": null,
  "isAuthor": true,
  "createdDate": "2026-01-05T10:00:00.000Z",
  "versionCreatedDate": "2026-01-05T10:00:00.000Z"
}
```

Each ingredient comes back with the complete food (`itemDetail`), which makes a single
recipe 10–20 KB. The list endpoint returns the same objects. There are also legacy
per-program fields (`smartPoints`, `freestyleCountPrecise`, `maxPoints1CountPrecise`, …)
that can be ignored.

### How WW computes recipe points

Observed on four recipes (two test recipes, two existing ones), all consistent:

1. Each ingredient gets its own points for the chosen portion and quantity
   (`ingredients[].pointsPrecise`, rounded to `ingredients[].points`).
   ZeroPoint ingredients count as `0` unless the recipe is blended.
2. The recipe total is the sum of the **rounded** ingredient points.
3. `pointsPrecise` per serving = total / `servingSize`, unrounded
   (e.g. 8 / 12 = 0.6667, 10 / 4 = 2.5).
4. When a serving is tracked, the day shows `points = round(pointsPrecise × servings)`
   (2.5 → 3).

Example: ingredients with 6.4168 and 2.2496 points, 2 servings → 6 + 2 = 8 → 4 per
serving. Computing the points from the summed nutrition of one serving instead
(`calculate-points/food`) gives 4.333, so step 2 is not the same as treating the
recipe as one food.

`calculate-points/recipe` gives the same numbers without storing anything:

Request:

```json
{
  "servingSize": 2,
  "isBlended": false,
  "ingredients": [
    { "itemId": "5a1b2c3d4e5f60718293a4b5", "itemVersionId": "6b2c3d4e5f60718293a4b5c6", "itemType": "WWFOOD", "portionId": "5c3d4e5f60718293a4b5c6d7", "quantity": 40 }
  ]
}
```

Response:

```json
{
  "points": 4,
  "pointsPrecise": 4,
  "maxPointsLow": 4,
  "maxPointsHigh": 4,
  "vegetableServings": 0,
  "glpServingsInfo": { "glpServings": 0, "proteinGrams": 3.53, "fiberGrams": 0.02 },
  "ingredients": [
    { "itemId": "5a1b2c3d4e5f60718293a4b5", "itemVersionId": "6b2c3d4e5f60718293a4b5c6", "itemType": "WWFOOD", "portionId": "5c3d4e5f60718293a4b5c6d7", "quantity": 40, "points": 6, "pointsPrecise": 6.4168, "isZPF": false }
  ]
}
```

### Tracking a member recipe

Recipes have no portions: track with `sourceType: "MEMBERRECIPE"`, no `portionId`, and
`portionSize` = number of servings. See [Tracking](#tracking).

```json
[ { "_id": "6c0f1e2d3c4b5a6978877665", "versionId": "6c0f1e2d3c4b5a6978877666", "sourceType": "MEMBERRECIPE", "portionSize": 1, "timeOfDay": "evening" } ]
```

Status: verified.

---

## Member foods (custom foods)

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v3/cmx/members/~/custom-foods/foods` | All active member foods | verified |
| GET | `/api/v3/cmx/operations/composed/members/~/lists/memberfoods?program=&offset=` | Paginated list (`limit` 750 by default) | verified |
| GET | `/api/v3/cmx/members/~/custom-foods/foods/{foodId}` | Latest version | verified |
| POST | `/api/v3/cmx/members/~/custom-foods/foods` | Create | verified |
| PUT | `/api/v3/cmx/members/~/custom-foods/foods/{foodId}` | Update (full replacement) | verified |
| DELETE | `/api/v3/cmx/operations/members/~/foods/{foodId}` | Delete (soft). Note the different path. | verified |
| POST | `/api/v3/cmx/operations/business/~/calculate-points/food?program=` | Points from nutrition, nothing stored | verified |

### Create / update body (food)

```json
{
  "name": "Protein bar",
  "portions": [
    {
      "name": "Bar",
      "size": 1,
      "default": true,
      "isActive": true,
      "nutrition": {
        "calories": 250,
        "fat": 8,
        "saturatedFat": 3,
        "carbs": 30,
        "sugar": 12,
        "addedSugar": 5,
        "fiber": 4,
        "protein": 10,
        "salt": 0.5
      }
    }
  ]
}
```

| Field | Notes |
|---|---|
| `name` | required |
| `portions[]` | Official clients always send exactly one portion: `name` = serving unit as typed by the member (free text: `Bar`, `Scheibe`, `g`…), `size` = number of those units the nutrition refers to, `default: true`, `isActive: true`. |
| `portions[].nutrition` | Per `size` units. Fields: `calories`, `fat`, `saturatedFat`, `transFat`, `cholesterol`, `carbs`, `sugar`, `addedSugar`, `sugarAlcohol`, `fiber`, `protein`, `sodium` (mg), `salt` (g), `alcohol`, `percentAlcohol`, `servingText`. Unknown fields can be left out. |
| `barcode` | optional, when created from a scan |
| `_id`, `versionId` | clients send them on update; the path id is what counts |
| `isScanned` | optional, crowd-sourced food from a scan |

The server assigns `portions[]._id`, `portionTypeId` (1221 for free-text units),
`weightType: "gm"`, and computes `points`/`pointsPrecise` per portion.

### Response

```json
{
  "_id": "6c1a2b3c4d5e6f7081928374",
  "versionId": "6c1a2b3c4d5e6f7081928375",
  "sourceType": "MEMBERFOOD",
  "isActive": true,
  "name": "Protein bar",
  "points": 8,
  "pointsPrecise": 7.9345,
  "portions": [
    {
      "_id": "6c1a2b3c4d5e6f7081928376",
      "name": "Bar",
      "size": 1,
      "weight": null,
      "weightType": "gm",
      "portionTypeId": 1221,
      "sourceId": 1,
      "default": true,
      "isActive": true,
      "points": 8,
      "pointsPrecise": 7.9345,
      "nutrition": { "calories": 250, "fat": 8, "saturatedFat": 3, "carbs": 30, "carbsWithoutFiber": 30, "sugar": 12, "addedSugar": 5, "fiber": 4, "protein": 10, "salt": 0.5, "isEstimatedSugar": false }
    }
  ],
  "pointsInfo": { "maxPoints": 7.9345, "amount": { "quantity": 1, "unit": "serving" } }
}
```

An update creates a new `versionId` and new portion `_id`s. Tracked entries and
favorites keep pointing to the version they were created with.

### calculate-points/food

Request: `{ "name": "…", "nutrition": { …same fields… } }`
(clients also send `size` and `portionName`).
Response: `{ "points": 8, "pointsPrecise": 7.9345, "maxPointsHigh": 7.9345, "maxPointsLow": 7.9345 }`.
The value equals the points of a member food created with the same nutrition.

---

## Member meals (saved meals)

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v3/cmx/members/~/custom-foods/meals` | All active meals | verified |
| GET | `/api/v3/cmx/operations/composed/members/~/lists/membermeals?program=&offset=` | Paginated list | verified |
| GET | `/api/v3/cmx/members/~/custom-foods/meals/{mealId}[/{versionId}]` | One meal | verified |
| POST | `/api/v3/cmx/members/~/custom-foods/meals` | Create | verified |
| PUT | `/api/v3/cmx/members/~/custom-foods/meals/{mealId}` | Update | verified |
| DELETE | `/api/v3/cmx/members/~/custom-foods/meals/{mealId}` | Delete | verified |
| POST | `/api/v3/cmx/operations/business/~/calculate-points/meal?program=` | Points for a set of items | unverified |

Body:

```json
{
  "name": "Breakfast standard",
  "description": "",
  "note": "",
  "items": [
    { "itemSequence": 0, "itemId": "5a1b2c3d4e5f60718293a4b5", "itemVersionId": "6b2c3d4e5f60718293a4b5c6", "itemType": "WWFOOD", "portionId": "5c3d4e5f60718293a4b5c6d7", "quantity": 200 }
  ]
}
```

Response: the meal with `_id`, `versionId`, `sourceType: "MEMBERMEAL"`, `points`,
`pointsPrecise`, `items[]` (with `itemDetail`). Meal points are the sum of the item
points (no division).

---

## Favorites (food)

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v3/cmx/operations/composed/members/~/lists/favorite?program=&offset=&limit=[&sourceType=]` | Favorites, paginated | verified |
| POST | `/api/v3/cmx/members/~/favorite-foods` | Add | verified |
| DELETE | `/api/v3/cmx/members/~/favorite-foods/{_id}/{sourceType}/{favoriteEntryId}` | Remove | verified |

Add body:

```json
{ "_id": "6c1a2b3c4d5e6f7081928374", "versionId": "6c1a2b3c4d5e6f7081928375", "portionId": "6c1a2b3c4d5e6f7081928376", "sourceType": "MEMBERFOOD", "quantity": 1 }
```

Add response:

```json
{
  "success": {
    "id": "0b7d9c6e-1111-4c2a-9e5f-2d3c4b5a6978",
    "entryId": "0b7d9c6e-1111-4c2a-9e5f-2d3c4b5a6978",
    "foodId": "6c1a2b3c4d5e6f7081928374",
    "foodVersion": "6c1a2b3c4d5e6f7081928375",
    "foodVersionId": "6c1a2b3c4d5e6f7081928375",
    "portionId": "6c1a2b3c4d5e6f7081928376",
    "quantity": 1,
    "foodType": "memberFood"
  }
}
```

The list returns `{ "hits": [ … ], "totalHits": 1, "limit": 5, "offset": 0 }`; each hit
is the food with `isFavorite: true` and `favoriteEntryId`. Every food, recipe and meal
object also carries `isFavorite`/`favoriteEntryId`. Remove returns `{}`.

---

## Tracking

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v3/cmx/members/~/trackedFoods/{date}` | Flat list of the day's entries | verified |
| GET | `/api/v3/cmx/members/~/trackedFoods/{date}/{entryId}?fullDetails=true` | One entry | verified |
| POST | `/api/v3/cmx/members/~/trackedFoods/{date}` | Track items (older version, response `"Created"`) | verified |
| POST | `/api/v4/cmx/members/~/trackedFoods/{date}` | Track items (current app) | verified |
| PATCH | `/api/v3/cmx/members/~/trackedFoods/{date}` | Edit entries (portion, slot) | verified |
| DELETE (with body) | `/api/v3/cmx/members/~/trackedFoods/{date}` | Remove entries | verified |
| GET | `/api/v3/cmx/operations/composed/members/~/my-day/{date}` | Day incl. entries by slot | verified (read) |
| GET | `/api/v4/cmx/operations/composed/members/~/my-day-summary/{date}?noNegativeWeeklies=false&useHTS=true` | Points budget, nutrients, targets | verified (read) |
| GET | `/api/v3/cmx/operations/composed/members/~/my-day-log/{date}/{timeOfDay}` | One slot with full item details, plus frequent foods | verified (read) |
| GET | `/api/v3/cmx/operations/composed/members/~/frequent-and-recent` | Frequent and recent items | verified (read) |
| GET | `/api/v3/cmx/operations/composed/members/~/lists/recent?program=&limit=&offset=&numOfDays=` | Recently tracked | unverified |

### Track body (array of items)

```json
[
  { "_id": "5a1b2c3d4e5f60718293a4b5", "versionId": "6b2c3d4e5f60718293a4b5c6", "sourceType": "WWFOOD", "portionId": "5c3d4e5f60718293a4b5c6d7", "portionSize": 150, "timeOfDay": "midday" },
  { "_id": "6c0f1e2d3c4b5a6978877665", "versionId": "6c0f1e2d3c4b5a6978877666", "sourceType": "MEMBERRECIPE", "portionSize": 1, "timeOfDay": "evening" }
]
```

| Field | Notes |
|---|---|
| `_id`, `versionId`, `sourceType` | the item |
| `portionId` | foods only; one of the food's `portions[]._id` |
| `portionSize` | amount in units of the portion; for recipes the number of servings |
| `timeOfDay` | slot |
| `mealId`, `mealVersionId`, `mealType` | set when the item is part of a saved meal |

Quick add (points only):
`{ "name": "Snack", "points": 3, "timeOfDay": "anytime", "isQuickAdd": true }`
(`sourceType: "QUICKADD"` is rejected live with `TRACKING_VALIDATION_ERROR_INVALID_SOURCE_TYPE`).
In `my-day` and the tracked list a quick add has `foodId` and `versionId` null and
`sourceType` `MEMBERFOODQUICK`; it cannot be patched, only removed (`isQuickAdd: true`) and added again.

v4 response: `{ "streak": null, "credit": null, "errors": {} }`.
v3 response: `"Created"`.

### Edit (PATCH)

Same objects as tracking plus `entryId`. Changing `portionSize` and `timeOfDay` was
verified; the response body is empty.

```json
[ { "entryId": "9f8e7d6c-1234-11f1-b7b2-0d3de0242eac", "_id": "6c1a2b3c4d5e6f7081928374", "versionId": "6c1a2b3c4d5e6f7081928375", "sourceType": "MEMBERFOOD", "portionId": "6c1a2b3c4d5e6f7081928376", "portionSize": 3, "timeOfDay": "evening" } ]
```

### Remove

`DELETE` with a JSON body: `[ { "entryId": "9f8e7d6c-…", "isQuickAdd": false } ]` → `"OK"`.

### Entry shape (`GET trackedFoods/{date}`)

```json
[
  {
    "entryId": "9f8e7d6c-1234-11f1-b7b2-0d3de0242eac",
    "uuid": "00000000-0000-4000-8000-00000000c0de",
    "memberId": "00000000-0000-4000-8000-00000000c0de",
    "trackedDate": "2026-01-05",
    "timeOfDay": "evening",
    "eventAt": "2026-01-05T18:30:00.000Z",
    "sourceType": "MEMBERRECIPE",
    "_id": "6c0f1e2d3c4b5a6978877665",
    "versionId": "6c0f1e2d3c4b5a6978877666",
    "portionSize": 1
  }
]
```

Points per entry are not in this list; `my-day` and `my-day-log` resolve them
(`points`, `pointsPrecise`, `name`, `portionName`, `defaultPortion`, `nutritionData`).

### Copying a meal or a day

There is no copy endpoint. Clients copy by reading the entries of the source day
(`trackedFoods/{date}` or `my-day`) and posting them to the target day with
`POST /api/v4/cmx/members/~/trackedFoods/{date}`. Status: inferred, the separate
steps are verified.

---

## Search

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v3/search/foods?query=&page=&hitsPerPage=` | Foods, vendor foods and WW recipes in one index | verified |
| GET | `/api/v3/search/foods?query=&facetFilters=["sourceType:WWRECIPE"]` | WW recipes only (URL-encode the filter) | verified |
| GET | `/api/v6/search/segmented?query=&searchIndex=activities&hitsPerPage=&program=` | Activities (see below) | verified |
| GET | `/api/v3/cmx/operations/composed/scanned-foods/{barcode}` | Barcode lookup | unverified |
| GET | `/api/v3/public/foods/{foodId}[?fullDetails=true]` | WW food | verified (read) |
| GET | `/api/v3/public/recipes/{recipeId}[/{versionId}]` | WW recipe | verified (read) |
| GET | `/api/v3/public/meals/{mealId}[/{versionId}]` | WW meal | unverified |

`/api/v3/search/foods` is Algolia-style: `{ hits, nbHits, page, nbPages, hitsPerPage, query, … }`.
Each hit has `_id`, `versionId`, `sourceType`, `type` (`Super-generic`, `Generic`,
`Brand`, `Recipe`…), `_displayName`, `portions[]` (foods), `points`/`pointsPrecise`.
`sourceTypes=` and `cmxIndex=` are ignored.

### Recipe albums and collections

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v4/public/all-albums/{date}?program=&offset=&hitsPerPage=` | Editorial recipe albums | verified (read) |
| GET | `/api/v4/public/collection/{collectionId}` | One album: title and search filter | verified (read) |
| GET | `/api/v3/cmx/members/~/personalized-recipe-recommendations` | Recommendations | unverified |

An album:

```json
{
  "_id": "61c96ae3d9b9ad04d0951f36",
  "title": "Christmas baking",
  "description": "Cookies",
  "filter": "[\"contentTags.food_recipe collections.tags:Christmas cookies\"]",
  "filterHits": 31,
  "image": "https://v.cdn.ww.com/media/…",
  "recipes": [ { "_id": "…", "name": "…", "points": 3 } ]
}
```

`filter` is a facet filter for `/api/v3/search/foods` that returns all recipes of the album.

---

## Water

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v1/cmx/members/~/water/{date}` | Water of a day, `{}` when nothing is logged | verified |
| POST | `/api/v1/cmx/members/~/water/{date}` | Set the day's water | verified |
| DELETE | `/api/v1/cmx/members/~/water/{date}` | Clear the day | verified |
| PUT | `/api/v4/cmx/members/~/profile` | Water settings (goal, serving size) | unverified |

Body (`WaterTrackerPostBody`): `{ "amount": 3, "unit": "ml", "servingSize": 250 }`.
`amount` is the number of servings of `servingSize` `unit`. POST is an upsert: it
replaces the day's value instead of adding to it.

Response:

```json
{ "id": "3f2e1d0c-…", "memberId": "00000000-0000-4000-8000-00000000c0de", "date": "2026-01-05", "amount": 3, "unit": "ml", "servingSize": 250, "insertTime": "2026-01-05T08:00:00.000Z", "updateTime": "2026-01-05T09:00:00.000Z" }
```

---

## Weight

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v1/cmx/members/~/weightEntries` | All weigh-ins | verified (read) |
| POST | `/api/v1/cmx/members/~/weightEntries` | Add a weigh-in | unverified |
| PUT | `/api/v1/cmx/members/~/weightEntries/{date}/{weightEntryId}` | Change a weigh-in | unverified |
| DELETE | `/api/v1/cmx/members/~/weightEntries/{date}/{weightEntryId}` | Delete a weigh-in | unverified |
| GET | `/api/v3/cmx/members/~/settings/weight` | Weigh-in day, goal, start weight, units | verified (read) |
| PUT | `/api/v3/cmx/members/~/settings/weight` | Change those settings | unverified |
| GET | `https://api.ww.com/v1/weights/track/status` | Current, start and last change | verified (read) |
| GET | `https://api.ww.com/v2/weights/stats?multiplePerDay=false&includeAverages=true` | Log with statistics | verified (read) |
| GET | `https://api.ww.com/v1/weights/stats?…&periods=` | Older variant; the tested `periods` value was rejected | unverified |

Writing weight was deliberately not tested.

Entry (GET):

```json
[ { "id": "5e4d3c2b-…", "weight": 70.0, "units": "kgs", "weighDate": "2026-01-05", "eventAt": "2026-01-05T07:10:00.000Z", "notes": "", "source": "manual" } ]
```

Entries synced from Apple Health or other apps carry their source in `source`/`notes`.

Write body (as sent by official clients, unverified): `{ "weight": 70.0, "units": "kgs", "weighDate": "2026-01-05" }`;
optional `notes`, `source`, `type`, `emoji`, and two mood questionnaires `q1`, `q2`
(string arrays). The newer GLP-1 module sends only `weight`, `units`, `weighDate`.

---

## Activity (health tracking service)

Base: `https://api.ww.com`

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/v1/health-tracking/my-day?startDate=` | Week view: minutes, steps, points per day, exercises, connected providers | verified (read) |
| GET | `/v1/health-tracking/exercises/weekly?startDate=` | Seven days from `startDate` with exercises | verified |
| POST | `/v1/health-tracking/exercises` | Track an exercise | verified |
| PATCH | `/v1/health-tracking/exercises/{exerciseId}` | Change minutes/steps/date/time | verified |
| DELETE | `/v1/health-tracking/exercises/{exerciseId}` | Delete | verified |
| POST | `/v1/health-tracking/steps` | Track steps `{ steps, trackDate, trackTime }` | unverified |
| GET | `/v1/health-tracking/activities/{activityId}` | Activity details | verified |
| POST | `/v1/health-tracking/calculate-points/activity` | Points preview | verified |
| POST | `/v1/health-tracking/calculate-points/steps` | Points preview for steps | unverified |
| GET | `/v1/health-tracking/favorites?limit=&offset=` | Favorite activities | verified |
| POST / DELETE | `/v1/health-tracking/activities/{activityId}/favorite` | Add / remove favorite | verified |
| GET | `/v1/health-tracking/recents?currentDate=` | Recent activities | verified (read) |
| GET | `/v1/health-tracking/providers`, `/providers/summary`, `/providers/connections` | Connected apps (Apple Health, Garmin…) | verified (read, summary) |

Find an activity with the segmented search on the **cmx** host:
`GET /api/v6/search/segmented?query=walking&searchIndex=activities&hitsPerPage=10&program=maxpointsSimple`
→ `{ "activities": [ { "type": "ACTIVITY", "_id": "ae519efa-…", "_highlightResult": { "name": { "value": "…" } } } ], "foodAndMeals": [], "recipes": [] }`.
The activity catalogue `GET /api/v4/cmx/activities/?orderBy=name&locale=` answered
`502` in the EU region.

Activity details:

```json
{ "id": "ae519efa-0000-4000-8000-000000000001", "name": "Hiking uphill", "descriptor": "moderate", "category": "endurance", "metValue": 5.3, "isSteps": false, "locale": "de-DE", "isActive": true, "isFavorite": false, "isGlpApproved": false }
```

Track body (`HtsTrackActivity`):

```json
{ "activityId": "ae519efa-0000-4000-8000-000000000001", "minutes": 30, "trackDate": "2026-01-05", "trackTime": "06:00:00" }
```

The response is `{}`. A future `trackDate` is also answered with `{}` but nothing is
stored. Read the result back with `exercises/weekly`:

```json
{
  "metrics": { "minutes": { "weeklyValue": 30, "dailyValues": { "2026-01-05": 30 } }, "steps": { … }, "points": { … } },
  "exercises": [
    { "id": "4b3a2c1d-…", "activityId": "ae519efa-…", "name": "Hiking uphill", "minutes": 30, "steps": 0, "calories": 0, "points": 3, "trackDate": "2026-01-05", "trackTime": "06:00:00", "providerId": "cmx", "isEditable": true }
  ]
}
```

PATCH body (`HtsUpdateExercise`): `{ "minutes": 20, "trackDate": "2026-01-05", "trackTime": "06:00:00" }`
→ the updated exercise with recalculated `points`. DELETE → `"OK"`.

`calculate-points/activity` body: `{ "activityId": "…", "minutes": 30, "date": "2026-01-05" }` → `{ "points": 3 }`.

---

## Sleep

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET | `/api/v1/cmx/members/~/sleep?startDate=&endDate=` | Sleep entries | verified (read) |
| POST | `/api/v1/cmx/members/~/sleep` | `{ "startTime": "…", "endTime": "…" }` | unverified |
| DELETE | `/api/v1/cmx/members/~/sleep/{id}` | Delete | unverified |

---

## Settings and profile

| Method | Path | Purpose | Status |
|---|---|---|---|
| GET / PUT | `/api/v3/cmx/members/~/settings/food` | Food settings | unverified |
| GET / PUT | `/api/v4/cmx/members/~/profile` | Profile incl. water settings | unverified |
| GET | `/api/v4/cmx/members/~/zpf-subcategories` | ZeroPoint food categories | unverified |
| GET | `/api/v1/cmx/profile-options` | Profile options | known from an earlier browser capture |

Changing the profile or settings is out of scope for this project.

---

## Errors

cmx errors look like this:

```json
{ "errorID": "7c1d2e3f-0000-4000-8000-000000000404", "message": "unknown api endpoint", "errorCode": 404, "isGenericError": true }
```

`404 unknown api endpoint` also comes for a wrong method on an existing path.
`api.ww.com` uses `{ "status": "QUERY_NOT_VALID_PARAMETER", "message": "…" }` or
`{ "message": "…", "status": 502 }`.

## Fixtures

Anonymized request and response samples of the verified calls the tools use are in
`test/fixtures/` (every ID and value is invented; the offline tests read them).
