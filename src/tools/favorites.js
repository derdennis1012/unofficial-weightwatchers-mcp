/** Favorite foods: list, add, remove. */

import { z } from 'zod';
import { defineTool, idSchema, limitSchema } from './util.js';

const SOURCE_TYPES = ['WWFOOD', 'WWVENDORFOOD', 'WWRECIPE', 'WWMEAL', 'MEMBERFOOD', 'MEMBERRECIPE', 'MEMBERMEAL'];

export const tools = [
  defineTool({
    name: 'ww_list_favorite_foods',
    kind: 'read',
    description:
      'Lists the member\'s favorite foods with the portion and quantity saved with each. favoriteEntryId is what ww_remove_favorite_food needs. id, versionId, sourceType and portionId work for ww_track.',
    example: { limit: 10 },
    schema: z.object({
      limit: limitSchema(25, 100),
      offset: z.number().int().min(0).max(100000).default(0).describe('Number of favorites to skip, default 0'),
      sourceType: z.enum(SOURCE_TYPES).optional().describe('Only favorites of this source type'),
    }),
    handler: async (a, ww) => {
      const r = await ww.favoriteFoods({ limit: a.limit, offset: a.offset, sourceType: a.sourceType });
      return {
        total: r?.totalHits ?? 0,
        offset: r?.offset ?? a.offset,
        favorites: (r?.hits ?? []).map((h) => ({
          favoriteEntryId: h.favoriteEntryId ?? h.entryId,
          id: h._id,
          versionId: h.versionId,
          sourceType: h.sourceType,
          name: h._displayName ?? h.name,
          portionId: h.portionId ?? null,
          portionName: h.portionName ?? null,
          quantity: h.quantity ?? null,
          points: h.points ?? null,
        })),
      };
    },
  }),
  defineTool({
    name: 'ww_add_favorite_food',
    kind: 'write',
    description:
      'Marks a food as favorite, with the portion and quantity it should have in the favorites list. Use id, versionId, sourceType and portionId from ww_search_food or ww_list_my_foods. Changes the account.',
    example: { id: 'food-1', versionId: 'v-1', portionId: 'p-1', sourceType: 'MEMBERFOOD', quantity: 1 },
    schema: z.object({
      id: idSchema('id').describe('Food _id'),
      versionId: idSchema('versionId'),
      portionId: idSchema('portionId'),
      sourceType: z.enum(['WWFOOD', 'WWVENDORFOOD', 'MEMBERFOOD']).describe('sourceType of the food'),
      quantity: z.number().positive().max(100000).default(1).describe('Quantity in units of the portion, default 1'),
    }),
    handler: async (a, ww) => {
      const r = (await ww.addFavoriteFood(a))?.success ?? {};
      return { favoriteEntryId: r.entryId ?? r.id ?? null, id: r.foodId ?? a.id, versionId: r.foodVersionId ?? a.versionId, portionId: r.portionId ?? a.portionId, quantity: r.quantity ?? a.quantity };
    },
  }),
  defineTool({
    name: 'ww_remove_favorite_food',
    kind: 'destructive',
    description: 'Removes a food from the favorites. Needs id and sourceType of the food and the favoriteEntryId from ww_list_favorite_foods (not the food ID). The food itself is not deleted.',
    example: { id: 'food-1', sourceType: 'MEMBERFOOD', favoriteEntryId: 'fav-1' },
    schema: z.object({
      id: idSchema('id').describe('Food _id'),
      sourceType: z.enum(SOURCE_TYPES).describe('sourceType of the favorite'),
      favoriteEntryId: idSchema('favoriteEntryId').describe('favoriteEntryId from ww_list_favorite_foods'),
    }),
    handler: async (a, ww) => ww.removeFavoriteFood(a),
  }),
];
