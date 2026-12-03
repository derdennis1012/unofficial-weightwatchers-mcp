import test from 'node:test';
import assert from 'node:assert/strict';
import { callTool } from '../src/mcp/server.js';
import { fixture, json, on, signedIn } from './helpers.js';

const RECIPES = '/api/v3/cmx/members/~/custom-foods/recipes';
const recipe = () => fixture('recipe-create.response');
const body = (call) => JSON.parse(call.body);
const ingredientsOf = (req) =>
  req.ingredients.map((i) => ({ id: i.itemId, versionId: i.itemVersionId, sourceType: i.itemType, portionId: i.portionId, quantity: i.quantity }));

test('ww_list_my_recipes pages through the composed list and slims the hits', async () => {
  const t = signedIn([on('GET', '/api/v3/cmx/operations/composed/members/~/lists/memberrecipes', () => json(fixture('lists-memberrecipes.response')))]);
  const r = await callTool('ww_list_my_recipes', { limit: 10, offset: 5 }, t.holder);
  assert.equal(r.isError, undefined);
  const q = t.fetchImpl.calls[0].url.searchParams;
  assert.deepEqual([q.get('limit'), q.get('offset'), q.get('program')], ['10', '5', 'maxpointsSimple']);
  const [first] = r.structuredContent.recipes;
  assert.equal(r.structuredContent.total, 1);
  assert.equal(first.sourceType, 'MEMBERRECIPE');
  assert.ok(first.id && first.versionId && first.servingSize > 0);
  assert.equal(first.ingredients, undefined, 'list entries stay small');
  t.cleanup();
});

test('ww_get_my_recipe returns ingredients with names and per-serving points', async () => {
  const t = signedIn([on('GET', `${RECIPES}/r1`, () => json(recipe()))]);
  const r = await callTool('ww_get_my_recipe', { id: 'r1' }, t.holder);
  const out = r.structuredContent;
  assert.equal(out.pointsPerServing, 4);
  assert.equal(out.ingredients.length, 2);
  assert.ok(out.ingredients.every((i) => i.name && i.portionId && i.quantity > 0));
  assert.deepEqual(out.instructions, ['zz-mcp-test Schritt 1']);
  assert.equal(out.deleted, undefined);
  t.cleanup();
});

test('a deleted recipe is still readable and marked as deleted', async () => {
  const gone = { ...recipe(), isActive: false };
  const t = signedIn([on('GET', `${RECIPES}/r1`, () => json(gone))]);
  const r = await callTool('ww_get_my_recipe', { id: 'r1' }, t.holder);
  assert.equal(r.structuredContent.isActive, false);
  assert.equal(r.structuredContent.deleted, true);
  t.cleanup();
});

test('ww_create_my_recipe sends the recipe body the API accepted', async () => {
  const req = fixture('recipe-create.request');
  const t = signedIn([on('POST', RECIPES, () => json(recipe()))]);
  const r = await callTool(
    'ww_create_my_recipe',
    {
      name: req.name,
      description: '',
      servingSize: req.servingSize,
      cookTime: req.cookTime,
      preparationTime: req.preparationTime,
      instructions: req.instructions.map((i) => i.instruction),
      ingredients: ingredientsOf(req),
    },
    t.holder
  );
  assert.equal(r.isError, undefined);
  assert.deepEqual(body(t.fetchImpl.calls[0]), { ...req, isBlended: false });
  assert.equal(r.structuredContent.sourceType, 'MEMBERRECIPE');
  assert.equal(r.structuredContent.pointsPerServing, 4);
  t.cleanup();
});

test('ww_create_my_recipe rejects bad input without a request', async () => {
  const t = signedIn([]);
  const ok = { id: 'f', versionId: 'v', sourceType: 'WWFOOD', portionId: 'p', quantity: 1 };
  for (const args of [
    { name: 'x', servingSize: 0, ingredients: [ok] },
    { name: 'x', servingSize: 2, ingredients: [] },
    { name: 'x', servingSize: 2, ingredients: [{ ...ok, sourceType: 'QUICKADD' }] },
    { name: 'x', servingSize: 2, ingredients: [{ ...ok, quantity: -1 }] },
    { name: 'x', servingSize: 2, ingredients: [{ id: 'f' }] },
  ]) {
    const r = await callTool('ww_create_my_recipe', args, t.holder);
    assert.equal(r.isError, true, JSON.stringify(args));
  }
  assert.equal(t.fetchImpl.calls.length, 0);
  t.cleanup();
});

test('ww_update_my_recipe merges changes over the current version and PUTs the whole recipe', async () => {
  const upd = fixture('recipe-update.request');
  const t = signedIn([on('GET', `${RECIPES}/r1`, () => json(recipe())), on('PUT', `${RECIPES}/r1`, () => json({ ...recipe(), servingSize: 4, points: 3, pointsPrecise: 2.5 }))]);
  const r = await callTool('ww_update_my_recipe', { id: 'r1', name: upd.name, servingSize: 4, ingredients: ingredientsOf(upd) }, t.holder);
  assert.equal(r.isError, undefined);
  const sent = body(t.fetchImpl.calls.find((c) => c.method === 'PUT'));
  assert.equal(sent.name, upd.name);
  assert.equal(sent.servingSize, 4);
  assert.deepEqual(sent.ingredients.map(({ note: _n, ...i }) => i), upd.ingredients);
  assert.equal(sent.isBlended, false);
  assert.deepEqual(sent.instructions, upd.instructions, 'untouched fields come from the current version');
  assert.equal(sent.preparationTime, 10);
  assert.equal(sent.points, undefined, 'computed fields are not sent back');
  assert.equal(sent._id, undefined);
  assert.equal(r.structuredContent.pointsPerServing, 3);

  // Only the serving size: the ingredients are taken over from the stored recipe.
  const t2 = signedIn([on('GET', `${RECIPES}/r1`, () => json(recipe())), on('PUT', `${RECIPES}/r1`, () => json(recipe()))]);
  await callTool('ww_update_my_recipe', { id: 'r1', servingSize: 8 }, t2.holder);
  const kept = body(t2.fetchImpl.calls.find((c) => c.method === 'PUT'));
  assert.equal(kept.servingSize, 8);
  assert.equal(kept.ingredients.length, 2);
  assert.deepEqual(kept.ingredients.map((i) => i.itemSequence), [0, 1]);
  t.cleanup();
  t2.cleanup();
});

test('ww_update_my_recipe refuses a deleted recipe and an empty change', async () => {
  const t = signedIn([on('GET', `${RECIPES}/r1`, () => json({ ...recipe(), isActive: false }))]);
  let r = await callTool('ww_update_my_recipe', { id: 'r1', name: 'New' }, t.holder);
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /deleted/);
  r = await callTool('ww_update_my_recipe', { id: 'r1' }, t.holder);
  assert.match(r.content[0].text, /at least one field/);
  assert.ok(!t.fetchImpl.calls.some((c) => c.method === 'PUT'));
  t.cleanup();
});

test('ww_delete_my_recipe sends a DELETE on the recipe path', async () => {
  const t = signedIn([on('DELETE', `${RECIPES}/r1`, () => new Response('', { status: 200 }))]);
  const r = await callTool('ww_delete_my_recipe', { id: 'r1' }, t.holder);
  assert.deepEqual(r.structuredContent, { deleted: 'r1' });
  t.cleanup();
});

test('ww_calculate_recipe_points posts to calculate-points/recipe and stores nothing', async () => {
  const req = fixture('calculate-points-recipe.request');
  const t = signedIn([on('POST', '/api/v3/cmx/operations/business/~/calculate-points/recipe', () => json(fixture('calculate-points-recipe.response')))]);
  const r = await callTool('ww_calculate_recipe_points', { servingSize: req.servingSize, ingredients: ingredientsOf(req) }, t.holder);
  assert.equal(r.isError, undefined);
  const sent = body(t.fetchImpl.calls[0]);
  assert.equal(sent.servingSize, 2);
  assert.equal(sent.isBlended, false);
  assert.deepEqual(sent.ingredients.map(({ itemSequence: _s, ...i }) => i), req.ingredients);
  assert.equal(t.fetchImpl.calls[0].url.searchParams.get('program'), 'maxpointsSimple');
  assert.equal(r.structuredContent.pointsPerServing, 4);
  assert.deepEqual(r.structuredContent.ingredients.map((i) => i.points), [6, 2]);
  assert.equal(t.fetchImpl.calls.length, 1);
  t.cleanup();
});

test('ww_search_recipes filters the index to WW recipes with facetFilters', async () => {
  const t = signedIn([on('GET', '/api/v3/search/foods', () => json(fixture('search-foods.response')))]);
  const r = await callTool('ww_search_recipes', { query: 'pasta bake', limit: 5 }, t.holder);
  const q = t.fetchImpl.calls[0].url.searchParams;
  assert.equal(q.get('facetFilters'), '["sourceType:WWRECIPE"]');
  assert.equal(q.get('hitsPerPage'), '5');
  assert.equal(r.structuredContent.recipes.length, 1);
  const [hit] = r.structuredContent.recipes;
  assert.equal(hit.sourceType, 'WWRECIPE');
  assert.equal(hit.servingSize, 4);
  assert.equal(hit.pointsPerServing, 9);
  t.cleanup();
});

test('ww_track tracks an own recipe without portionId and with servings as portionSize', async () => {
  const req = fixture('track-recipe-v3.request')[0];
  const t = signedIn([
    on('POST', '/api/v3/cmx/members/~/trackedFoods/2026-01-15', () => new Response('"Created"', { status: 200 })),
    on('GET', '/api/v3/cmx/operations/composed/members/~/my-day/2026-01-15', () => json({ today: { trackedFoods: {} } })),
  ]);
  const r = await callTool(
    'ww_track',
    { date: '2026-01-15', items: [{ name: req.name, timeOfDay: req.timeOfDay, id: req._id, versionId: req.versionId, sourceType: 'MEMBERRECIPE', portionId: 'ignored' }] },
    t.holder
  );
  assert.equal(r.isError, undefined);
  assert.deepEqual(JSON.parse(t.fetchImpl.calls[0].body), [req]);
  t.cleanup();
});
