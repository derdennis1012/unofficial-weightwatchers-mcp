/** Saved meals: list, create, update, delete. A meal is a named set of foods; its points are the sum of its items. */

import { z } from 'zod';
import { buildMealBody, mealRequestFrom } from '../api/meals.js';
import { ingredientSchema, slimItem } from './recipes.js';
import { defineTool, idSchema, limitSchema, shortText } from './util.js';

const SOFT_DELETE = 'Deleting only sets isActive to false at WW: the meal leaves all lists but can still be read by its ID.';

const items = z.array(ingredientSchema).min(1).max(60);

function slimMeal(m) {
  return {
    id: m._id,
    versionId: m.versionId,
    sourceType: m.sourceType ?? 'MEMBERMEAL',
    name: m.name,
    isActive: m.isActive !== false,
    description: m.description ?? '',
    note: m.note ?? '',
    points: m.points ?? null,
    pointsPrecise: m.pointsPrecise ?? null,
    items: (m.items ?? []).map(slimItem),
    ...(m.isActive === false ? { deleted: true } : {}),
  };
}

export const tools = [
  defineTool({
    name: 'ww_list_my_meals',
    kind: 'read',
    description: 'Lists the member\'s saved WW meals (named sets of foods, sourceType MEMBERMEAL) with their items and total points. Deleted meals are not listed.',
    example: { limit: 10 },
    schema: z.object({
      limit: limitSchema(25, 100),
      offset: z.number().int().min(0).max(100000).default(0).describe('Number of meals to skip, default 0'),
    }),
    handler: async (a, ww) => {
      const r = await ww.memberMeals({ limit: a.limit, offset: a.offset });
      return { total: r?.totalHits ?? 0, offset: r?.offset ?? a.offset, meals: (r?.hits ?? []).map(slimMeal) };
    },
  }),
  defineTool({
    name: 'ww_create_my_meal',
    kind: 'write',
    description:
      'Saves a meal in WW: a name and a list of foods with portion and quantity. WW sums the item points. Creates new data in the account. (There is no tool to track a saved meal as one unit; track its items with ww_track.)',
    example: {
      name: 'Example breakfast',
      items: [{ id: 'food-1', versionId: 'v-1', sourceType: 'WWFOOD', portionId: 'p-1', quantity: 200 }],
    },
    schema: z.object({
      name: shortText('Name of the meal', 200),
      description: z.string().trim().max(2000).optional(),
      note: z.string().trim().max(2000).optional(),
      items: items.describe('Foods of the meal with portion and quantity'),
    }),
    handler: async (a, ww) => slimMeal(await ww.createMemberMeal(buildMealBody(a))),
  }),
  defineTool({
    name: 'ww_update_my_meal',
    kind: 'destructive',
    description:
      'Changes a saved meal. Give only the fields to change: the rest is taken over from the current version. A given items list replaces all items. Refuses deleted meals.',
    example: { id: 'meal-1', name: 'Example breakfast, big' },
    schema: z.object({
      id: idSchema('id').describe('Meal _id from ww_list_my_meals'),
      name: shortText('New name', 200).optional(),
      description: z.string().trim().max(2000).optional(),
      note: z.string().trim().max(2000).optional(),
      items: items.optional().describe('Complete new item list (replaces the old one)'),
    }),
    handler: async (a, ww) => {
      const { id, ...changes } = a;
      const changed = buildMealBody(changes);
      if (!Object.keys(changed).length) throw new Error('Give at least one field to change.');
      const current = await ww.memberMeal(id);
      if (current?.isActive === false) throw new Error('This meal was deleted; create a new one instead.');
      return slimMeal(await ww.updateMemberMeal(id, { ...mealRequestFrom(current), ...changed }));
    },
  }),
  defineTool({
    name: 'ww_delete_my_meal',
    kind: 'destructive',
    description: `Deletes a saved meal. ${SOFT_DELETE} Entries already tracked from it stay in the diary.`,
    example: { id: 'meal-1' },
    schema: z.object({ id: idSchema('id').describe('Meal _id') }),
    handler: async (a, ww) => ww.deleteMemberMeal(a.id),
  }),
];
