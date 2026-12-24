import express from 'express';
import { publicPerson, signToken } from '../auth.js';
import { accounts } from '../data.js';
import { HttpError, readRoom } from '../store.js';

const router = express.Router();

// The login cards. The PIN is meant to be seen: these accounts are for show.
router.get('/accounts', (req, res) => {
  res.json(accounts.map(({ id, name, role, purpose, pin }) => ({ id, name, role, purpose, pin })));
});

router.post('/login', async (req, res) => {
  const { room, id, pin } = req.body ?? {};
  const { code } = await readRoom(room);
  const account = accounts.find((a) => a.id === String(id ?? '').trim().toLowerCase());
  if (!account || account.pin !== String(pin ?? '')) throw new HttpError(401, 'Wrong ID or PIN.');
  res.json({ token: await signToken({ id: account.id, room: code }), person: publicPerson(account), room: code });
});

export default router;
