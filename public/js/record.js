// A 30-second voice recorder with live level bars and playback, or a file instead.
import { el, t } from './common.js';
import { icon } from './icons.js';

const MAX_SECONDS = 30;
const BARS = 32;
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
  const caption = el('p', { class: 'mic-caption' }, t('record.start'));
  const button = el('button', { type: 'button', class: 'mic', 'aria-label': t('record.start') }, icon('mic'), icon('stop'));
  const bars = el('div', { class: 'levels', 'aria-hidden': 'true' },
    Array.from({ length: BARS }, () => el('i', {})));
  const message = el('p', { class: 'note warn', role: 'alert', hidden: true });
  const player = el('audio', { controls: true, hidden: true });
  const file = el('input', { type: 'file', accept: 'audio/*', class: 'hidden-input' });
  const node = el('div', { class: 'recorder' },
    el('div', { class: 'mic-row' }, button, el('div', {}, caption, timer)),
    bars, message, player,
    el('label', { class: 'file-link' }, file, icon('upload'), el('span', {}, t('record.or_file'))));

  const say = (text) => { message.textContent = text ?? ''; message.hidden = !text; };
  const stop = () => { if (recorder?.state === 'recording') recorder.stop(); };
  const label = (key) => {
    caption.textContent = t(key);
    button.setAttribute('aria-label', t(key));
  };

  function keep(next) {
    blob = next;
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(next);
    player.src = url;
    player.hidden = false;
    onChange();
  }

  // Bars that move with the voice, so the person can see they are heard.
  // They are only for show: if the browser cannot do it, recording still works.
  function levels(stream, audio) {
    if (!audio) return () => {};
    try {
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const heights = Array(BARS).fill(0);
      const every = setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        heights.shift();
        heights.push(samples.reduce((peak, v) => Math.max(peak, Math.abs(v - 128)), 0) / 128);
        heights.forEach((h, i) => { bars.children[i].style.transform = `scaleY(${Math.min(1, 0.08 + h * 2)})`; });
      }, 90);
      return () => clearInterval(every);
    } catch {
      return () => {};
    }
  }

  async function start() {
    say();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return say(t('record.unsupported'));
    }
    // Made here, during the tap, because iPhones only allow sound that way.
    let audio;
    try { audio = window.AudioContext && new AudioContext(); } catch { audio = undefined; }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = PREFERRED.find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32000 });
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      audio?.close();
      return say(t(error.name === 'NotAllowedError' ? 'record.blocked' : 'record.failed'));
    }
    const quiet = levels(stream, audio);
    const chunks = [];
    recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
    recorder.addEventListener('stop', () => {
      clearInterval(ticker);
      quiet();
      audio?.close();
      stream.getTracks().forEach((track) => track.stop()); // turns the microphone light off
      node.classList.remove('live');
      label('record.again');
      if (chunks.length) keep(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }));
    });
    recorder.start();
    node.classList.add('live');
    label('record.stop');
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
