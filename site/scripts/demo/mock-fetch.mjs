// Preload for the CLI demo (`node --import ./mock-fetch.mjs bin/ww.js ...`): replaces fetch with
// a router over the invented data in data.mjs. Any request it does not know throws, so nothing
// can reach WeightWatchers. DEMO_STATE=before|after picks the diary before or after lunch; tracking adds the lunch.
import { BEFORE, LUNCH, myDay, daySummary, recipePoints, createdRecipe, searchHit, RECIPE } from './data.mjs';

let entries = process.env.DEMO_STATE === 'before' ? [...BEFORE] : [...BEFORE, LUNCH];
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.href);
  const method = init.method ?? 'GET';
  const p = url.pathname;
  if (p.includes('/my-day-summary/')) return json(daySummary(entries));
  if (p.includes('/composed/members/~/my-day/')) return json(myDay(entries));
  if (p.includes('/calculate-points/recipe')) return json(recipePoints());
  if (p.endsWith('/custom-foods/recipes') && method === 'POST') return json(createdRecipe());
  if (p.includes('/trackedFoods/') && method === 'POST') {
    if (!entries.includes(LUNCH)) entries = [...entries, LUNCH];
    return new Response('', { status: 200 });
  }
  if (p.includes('search')) {
    const q = (url.searchParams.get('query') ?? url.searchParams.get('q') ?? '').toLowerCase();
    const i = Math.max(0, RECIPE.ingredients.findIndex(([, n]) => n.toLowerCase().includes(q.split(' ')[0])));
    return json(searchHit(i));
  }
  throw new Error(`demo fetch: no invented data for ${method} ${url.host}${p}`);
};
