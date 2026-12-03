/**
 * Friendly GET routes for the main areas. Each maps onto a tool, so validation, limits and
 * read-only handling are the tool's. `{date}` is an optional path segment; query parameters become
 * tool arguments (numbers and booleans are converted by the tool's JSON schema).
 */

export const FRIENDLY_ROUTES = [
  { path: '/v1/status', tool: 'ww_status', summary: 'Sign-in state of the server (never the token)' },
  { path: '/v1/day', date: 'date', tool: 'ww_day', summary: 'Points, targets, nutrition and weight of a day (default today)' },
  { path: '/v1/tracked', date: 'date', tool: 'ww_tracked', summary: 'Tracked foods of a day, grouped by meal' },
  { path: '/v1/water', date: 'date', tool: 'ww_get_water', summary: 'Water of a day' },
  { path: '/v1/activity', date: 'startDate', tool: 'ww_activity_week', summary: 'Exercises of the seven days from a date' },
  { path: '/v1/weight', tool: 'ww_weight_entries', summary: 'Weigh-ins, newest first (read only)' },
  { path: '/v1/weight/status', tool: 'ww_weight_status', summary: 'Current weight and change' },
  { path: '/v1/search', tool: 'ww_search_food', query: { q: 'query' }, summary: 'Food search: ?q=banana&limit=10' },
  { path: '/v1/recipes/search', tool: 'ww_search_recipes', query: { q: 'query' }, summary: 'WW recipe search: ?q=pasta' },
  { path: '/v1/recipes', tool: 'ww_list_my_recipes', summary: 'Your own recipes' },
  { path: '/v1/foods', tool: 'ww_list_my_foods', summary: 'Your own foods' },
  { path: '/v1/meals', tool: 'ww_list_my_meals', summary: 'Your saved meals' },
  { path: '/v1/favorites', tool: 'ww_list_favorite_foods', summary: 'Favorite foods' },
  { path: '/v1/frequent', tool: 'ww_frequent_and_recent', summary: 'Frequently and recently tracked foods' },
];

/**
 * Matches a request path against the friendly routes.
 * @returns {{ route: object, args: object }|null}
 */
export function matchFriendly(pathname, searchParams, properties = () => ({})) {
  for (const route of FRIENDLY_ROUTES) {
    let date;
    if (pathname !== route.path) {
      const m = route.date && pathname.startsWith(`${route.path}/`) ? pathname.slice(route.path.length + 1) : null;
      if (m === null || m.includes('/')) continue;
      date = decodeURIComponent(m);
    }
    const props = properties(route.tool);
    const args = {};
    if (date !== undefined) args[route.date] = date;
    for (const [key, value] of searchParams) {
      const name = route.query?.[key] ?? key;
      const type = props[name]?.type;
      args[name] = type === 'integer' || type === 'number' ? (value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value) : type === 'boolean' ? (value === 'true' ? true : value === 'false' ? false : value) : value;
    }
    return { route, args };
  }
  return null;
}
