// The pieces of a request, and the key a saved reply is filed under.
import crypto from 'node:crypto';

// Docs list audio/m4a but not audio/mp4, which browsers call the same thing.
const GEMINI_AUDIO = { 'audio/mp4': 'audio/m4a', 'audio/x-m4a': 'audio/m4a', 'audio/x-wav': 'audio/wav' };
const media = (type, file, mime) => ({ type, data: file.bytes.toString('base64'), mime_type: mime });

export const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
export const audioPart = (file) => media('audio', file, GEMINI_AUDIO[file.mime] ?? file.mime);
export const imagePart = (file) => media('image', file, file.mime);
export const textPart = (text) => ({ type: 'text', text });
export const inputKey = (...parts) => hash(JSON.stringify(parts));
