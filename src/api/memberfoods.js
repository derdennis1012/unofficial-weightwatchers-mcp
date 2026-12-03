/** Own foods: list, read, create, update (PUT), delete (soft, different path). */

import { WeightWatchers } from '../core/client.js';
import { DEFAULT_PROGRAM, completeNutrition } from './foods.js';

const BASE = 'api/v3/cmx/members/~/custom-foods/foods';
const enc = encodeURIComponent;

/** Nutrition fields the API accepts per portion (docs/api.md). */
export const NUTRITION_FIELDS = [
  'calories',
  'fat',
  'saturatedFat',
  'transFat',
  'cholesterol',
  'carbs',
  'sugar',
  'addedSugar',
  'sugarAlcohol',
  'fiber',
  'protein',
  'sodium',
  'salt',
  'alcohol',
  'percentAlcohol',
];

/** The app always sends exactly one portion: the unit the nutrition refers to. WW requires calories, fat, saturatedFat, sugar, carbs, protein; missing ones are sent as 0. */
export function buildFoodBody({ name, portionName, size, nutrition }) {
  return { name, portions: [{ name: portionName, size, default: true, isActive: true, nutrition: completeNutrition(nutrition).nutrition }] };
}

/** Default active portion of a stored food. */
export function defaultPortion(food) {
  const active = (food.portions ?? []).filter((p) => p.isActive !== false);
  return active.find((p) => p.default) ?? active[0] ?? null;
}

/** Only the nutrition fields a request may carry (the response adds computed ones such as carbsWithoutFiber). */
export function nutritionForRequest(nutrition = {}) {
  return Object.fromEntries(NUTRITION_FIELDS.filter((k) => typeof nutrition[k] === 'number').map((k) => [k, nutrition[k]]));
}

Object.assign(WeightWatchers.prototype, {
  async memberFoods({ limit = 50, offset = 0, program = DEFAULT_PROGRAM } = {}) {
    return this.call('api/v3/cmx/operations/composed/members/~/lists/memberfoods', { query: { program, limit, offset } });
  },

  async memberFood(id) {
    return this.call(`${BASE}/${enc(id)}`);
  },

  async createMemberFood(body) {
    return this.call(BASE, { method: 'POST', body });
  },

  /** Full replacement (PUT). Creates a new versionId and new portion IDs. */
  async updateMemberFood(id, body) {
    return this.call(`${BASE}/${enc(id)}`, { method: 'PUT', body });
  },

  /** Soft delete through the operations path (the custom-foods path has no DELETE for foods). */
  async deleteMemberFood(id) {
    await this.call(`api/v3/cmx/operations/members/~/foods/${enc(id)}`, { method: 'DELETE' });
    return { deleted: id };
  },
});
