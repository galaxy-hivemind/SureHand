// A 30-second voice recorder with playback, or a file instead.
import { el, t } from './common.js';

const MAX_SECONDS = 30;
// AAC in MP4 first, because every phone and laptop can play it back.
const PREFERRED = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
const clock = (seconds) => `0:${String(seconds).padStart(2, '0')} / 0:${MAX_SECONDS}`;

// Returns { node, blob }. onChange runs when there is a new recording or file.
export function recorderWidget(onChange = () => {}) {
  let recorder;
  let ticker;
  let blob = null;
  let url;

  const timer = el('p', { class: 'timer' }, clock(0));
  const button = el('button', { type: 'button', class: 'secondary' }, t('record.start'));
  const message = el('p', { class: 'warn', hidden: true });
  const player = el('audio', { controls: true, hidden: true });
  const file = el('input', { type: 'file', accept: 'audio/*' });
  const node = el('div', {}, timer, button, message,
    el('label', {}, t('record.or_file'), file), player);

  const say = (text) => { message.textContent = text ?? ''; message.hidden = !text; };
  const stop = () => { if (recorder?.state === 'recording') recorder.stop(); };

  function keep(next) {
    blob = next;
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(next);
    player.src = url;
    player.hidden = false;
    onChange();
  }

  async function start() {
    say();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return say(t('record.unsupported'));
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = PREFERRED.find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32000 });
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      return say(t(error.name === 'NotAllowedError' ? 'record.blocked' : 'record.failed'));
    }
    const chunks = [];
    recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
    recorder.addEventListener('stop', () => {
      clearInterval(ticker);
      stream.getTracks().forEach((track) => track.stop()); // turns the microphone light off
      button.textContent = t('record.again');
      if (chunks.length) keep(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }));
    });
    recorder.start();
    button.textContent = t('record.stop');
    const started = Date.now();
    timer.textContent = clock(0);
    ticker = setInterval(() => {
      const seconds = Math.min(MAX_SECONDS, Math.floor((Date.now() - started) / 1000));
      timer.textContent = clock(seconds);
      // Stop at the limit, or if the person has left this screen.
      if (seconds >= MAX_SECONDS || !node.isConnected) stop();
    }, 200);
  }

  button.addEventListener('click', () => (recorder?.state === 'recording' ? stop() : start()));
  file.addEventListener('change', () => { if (file.files[0]) keep(file.files[0]); });
  return { node, get blob() { return blob; } };
}
