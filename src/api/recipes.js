/** Member recipes: list, read, create, update (PUT), delete (soft) and a points preview. */

import { WeightWatchers } from '../core/client.js';
import { DEFAULT_PROGRAM } from './foods.js';

const BASE = 'api/v3/cmx/members/~/custom-foods/recipes';
const enc = encodeURIComponent;

/** Ingredient as the tools describe it ({ id, versionId, sourceType, portionId, quantity }) -> API shape. */
export function toApiItem(i, index) {
  return {
    itemSequence: index,
    itemId: i.id,
    itemVersionId: i.versionId,
    itemType: i.sourceType,
    portionId: i.portionId,
    quantity: i.quantity,
    ...(i.note !== undefined ? { note: i.note } : {}),
  };
}

/** Ingredient or meal item of an API response -> the request shape again (for merging updates). */
export function apiItemFromResponse(i, index) {
  return {
    itemSequence: index,
    itemId: i.itemId,
    itemVersionId: i.itemVersionId,
    itemType: i.itemType,
    portionId: i.portionId,
    quantity: i.quantity,
    note: i.note ?? '',
  };
}

/**
 * recipe request body from tool-style input. Only given fields are included, so the result can be
 * merged over an existing recipe. `instructions` is a list of strings.
 */
export function buildRecipeBody(input) {
  const body = {};
  for (const k of ['name', 'description', 'note', 'servingSize', 'isBlended', 'preparationTime', 'cookTime', 'totalTime', 'difficultyLevel']) {
    if (input[k] !== undefined) body[k] = input[k];
  }
  if (input.ingredients) body.ingredients = input.ingredients.map(toApiItem);
  if (input.instructions) body.instructions = input.instructions.map((instruction, n) => ({ sequenceId: n + 1, instruction }));
  return body;
}

/** The request body that would recreate a stored recipe; the base for a partial update. */
export function recipeRequestFrom(recipe) {
  const body = {};
  for (const k of ['name', 'description', 'note', 'servingSize', 'isBlended', 'preparationTime', 'cookTime', 'totalTime', 'difficultyLevel']) {
    if (recipe[k] !== undefined && recipe[k] !== null) body[k] = recipe[k];
  }
  body.isBlended = Boolean(recipe.isBlended);
  body.instructions = (recipe.instructions ?? []).map((s, n) => ({ sequenceId: s.sequenceId ?? n + 1, instruction: s.instruction }));
  body.ingredients = (recipe.ingredients ?? []).map(apiItemFromResponse);
  return body;
}

Object.assign(WeightWatchers.prototype, {
  /** Paginated list of the active own recipes. */
  async memberRecipes({ limit = 25, offset = 0, program = DEFAULT_PROGRAM } = {}) {
    return this.call('api/v3/cmx/operations/composed/members/~/lists/memberrecipes', { query: { program, limit, offset } });
  },

  /** Latest version of an own recipe. A deleted recipe is still returned, with isActive false. */
  async memberRecipe(id) {
    return this.call(`${BASE}/${enc(id)}`);
  },

  async createMemberRecipe(body) {
    return this.call(BASE, { method: 'POST', body });
  },

  /** Full replacement (PUT). */
  async updateMemberRecipe(id, body) {
    return this.call(`${BASE}/${enc(id)}`, { method: 'PUT', body });
  },

  /** Soft delete: the recipe leaves all lists, but stays readable by ID with isActive false. */
  async deleteMemberRecipe(id) {
    await this.call(`${BASE}/${enc(id)}`, { method: 'DELETE' });
    return { deleted: id };
  },

  /** Points of a recipe from its ingredients, nothing stored. Needs servingSize, isBlended and ingredients. */
  async calculateRecipePoints(body, { program = DEFAULT_PROGRAM } = {}) {
    return this.call('api/v3/cmx/operations/business/~/calculate-points/recipe', { method: 'POST', query: { program }, body });
  },
});
