// Model names change often, so they live here.

// Tried in this order. dailyCap is our own limit per model, on top of Google's.
// On the free tier Helium took 54 s to answer "OK" and Flash-Lite about 2 s
// (measured 24 Dec 2026), so the quick one goes first.
export const MODELS = [
  { id: 'gemini-3.5-flash-lite', dailyCap: 200, timeoutMs: 30_000 },
  // thinking: Helium defaults to 'high', more than picking from a list needs.
  { id: 'gemini-helium', dailyCap: 20, timeoutMs: 75_000, thinking: 'low' },
];
export const ROOM_LIVE_READS = 8;
