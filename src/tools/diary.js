/** Diary tools: day summary, tracked foods, tracking, untracking, frequent and recent. */

import { z } from 'zod';
import { today } from '../core/config.js';
import { TIME_OF_DAY } from '../api/diary.js';
import { dateSchema, defineTool, idSchema, shortText } from './util.js';

const slim = (list) =>
  (list ?? []).slice(0, 25).map((e) => ({
    id: e._id,
    versionId: e.versionId,
    sourceType: e.sourceType,
    name: e.name,
    portionId: e.portionId,
    portionSize: e.portionSize,
    portionName: e.portionName,
    points: e.points,
    timeOfDay: e.timeOfDay,
  }));

const trackItem = z
  .object({
    name: shortText('Display name of the entry', 200),
    timeOfDay: z.enum(TIME_OF_DAY).describe('Meal slot: morning | midday | evening | anytime'),
    id: idSchema('id').optional().describe('_id of a food from ww_search_food or ww_frequent_and_recent'),
    versionId: idSchema('versionId').optional().describe('versionId from the same result'),
    sourceType: z.string().regex(/^[A-Z]{3,20}$/).optional().describe('sourceType from the same result, default WWFOOD. Use MEMBERRECIPE for one of the member\'s own recipes (id and versionId from ww_list_my_recipes or ww_create_my_recipe)'),
    portionId: idSchema('portionId').optional().describe('Portion _id from the same result. Not for recipes: they have no portions'),
    portionSize: z.number().positive().max(100000).optional().describe('Amount in the unit of the chosen portion; for a recipe (MEMBERRECIPE) the number of servings eaten, default 1'),
    points: z.number().min(0).max(1000).optional().describe('Points, only for a quick add without a food reference'),
  })
  .strict();

export const tools = [
  defineTool({
    name: 'ww_day',
    kind: 'read',
    description:
      'Summary of a day: points used, target and remaining, remaining weekly allowance, nutrition against targets and the latest weight. Default: today.',
    example: { date: '2026-01-15' },
    schema: z.object({ date: dateSchema('Date as YYYY-MM-DD, default today').optional() }),
    handler: async (a, ww) => {
      const date = a.date ?? today();
      const s = await ww.daySummary(date);
      const p = s?.pointsDetails ?? {};
      return {
        date: s?.date ?? date,
        points: {
          used: p.dailyPointsUsed,
          target: p.dailyPointTarget,
          remaining: p.dailyPointsRemaining,
          weeklyAllowanceRemaining: p.weeklyPointAllowanceRemaining,
        },
        nutrition: {
          calories: p.calories,
          proteinGrams: p.proteinGrams,
          carbsGrams: p.carbsGrams,
          fatGrams: p.fatGrams,
          fiberGrams: p.fiberGrams,
        },
        targets: p.targets,
        weight: p.weight ? { value: p.weight, unit: p.weightUnit, date: p.weightDate } : null,
      };
    },
  }),
  defineTool({
    name: 'ww_tracked',
    kind: 'read',
    description:
      'Foods tracked on a day, grouped by slot (morning, midday, evening, anytime), with entryId (needed for ww_untrack), points and portion. Default: today.',
    example: { date: '2026-01-15' },
    schema: z.object({ date: dateSchema('Date as YYYY-MM-DD, default today').optional() }),
    handler: async (a, ww) => ww.tracked(a.date ?? today()),
  }),
  defineTool({
    name: 'ww_track',
    kind: 'write',
    description:
      'Adds entries to the food diary of a day. Either reference a food (id, versionId, sourceType, portionId and portionSize from ww_search_food, ww_list_my_foods or ww_frequent_and_recent), or one of the member\'s own recipes (sourceType MEMBERRECIPE, id and versionId of the recipe, no portionId, portionSize = number of servings), or add a quick entry with only name and points. For a recipe from text or another app (for example Samsung Food) do not estimate points: create it first with ww_create_my_recipe so WW computes them, then track it here. This changes the real tracking data of the account. Returns the day afterwards.',
    example: {
      date: '2026-01-15',
      items: [{ name: 'Example snack', timeOfDay: 'anytime', points: 3 }],
    },
    schema: z.object({
      date: dateSchema('Date as YYYY-MM-DD, default today').optional(),
      items: z.array(trackItem).min(1).max(50).describe('Entries to add'),
    }),
    handler: async (a, ww) => {
      const items = a.items.map((i) => {
        if (i.id) {
          const isRecipe = i.sourceType === 'MEMBERRECIPE';
          return {
            _id: i.id,
            name: i.name,
            sourceType: i.sourceType ?? 'WWFOOD',
            versionId: i.versionId,
            ...(isRecipe ? {} : { portionId: i.portionId }),
            portionSize: i.portionSize ?? (isRecipe ? 1 : undefined),
            timeOfDay: i.timeOfDay,
          };
        }
        if (i.points === undefined) throw new Error(`"${i.name}": give either id (a food reference) or points (a quick entry).`);
        return { name: i.name, points: i.points, timeOfDay: i.timeOfDay, isQuickAdd: true };
      });
      const date = a.date ?? today();
      await ww.track(date, items);
      return ww.tracked(date);
    },
  }),
  defineTool({
    name: 'ww_untrack',
    kind: 'destructive',
    description:
      'Removes entries from the food diary of a day, by entryId from ww_tracked. This deletes real tracking data of the account. Returns the day afterwards.',
    example: { date: '2026-01-15', entryIds: ['entry-1'] },
    schema: z.object({
      date: dateSchema('Date as YYYY-MM-DD, default today').optional(),
      entryIds: z.array(idSchema('entryId')).min(1).max(50).describe('entryId values from ww_tracked'),
      isQuickAdd: z.boolean().optional().describe('true if the entries are quick adds (entries without a food reference)'),
    }),
    handler: async (a, ww) => {
      const date = a.date ?? today();
      await ww.untrack(date, a.entryIds.map((entryId) => ({ entryId, isQuickAdd: Boolean(a.isQuickAdd) })));
      return ww.tracked(date);
    },
  }),
  defineTool({
    name: 'ww_update_tracked',
    kind: 'destructive',
    description:
      'Changes entries of a day: the amount (portionSize; for a recipe the number of servings) and/or the meal slot (timeOfDay). Give entryId from ww_tracked and the new values; the rest of each entry is taken over from the current day. Quick adds cannot be changed (untrack and track again). Returns the day afterwards.',
    example: { date: '2026-01-15', entries: [{ entryId: 'entry-1', portionSize: 3, timeOfDay: 'evening' }] },
    schema: z.object({
      date: dateSchema('Date as YYYY-MM-DD, default today').optional(),
      entries: z
        .array(
          z
            .object({
              entryId: idSchema('entryId').describe('entryId from ww_tracked'),
              portionSize: z.number().positive().max(100000).optional().describe('New amount in units of the entry\'s portion (servings for a recipe)'),
              timeOfDay: z.enum(TIME_OF_DAY).optional().describe('New meal slot'),
            })
            .strict()
        )
        .min(1)
        .max(50),
    }),
    handler: async (a, ww) => {
      const date = a.date ?? today();
      const current = await ww.tracked(date);
      const byId = new Map();
      for (const [slot, list] of Object.entries(current.meals)) for (const e of list) byId.set(e.entryId, { ...e, timeOfDay: slot });
      const patch = a.entries.map((c) => {
        if (c.portionSize === undefined && c.timeOfDay === undefined) throw new Error(`${c.entryId}: give portionSize and/or timeOfDay.`);
        const e = byId.get(c.entryId);
        if (!e) throw new Error(`${c.entryId}: no such entry on ${date}. Use ww_tracked to see the entryIds.`);
        if (!e.foodId || !e.versionId) throw new Error(`${c.entryId}: quick adds cannot be changed; use ww_untrack and ww_track instead.`);
        return {
          entryId: e.entryId,
          _id: e.foodId,
          versionId: e.versionId,
          sourceType: e.sourceType,
          ...(e.portionId ? { portionId: e.portionId } : {}),
          portionSize: c.portionSize ?? e.portionSize,
          timeOfDay: c.timeOfDay ?? e.timeOfDay,
        };
      });
      await ww.updateTracked(date, patch);
      return ww.tracked(date);
    },
  }),
  defineTool({
    name: 'ww_copy_tracked',
    kind: 'write',
    description:
      'Copies diary entries from one day to another (for example "same breakfast as yesterday"). WW has no copy endpoint, so this is a composed operation: it reads the source day and then tracks the same entries again on the target day, in two separate steps (not atomic). Quick adds are copied by name and points. Optional slot limits the source to one meal slot, toTimeOfDay moves everything into another slot, entryIds picks single entries. Copying a day onto itself needs a different toTimeOfDay. Adds entries to the real diary; returns what was copied and skipped and the target day afterwards.',
    example: { fromDate: '2026-01-14', toDate: '2026-01-15', slot: 'morning' },
    schema: z.object({
      fromDate: dateSchema('Source day as YYYY-MM-DD'),
      toDate: dateSchema('Target day as YYYY-MM-DD'),
      slot: z.enum(TIME_OF_DAY).optional().describe('Only copy this meal slot of the source day'),
      toTimeOfDay: z.enum(TIME_OF_DAY).optional().describe('Put all copied entries into this slot instead of their own'),
      entryIds: z.array(idSchema('entryId')).min(1).max(50).optional().describe('Only copy these entries (entryId from ww_tracked)'),
    }),
    handler: async (a, ww) => {
      if (a.fromDate === a.toDate && (!a.toTimeOfDay || a.toTimeOfDay === a.slot)) {
        throw new Error('Source and target day are the same: give a different toTimeOfDay (and slot) or another date, otherwise every entry would be doubled.');
      }
      const r = await ww.copyTracked({ fromDate: a.fromDate, toDate: a.toDate, slot: a.slot, toSlot: a.toTimeOfDay, entryIds: a.entryIds });
      return { ...r, day: await ww.tracked(a.toDate) };
    },
  }),
  defineTool({
    name: 'ww_frequent_and_recent',
    kind: 'read',
    description:
      'Frequently and recently tracked entries (up to 25 each). The fastest source for ww_track, because id, versionId and portionId are already attached.',
    schema: z.object({}),
    handler: async (_a, ww) => {
      const r = await ww.frequentAndRecent();
      return { frequent: slim(r?.frequent), recent: slim(r?.recent) };
    },
  }),
];
