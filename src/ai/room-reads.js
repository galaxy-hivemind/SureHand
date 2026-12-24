// Each demo room gets a few live AI reads, so one room cannot use up the quota.
import { changeRoom } from '../store.js';
import { ROOM_LIVE_READS } from './settings.js';

// Takes one of this room's live reads. Reset does not give them back.
export async function takeLiveRead(code) {
  const used = new Error('room limit');
  try {
    await changeRoom(code, (state) => {
      const reads = state.ai?.liveReads ?? 0;
      if (reads >= ROOM_LIVE_READS) throw used;
      return { ...state, ai: { liveReads: reads + 1 } };
    });
    return true;
  } catch (err) {
    if (err === used) return false;
    throw err;
  }
}
