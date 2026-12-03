/** Weight tools: read only. There is deliberately no tool that writes a weigh-in. */

import { z } from 'zod';
import { defineTool, limitSchema } from './util.js';

export const tools = [
  defineTool({
    name: 'ww_weight_entries',
    kind: 'read',
    description: 'The member\'s weigh-ins, newest first, with date, weight, unit and source. Read only: weights cannot be written with this server.',
    example: { limit: 10 },
    schema: z.object({ limit: limitSchema(30, 200) }),
    handler: async (a, ww) => {
      const all = await ww.weightEntries();
      const list = (Array.isArray(all) ? all : []).slice().sort((x, y) => String(y.weighDate).localeCompare(String(x.weighDate)) || String(y.eventAt).localeCompare(String(x.eventAt)));
      return {
        total: list.length,
        entries: list.slice(0, a.limit).map((e) => ({ id: e.id, date: e.weighDate, weight: e.weight, units: e.units, source: e.source ?? null, ...(e.notes ? { notes: e.notes } : {}) })),
      };
    },
  }),
  defineTool({
    name: 'ww_weight_status',
    kind: 'read',
    description: 'Current weight and date, change since the start and since the last weigh-in, plus goal, start weight and weigh-in day from the weight settings. Read only.',
    schema: z.object({}),
    handler: async (_a, ww) => {
      const [status, settings] = await Promise.all([ww.weightStatus(), ww.weightSettings().catch(() => null)]);
      const v = status?.value ?? {};
      return {
        units: v.units ?? settings?.units ?? null,
        current: v.current ? { weight: v.current.weight, date: v.current.date } : null,
        changeSinceStart: v.start ?? null,
        changeSinceLastWeighIn: v.sinceLastWeighIn ?? null,
        goal: settings?.weightGoal ?? null,
        startWeight: settings?.weightStart ?? null,
        startDate: settings?.weightStartDate ?? null,
        weighInDay: settings?.weighInDay ?? null,
      };
    },
  }),
];
