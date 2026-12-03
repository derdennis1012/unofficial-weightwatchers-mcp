/**
 * Live test runner (opt-in, scaffold): runs against a REAL WeightWatchers account, using the sign-in
 * in the config directory ($WW_HOME, default ~/.weightwatchers). Never part of `npm test` or CI.
 *
 *   npm run test:live            read-only sweep, then write round trips on throwaway objects
 *   npm run test:live:cleanup    only remove leftovers named "zz-mcp-test..." (and the old "mcp-test-")
 *
 * Options:
 *   --date YYYY-MM-DD   fixed day for tracking and water (default: December 31 of this year, or of next
 *                       year when that is less than a week away). It must be a FUTURE day, so no real diary
 *                       day is touched; the API accepted such days in discovery (about four weeks ahead).
 *   --clear-water       with --cleanup: also clear the water of that day (otherwise it is left alone)
 *
 * Everything the tests create is named "zz-mcp-test <what> <timestamp>": foods, recipes, meals, diary
 * entries and favorites. A `finally` block removes them again (diary entries first, then favorites,
 * recipes, meals, foods) and checks that they are gone from the lists. WW deletes softly (isActive false),
 * so deleted objects stay readable by ID; the tests check exactly that. Water is only set when the test day
 * had none, and only cleared if the test set it. Activity (exercises) is NOT tested live: the API silently
 * drops future dates and a past date would change the real log. Weight is read only. Health values
 * (weight, points, nutrition) are not printed.
 *
 * Status: written against the documented endpoints but not yet run against a live session.
 */

import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { today } from '../../src/core/config.js';

if (process.argv.includes('--live')) process.env.WW_LIVE = '1';
if (process.env.WW_LIVE !== '1') {
  console.log('Live tests are opt-in. Run with --live or WW_LIVE=1 (uses the sign-in in the config dir).');
  process.exit(0);
}

const argv = process.argv.slice(2);
const cleanupOnly = argv.includes('--cleanup');
const clearWater = argv.includes('--clear-water');
const dateArg = argv.includes('--date') ? argv[argv.indexOf('--date') + 1] : null;
const PREFIX = 'zz-mcp-test';
// The German catalogue has no generic English names: "apple" only finds recipes there.
const FOOD_QUERY = (process.env.WW_REGION ?? 'de') === 'de' ? 'Apfel' : 'apple';
// Case-insensitive: the favorites list returns the display name, which WW capitalises ("Zz-mcp-test ...").
const isTestName = (n) => /^(zz-mcp-test|mcp-test-)/i.test(String(n ?? ''));

const addDays = (date, n) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return today(d);
};
function defaultTestDate() {
  const now = new Date();
  let end = new Date(now.getFullYear(), 11, 31, 12);
  if (end - now < 7 * 86400000) end = new Date(now.getFullYear() + 1, 11, 31, 12);
  return today(end);
}
const testDate = dateArg ?? defaultTestDate();
const copyDate = addDays(testDate, 1);
if (testDate <= today()) {
  console.error(`The test date ${testDate} is not in the future; refusing to touch a real diary day.`);
  process.exit(2);
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('../../src/index.js', import.meta.url))],
  env: { ...process.env },
  stderr: 'inherit',
});
const client = new Client({ name: 'ww-live-test', version: '0.0.0' });
await client.connect(transport);

let failures = 0;
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  if (r.isError) throw new Error(`${name}: ${r.content?.[0]?.text ?? 'error'}`);
  return r.structuredContent ?? JSON.parse(r.content[0].text);
};
const step = async (label, fn) => {
  try {
    await fn();
    console.log(`  ok   ${label}`);
  } catch (err) {
    failures++;
    console.log(`  FAIL ${label}: ${err.message}`);
  }
};
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

/** All pages of a list tool. */
async function listAll(tool, key) {
  const out = [];
  for (let offset = 0; ; offset += 100) {
    const r = await call(tool, { limit: 100, offset });
    out.push(...r[key]);
    if (!r[key].length || out.length >= r.total) return out;
  }
}

/** Removes diary entries with a test name on a day. Quick adds and food entries need different flags. */
async function removeDiaryLeftovers(date) {
  const day = await call('ww_tracked', { date });
  const stale = Object.values(day.meals).flat().filter((e) => isTestName(e.name));
  const quick = stale.filter((e) => !e.foodId);
  const foods = stale.filter((e) => e.foodId);
  if (quick.length) await call('ww_untrack', { date, entryIds: quick.map((e) => e.entryId), isQuickAdd: true });
  if (foods.length) await call('ww_untrack', { date, entryIds: foods.map((e) => e.entryId), isQuickAdd: false });
  return stale.length;
}

/** Removes every object with a test name. Order matters: diary, favorites, recipes and meals, then foods. */
async function removeLeftovers() {
  const removed = { diary: 0, favorites: 0, recipes: 0, meals: 0, foods: 0 };
  for (const date of [testDate, copyDate]) removed.diary += await removeDiaryLeftovers(date);
  for (const f of (await listAll('ww_list_favorite_foods', 'favorites')).filter((f) => isTestName(f.name))) {
    await call('ww_remove_favorite_food', { id: f.id, sourceType: f.sourceType, favoriteEntryId: f.favoriteEntryId });
    removed.favorites++;
  }
  for (const r of (await listAll('ww_list_my_recipes', 'recipes')).filter((r) => isTestName(r.name))) {
    await call('ww_delete_my_recipe', { id: r.id });
    removed.recipes++;
  }
  for (const m of (await listAll('ww_list_my_meals', 'meals')).filter((m) => isTestName(m.name))) {
    await call('ww_delete_my_meal', { id: m.id });
    removed.meals++;
  }
  for (const f of (await listAll('ww_list_my_foods', 'foods')).filter((f) => isTestName(f.name))) {
    await call('ww_delete_my_food', { id: f.id });
    removed.foods++;
  }
  return removed;
}

async function leftoversRemain() {
  const names = [
    ...(await listAll('ww_list_my_recipes', 'recipes')),
    ...(await listAll('ww_list_my_meals', 'meals')),
    ...(await listAll('ww_list_my_foods', 'foods')),
    ...(await listAll('ww_list_favorite_foods', 'favorites')),
  ].filter((o) => isTestName(o.name));
  return names.length;
}

const stamp = Date.now();
let waterSetByTest = false;

try {
  if (!cleanupOnly) {
    console.log('== read-only sweep');
    await step('ww_status reports a sign-in', async () => {
      const s = await call('ww_status');
      expect(s.loggedIn, 'not signed in; run `ww login` first');
    });
    await step('ww_day', async () => {
      expect((await call('ww_day')).points !== undefined, 'no points block in the answer');
    });
    await step('ww_tracked', async () => {
      expect((await call('ww_tracked')).meals, 'no meals in the answer');
    });
    await step('ww_frequent_and_recent', async () => {
      await call('ww_frequent_and_recent');
    });
    await step('ww_search_food returns hits', async () => {
      expect((await call('ww_search_food', { query: FOOD_QUERY, limit: 3 })).hits?.length, `no hits for "${FOOD_QUERY}"`);
    });
    await step('ww_calculate_points', async () => {
      expect(typeof (await call('ww_calculate_points', { nutrition: { calories: 100, protein: 5 } })).points === 'number', 'no points number');
    });
    await step('ww_search_recipes returns WW recipes', async () => {
      const r = await call('ww_search_recipes', { query: 'pasta', limit: 3 });
      expect(r.recipes?.length && r.recipes.every((x) => x.sourceType === 'WWRECIPE'), 'no WW recipes for "pasta"');
    });
    await step('ww_list_my_recipes, ww_list_my_foods, ww_list_my_meals, ww_list_favorite_foods', async () => {
      for (const [tool, key] of [['ww_list_my_recipes', 'recipes'], ['ww_list_my_foods', 'foods'], ['ww_list_my_meals', 'meals'], ['ww_list_favorite_foods', 'favorites']]) {
        expect(Array.isArray((await call(tool, { limit: 5 }))[key]), `${tool}: no ${key} list`);
      }
    });
    await step('ww_weight_entries and ww_weight_status (read only)', async () => {
      expect(Array.isArray((await call('ww_weight_entries', { limit: 3 })).entries), 'no entries list');
      await call('ww_weight_status');
    });
    await step('ww_search_activity and ww_activity_week (read only; nothing is logged)', async () => {
      expect((await call('ww_search_activity', { query: 'walking', limit: 2 })).activities?.length, 'no activities for "walking"');
      expect(Array.isArray((await call('ww_activity_week')).exercises), 'no exercises list');
    });

    // The leftovers of an aborted earlier run would confuse the checks below.
    await removeLeftovers();

    console.log(`== write round trips (diary and water on ${testDate}, copies on ${copyDate})`);
    const name = (what) => `${PREFIX} ${what} ${stamp}`;
    let ingredient = null;
    let food = null;
    let recipe = null;
    try {
      await step('ww_search_food finds a generic ingredient with a portion', async () => {
        const hit = (await call('ww_search_food', { query: FOOD_QUERY, onlyGeneric: true, limit: 10 })).hits.find((h) => h.portions.length);
        expect(hit, 'no generic hit with portions');
        const p = hit.portions[0];
        ingredient = { id: hit.id, versionId: hit.versionId, sourceType: hit.sourceType, portionId: p.portionId, quantity: 1 };
      });

      await step('quick entry: track, see, copy, untrack', async () => {
        const quick = name('quick');
        await call('ww_track', { date: testDate, items: [{ name: quick, timeOfDay: 'anytime', points: 0 }] });
        const day = await call('ww_tracked', { date: testDate });
        expect(Object.values(day.meals).flat().some((e) => e.name === quick), 'entry not found');
        const copy = await call('ww_copy_tracked', { fromDate: testDate, toDate: copyDate });
        expect(copy.copied === 1, 'quick add was not copied');
        await removeDiaryLeftovers(testDate);
        await removeDiaryLeftovers(copyDate);
      });

      await step('own food: create, get, update, list', async () => {
        food = await call('ww_create_my_food', { name: name('food'), portionName: 'Piece', size: 1, nutrition: { calories: 100, protein: 5, carbs: 10, fat: 3 } });
        expect(food.id && food.portions[0]?.portionId, 'no ids in the created food');
        expect((await call('ww_get_my_food', { id: food.id })).name === food.name, 'get returns another name');
        const updated = await call('ww_update_my_food', { id: food.id, nutrition: { calories: 120 } });
        expect(updated.versionId !== food.versionId, 'update did not create a new version');
        food = updated;
        expect((await listAll('ww_list_my_foods', 'foods')).some((f) => f.id === food.id), 'food not in the list');
      });

      await step('own food: track, change the amount, copy to the next day', async () => {
        const item = { name: food.name, timeOfDay: 'anytime', id: food.id, versionId: food.versionId, sourceType: 'MEMBERFOOD', portionId: food.portions[0].portionId, portionSize: 1 };
        const day = await call('ww_track', { date: testDate, items: [item] });
        const entry = Object.values(day.meals).flat().find((e) => e.name === food.name);
        expect(entry, 'tracked food not in the day');
        await call('ww_update_tracked', { date: testDate, entries: [{ entryId: entry.entryId, portionSize: 2, timeOfDay: 'evening' }] });
        const after = Object.values((await call('ww_tracked', { date: testDate })).meals.evening).find((e) => e.name === food.name);
        expect(after && after.portionSize === 2, 'amount or slot was not changed');
        const copy = await call('ww_copy_tracked', { fromDate: testDate, toDate: copyDate, slot: 'evening' });
        expect(copy.copied >= 1, 'nothing copied');
        expect(Object.values(copy.day.meals).flat().some((e) => e.name === food.name), 'copy not on the target day');
      });

      await step('favorite: add, list, remove', async () => {
        const added = await call('ww_add_favorite_food', { id: food.id, versionId: food.versionId, portionId: food.portions[0].portionId, sourceType: 'MEMBERFOOD', quantity: 1 });
        expect(added.favoriteEntryId, 'no favoriteEntryId');
        const fav = (await listAll('ww_list_favorite_foods', 'favorites')).find((f) => isTestName(f.name) && f.name.toLowerCase() === food.name.toLowerCase());
        expect(fav, 'favorite not in the list');
        await call('ww_remove_favorite_food', { id: fav.id, sourceType: fav.sourceType, favoriteEntryId: fav.favoriteEntryId });
        expect(!(await listAll('ww_list_favorite_foods', 'favorites')).some((f) => f.name.toLowerCase() === food.name.toLowerCase()), 'favorite still in the list');
      });

      await step('recipe: preview, create, get, update, track', async () => {
        const preview = await call('ww_calculate_recipe_points', { servingSize: 2, ingredients: [ingredient] });
        expect(typeof preview.pointsPerServing === 'number', 'no preview points');
        recipe = await call('ww_create_my_recipe', { name: name('recipe'), servingSize: 2, ingredients: [ingredient], instructions: ['Test step'] });
        expect(recipe.id && recipe.sourceType === 'MEMBERRECIPE', 'no recipe id');
        expect(recipe.pointsPerServing === preview.pointsPerServing, 'created points differ from the preview');
        expect((await call('ww_get_my_recipe', { id: recipe.id })).ingredients.length === 1, 'ingredient missing');
        recipe = await call('ww_update_my_recipe', { id: recipe.id, servingSize: 4 });
        expect(recipe.servingSize === 4, 'servingSize not updated');
        const day = await call('ww_track', { date: testDate, items: [{ name: recipe.name, timeOfDay: 'anytime', id: recipe.id, versionId: recipe.versionId, sourceType: 'MEMBERRECIPE', portionSize: 1 }] });
        expect(Object.values(day.meals).flat().some((e) => e.name === recipe.name), 'recipe not tracked');
      });

      await step('meal: create, list, update', async () => {
        const meal = await call('ww_create_my_meal', { name: name('meal'), items: [ingredient] });
        expect(meal.id && meal.sourceType === 'MEMBERMEAL', 'no meal id');
        expect((await listAll('ww_list_my_meals', 'meals')).some((m) => m.id === meal.id), 'meal not in the list');
        expect((await call('ww_update_my_meal', { id: meal.id, name: name('meal changed') })).name === name('meal changed'), 'meal not renamed');
      });

      await step('water: set, get, replace (only on an empty test day)', async () => {
        const before = await call('ww_get_water', { date: testDate });
        if (before.logged) throw new Error(`water is already logged on ${testDate}; pick another --date, nothing was changed`);
        waterSetByTest = true;
        await call('ww_set_water', { date: testDate, servings: 2, servingSizeMl: 250 });
        expect((await call('ww_get_water', { date: testDate })).servings === 2, 'water not set');
        const again = await call('ww_set_water', { date: testDate, servings: 3, servingSizeMl: 250 });
        expect(again.previous.servings === 2 && again.servings === 3, 'set did not replace');
      });
    } finally {
      await step('cleanup removes everything the test created', async () => {
        if (waterSetByTest) await call('ww_delete_water', { date: testDate });
        const removed = await removeLeftovers();
        console.log(`       removed ${JSON.stringify(removed)}`);
        expect(!(await leftoversRemain()), 'test objects are still in the lists');
        expect(!Object.values((await call('ww_tracked', { date: testDate })).meals).flat().some((e) => isTestName(e.name)), 'diary entries remain');
        if (waterSetByTest) expect(!(await call('ww_get_water', { date: testDate })).logged, 'water still logged');
      });
      await step('deleted objects are soft-deleted: still readable by ID with isActive false', async () => {
        for (const [tool, obj] of [['ww_get_my_recipe', recipe], ['ww_get_my_food', food]]) {
          if (!obj) continue;
          const r = await call(tool, { id: obj.id });
          expect(r.isActive === false, `${tool}: expected isActive false after delete`);
        }
      });
    }
  } else {
    console.log(`== cleanup (diary days ${testDate} and ${copyDate})`);
    console.log(`removed ${JSON.stringify(await removeLeftovers())}`);
    if (clearWater) {
      await call('ww_delete_water', { date: testDate });
      console.log(`cleared the water of ${testDate}`);
    } else {
      console.log(`water of ${testDate} was left alone (add --clear-water to clear it)`);
    }
  }
} finally {
  await client.close();
}

console.log(failures ? `\n${failures} failure(s)` : '\nlive tests passed');
process.exit(failures ? 1 : 0);
