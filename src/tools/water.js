/** Water tracking: read, set (overwrites the day's value) and clear. */

import { z } from 'zod';
import { today } from '../core/config.js';
import { dateSchema, defineTool } from './util.js';

const shape = (date, w) =>
  w && w.amount !== undefined
    ? { date, logged: true, servings: w.amount, servingSize: w.servingSize, unit: w.unit, totalMl: w.unit === 'ml' ? w.amount * w.servingSize : null, updatedAt: w.updateTime ?? w.insertTime ?? null }
    : { date, logged: false };

export const tools = [
  defineTool({
    name: 'ww_get_water',
    kind: 'read',
    description: 'Water logged for a day: number of servings, serving size and the total in ml. logged is false when nothing is logged. Default: today.',
    example: { date: '2026-01-15' },
    schema: z.object({ date: dateSchema('Date as YYYY-MM-DD, default today').optional() }),
    handler: async (a, ww) => {
      const date = a.date ?? today();
      return shape(date, await ww.water(date));
    },
  }),
  defineTool({
    name: 'ww_set_water',
    kind: 'destructive',
    description:
      'Sets the water of a day to a number of servings (for example 3 servings of 250 ml). This OVERWRITES the day\'s value, it does not add: to add a glass, read the current value with ww_get_water first and set current + 1. Returns the new value and the previous one. Default date: today.',
    example: { date: '2026-01-15', servings: 3, servingSizeMl: 250 },
    schema: z.object({
      date: dateSchema('Date as YYYY-MM-DD, default today').optional(),
      servings: z.number().min(0).max(100).describe('Total number of servings for the day (replaces the old value)'),
      servingSizeMl: z.number().positive().max(5000).default(250).describe('Size of one serving in ml, default 250'),
    }),
    idempotent: true,
    handler: async (a, ww) => {
      const date = a.date ?? today();
      const previous = shape(date, await ww.water(date));
      const now = await ww.setWater(date, { amount: a.servings, servingSize: a.servingSizeMl, unit: 'ml' });
      return { ...shape(date, now), previous };
    },
  }),
  defineTool({
    name: 'ww_delete_water',
    kind: 'destructive',
    description: 'Clears the water logged for a day. Default: today.',
    example: { date: '2026-01-15' },
    schema: z.object({ date: dateSchema('Date as YYYY-MM-DD, default today').optional() }),
    handler: async (a, ww) => ww.deleteWater(a.date ?? today()),
  }),
];
