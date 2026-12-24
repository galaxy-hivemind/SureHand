// Small building blocks shared by the screens.
import { stamp } from './art.js';
import { el, india, t } from './common.js';
import { icon } from './icons.js';

const NS = 'http://www.w3.org/2000/svg';

// Colour follows meaning; the words say the same thing for those who cannot see it.
const TONE = {
  proven: 'good', approved: 'good', field_trained: 'good', completed: 'good', done: 'good', had: 'good', practised: 'good',
  learning: 'warn', waiting: 'warn', requested: 'warn', offered: 'warn', watched: 'warn', posted: 'warn', proof_sent: 'warn',
  accepted: 'info', started: 'info', customer_ok: 'info', agreed: 'info',
  sent_back: 'bad', held: 'bad', cancelled: 'bad', declined: 'bad',
};

export const chip = (text, tone = 'neutral', iconName) =>
  el('span', { class: `chip ${tone}` }, iconName && icon(iconName), text);

export const statusChip = (status, label, iconName) => chip(label, TONE[status] ?? 'neutral', iconName);

export function avatar(name) {
  let hash = 0;
  for (const letter of name) hash = (hash * 31 + letter.codePointAt(0)) % 997;
  return el('span', { class: `avatar tone-${hash % 6}`, 'aria-hidden': 'true' }, name.slice(0, 1).toUpperCase());
}

export const heading = (iconName, text) => el('h2', { class: 'section' }, icon(iconName), text);

export const note = (tone, iconName, ...children) =>
  el('div', { class: `note ${tone}` }, icon(iconName), el('div', {}, ...children));

export const empty = (iconName, text, ...more) =>
  el('section', { class: 'card empty' }, icon(iconName), el('p', {}, text), ...more);

export function meter(percent, label) {
  return el('div', {
    class: 'meter', role: 'meter', 'aria-label': label,
    'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
  }, el('span', { style: `width:${percent}%` }));
}

export function ring(done, total, label) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  for (const [part, dash] of [['track', 100], ['value', total ? (done / total) * 100 : 0]]) {
    const arc = document.createElementNS(NS, 'circle');
    arc.setAttribute('class', `ring-${part}`);
    for (const [name, value] of Object.entries({ cx: 18, cy: 18, r: 15.9155, 'stroke-dasharray': `${dash} 100` })) {
      arc.setAttribute(name, value);
    }
    // An empty round-capped stroke would still draw a dot.
    if (dash > 0) svg.append(arc);
  }
  return el('div', { class: 'ring', role: 'img', 'aria-label': label }, svg,
    el('span', {}, el('b', {}, done), `/${total}`));
}

export const stat = (iconName, value, label) =>
  el('div', { class: 'stat' }, icon(iconName), el('b', {}, value), el('span', {}, label));

const day = india({ day: 'numeric' });
const month = india({ month: 'short' });
export const dateTile = (iso) =>
  el('div', { class: 'date-tile', 'aria-hidden': 'true' },
    el('b', {}, day.format(new Date(iso))), el('span', {}, month.format(new Date(iso))));

// Where something has got to: finished steps are ticked, the current one ringed.
export function steps(labels, current, bad = false) {
  return el('ol', { class: `steps${bad ? ' bad' : ''}` }, labels.map((label, index) =>
    el('li', {
      class: index < current ? 'done' : index === current ? 'now' : '',
      'aria-current': index === current && 'step',
    },
    el('span', { class: 'dot' },
      index < current ? icon('check') : bad && index === current ? icon('alert') : String(index + 1)),
    el('span', { class: 'step-label' }, label))));
}

// Created at once, so screen readers are already listening when a message lands.
const toasts = el('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
document.body.append(toasts);

export function toast(message, tone = 'good') {
  const node = el('div', { class: `toast ${tone}` }, icon(tone === 'bad' ? 'alert' : 'check'), el('span', {}, message));
  toasts.append(node);
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 250);
  }, tone === 'bad' ? 6000 : 3500);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Asks before something that cannot be undone. Resolves to true for "yes".
export function confirmSheet({ title, body, yes, no, danger }) {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: 'sheet', 'aria-labelledby': 'sheet-title' });
    let answered = false;
    const close = async (answer) => {
      if (answered) return;
      answered = true;
      dialog.classList.add('closing');
      // A hidden tab may never finish the animation, so do not wait for long.
      await Promise.race([Promise.allSettled(dialog.getAnimations().map((a) => a.finished)), wait(300)]);
      dialog.close();
      dialog.remove();
      resolve(answer);
    };
    // The sheet takes the focus, so a screen reader starts at the question and no
    // button is pre-chosen.
    dialog.append(el('div', { class: 'sheet-body', tabindex: -1, autofocus: true },
      el('h2', { id: 'sheet-title' }, title),
      body && el('p', { class: 'muted' }, body),
      el('button', { type: 'button', class: danger ? 'danger' : '', onclick: () => close(true) }, yes),
      el('button', { type: 'button', class: 'secondary', onclick: () => close(false) }, no)));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(false); });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) close(false); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

// The big moments (a quiz passed, an approval, a payment): a rubber stamp comes
// down with the word on it, and paper flies. Words for screen readers come as a
// toast or on the screen itself.
export function celebrate(word) {
  const box = el('div', { class: 'celebrate', 'aria-hidden': 'true' },
    el('div', { class: 'rays' }),
    Array.from({ length: 18 }, (_, i) => el('i', { style: `--a:${i * 20}deg` })),
    el('div', { class: 'slam' }, stamp(word, 'green')));
  document.body.append(box);
  document.body.classList.add('thud');
  setTimeout(() => {
    box.remove();
    document.body.classList.remove('thud');
  }, 2100);
}

// Grey shapes while a screen loads. They stay invisible for the first 0.35 s.
export const skeleton = () =>
  el('div', { class: 'skeleton', 'aria-hidden': 'true' }, el('i', {}), el('i', {}), el('i', {}));

// Cross-fades to a new screen where the browser can; elsewhere just swaps it.
export function swap(update) {
  if (!document.startViewTransition || document.hidden) {
    update();
    return Promise.resolve();
  }
  const transition = document.startViewTransition(update);
  // The browser may drop a transition (hidden tab, a newer one). The update still runs.
  transition.ready.catch(() => {});
  transition.finished.catch(() => {});
  return transition.updateCallbackDone.catch(() => {});
}

// Reads text aloud with the phone's own voice. Nothing is downloaded.
export function listenButton(text) {
  if (!('speechSynthesis' in window)) return null;
  const words = el('span', {}, t('app.listen'));
  const button = el('button', { type: 'button', class: 'ghost small', 'aria-pressed': 'false' }, icon('volume'), words);
  const show = (on) => {
    button.setAttribute('aria-pressed', String(on));
    words.textContent = t(on ? 'app.stop' : 'app.listen');
  };
  button.addEventListener('click', () => {
    const playing = button.getAttribute('aria-pressed') === 'true';
    speechSynthesis.cancel();
    if (playing) return show(false);
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = 'en-IN';
    speech.rate = 0.95;
    speech.onend = speech.onerror = () => show(false);
    speechSynthesis.speak(speech);
    show(true);
  });
  return button;
}
export const hush = () => window.speechSynthesis?.cancel();
