import test from 'node:test';
import assert from 'node:assert/strict';
import { callTool } from '../src/mcp/server.js';
import { fixture, json, on, signedIn } from './helpers.js';

const FOODS = '/api/v3/cmx/members/~/custom-foods/foods';
const MEALS = '/api/v3/cmx/members/~/custom-foods/meals';
const FAVS = '/api/v3/cmx/members/~/favorite-foods';
const body = (call) => JSON.parse(call.body);
const itemsOf = (req) => req.items.map((i) => ({ id: i.itemId, versionId: i.itemVersionId, sourceType: i.itemType, portionId: i.portionId, quantity: i.quantity }));

test('ww_create_my_food sends one portion with the nutrition and returns the points WW computed', async () => {
  const req = fixture('food-create.request');
  const t = signedIn([on('POST', FOODS, () => json(fixture('food-create.response')))]);
  const [portion] = req.portions;
  const r = await callTool('ww_create_my_food', { name: req.name, portionName: portion.name, size: portion.size, nutrition: portion.nutrition }, t.holder);
  assert.equal(r.isError, undefined);
  assert.deepEqual(body(t.fetchImpl.calls[0]), req);
  const out = r.structuredContent;
  assert.equal(out.sourceType, 'MEMBERFOOD');
  assert.equal(out.portions.length, 1);
  assert.ok(out.portions[0].portionId);
  assert.equal(typeof out.points, 'number');
  assert.equal(out.portions[0].nutrition.calories, 250);
  assert.equal(out.portions[0].nutrition.carbsWithoutFiber, undefined);
  t.cleanup();
});

test('ww_create_my_food needs nutrition values and known fields', async () => {
  const t = signedIn([]);
  let r = await callTool('ww_create_my_food', { name: 'x', nutrition: {} }, t.holder);
  assert.match(r.content[0].text, /at least one value/);
  r = await callTool('ww_create_my_food', { name: 'x', nutrition: { calories: 1, vitaminX: 3 } }, t.holder);
  assert.match(r.content[0].text, /^Error: Invalid arguments/);
  assert.equal(t.fetchImpl.calls.length, 0);
  t.cleanup();
});

test('ww_list_my_foods and ww_get_my_food slim the answers', async () => {
  const t = signedIn([
    on('GET', '/api/v3/cmx/operations/composed/members/~/lists/memberfoods', () => json(fixture('lists-memberfoods.response'))),
    on('GET', `${FOODS}/f1`, () => json({ ...fixture('food-create.response'), isActive: false })),
  ]);
  const list = await callTool('ww_list_my_foods', {}, t.holder);
  assert.equal(list.structuredContent.foods.length, 1);
  assert.equal(list.structuredContent.foods[0].portions[0].nutrition, undefined);
  const one = await callTool('ww_get_my_food', { id: 'f1' }, t.holder);
  assert.equal(one.structuredContent.deleted, true);
  assert.equal(one.structuredContent.isActive, false);
  t.cleanup();
});

test('ww_update_my_food merges nutrition into the default portion and PUTs one portion', async () => {
  const t = signedIn([on('GET', `${FOODS}/f1`, () => json(fixture('food-create.response'))), on('PUT', `${FOODS}/f1`, () => json(fixture('food-create.response')))]);
  const r = await callTool('ww_update_my_food', { id: 'f1', name: 'New name', nutrition: { calories: 120, protein: 7 } }, t.holder);
  assert.equal(r.isError, undefined);
  const sent = body(t.fetchImpl.calls.find((c) => c.method === 'PUT'));
  assert.equal(sent.name, 'New name');
  assert.equal(sent.portions.length, 1);
  const p = sent.portions[0];
  assert.deepEqual([p.name, p.size, p.default, p.isActive], ['Portion', 1, true, true]);
  assert.equal(p.nutrition.calories, 120);
  assert.equal(p.nutrition.protein, 7);
  assert.equal(p.nutrition.fat, 8, 'untouched values stay');
  assert.equal(p.nutrition.carbsWithoutFiber, undefined, 'computed values are not sent');
  assert.equal(p._id, undefined);
  t.cleanup();
});

test('ww_update_my_food refuses deleted foods and empty changes', async () => {
  const t = signedIn([on('GET', `${FOODS}/f1`, () => json({ ...fixture('food-create.response'), isActive: false }))]);
  assert.match((await callTool('ww_update_my_food', { id: 'f1', name: 'x' }, t.holder)).content[0].text, /deleted/);
  assert.match((await callTool('ww_update_my_food', { id: 'f1' }, t.holder)).content[0].text, /at least one field/);
  assert.ok(!t.fetchImpl.calls.some((c) => c.method === 'PUT'));
  t.cleanup();
});

test('ww_delete_my_food uses the operations path, not the custom-foods path', async () => {
  const t = signedIn([on('DELETE', '/api/v3/cmx/operations/members/~/foods/f1', () => new Response('', { status: 200 }))]);
  const r = await callTool('ww_delete_my_food', { id: 'f1' }, t.holder);
  assert.deepEqual(r.structuredContent, { deleted: 'f1' });
  t.cleanup();
});

test('meals: create, list, merge-update and delete', async () => {
  const req = fixture('meal-create.request');
  const meal = fixture('meal-create.response');
  const t = signedIn([
    on('POST', MEALS, () => json(meal)),
    on('GET', '/api/v3/cmx/operations/composed/members/~/lists/membermeals', () => json(fixture('lists-membermeals.response'))),
    on('GET', `${MEALS}/m1`, () => json(meal)),
    on('PUT', `${MEALS}/m1`, () => json(meal)),
    on('DELETE', `${MEALS}/m1`, () => new Response('', { status: 200 })),
  ]);
  let r = await callTool('ww_create_my_meal', { name: req.name, description: '', note: '', items: itemsOf(req) }, t.holder);
  assert.equal(r.isError, undefined);
  assert.deepEqual(body(t.fetchImpl.calls[0]), req);
  assert.equal(r.structuredContent.sourceType, 'MEMBERMEAL');
  assert.equal(r.structuredContent.items.length, 2);

  r = await callTool('ww_list_my_meals', {}, t.holder);
  assert.equal(r.structuredContent.meals.length, 1);
  assert.ok(r.structuredContent.meals[0].items.length >= 1);

  const upd = fixture('meal-update.request');
  r = await callTool('ww_update_my_meal', { id: 'm1', name: upd.name, items: itemsOf(upd) }, t.holder);
  assert.equal(r.isError, undefined);
  const sent = body(t.fetchImpl.calls.find((c) => c.method === 'PUT'));
  assert.equal(sent.name, upd.name);
  assert.deepEqual(sent.items.map(({ note: _n, ...i }) => i), upd.items);
  assert.equal(sent.description, '');

  await callTool('ww_update_my_meal', { id: 'm1', name: 'Only the name' }, t.holder);
  const kept = body(t.fetchImpl.calls.filter((c) => c.method === 'PUT').at(-1));
  assert.equal(kept.items.length, 2, 'items come from the current version');

  assert.deepEqual((await callTool('ww_delete_my_meal', { id: 'm1' }, t.holder)).structuredContent, { deleted: 'm1' });
  t.cleanup();
});

test('favorites: list, add and remove', async () => {
  const add = fixture('favorite-add.request');
  const t = signedIn([
    on('GET', '/api/v3/cmx/operations/composed/members/~/lists/favorite', () => json(fixture('lists-favorite.response'))),
    on('POST', FAVS, () => json(fixture('favorite-add.response'))),
    on('DELETE', `${FAVS}/f1/MEMBERFOOD/fav-1`, () => json({})),
  ]);
  let r = await callTool('ww_list_favorite_foods', { limit: 5, sourceType: 'MEMBERFOOD' }, t.holder);
  assert.equal(t.fetchImpl.calls[0].url.searchParams.get('sourceType'), 'MEMBERFOOD');
  const [fav] = r.structuredContent.favorites;
  assert.ok(fav.favoriteEntryId && fav.id && fav.portionId);

  r = await callTool('ww_add_favorite_food', { id: add._id, versionId: add.versionId, portionId: add.portionId, sourceType: add.sourceType, quantity: add.quantity }, t.holder);
  assert.deepEqual(body(t.fetchImpl.calls[1]), add);
  assert.ok(r.structuredContent.favoriteEntryId);

  r = await callTool('ww_remove_favorite_food', { id: 'f1', sourceType: 'MEMBERFOOD', favoriteEntryId: 'fav-1' }, t.holder);
  assert.deepEqual(r.structuredContent, { removed: 'fav-1' });
  t.cleanup();
});
