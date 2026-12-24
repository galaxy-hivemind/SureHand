// "Add work": show some evidence, then tick or cross each skill that was found.
import { el, post, showError, t } from './common.js';
import { recorderWidget } from './record.js';
import { card } from './shell.js';

const MAX_PHOTOS = 3;
const MAX_SIDE = 1280;

let notice = null; // shown once after saving, or when reading failed
let byHand = false; // open the manual list

// Redraws a photo smaller before upload. This also drops hidden location data.
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = el('canvas', {
    width: Math.round(bitmap.width * scale),
    height: Math.round(bitmap.height * scale),
  });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.75));
}

const percent = (x) => `${Math.round(x * 100)}%`;

async function save(context, body) {
  const { changes } = await context.call('/workers/me/skills', { ...post(body), method: 'PATCH' });
  notice = { title: t('work.saved'), lines: changes.map((c) => t('work.change', { trade: c.name, before: percent(c.before), after: percent(c.after) })) };
  byHand = false;
  await context.refresh();
}

function inputCard(data, context) {
  const recorder = recorderWidget(() => update());
  const note = el('textarea', { rows: 4, maxlength: 1000, oninput: () => update() });
  const photos = el('input', {
    type: 'file', accept: 'image/*', multiple: true,
    onchange: () => {
      thumbs.replaceChildren(...[...photos.files].slice(0, MAX_PHOTOS).map((f) =>
        el('img', { src: URL.createObjectURL(f), alt: '' })));
      update();
    },
  });
  const thumbs = el('div', { class: 'thumbs' });
  const status = el('p', { class: 'muted', hidden: true }, t('work.reading'));
  const submit = el('button', { type: 'button', disabled: true }, t('work.read'));
  const failed = el('p', { class: 'warn', role: 'alert', hidden: true });
  const update = () => { submit.disabled = !(recorder.blob || note.value.trim() || photos.files.length); };

  submit.addEventListener('click', async () => {
    submit.disabled = true;
    status.hidden = false;
    failed.hidden = true;
    try {
      const form = new FormData();
      if (note.value.trim()) form.append('note', note.value.trim());
      if (recorder.blob) form.append('audio', recorder.blob, 'voice');
      for (const f of [...photos.files].slice(0, MAX_PHOTOS)) form.append('photos', await shrink(f), 'photo.jpg');
      const result = await context.call('/workers/me/evidence', { method: 'POST', body: form });
      showError(null);
      if (!result.manual) return await context.refresh();
      // Nothing is redrawn, so the note and recording stay for another try.
      byHand = true;
      failed.replaceChildren(el('strong', {}, t('work.not_read')), ' ', t(`work.reason.${result.reason}`));
      failed.hidden = false;
      document.querySelector('#by-hand').open = true;
      status.hidden = true;
      update();
    } catch (error) {
      showError(error);
      status.hidden = true;
      update();
    }
  });

  return card(t('work.show'),
    el('h3', {}, t('work.voice')), recorder.node,
    el('label', {}, el('h3', {}, t('work.type')), note),
    data.sample && el('button', {
      type: 'button', class: 'secondary',
      onclick: () => { note.value = data.sample; update(); },
    }, t('work.sample')),
    el('label', {}, el('h3', {}, t('work.photos', { count: MAX_PHOTOS })), photos), thumbs,
    submit, status, failed);
}

function draftCard(draft, context) {
  const open = draft.suggestions.filter((s) => !s.already);
  const choice = new Map(); // skill -> true (tick) or false (cross)
  const saveButton = el('button', { type: 'button', disabled: open.length > 0 }, t('work.save'));
  const discard = el('button', { type: 'button', class: 'secondary' }, t(open.length ? 'work.discard' : 'work.done'));
  const send = (add) => {
    saveButton.disabled = discard.disabled = true;
    notice = null;
    return save(context, { draft: draft.id, add }).catch((error) => {
      showError(error);
      saveButton.disabled = discard.disabled = false;
    });
  };
  saveButton.addEventListener('click', () => send(open.filter((s) => choice.get(s.skill)).map((s) => s.skill)));
  discard.addEventListener('click', () => send([]));

  const answer = (suggestion) => {
    const buttons = [true, false].map((value) =>
      el('button', {
        type: 'button', class: 'secondary', 'aria-pressed': 'false',
        onclick: () => {
          choice.set(suggestion.skill, value);
          for (const b of buttons) {
            const on = b === buttons[value ? 0 : 1];
            b.setAttribute('aria-pressed', String(on));
            b.classList.toggle('secondary', !on);
          }
          saveButton.disabled = choice.size < open.length;
        },
      }, t(value ? 'work.yes' : 'work.no')));
    return el('div', { class: 'answer' }, buttons);
  };

  return card(t('work.found'),
    draft.from === 'recorded'
      ? el('p', {}, el('span', { class: 'status' }, t('work.recorded')))
      : el('p', { class: 'muted' }, t('work.read_by', { model: draft.model })),
    el('p', { class: 'muted' }, open.length ? t('work.confirm_help') : t('work.nothing_new')),
    el('ul', { class: 'rows' }, draft.suggestions.map((s) =>
      el('li', {},
        el('strong', {}, s.name),
        el('div', { class: 'muted' }, `“${s.proof}” · ${t(`work.source.${s.source}`)}`,
          s.confidence === 'high' ? '' : ` · ${t('work.unsure')}`),
        s.already ? el('div', { class: 'muted' }, t('work.already')) : answer(s)))),
    draft.transcript && el('details', {},
      el('summary', {}, t('work.transcript', { language: draft.language })),
      el('p', {}, draft.transcript)),
    el('div', { class: 'grid' }, open.length > 0 && saveButton, discard));
}

function manualCard(data, context) {
  const boxes = data.missing.map(({ skill, name }) =>
    el('label', { class: 'check' }, el('input', { type: 'checkbox', value: skill }), el('span', {}, name)));
  const button = el('button', { type: 'button' }, t('work.save'));
  button.addEventListener('click', () => {
    const add = boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
    if (!add.length) return;
    button.disabled = true;
    notice = null;
    save(context, { add }).catch((error) => { showError(error); button.disabled = false; });
  });
  return card(null,
    el('details', { id: 'by-hand', open: byHand },
      el('summary', {}, t('work.by_hand')),
      el('p', { class: 'muted' }, t('work.by_hand_help')),
      boxes, data.missing.length ? button : el('p', {}, t('work.all_held'))));
}

function render(data, context) {
  const shown = notice;
  notice = null;
  return [
    el('p', { class: 'warn' }, t('work.privacy')),
    shown && card(shown.title, shown.lines.map((line) => el('p', {}, line))),
    el('div', { class: 'cards' },
      data.draft ? draftCard(data.draft, context) : inputCard(data, context),
      manualCard(data, context)),
  ];
}

export const addWork = {
  id: 'add-work',
  label: 'menu.add_work',
  load: (call) => call('/workers/me/evidence'),
  render,
};
