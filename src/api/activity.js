/**
 * Activity: search, points preview, log, change and delete exercises (health tracking service on
 * api.ww.com). Steps and sleep are not verified (docs/api.md) and have no method here.
 */

import { WeightWatchers } from '../core/client.js';
import { assertDate } from '../core/validate.js';
import { today } from '../core/config.js';
import { DEFAULT_PROGRAM } from './foods.js';

const HTS = 'https://api.ww.com/v1/health-tracking';
const enc = encodeURIComponent;

/**
 * The API answers `{}` for an exercise on a future date and silently stores nothing, so refuse it
 * before the call.
 */
export function assertNotFuture(date, now = new Date()) {
  assertDate(date);
  if (date > today(now)) {
    throw new Error(`Activity dates in the future are not accepted (${date} is after ${today(now)}): WW answers with success but stores nothing.`);
  }
}

/** HH:MM or HH:MM:SS -> HH:MM:SS. */
export function normalizeTime(time) {
  return /^\d{2}:\d{2}$/.test(time) ? `${time}:00` : time;
}

/** Time for a new exercise when none was given: now for today, noon otherwise (never in the future). */
export function defaultTime(date, now = new Date()) {
  if (date !== today(now)) return '12:00:00';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(now.getHours())}:${p(now.getMinutes())}:00`;
}

Object.assign(WeightWatchers.prototype, {
  /** Activity catalogue search (segmented search on the cmx host). */
  async searchActivities(query, { limit = 10, program = DEFAULT_PROGRAM } = {}) {
    return this.call('api/v6/search/segmented', { query: { query, searchIndex: 'activities', hitsPerPage: limit, program } });
  },

  async activity(id) {
    return this.call(`${HTS}/activities/${enc(id)}`);
  },

  /** Points for minutes of an activity on a date. Nothing is stored. */
  async calculateActivityPoints({ activityId, minutes, date = today() }) {
    assertDate(date);
    return this.call(`${HTS}/calculate-points/activity`, { method: 'POST', body: { activityId, minutes, date } });
  },

  /** Seven days from `startDate` with the logged exercises and daily metrics. */
  async exercisesWeekly(startDate) {
    return this.call(`${HTS}/exercises/weekly`, { query: { startDate: assertDate(startDate, 'startDate') } });
  },

  /** Logs an exercise. The API answers `{}`; read it back with exercisesWeekly. Refuses future dates. */
  async logExercise({ activityId, minutes, date, time }) {
    assertNotFuture(date);
    await this.call(`${HTS}/exercises`, {
      method: 'POST',
      body: { activityId, minutes, trackDate: date, trackTime: normalizeTime(time ?? defaultTime(date)) },
    });
    return { activityId, minutes, date };
  },

  /** Changes minutes, date and time of a logged exercise. Refuses future dates. */
  async updateExercise(id, { minutes, date, time }) {
    assertNotFuture(date);
    return this.call(`${HTS}/exercises/${enc(id)}`, {
      method: 'PATCH',
      body: { minutes, trackDate: date, trackTime: normalizeTime(time) },
    });
  },

  async deleteExercise(id) {
    await this.call(`${HTS}/exercises/${enc(id)}`, { method: 'DELETE' });
    return { deleted: id };
  },
});
