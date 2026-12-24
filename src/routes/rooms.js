import express from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import {
  HttpError, createRoom, readMedia, readRoom, roomVersion, saveMedia,
} from '../store.js';

// Vercel refuses requests over 4.5 MB; a 30-second voice note is far smaller.
export const MAX_UPLOAD_BYTES = 2_000_000;

// What browsers call recordings. Gemini's docs list audio/webm and audio/m4a but
// not audio/mp4, so the AI step must send MP4 recordings as audio/m4a.
export const AUDIO_TYPES = new Set([
  'audio/webm', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac',
  'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav',
]);

const upload = multer({
  storage: multer.memoryStorage(), // Vercel has no lasting disk
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 },
});

const router = express.Router();

// Anyone with the code may see these. The rest of the room needs a login.
const summary = ({ code, version, state, media }) => ({ code, version, scene: state.clock.scene, media });

router.post('/rooms', async (req, res) => {
  res.status(201).json(summary(await createRoom()));
});

router.get('/rooms/:code', async (req, res) => {
  res.json(summary(await readRoom(req.params.code)));
});

router.get('/rooms/:code/version', async (req, res) => {
  res.json({ version: await roomVersion(req.params.code) });
});

router.get('/rooms/:code/qr.svg', async (req, res) => {
  const { code } = await readRoom(req.params.code);
  const url = `${req.protocol}://${req.get('host')}/?room=${code}`;
  res.type('image/svg+xml').send(await QRCode.toString(url, { type: 'svg', margin: 1 }));
});

router.post('/rooms/:code/media', upload.single('file'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Send one audio file in the "file" field.');
  const mime = req.file.mimetype.split(';')[0].trim().toLowerCase();
  if (!AUDIO_TYPES.has(mime)) throw new HttpError(415, 'That is not an audio file we can play.');
  const id = await saveMedia(req.params.code, { kind: 'voice', mime, bytes: req.file.buffer });
  res.status(201).json({ id });
});

// Byte ranges matter: Safari will not play audio from a server without them.
router.get('/rooms/:code/media/:id', async (req, res) => {
  const { mime, bytes } = await readMedia(req.params.code, req.params.id);
  res.set({ 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' });
  const ranges = req.range(bytes.length);
  if (ranges === -1) {
    return res.status(416).set('Content-Range', `bytes */${bytes.length}`).end();
  }
  if (Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1) {
    const [{ start, end }] = ranges;
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
    return res.send(bytes.subarray(start, end + 1));
  }
  res.send(bytes);
});

export default router;
