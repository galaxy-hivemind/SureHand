// Model names change often, so they live here.

// Best first. dailyCap is our own limit per model, on top of Google's.
export const MODELS = [
  { id: 'gemini-helium', dailyCap: 20 },
  { id: 'gemini-3.5-flash-lite', dailyCap: 200 },
];
export const ROOM_LIVE_READS = 8;
export const TIMEOUT_MS = 40_000;
