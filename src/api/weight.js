/** Weight: read only. Writing a weigh-in is not verified (docs/api.md) and has no method here. */

import { WeightWatchers } from '../core/client.js';

Object.assign(WeightWatchers.prototype, {
  /** All weigh-ins, as stored by WW (sorted by the caller). */
  async weightEntries() {
    return this.call('api/v1/cmx/members/~/weightEntries');
  },

  /** Current weight, start and change since the last weigh-in. */
  async weightStatus() {
    return this.call('https://api.ww.com/v1/weights/track/status');
  },

  /** Weigh-in day, goal, start weight and units. */
  async weightSettings() {
    return this.call('api/v3/cmx/members/~/settings/weight');
  },
});
