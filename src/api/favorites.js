/** Favorite foods: list, add, remove. */

import { WeightWatchers } from '../core/client.js';
import { DEFAULT_PROGRAM } from './foods.js';

const enc = encodeURIComponent;

Object.assign(WeightWatchers.prototype, {
  async favoriteFoods({ limit = 25, offset = 0, sourceType, program = DEFAULT_PROGRAM } = {}) {
    return this.call('api/v3/cmx/operations/composed/members/~/lists/favorite', { query: { program, limit, offset, sourceType } });
  },

  /** Adds a food with the portion and quantity it should have as a favorite. */
  async addFavoriteFood({ id, versionId, portionId, sourceType, quantity = 1 }) {
    return this.call('api/v3/cmx/members/~/favorite-foods', {
      method: 'POST',
      body: { _id: id, versionId, portionId, sourceType, quantity },
    });
  },

  /** `favoriteEntryId` is the entry ID of the favorite, not the food ID. */
  async removeFavoriteFood({ id, sourceType, favoriteEntryId }) {
    await this.call(`api/v3/cmx/members/~/favorite-foods/${enc(id)}/${enc(sourceType)}/${enc(favoriteEntryId)}`, { method: 'DELETE' });
    return { removed: favoriteEntryId };
  },
});
