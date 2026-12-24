import { $, api, roomFromUrl, showError, watchRoom } from './common.js';

const code = roomFromUrl();
const MAX_SECONDS = 30;
// AAC in MP4 first, because every phone and laptop can play it back.
const PREFERRED = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

let recorder;
let ticker;
let pending; // the recording or file waiting to be saved
let previewUrl;

const size = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`;
const format = (type) => type.split(';')[0];
const clock = (seconds) => { $('#timer').textContent = `0:${String(seconds).padStart(2, '0')} / 0:30`; };

function preview(blob) {
  pending = blob;
  URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(blob);
  $('#player').src = previewUrl;
  $('#info').textContent = `${format(blob.type) || 'unknown format'} · ${size(blob.size)}`;
  $('#preview').hidden = false;
}

function note(text) {
  $('#mic-note').textContent = text;
  $('#mic-note').hidden = !text;
}

async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = PREFERRED.find((type) => MediaRecorder.isTypeSupported(type));
  const chunks = [];
  recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32000 });
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  recorder.onstop = () => {
    clearInterval(ticker);
    stream.getTracks().forEach((track) => track.stop()); // turn the microphone light off
    $('#record').textContent = 'Record again';
    preview(new Blob(chunks, { type: recorder.mimeType || mimeType }));
  };
  recorder.start();
  const started = Date.now();
  clock(0);
  ticker = setInterval(() => {
    const seconds = Math.floor((Date.now() - started) / 1000);
    clock(Math.min(seconds, MAX_SECONDS));
    if (seconds >= MAX_SECONDS && recorder.state === 'recording') recorder.stop();
  }, 250);
  $('#preview').hidden = true;
  $('#record').textContent = 'Stop';
}

$('#record').addEventListener('click', async () => {
  if (recorder?.state === 'recording') return recorder.stop();
  try {
    await startRecording();
    note('');
  } catch (error) {
    note(error.name === 'NotAllowedError'
      ? 'The microphone is blocked. Allow it in the browser, or choose a file instead.'
      : 'The microphone did not start. Choose a file instead.');
  }
});

$('#file').addEventListener('change', (event) => {
  if (event.target.files[0]) preview(event.target.files[0]);
});

$('#save').addEventListener('click', async () => {
  const button = $('#save');
  button.disabled = true;
  try {
    const form = new FormData();
    form.append('file', pending, 'note');
    await api(`/rooms/${code}/media`, { method: 'POST', body: form });
    $('#preview').hidden = true;
    showError(null);
    await refresh();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
});

// Adds new recordings and leaves existing players alone, so playback is not cut off.
function renderList(media) {
  const list = $('#list');
  const ids = new Set(media.map((item) => item.id));
  for (const row of [...list.children]) if (!ids.has(row.dataset.id)) row.remove();
  media.forEach((item, index) => {
    if (list.querySelector(`[data-id="${item.id}"]`)) return;
    const row = document.createElement('li');
    row.dataset.id = item.id;
    const title = document.createElement('p');
    title.textContent = `Recording ${index + 1} · ${item.mime} · ${size(item.size)}`;
    const player = document.createElement('audio');
    player.controls = true;
    player.preload = 'metadata';
    player.src = `/api/rooms/${code}/media/${item.id}`;
    row.append(title, player);
    if (!player.canPlayType(item.mime)) {
      const warning = document.createElement('p');
      warning.className = 'error';
      warning.textContent = `This device may not be able to play ${item.mime}.`;
      row.append(warning);
    }
    list.append(row);
  });
  $('#empty').hidden = media.length > 0;
}

async function refresh() {
  const room = await api(`/rooms/${code}`);
  renderList(room.media);
  return room;
}

async function start() {
  if (!code) throw new Error('Open the recorder from a demo room.');
  const room = await refresh();
  $('#tools').hidden = false;
  $('#back').href = `/index.html?room=${room.code}`;
  if (!window.isSecureContext || !navigator.mediaDevices || !window.MediaRecorder) {
    $('#record').disabled = true;
    note('Recording needs an https address. Use the deployed link, or choose a file.');
  }
  watchRoom(code, room.version, refresh);
}

start().catch(showError);
