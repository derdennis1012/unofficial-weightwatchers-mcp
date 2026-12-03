// Invented demo data for screenshots and the site. Shapes come from the anonymised API samples in
// test/fixtures/ (cloned, then names, points and IDs replaced). Nothing here belongs to a real account.
//
// The story everywhere (hero chat, CLI screenshots, demo video): it is Thursday 3 Dec 2026, the
// member has 30 daily points, used 14 before lunch, then logs one of four servings of a chickpea
// curry (7 points per serving) and ends up at 21 of 30.
import fs from 'node:fs';

const FIX = new URL('../../../test/fixtures/', import.meta.url);
const fixture = (name) => JSON.parse(fs.readFileSync(new URL(`${name}.json`, FIX), 'utf8'));
const id = (n) => `d3m0${String(n).padStart(20, '0')}`;

export const DATE = '2026-12-03';
export const TARGET = 30;
export const WEEKLY = 28;

export const RECIPE = {
  name: 'Chickpea & spinach curry',
  servings: 4,
  pointsPerServing: 7,
  ingredients: [
    // [as written in the recipe, WW food it matched, portion, quantity, points for the whole recipe]
    ['2 tins chickpeas, drained', 'Chickpeas, canned, drained', 'g', 480, 0],
    ['200 g baby spinach', 'Spinach, raw', 'g', 200, 0],
    ['400 ml light coconut milk', 'Coconut milk, light', 'ml', 400, 15],
    ['1 onion', 'Onion, raw', 'piece', 1, 0],
    ['2 tbsp red curry paste', 'Curry paste, red', 'tbsp', 2, 3],
    ['1 tbsp olive oil', 'Olive oil', 'tbsp', 1, 4],
    ['150 g basmati rice, dry', 'Basmati rice, dry', 'g', 150, 6],
  ],
};

// Diary before and after lunch. [slot, name, portion text, points, sourceType]
export const BEFORE = [
  ['morning', 'Overnight oats with berries', '1 bowl', 6, 'MEMBERRECIPE'],
  ['morning', 'Flat white, skimmed milk', '1 cup', 2, 'WWFOOD'],
  ['anytime', 'Dark chocolate, 70 %', '2 squares', 3, 'WWFOOD'],
  ['anytime', 'Apple', '1 medium', 0, 'WWFOOD'],
  ['anytime', 'Rye crispbread', '2 slices', 3, 'WWFOOD'],
];
export const LUNCH = ['midday', RECIPE.name, '1 serving', RECIPE.pointsPerServing, 'MEMBERRECIPE'];

export const used = (entries) => entries.reduce((s, e) => s + e[3], 0);

/** my-day (v3) response, from the my-day-log sample entry. */
export function myDay(entries) {
  const sample = fixture('my-day-log.response').trackedFoods.today[0];
  const trackedFoods = { morning: [], midday: [], evening: [], anytime: [] };
  entries.forEach(([slot, name, portion, points, sourceType], i) => {
    trackedFoods[slot].push({
      ...structuredClone(sample),
      entryId: `00000000-0000-4000-8000-${String(100 + i).padStart(12, '0')}`,
      _id: id(i + 1),
      versionId: id(i + 101),
      name,
      _displayName: name,
      _servingDesc: portion,
      portionName: portion,
      points,
      pointsPrecise: points,
      sourceType,
      timeOfDay: slot,
      trackedDate: DATE,
    });
  });
  return { today: { trackedFoods } };
}

/** my-day-summary (v4) response. Only the fields the CLI and tools read. */
export function daySummary(entries) {
  const u = used(entries);
  const lunch = entries.includes(LUNCH);
  return {
    date: DATE,
    pointsDetails: {
      dailyPointsUsed: u,
      dailyPointTarget: TARGET,
      dailyPointsRemaining: TARGET - u,
      weeklyPointAllowance: WEEKLY,
      weeklyPointAllowanceUsed: 16,
      weeklyPointAllowanceRemaining: WEEKLY - 16,
      weeklyActivityPointsEarned: 9,
      calories: lunch ? 1184 : 802,
      proteinGrams: lunch ? 58 : 41,
      carbsGrams: lunch ? 141 : 98,
      fatGrams: lunch ? 41 : 26,
      fiberGrams: lunch ? 29 : 17,
      targets: {
        calories: { min: 1500, max: 1800 },
        proteinGrams: { min: 75, max: 110 },
        carbsGrams: { min: 160, max: 220 },
        fatGrams: { min: 45, max: 70 },
        fiberGrams: { min: 25, max: 35 },
      },
      weight: 78.4,
      weightUnit: 'kg',
      weightDate: '2026-12-01',
    },
  };
}

/** calculate-points/recipe response, from the sample. */
export function recipePoints() {
  const r = fixture('calculate-points-recipe.response');
  return {
    ...r,
    points: RECIPE.pointsPerServing,
    pointsPrecise: RECIPE.pointsPerServing,
    ingredients: RECIPE.ingredients.map(([, , , quantity, points], i) => ({ ...r.ingredients[0], itemId: id(200 + i), itemVersionId: id(300 + i), portionId: id(400 + i), quantity, points, pointsPrecise: points })),
  };
}

/** Created recipe, from the recipe-create sample. */
export function createdRecipe() {
  const r = fixture('recipe-create.response');
  return { ...r, _id: id(500), versionId: id(501), name: RECIPE.name, _displayName: RECIPE.name, servingSize: RECIPE.servings, points: RECIPE.pointsPerServing, pointsPrecise: RECIPE.pointsPerServing, _servingDesc: '1 serving' };
}

/** Food search hit for one ingredient, from the search sample. */
export function searchHit(i) {
  const s = fixture('search-foods.response');
  const [, name, portion, , points] = RECIPE.ingredients[i];
  const h = { ...s.hits[0], _id: id(200 + i), versionId: id(300 + i), portionId: id(400 + i), name, _displayName: name, ingredientName: name, portionName: portion, _portionDisplayName: portion, points, pointsPrecise: points };
  return { ...s, hits: [h], nbHits: 1 };
}
