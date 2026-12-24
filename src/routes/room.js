// The signed-in person's room: its date, scene changes and reset.
import express from 'express';
import { requireRole } from '../auth.js';
import { findScene, roomNow, startScene } from '../clock.js';
import { scenes } from '../data.js';
import { prepareDemo } from '../demo.js';
import { HttpError, changeRoom, readRoom, resetRoom } from '../store.js';

const router = express.Router();
const signedIn = requireRole();

const view = (req, { code, version, state }) => ({
  code,
  version,
  me: req.person,
  scene: state.clock.scene,
  now: roomNow(state),
  scenes,
});

router.get('/room', signedIn, async (req, res) => {
  res.json(view(req, await readRoom(req.roomCode)));
});

// Demo controls, open to every account.
router.post('/room/scene', signedIn, async (req, res) => {
  const scene = req.body?.scene;
  if (!findScene(scene)) throw new HttpError(400, 'No such scene.');
  const room = await changeRoom(req.roomCode, (state) => ({ ...state, clock: startScene(scene) }));
  res.json(view(req, room));
});

router.post('/room/reset', signedIn, async (req, res) => {
  res.json(view(req, await resetRoom(req.roomCode)));
});

// A fresh room set up for the walkthrough.
router.post('/room/prepare', signedIn, async (req, res) => {
  await resetRoom(req.roomCode);
  res.json(view(req, await changeRoom(req.roomCode, prepareDemo)));
});

export default router;
