// Asks Gemini, within our limits, and falls back when it cannot. It returns
// data only: nothing here can change a room.
import { GoogleGenAI } from '@google/genai';
import fs from 'node:fs';
import recordings from '../../data/ai-recordings/index.json' with { type: 'json' };
import { MODELS } from './settings.js';
import { reserveDaily } from './usage.js';

// 'live' calls Gemini; 'record' also saves the reply (on this computer only);
// 'replay' uses saved replies and never calls. No key means replay.
export function aiMode(env = process.env) {
  if (env.AI_MODE === 'replay' || !env.GEMINI_API_KEY) return 'replay';
  return env.AI_MODE === 'record' && !env.VERCEL ? 'record' : 'live'; // Vercel's disk is read-only
}

async function ask({ id, thinking, timeoutMs }, { system, input, schema }) {
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const interaction = await client.interactions.create(
    {
      model: id,
      ...(thinking && { generation_config: { thinking_level: thinking } }),
      store: false, // do not keep the request in the project's logs
      system_instruction: system,
      input,
      response_format: { type: 'text', mime_type: 'application/json', schema },
    },
    { maxRetries: 0, timeout: timeoutMs },
  );
  return interaction.output_text;
}

function check(schema, text) {
  try {
    return schema.safeParse(JSON.parse(text));
  } catch {
    return { success: false };
  }
}

// An unreadable reply gets one more try. A limit or a failure moves to the next model.
async function askModels(request) {
  let reason = 'limit';
  for (const model of MODELS) {
    let unreadable = 0;
    while (unreadable < 2 && (await reserveDaily(model))) {
      let text;
      try {
        text = await ask(model, { ...request, schema: request.jsonSchema });
      } catch (err) {
        console.error(`Gemini ${model.id} failed: ${err.status ?? err.name}`);
        reason = err.status === 429 ? 'limit' : 'unavailable';
        break;
      }
      const reply = check(request.schema, text);
      if (reply.success) return { data: reply.data, from: 'live', model: model.id };
      unreadable += 1;
    }
    if (unreadable === 2) return { data: null, reason: 'unreadable' };
  }
  return { data: null, reason };
}

function record(entry) {
  const file = new URL('../../data/ai-recordings/index.json', import.meta.url);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8')).filter((r) => r.key !== entry.key);
  fs.writeFileSync(file, `${JSON.stringify([...saved, entry], null, 2)}\n`);
}

export const savedReplies = recordings;

// request: { kind, key, system, input, schema (zod), jsonSchema }.
// allowLive() says whether this room may use one more live read.
// Returns { data, from: 'live' | 'recorded', model } or { data: null, reason }.
export async function readWithAi(request, allowLive) {
  const mode = aiMode();
  let reason = 'no_key';
  if (mode !== 'replay') {
    if (await allowLive()) {
      const live = await askModels(request);
      if (live.data) {
        if (mode === 'record') {
          record({ kind: request.kind, key: request.key, model: live.model, reply: live.data });
        }
        return live;
      }
      reason = live.reason;
    } else {
      reason = 'room_limit';
    }
  }
  // A saved reply fits only the exact sample it was recorded from.
  const saved = savedReplies.find((r) => r.kind === request.kind && r.key === request.key);
  const reply = saved && request.schema.safeParse(saved.reply);
  if (reply?.success) return { data: reply.data, from: 'recorded', model: saved.model };
  return { data: null, reason };
}
