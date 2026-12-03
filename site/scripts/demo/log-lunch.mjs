// The library example shown on the site and in the "create a recipe" screenshot:
// save a recipe so WW computes its points, then track one serving for lunch.
// Run by cli-demo.mjs against invented data (mock-fetch.mjs); never against a real account.
import { WeightWatchers } from 'unofficial-weightwatchers-mcp';

const ww = new WeightWatchers(); // uses the session from `ww login`
const recipe = await ww.createMemberRecipe({
  name: 'Chickpea & spinach curry',
  servingSize: 4,
  isBlended: false,
  ingredients: await matchIngredients(ww), // ww.search() per line, see below
});
console.log(`Saved "${recipe.name}": ${recipe.points} points per serving`);

await ww.track('2026-12-03', [
  { _id: recipe._id, versionId: recipe.versionId, sourceType: 'MEMBERRECIPE', portionSize: 1, timeOfDay: 'midday' },
]);
const { pointsDetails: p } = await ww.daySummary('2026-12-03');
console.log(`Tracked 1 serving for lunch. ${p.dailyPointsUsed} of ${p.dailyPointTarget} used, ${p.dailyPointsRemaining} left.`);

async function matchIngredients(ww) {
  const lines = [['chickpeas', 480], ['spinach', 200], ['coconut milk', 400], ['onion', 1], ['curry paste', 2], ['olive oil', 1], ['basmati', 150]];
  const items = [];
  for (const [i, [query, quantity]] of lines.entries()) {
    const hit = (await ww.search(query, { limit: 1 })).hits[0];
    console.log(`  ${query.padEnd(13)} → ${hit.name}`);
    items.push({ itemSequence: i, itemId: hit._id, itemVersionId: hit.versionId, itemType: hit.sourceType, portionId: hit.portionId, quantity });
  }
  return items;
}
