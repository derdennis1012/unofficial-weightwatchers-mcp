/** All tool definitions, assembled from the area files. */

import '../api/index.js';
import { tools as diary } from './diary.js';
import { tools as foods } from './foods.js';
import { tools as account } from './account.js';
import { tools as recipes } from './recipes.js';
import { tools as memberFoods } from './memberfoods.js';
import { tools as meals } from './meals.js';
import { tools as favorites } from './favorites.js';
import { tools as water } from './water.js';
import { tools as activity } from './activity.js';
import { tools as weight } from './weight.js';
import { tools as raw } from './raw.js';

export const TOOLS = [...diary, ...foods, ...recipes, ...memberFoods, ...meals, ...favorites, ...water, ...activity, ...weight, ...account, ...raw];

const seen = new Set();
for (const t of TOOLS) {
  if (seen.has(t.name)) throw new Error(`duplicate tool name: ${t.name}`);
  seen.add(t.name);
}

/** [heading, predicate] in matching order; the first match wins. Used by docs/tools.md. */
export const TOOL_AREAS = [
  ['Diary', (n) => /^ww_(day|tracked|track|untrack|update_tracked|copy_tracked|frequent_and_recent)$/.test(n)],
  ['Food and points', (n) => /^ww_(search_food|calculate_points)$/.test(n)],
  ['Own recipes and WW recipes', (n) => /^ww_(\w+_my_recipes?|calculate_recipe_points|search_recipes)$/.test(n)],
  ['Own foods', (n) => /^ww_\w+_my_foods?$/.test(n)],
  ['Saved meals', (n) => /^ww_\w+_my_meals?$/.test(n)],
  ['Favorite foods', (n) => /^ww_(list|add|remove)_favorite_foods?$/.test(n)],
  ['Water', (n) => /^ww_\w+_water$/.test(n)],
  ['Activity', (n) => /^ww_(search_activity|calculate_activity_points|activity_week|log_activity|update_activity|delete_activity)$/.test(n)],
  ['Weight (read only)', (n) => n.startsWith('ww_weight_')],
  ['Account and login', (n) => /^ww_(status|login)$/.test(n)],
  ['Raw API access', (n) => n.startsWith('ww_api_')],
];

/** Area heading of a tool name. */
export function toolArea(name) {
  const area = TOOL_AREAS.find(([, test]) => test(name));
  if (!area) throw new Error(`tool ${name} matches no area; add one to TOOL_AREAS`);
  return area[0];
}

/** 'read-only' | 'write' | 'destructive', from the MCP annotations. */
export function toolAccess(t) {
  if (t.annotations.readOnlyHint) return 'read-only';
  return t.annotations.destructiveHint ? 'destructive' : 'write';
}
