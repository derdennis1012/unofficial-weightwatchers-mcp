/** Food tools: catalogue search and points calculation. */

import { z } from 'zod';
import { defineTool, limitSchema, shortText } from './util.js';

/** Reduces a search hit to what matters for choosing and tracking. */
function slimHit(h) {
  return {
    id: h._id,
    versionId: h.versionId,
    sourceType: h.sourceType,
    name: h._displayName ?? h.name,
    brand: h.brandName ?? null,
    type: h.type,
    isZeroPoints: Boolean(h.isZeroPoints),
    trackCount3M: h.trackCount3M ?? null,
    portions: (h.portions ?? [])
      .filter((p) => p.isActive !== false)
      .map((p) => ({ portionId: p._id, name: p.name, size: p.size, weight: p.weight, weightType: p.weightType })),
  };
}

const NUTRIENTS = ['calories', 'fat', 'totalFat', 'saturatedFat', 'carbs', 'fiber', 'sugar', 'addedSugar', 'protein', 'sodium'];

export const tools = [
  defineTool({
    name: 'ww_search_food',
    kind: 'read',
    description:
      'Searches the WW food catalogue and returns candidates with their portions. For recipe ingredients the generic hit (type "Super-generic") is almost always right, not the branded product, unless a brand was named. Names are multi-part and sorted by head word: "Sahne, Schlagsahne" is cream, "Puddingpulver, Sahne" is not. WW recipes are not returned here: use ww_search_recipes.',
    example: { query: 'basmati rice', limit: 5 },
    schema: z.object({
      query: shortText('Search text, for example "basmati rice" or a brand and product name', 200),
      limit: limitSchema(15, 30),
      onlyGeneric: z.boolean().optional().describe('Only generic hits, no brands and no recipes'),
    }),
    handler: async (a, ww) => {
      const hits = (await ww.search(a.query, { limit: a.limit }))?.hits ?? [];
      const filtered = a.onlyGeneric
        ? hits.filter((h) => h.type === 'Super-generic' || h.type === 'Generic')
        : hits.filter((h) => h.type !== 'Recipe');
      return { query: a.query, hits: filtered.map(slimHit) };
    },
  }),
  defineTool({
    name: 'ww_calculate_points',
    kind: 'read',
    description: `Calculates the points for nutrition values per portion using the WW formula. Does not change anything on the account. Fields: ${NUTRIENTS.join(', ')} (totalFat is the same as fat). WW needs calories, fat, saturatedFat, sugar, carbs and protein; missing ones are sent as 0 and named in assumedZero.`,
    example: { name: 'Example dish', nutrition: { calories: 294, fat: 27.5, carbs: 10.2, protein: 3.5 } },
    schema: z.object({
      name: shortText('Name of the food, optional', 200).optional(),
      nutrition: z
        .partialRecord(z.enum(NUTRIENTS), z.number().min(0).max(100000))
        .describe('Values per portion, for example {"calories":294,"fat":27.5,"carbs":10.2,"protein":3.5}'),
    }),
    idempotent: true,
    handler: async (a, ww) => ww.calculatePoints({ name: a.name ?? 'Calculation', nutrition: a.nutrition }),
  }),
];
