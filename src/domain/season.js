// Warns a worker that their quiet season is coming.
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// Month 0 to 11 in India, whatever time zone the server is in.
export const monthInIndia = (when) => new Date(Date.parse(when) + 5.5 * 3600_000).getUTCMonth();

// season 'warm' (AC) is busy in heat, 'cold' (geyser) in cool weather.
// climate: average °C by month. history: the worker's jobs by month, last year.
export function quietAhead({ season, month, climate, history }) {
  const total = history?.reduce((a, b) => a + b, 0);
  if (!season || !total) return false;
  const ahead = [2, 3, 4].map((n) => (month + n) % 12);
  const drop = climate[month] - mean(ahead.map((m) => climate[m]));
  const weatherTurns = (season === 'warm' ? drop : -drop) >= 1;
  const fewJobs = mean(ahead.map((m) => history[m])) <= 0.6 * (total / 12);
  return weatherTurns && fewJobs;
}
