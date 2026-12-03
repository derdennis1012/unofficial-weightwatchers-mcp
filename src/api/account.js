/** Account: profile options and connected health providers. */

import { WeightWatchers } from '../core/client.js';

Object.assign(WeightWatchers.prototype, {
  async profileOptions() {
    return this.call('api/v1/cmx/profile-options');
  },

  async healthProviders() {
    return this.call('https://api.ww.com/v1/health-tracking/providers/summary');
  },
});
