// Shared by the rules: a refused action, and two-decimal rounding.
export class RuleError extends Error {
  expose = true;
  status = 409;
}

export function need(ok, message) {
  if (!ok) throw new RuleError(message);
}

// The small nudge makes 0.725 round up, although it is stored as 0.72499999…
export const round2 = (x) => Math.round(x * 100 + 1e-9) / 100;
