// Which trade to learn next.
import { matchScore } from './match.js';
import { round2 } from './rule.js';

export const WEIGHTS = { match: 0.4, demand: 0.3, ease: 0.2, pay: 0.1 };

export const optionScore = (parts) =>
  Object.entries(WEIGHTS).reduce((sum, [name, weight]) => sum + weight * parts[name], 0);

// Trades the worker does not already have, best first. A trade whose skill list
// is not approved yet is shown, but locked.
export function rankOptions({ confirmed, held, trades }) {
  return trades
    .filter((trade) => !held.includes(trade.id))
    .map((trade) => {
      const parts = {
        match: matchScore(confirmed, trade.skills),
        demand: trade.demand,
        ease: trade.ease,
        pay: trade.pay,
      };
      return {
        trade: trade.id,
        ...parts,
        score: round2(optionScore(parts)),
        estimates: trade.estimates,
        locked: trade.listReview !== 'approved',
      };
    })
    .sort((a, b) => b.score - a.score);
}
