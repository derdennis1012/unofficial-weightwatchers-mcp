/** Input checks shared by the API methods, so library users get the same protection as tool callers. */

/** Returns `date` when it is a real calendar date in YYYY-MM-DD form, otherwise throws. */
export function assertDate(date, what = 'date') {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const d = new Date(`${date}T12:00:00Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date) return date;
  }
  throw new Error(`Invalid ${what}: expected a real calendar date as YYYY-MM-DD.`);
}
