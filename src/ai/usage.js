import { getDb } from '../db.js';

// Google's daily quotas reset at midnight Pacific time.
const quotaDay = (realNow) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(realNow);

// Counts one call to a model today. False once our own cap is reached.
export async function reserveDaily({ id, dailyCap }, realNow = Date.now()) {
  const db = await getDb();
  const { changed } = await db.query(
    `insert into ai_usage (day, model, calls) values ($1, $2, 1)
     on conflict (day, model) do update set calls = ai_usage.calls + 1 where ai_usage.calls < $3`,
    [quotaDay(realNow), id, dailyCap],
  );
  return changed === 1;
}
