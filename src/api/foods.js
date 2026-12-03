/** Food catalogue: search, details and points calculation. */

import { WeightWatchers } from '../core/client.js';

/** Points program of the current WW plan; the member's own plan is in my-day-summary.pointsDetails.plan. */
export const DEFAULT_PROGRAM = 'maxpointsSimple';

/** Source of a tracked entry -> detail endpoint. */
export const SOURCE_PATHS = {
  WWFOOD: 'api/v3/public/foods',
  WWVENDORFOOD: 'api/v3/public/foods',
  MEMBERFOOD: 'api/v3/cmx/members/~/custom-foods/foods',
  MEMBERRECIPE: 'api/v3/cmx/members/~/custom-foods/recipes',
  WWRECIPE: 'api/v3/public/recipes',
};

/** Fields the calculate-points and custom-food endpoints refuse to work without (live-verified). */
export const REQUIRED_NUTRITION = ['calories', 'fat', 'saturatedFat', 'sugar', 'carbs', 'protein'];

/**
 * Normalises nutrition for a request: `totalFat` becomes `fat` (the name the API uses everywhere), and
 * the required fields that are missing are sent as 0 instead of failing with
 * NUTRITION_VALIDATION_ERROR_REQUIRED_FIELD_MISSING. Returns the body and the names that were assumed 0.
 */
export function completeNutrition(nutrition = {}) {
  const { totalFat, ...rest } = nutrition;
  const out = { ...rest };
  if (out.fat === undefined && totalFat !== undefined) out.fat = totalFat;
  const assumed = REQUIRED_NUTRITION.filter((k) => typeof out[k] !== 'number');
  for (const k of assumed) out[k] = 0;
  return { nutrition: out, assumed };
}

Object.assign(WeightWatchers.prototype, {
  /**
   * Search over the unified index (foods, vendor foods and WW recipes). `facetFilters` is an Algolia
   * filter string such as `["sourceType:WWRECIPE"]`.
   */
  async search(query, { limit = 20, facetFilters } = {}) {
    return this.call('api/v3/search/foods', { query: { query, size: limit, hitsPerPage: limit, facetFilters } });
  },

  /** WW recipes only (not the member's own recipes). */
  async searchRecipes(query, { limit = 10 } = {}) {
    return this.search(query, { limit, facetFilters: JSON.stringify(['sourceType:WWRECIPE']) });
  },

  /** Nutrition and details of a food or recipe, by source type and ID. */
  async foodDetail({ sourceType, id }) {
    const prefix = SOURCE_PATHS[sourceType];
    if (!prefix) throw new Error(`Unknown sourceType: ${sourceType}`);
    return this.call(`${prefix}/${encodeURIComponent(id)}`, { query: { fullDetails: true } });
  },

  /**
   * Points from nutrition values per portion. Does not change anything on the account.
   * Known fields: calories, fat (or totalFat), saturatedFat, carbs, fiber, sugar, addedSugar, protein, sodium.
   * WW requires calories, fat, saturatedFat, sugar, carbs and protein; missing ones are sent as 0 and listed in `assumedZero`.
   */
  async calculatePoints({ name = 'Calculation', nutrition, program = DEFAULT_PROGRAM }) {
    if (!nutrition) throw new Error('nutrition is required');
    const { nutrition: sent, assumed } = completeNutrition(nutrition);
    const res = await this.call('api/v3/cmx/operations/business/~/calculate-points/food', {
      method: 'POST',
      query: { program },
      body: { name, nutrition: sent },
    });
    return { points: res.points, pointsPrecise: res.pointsPrecise, nutrition: sent, assumedZero: assumed };
  },
});
