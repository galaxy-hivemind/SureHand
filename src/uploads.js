// Uploads are kept in memory: Vercel has no lasting disk.
import multer from 'multer';
import { HttpError } from './store.js';

// Vercel refuses requests over 4.5 MB; a 30-second voice note is far smaller.
export const MAX_UPLOAD_BYTES = 2_000_000;
export const MAX_NOTE = 1000;

// What browsers call recordings. Gemini's docs list audio/webm and audio/m4a but
// not audio/mp4, so the AI step sends MP4 recordings as audio/m4a.
export const AUDIO_TYPES = new Set([
  'audio/webm', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac',
  'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav',
]);
export const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const memoryUpload = (limits) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, fieldSize: 8000, ...limits },
  });

export function checkedFile({ mimetype, buffer }, allowed, message) {
  const mime = mimetype.split(';')[0].trim().toLowerCase();
  if (!allowed.has(mime)) throw new HttpError(415, message);
  return { mime, bytes: buffer };
}

// The typed note and the recording, if either was sent.
export function noteAndAudio(req, audioFile) {
  const note = String(req.body?.note ?? '').trim();
  const audio = audioFile && checkedFile(audioFile, AUDIO_TYPES, 'That is not an audio file we can read.');
  if (note.length > MAX_NOTE) throw new HttpError(400, `Keep the note under ${MAX_NOTE} characters.`);
  return { note, audio };
}
