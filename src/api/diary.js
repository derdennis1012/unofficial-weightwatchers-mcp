/** Diary: day summary, tracked foods, tracking and untracking. */

import { WeightWatchers } from '../core/client.js';
import { assertDate } from '../core/validate.js';

/** Meal slots of the WW app. */
export const TIME_OF_DAY = ['morning', 'midday', 'evening', 'anytime'];

Object.assign(WeightWatchers.prototype, {
  /** Summary of a day: points, targets, nutrition, weight. */
  async daySummary(date) {
    return this.call(`api/v4/cmx/operations/composed/members/~/my-day-summary/${assertDate(date)}`, {
      query: { noNegativeWeeklies: false, useHTS: true },
    });
  },

  /** Complete day including the tracked foods (v3). */
  async day(date) {
    return this.call(`api/v3/cmx/operations/composed/members/~/my-day/${assertDate(date)}`);
  },

  /** Tracked entries of a day, grouped by slot. `today.trackedFoods` holds morning/midday/evening/anytime. */
  async tracked(date) {
    const d = await this.day(date);
    const slots = d?.today?.trackedFoods ?? {};
    const meals = {};
    let totalPoints = 0;
    for (const slot of TIME_OF_DAY) {
      const list = Array.isArray(slots[slot]) ? slots[slot] : [];
      meals[slot] = list.map((f) => {
        totalPoints += f.points ?? 0;
        return {
          entryId: f.entryId ?? null,
          foodId: f._id ?? null,
          versionId: f.versionId ?? null,
          name: f.name ?? f._displayName ?? null,
          points: f.points ?? null,
          portionId: f.portionId ?? null,
          portionSize: f.portionSize ?? null,
          portionName: f.portionName ?? null,
          sourceType: f.sourceType ?? null,
        };
      });
    }
    return { date, totalPoints, meals };
  },

  /** Creates diary entries for a day. Items are food references or quick adds (see ww_track). */
  async track(date, items) {
    const arr = Array.isArray(items) ? items : [items];
    await this.call(`api/v3/cmx/members/~/trackedFoods/${assertDate(date)}`, { method: 'POST', body: arr });
    return { tracked: arr.length, date };
  },

  /** Removes entries of a day again. Entries are { entryId, isQuickAdd } or plain entry IDs. */
  async untrack(date, entries) {
    const arr = (Array.isArray(entries) ? entries : [entries]).map((e) => (typeof e === 'string' ? { entryId: e, isQuickAdd: false } : e));
    await this.call(`api/v3/cmx/members/~/trackedFoods/${assertDate(date)}`, { method: 'DELETE', body: arr });
    return { untracked: arr.length, date };
  },

  /**
   * Edits entries of a day (PATCH). Each entry is the tracked item plus `entryId`
   * ({ entryId, _id, versionId, sourceType, portionId, portionSize, timeOfDay }); the response is empty.
   */
  async updateTracked(date, entries) {
    const arr = Array.isArray(entries) ? entries : [entries];
    await this.call(`api/v3/cmx/members/~/trackedFoods/${assertDate(date)}`, { method: 'PATCH', body: arr });
    return { updated: arr.length, date };
  },

  /**
   * Copies tracked entries from one day to another. There is no copy endpoint: this reads the source
   * day (my-day) and tracks the entries again on the target day (read + POST, two separate steps, not
   * atomic). Quick adds are copied by name and points. `slot` limits the source to one meal slot,
   * `toSlot` puts everything into another slot, `entryIds` picks single entries.
   */
  async copyTracked({ fromDate, toDate, slot, toSlot, entryIds }) {
    assertDate(toDate, 'toDate');
    const source = await this.tracked(assertDate(fromDate, 'fromDate'));
    const wanted = entryIds ? new Set(entryIds) : null;
    const items = [];
    const skipped = [];
    for (const [mealSlot, list] of Object.entries(source.meals)) {
      if (slot && slot !== mealSlot) continue;
      for (const e of list) {
        if (wanted && !wanted.has(e.entryId)) continue;
        const timeOfDay = toSlot ?? mealSlot;
        if (e.foodId && e.versionId) {
          items.push({
            _id: e.foodId,
            versionId: e.versionId,
            sourceType: e.sourceType,
            ...(e.portionId ? { portionId: e.portionId } : {}),
            portionSize: e.portionSize,
            timeOfDay,
            name: e.name,
          });
        } else if (e.name && typeof e.points === 'number') {
          items.push({ name: e.name, points: e.points, timeOfDay, isQuickAdd: true });
        } else {
          skipped.push({ entryId: e.entryId, name: e.name, reason: 'no food reference and no points' });
        }
      }
    }
    if (wanted) {
      const found = new Set(Object.values(source.meals).flat().map((e) => e.entryId));
      for (const id of wanted) if (!found.has(id)) skipped.push({ entryId: id, name: null, reason: `not on ${fromDate}` });
    }
    if (items.length) await this.track(toDate, items);
    return { fromDate, toDate, copied: items.length, skipped };
  },

  /** One tracked entry with all details. */
  async trackedEntry(date, entryId) {
    return this.call(`api/v3/cmx/members/~/trackedFoods/${assertDate(date)}/${encodeURIComponent(entryId)}`, { query: { fullDetails: true } });
  },

  /** Frequently and recently tracked entries: the fastest source, they already carry id, versionId and portionId. */
  async frequentAndRecent() {
    return this.call('api/v3/cmx/operations/composed/members/~/frequent-and-recent');
  },
});
