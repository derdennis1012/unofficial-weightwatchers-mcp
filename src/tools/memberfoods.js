/** Own foods: list, read, create, update, delete. WW computes the points from the nutrition values. */

import { z } from 'zod';
import { NUTRITION_FIELDS, buildFoodBody, defaultPortion, nutritionForRequest } from '../api/memberfoods.js';
import { defineTool, idSchema, limitSchema, shortText } from './util.js';

const SOFT_DELETE = 'Deleting only sets isActive to false at WW: the food leaves all lists but can still be read by its ID.';

const nutrition = z
  .partialRecord(z.enum(NUTRITION_FIELDS), z.number().min(0).max(100000))
  .describe('Nutrition values per portion (calories in kcal, fat/carbs/protein/fiber/sugar in g, sodium in mg, salt in g). Leave out unknown fields; WW requires calories, fat, saturatedFat, sugar, carbs and protein, so missing ones are stored as 0.');

function slimFood(f, { withNutrition = true } = {}) {
  return {
    id: f._id,
    versionId: f.versionId,
    sourceType: f.sourceType ?? 'MEMBERFOOD',
    name: f.name,
    isActive: f.isActive !== false,
    points: f.points ?? null,
    pointsPrecise: f.pointsPrecise ?? null,
    isFavorite: Boolean(f.isFavorite),
    favoriteEntryId: f.favoriteEntryId ?? null,
    portions: (f.portions ?? [])
      .filter((p) => p.isActive !== false)
      .map((p) => ({
        portionId: p._id,
        name: p.name,
        size: p.size,
        default: Boolean(p.default),
        points: p.points ?? null,
        pointsPrecise: p.pointsPrecise ?? null,
        ...(withNutrition ? { nutrition: nutritionForRequest(p.nutrition) } : {}),
      })),
    ...(f.isActive === false ? { deleted: true } : {}),
  };
}

export const tools = [
  defineTool({
    name: 'ww_list_my_foods',
    kind: 'read',
    description:
      'Lists the foods the member created in WW (own foods, sourceType MEMBERFOOD) with their portions and points. Use id, versionId and portionId for ww_track or as recipe ingredients. Deleted foods are not listed.',
    example: { limit: 10 },
    schema: z.object({
      limit: limitSchema(25, 100),
      offset: z.number().int().min(0).max(100000).default(0).describe('Number of foods to skip, default 0'),
    }),
    handler: async (a, ww) => {
      const r = await ww.memberFoods({ limit: a.limit, offset: a.offset });
      return { total: r?.totalHits ?? 0, offset: r?.offset ?? a.offset, foods: (r?.hits ?? []).map((f) => slimFood(f, { withNutrition: false })) };
    },
  }),
  defineTool({
    name: 'ww_get_my_food',
    kind: 'read',
    description: `One of the member's own foods with nutrition per portion and points. ${SOFT_DELETE}`,
    example: { id: 'food-1' },
    schema: z.object({ id: idSchema('id').describe('Food _id from ww_list_my_foods or ww_create_my_food') }),
    handler: async (a, ww) => slimFood(await ww.memberFood(a.id)),
  }),
  defineTool({
    name: 'ww_create_my_food',
    kind: 'write',
    description:
      'Creates an own food in WW with one portion and its nutrition values; WW computes the points from them. Use it for products that are not in ww_search_food, with the values from the package. The portion is the unit the values refer to (for example name "Bar", size 1, or name "g", size 100). Creates new data in the account.',
    example: { name: 'Example protein bar', portionName: 'Bar', size: 1, nutrition: { calories: 250, fat: 8, saturatedFat: 3, carbs: 30, sugar: 12, fiber: 4, protein: 10, salt: 0.5 } },
    schema: z.object({
      name: shortText('Name of the food', 200),
      portionName: shortText('Serving unit as free text, for example "Bar", "Slice" or "g"', 50).default('Portion'),
      size: z.number().positive().max(100000).default(1).describe('How many of those units the nutrition values refer to, default 1'),
      nutrition,
    }),
    handler: async (a, ww) => {
      if (!Object.keys(a.nutrition).length) throw new Error('nutrition needs at least one value (calories at minimum).');
      return slimFood(await ww.createMemberFood(buildFoodBody(a)));
    },
  }),
  defineTool({
    name: 'ww_update_my_food',
    kind: 'destructive',
    description:
      'Changes one of the member\'s own foods. Give only what changes: the rest is taken over from the current default portion (WW itself replaces the whole food, this tool does the merge). Nutrition values you give overwrite the stored ones field by field. WW creates a new versionId and new portion IDs; entries tracked earlier keep pointing at the old version, so look up the new IDs before tracking. Refuses deleted foods.',
    example: { id: 'food-1', nutrition: { calories: 120 } },
    schema: z.object({
      id: idSchema('id').describe('Food _id'),
      name: shortText('New name', 200).optional(),
      portionName: shortText('New serving unit', 50).optional(),
      size: z.number().positive().max(100000).optional().describe('New number of units the values refer to'),
      nutrition: nutrition.optional(),
    }),
    handler: async (a, ww) => {
      if (a.name === undefined && a.portionName === undefined && a.size === undefined && !a.nutrition) throw new Error('Give at least one field to change.');
      const current = await ww.memberFood(a.id);
      if (current?.isActive === false) throw new Error('This food was deleted; create a new one instead.');
      const portion = defaultPortion(current);
      if (!portion) throw new Error('The food has no active portion to update.');
      const body = buildFoodBody({
        name: a.name ?? current.name,
        portionName: a.portionName ?? portion.name,
        size: a.size ?? portion.size,
        nutrition: { ...nutritionForRequest(portion.nutrition), ...(a.nutrition ?? {}) },
      });
      return slimFood(await ww.updateMemberFood(a.id, body));
    },
  }),
  defineTool({
    name: 'ww_delete_my_food',
    kind: 'destructive',
    description: `Deletes one of the member's own foods. ${SOFT_DELETE} Entries already tracked with it stay in the diary; recipes and meals that use it keep their reference.`,
    example: { id: 'food-1' },
    schema: z.object({ id: idSchema('id').describe('Food _id') }),
    handler: async (a, ww) => ww.deleteMemberFood(a.id),
  }),
];
