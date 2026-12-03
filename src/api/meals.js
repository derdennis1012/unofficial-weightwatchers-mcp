/** Saved meals (member meals): list, read, create, update, delete (soft). */

import { WeightWatchers } from '../core/client.js';
import { DEFAULT_PROGRAM } from './foods.js';
import { toApiItem, apiItemFromResponse } from './recipes.js';

const BASE = 'api/v3/cmx/members/~/custom-foods/meals';
const enc = encodeURIComponent;

/** MealBuilderRequest from tool-style input; only given fields are included. */
export function buildMealBody(input) {
  const body = {};
  for (const k of ['name', 'description', 'note']) if (input[k] !== undefined) body[k] = input[k];
  if (input.items) body.items = input.items.map(toApiItem);
  return body;
}

/** The request body that would recreate a stored meal; the base for a partial update. */
export function mealRequestFrom(meal) {
  return {
    name: meal.name,
    description: meal.description ?? '',
    note: meal.note ?? '',
    items: (meal.items ?? []).map(apiItemFromResponse),
  };
}

Object.assign(WeightWatchers.prototype, {
  async memberMeals({ limit = 50, offset = 0, program = DEFAULT_PROGRAM } = {}) {
    return this.call('api/v3/cmx/operations/composed/members/~/lists/membermeals', { query: { program, limit, offset } });
  },

  async memberMeal(id) {
    return this.call(`${BASE}/${enc(id)}`);
  },

  async createMemberMeal(body) {
    return this.call(BASE, { method: 'POST', body });
  },

  async updateMemberMeal(id, body) {
    return this.call(`${BASE}/${enc(id)}`, { method: 'PUT', body });
  },

  async deleteMemberMeal(id) {
    await this.call(`${BASE}/${enc(id)}`, { method: 'DELETE' });
    return { deleted: id };
  },
});
