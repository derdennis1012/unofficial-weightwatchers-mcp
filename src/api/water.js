/** Water: read, set (an upsert that replaces the day's value) and clear. */

import { WeightWatchers } from '../core/client.js';
import { assertDate } from '../core/validate.js';

Object.assign(WeightWatchers.prototype, {
  /** Water of a day; the API answers with an empty object when nothing is logged. */
  async water(date) {
    return this.call(`api/v1/cmx/members/~/water/${assertDate(date)}`);
  },

  /** Sets the day's water to `amount` servings of `servingSize` `unit`. Replaces, does not add. */
  async setWater(date, { amount, servingSize = 250, unit = 'ml' }) {
    return this.call(`api/v1/cmx/members/~/water/${assertDate(date)}`, { method: 'POST', body: { amount, unit, servingSize } });
  },

  async deleteWater(date) {
    await this.call(`api/v1/cmx/members/~/water/${assertDate(date)}`, { method: 'DELETE' });
    return { cleared: date };
  },
});
