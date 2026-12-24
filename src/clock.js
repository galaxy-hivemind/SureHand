// The room's date. Demo scenes set it; it then ticks along with real time, so
// that things like a 15-minute offer still run out. Rules get `now` from here.
import { scenes } from './data.js';

export const findScene = (id) => scenes.find((scene) => scene.id === id);

export const startScene = (id, realNow = Date.now()) => ({ scene: id, since: realNow });

export function roomNow(state, realNow = Date.now()) {
  const { scene, since } = state.clock;
  return new Date(Date.parse(findScene(scene).at) + (realNow - since)).toISOString();
}
