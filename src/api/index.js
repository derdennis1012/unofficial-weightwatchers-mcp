/**
 * Installs the area methods onto WeightWatchers.prototype. Add a new area as ./<area>.js with
 * `Object.assign(WeightWatchers.prototype, {...})` and import it here.
 * The area modules import client.js, and client.js imports none of them: no import cycle.
 */

import './diary.js';
import './foods.js';
import './account.js';
import './recipes.js';
import './memberfoods.js';
import './meals.js';
import './favorites.js';
import './water.js';
import './weight.js';
import './activity.js';

export { TIME_OF_DAY } from './diary.js';
export { SOURCE_PATHS, DEFAULT_PROGRAM } from './foods.js';
