/**
 * Recipe tools: the member's own recipes (list, read, create, update, delete, points preview) and the
 * search over WW recipes. Own recipes are tracked with ww_track (sourceType MEMBERRECIPE).
 */

import { z } from 'zod';
import { buildRecipeBody, recipeRequestFrom } from '../api/recipes.js';
import { defineTool, idSchema, limitSchema, shortText } from './util.js';

const SOFT_DELETE = 'Deleting only sets isActive to false at WW: the recipe leaves all lists but can still be read by its ID.';

export const ingredientSchema = z
  .object({
    id: idSchema('id').describe('_id of the food, from ww_search_food or ww_list_my_foods'),
    versionId: idSchema('versionId').describe('versionId of the same food'),
    sourceType: z.enum(['WWFOOD', 'WWVENDORFOOD', 'MEMBERFOOD']).describe('sourceType of the same food'),
    portionId: idSchema('portionId').describe('_id of one of the food\'s portions (the portionId field of the search result)'),
    quantity: z.number().positive().max(100000).describe('Amount in units of that portion, for example 200 for 200 ml with the portion "ml"'),
    note: z.string().trim().max(200).optional().describe('Optional note, for example "finely chopped"'),
  })
  .strict();

const ingredients = z.array(ingredientSchema).min(1).max(60);
const instructions = z.array(shortText('One step', 1000)).max(50);
const minutes = (what) => z.number().int().min(0).max(10000).describe(`${what} in minutes`);

const recipeFields = {
  description: z.string().trim().max(2000).optional().describe('Short description'),
  note: z.string().trim().max(2000).optional().describe('Personal note'),
  instructions: instructions.optional().describe('Preparation steps in order, one string per step'),
  preparationTime: minutes('Preparation time').optional(),
  cookTime: minutes('Cooking time').optional(),
};

/** Ingredient of a stored recipe or meal in the tool vocabulary (id, versionId, sourceType, portionId). */
export const slimItem = (i) => ({
  id: i.itemId,
  versionId: i.itemVersionId,
  sourceType: i.itemType,
  portionId: i.portionId,
  name: i.itemDetail?.name ?? null,
  portionName: i.portionName ?? null,
  quantity: i.quantity,
  points: i.points ?? null,
  pointsPrecise: i.pointsPrecise ?? null,
  isZeroPoints: i.isZPF ?? null,
});

function slimRecipe(r, { withIngredients = true } = {}) {
  return {
    id: r._id,
    versionId: r.versionId,
    sourceType: r.sourceType ?? 'MEMBERRECIPE',
    name: r.name,
    isActive: r.isActive !== false,
    servingSize: r.servingSize,
    isBlended: Boolean(r.isBlended),
    pointsPerServing: r.points,
    pointsPerServingPrecise: r.pointsPrecise,
    ...(withIngredients
      ? {
          description: r.description ?? '',
          note: r.note ?? '',
          preparationTime: r.preparationTime ?? null,
          cookTime: r.cookTime ?? null,
          instructions: (r.instructions ?? []).map((s) => s.instruction),
          ingredients: (r.ingredients ?? []).map(slimItem),
        }
      : {}),
    ...(r.isActive === false ? { deleted: true } : {}),
  };
}

export const tools = [
  defineTool({
    name: 'ww_list_my_recipes',
    kind: 'read',
    description:
      'Lists the member\'s own WW recipes (not WW\'s catalogue; use ww_search_recipes for that) with points per serving. Returns id and versionId, which ww_track needs with sourceType MEMBERRECIPE. Deleted recipes are not listed.',
    example: { limit: 10 },
    schema: z.object({
      limit: limitSchema(25, 100),
      offset: z.number().int().min(0).max(100000).default(0).describe('Number of recipes to skip, default 0'),
    }),
    handler: async (a, ww) => {
      const r = await ww.memberRecipes({ limit: a.limit, offset: a.offset });
      return { total: r?.totalHits ?? 0, offset: r?.offset ?? a.offset, recipes: (r?.hits ?? []).map((h) => slimRecipe(h, { withIngredients: false })) };
    },
  }),
  defineTool({
    name: 'ww_get_my_recipe',
    kind: 'read',
    description: `One of the member's own recipes with ingredients, instructions and points per serving as WW computed them. ${SOFT_DELETE}`,
    example: { id: 'recipe-1' },
    schema: z.object({ id: idSchema('id').describe('Recipe _id from ww_list_my_recipes or ww_create_my_recipe') }),
    handler: async (a, ww) => slimRecipe(await ww.memberRecipe(a.id)),
  }),
  defineTool({
    name: 'ww_create_my_recipe',
    kind: 'write',
    description:
      'Creates a recipe in the member\'s WW account so that WW computes the points itself. Use this instead of estimating points when a recipe comes from text or from another app (for example Samsung Food): look up every ingredient with ww_search_food (generic hit, take id, versionId, sourceType and portionId), optionally check the result with ww_calculate_recipe_points, create the recipe here, then track portions with ww_track (sourceType MEMBERRECIPE, portionSize = number of servings eaten). WW points per serving = sum of the ingredient points divided by servingSize. Blended recipes (smoothies) lose the ZeroPoint status of fruit and vegetables. Creates new data in the account.',
    example: {
      name: 'Example oat pancakes',
      servingSize: 4,
      ingredients: [{ id: 'food-1', versionId: 'v-1', sourceType: 'WWFOOD', portionId: 'p-1', quantity: 200 }],
      instructions: ['Mix everything.', 'Fry in a pan.'],
    },
    schema: z.object({
      name: shortText('Name of the recipe', 200),
      servingSize: z.number().int().min(1).max(100).describe('Number of servings the recipe makes'),
      isBlended: z.boolean().default(false).describe('true for blended recipes such as smoothies'),
      ingredients: ingredients.describe('Ingredients as WW foods with portion and quantity'),
      ...recipeFields,
    }),
    handler: async (a, ww) => slimRecipe(await ww.createMemberRecipe(buildRecipeBody(a))),
  }),
  defineTool({
    name: 'ww_update_my_recipe',
    kind: 'destructive',
    description:
      'Changes one of the member\'s own recipes. Give only the fields to change: the rest is taken over from the current version (WW itself replaces the whole recipe, this tool does the merge). A given ingredients list replaces all ingredients. WW creates a new versionId; entries tracked earlier keep pointing at the version they were created with, so ww_track needs the new versionId afterwards. Refuses deleted recipes.',
    example: { id: 'recipe-1', servingSize: 6 },
    schema: z.object({
      id: idSchema('id').describe('Recipe _id'),
      name: shortText('New name', 200).optional(),
      servingSize: z.number().int().min(1).max(100).optional().describe('New number of servings'),
      isBlended: z.boolean().optional(),
      ingredients: ingredients.optional().describe('Complete new ingredient list (replaces the old one)'),
      ...recipeFields,
    }),
    handler: async (a, ww) => {
      const { id, ...changes } = a;
      const changed = buildRecipeBody(changes);
      if (!Object.keys(changed).length) throw new Error('Give at least one field to change.');
      const current = await ww.memberRecipe(id);
      if (current?.isActive === false) throw new Error('This recipe was deleted; create a new one instead.');
      return slimRecipe(await ww.updateMemberRecipe(id, { ...recipeRequestFrom(current), ...changed }));
    },
  }),
  defineTool({
    name: 'ww_delete_my_recipe',
    kind: 'destructive',
    description: `Deletes one of the member's own recipes. ${SOFT_DELETE} Entries already tracked with it stay in the diary.`,
    example: { id: 'recipe-1' },
    schema: z.object({ id: idSchema('id').describe('Recipe _id') }),
    handler: async (a, ww) => ww.deleteMemberRecipe(a.id),
  }),
  defineTool({
    name: 'ww_calculate_recipe_points',
    kind: 'read',
    description:
      'Preview of the WW points of a recipe from its ingredients (WW foods with portion and quantity) and the number of servings. Nothing is stored. Per-ingredient points are rounded first and summed, then divided by servingSize; this is what ww_create_my_recipe would store.',
    example: {
      servingSize: 2,
      ingredients: [{ id: 'food-1', versionId: 'v-1', sourceType: 'WWFOOD', portionId: 'p-1', quantity: 40 }],
    },
    schema: z.object({
      servingSize: z.number().int().min(1).max(100).describe('Number of servings the recipe makes'),
      isBlended: z.boolean().default(false).describe('true for blended recipes such as smoothies'),
      ingredients,
    }),
    idempotent: true,
    handler: async (a, ww) => {
      const r = await ww.calculateRecipePoints(buildRecipeBody({ servingSize: a.servingSize, isBlended: a.isBlended, ingredients: a.ingredients }));
      return {
        pointsPerServing: r?.points,
        pointsPerServingPrecise: r?.pointsPrecise,
        ingredients: (r?.ingredients ?? []).map((i) => ({ id: i.itemId, quantity: i.quantity, points: i.points, pointsPrecise: i.pointsPrecise, isZeroPoints: i.isZPF })),
      };
    },
  }),
  defineTool({
    name: 'ww_search_recipes',
    kind: 'read',
    description:
      'Searches the WW recipe catalogue (WW\'s own recipes, not the member\'s: use ww_list_my_recipes for those) and returns candidates with points per serving. Read-only; to log a catalogue recipe, prefer creating the member\'s own recipe from its ingredients.',
    example: { query: 'pasta bake', limit: 5 },
    schema: z.object({ query: shortText('Search text', 200), limit: limitSchema(10, 30) }),
    handler: async (a, ww) => {
      const hits = ((await ww.searchRecipes(a.query, { limit: a.limit }))?.hits ?? []).filter((h) => h.sourceType === 'WWRECIPE');
      return {
        query: a.query,
        recipes: hits.map((h) => ({
          id: h._id ?? h.objectID,
          versionId: h.versionId,
          sourceType: h.sourceType,
          name: h._displayName ?? h.name,
          servingSize: h.servingSize ?? null,
          pointsPerServing: h.points ?? null,
          preparationTime: h.preparationTime ?? null,
          cookTime: h.cookTime ?? null,
        })),
      };
    },
  }),
];
