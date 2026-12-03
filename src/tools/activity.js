/**
 * Activity tools (health tracking service on api.ww.com): search, points preview, week view, log,
 * change and delete exercises. Dates in the future are refused because the API silently stores nothing.
 */

import { z } from 'zod';
import { today } from '../core/config.js';
import { assertNotFuture } from '../api/activity.js';
import { dateSchema, defineTool, idSchema, limitSchema, shortText } from './util.js';

const timeSchema = (what) => z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'must be HH:MM or HH:MM:SS').describe(what);
const minutes = z.number().int().min(1).max(1440).describe('Duration in minutes');
const NO_FUTURE = 'The date must not be in the future: WW accepts such a call but stores nothing, so this tool refuses it.';

const slimExercise = (e) => ({
  exerciseId: e.id,
  activityId: e.activityId,
  name: e.name,
  minutes: e.minutes,
  steps: e.steps ?? 0,
  points: e.points,
  date: e.trackDate,
  time: e.trackTime,
  editable: e.isEditable ?? null,
});

const stripTags = (s) => String(s ?? '').replace(/<[^>]+>/g, '');

export const tools = [
  defineTool({
    name: 'ww_search_activity',
    kind: 'read',
    description:
      'Searches the WW activity catalogue (for example "walking", "cycling") and returns activityId, name and intensity descriptor. Use the activityId with ww_calculate_activity_points and ww_log_activity. Several entries can share a name and differ in intensity.',
    example: { query: 'walking', limit: 5 },
    schema: z.object({ query: shortText('Search text', 100), limit: limitSchema(5, 10) }),
    handler: async (a, ww) => {
      const hits = ((await ww.searchActivities(a.query, { limit: a.limit }))?.activities ?? []).slice(0, a.limit);
      const details = await Promise.allSettled(hits.map((h) => ww.activity(h._id)));
      return {
        query: a.query,
        activities: hits.map((h, i) => {
          const d = details[i].status === 'fulfilled' ? details[i].value : null;
          return {
            activityId: h._id,
            name: d?.name ?? stripTags(h._highlightResult?.name?.value),
            descriptor: d?.descriptor ?? null,
            category: d?.category ?? null,
            metValue: d?.metValue ?? null,
            isSteps: d?.isSteps ?? null,
          };
        }),
      };
    },
  }),
  defineTool({
    name: 'ww_calculate_activity_points',
    kind: 'read',
    description: 'Preview of the points a number of minutes of an activity earns on a date. Nothing is stored. Default date: today.',
    example: { activityId: 'activity-1', minutes: 30 },
    schema: z.object({
      activityId: idSchema('activityId').describe('activityId from ww_search_activity'),
      minutes,
      date: dateSchema('Date as YYYY-MM-DD, default today').optional(),
    }),
    idempotent: true,
    handler: async (a, ww) => {
      const r = await ww.calculateActivityPoints({ activityId: a.activityId, minutes: a.minutes, date: a.date ?? today() });
      return { activityId: a.activityId, minutes: a.minutes, points: r?.points ?? null };
    },
  }),
  defineTool({
    name: 'ww_activity_week',
    kind: 'read',
    description: 'Logged exercises for the seven days from a start date, with exerciseId (needed for ww_update_activity and ww_delete_activity), minutes, points and the daily totals. Default start: today.',
    example: { startDate: '2026-01-12' },
    schema: z.object({ startDate: dateSchema('First day as YYYY-MM-DD, default today').optional() }),
    handler: async (a, ww) => {
      const startDate = a.startDate ?? today();
      const r = await ww.exercisesWeekly(startDate);
      return {
        startDate,
        daily: { minutes: r?.metrics?.minutes?.dailyValues ?? {}, points: r?.metrics?.points?.dailyValues ?? {} },
        exercises: (r?.exercises ?? []).map(slimExercise),
      };
    },
  }),
  defineTool({
    name: 'ww_log_activity',
    kind: 'write',
    description: `Logs an exercise (activityId from ww_search_activity, minutes, date, optional time). ${NO_FUTURE} The API itself answers with an empty success, so the tool reads the week back and reports stored: true only if the exercise is really there. Changes the real tracking data of the account. Default date: today; default time: now for today, otherwise 12:00.`,
    example: { activityId: 'activity-1', minutes: 30, date: '2026-01-15', time: '18:00' },
    schema: z.object({
      activityId: idSchema('activityId').describe('activityId from ww_search_activity'),
      minutes,
      date: dateSchema('Date as YYYY-MM-DD, default today, not in the future').optional(),
      time: timeSchema('Start time HH:MM or HH:MM:SS, local').optional(),
    }),
    handler: async (a, ww) => {
      const date = a.date ?? today();
      assertNotFuture(date);
      const matching = (week) => (week?.exercises ?? []).filter((e) => e.activityId === a.activityId && e.trackDate === date && e.minutes === a.minutes);
      const before = matching(await ww.exercisesWeekly(date)).length;
      await ww.logExercise({ activityId: a.activityId, minutes: a.minutes, date, time: a.time });
      const after = matching(await ww.exercisesWeekly(date));
      return after.length > before
        ? { stored: true, exercise: slimExercise(after.at(-1)) }
        : { stored: false, note: 'WW answered with success but the exercise is not in the week view. Check the date.' };
    },
  }),
  defineTool({
    name: 'ww_update_activity',
    kind: 'destructive',
    description: `Changes minutes, date and time of a logged exercise (exerciseId from ww_activity_week); WW recalculates the points. Give all three values. ${NO_FUTURE}`,
    example: { exerciseId: 'exercise-1', minutes: 20, date: '2026-01-15', time: '06:00' },
    schema: z.object({
      exerciseId: idSchema('exerciseId').describe('exerciseId from ww_activity_week'),
      minutes,
      date: dateSchema('Date as YYYY-MM-DD, not in the future'),
      time: timeSchema('Start time HH:MM or HH:MM:SS'),
    }),
    handler: async (a, ww) => slimExercise(await ww.updateExercise(a.exerciseId, { minutes: a.minutes, date: a.date, time: a.time })),
  }),
  defineTool({
    name: 'ww_delete_activity',
    kind: 'destructive',
    description: 'Deletes a logged exercise (exerciseId from ww_activity_week). This removes real tracking data of the account.',
    example: { exerciseId: 'exercise-1' },
    schema: z.object({ exerciseId: idSchema('exerciseId').describe('exerciseId from ww_activity_week') }),
    handler: async (a, ww) => ww.deleteExercise(a.exerciseId),
  }),
];
