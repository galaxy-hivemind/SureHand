// "Add work": show some evidence, then tick or cross each skill that was found.
import { busy } from './actions.js';
import { applianceArt, tradeClass } from './art.js';
import { el, post, showError, t } from './common.js';
import { icon } from './icons.js';
import { shrink } from './photo.js';
import { recorderWidget } from './record.js';
import { card } from './shell.js';
import { chip, meter, note, toast } from './ui.js';

const MAX_PHOTOS = 3;
const SOURCE_ICONS = { voice: 'mic', text: 'keyboard', photo: 'camera', manual: 'check' };

let saved = null; // the changes to show once after saving
let byHand = false; // open the manual list

async function save(context, body) {
  const { changes } = await context.call('/workers/me/skills', { ...post(body), method: 'PATCH' });
  // Discard sends nothing to add, so there is nothing to report.
  saved = body.add.length ? changes : null;
  if (saved) toast(t('work.saved'));
  byHand = false;
  await context.refresh();
  window.scrollTo(0, 0); // the result is at the top
}

const way = (iconName, title, ...children) =>
  el('div', { class: 'way' }, el('h3', {}, icon(iconName), title), ...children);

function inputCard(data, context) {
  const recorder = recorderWidget(() => update());
  const typed = el('textarea', {
    rows: 3, maxlength: 1000, 'aria-label': t('work.type'), placeholder: t('work.type_hint'), oninput: () => update(),
  });
  const photos = el('input', {
    type: 'file', accept: 'image/*', multiple: true, class: 'hidden-input',
    onchange: () => {
      thumbs.replaceChildren(...[...photos.files].slice(0, MAX_PHOTOS).map((f) =>
        el('img', { src: URL.createObjectURL(f), alt: '' })));
      update();
    },
  });
  const thumbs = el('div', { class: 'thumbs' });
  const reading = el('div', { class: 'reading', role: 'status', hidden: true },
    el('span', { class: 'scan' }), el('p', {}, t('work.reading')));
  const submit = el('button', { type: 'button', class: 'block', disabled: true }, icon('next'), t('work.read'));
  const failed = el('div', { hidden: true, role: 'alert' });
  const update = () => { submit.disabled = !(recorder.blob || typed.value.trim() || photos.files.length); };

  submit.addEventListener('click', async () => {
    busy(submit, true);
    reading.hidden = false;
    failed.hidden = true;
    try {
      const form = new FormData();
      if (typed.value.trim()) form.append('note', typed.value.trim());
      if (recorder.blob) form.append('audio', recorder.blob, 'voice');
      for (const f of [...photos.files].slice(0, MAX_PHOTOS)) form.append('photos', await shrink(f), 'photo.jpg');
      const result = await context.call('/workers/me/evidence', { method: 'POST', body: form });
      showError(null);
      if (!result.manual) {
        await context.refresh();
        window.scrollTo(0, 0); // the skills found are at the top
        return;
      }
      // Nothing is redrawn, so the note and recording stay for another try.
      byHand = true;
      failed.replaceChildren(note('warn', 'alert',
        el('strong', {}, t('work.not_read')), ' ', t(`work.reason.${result.reason}`)));
      failed.hidden = false;
      document.querySelector('#by-hand').open = true;
    } catch (error) {
      toast(error.message, 'bad');
    }
    reading.hidden = true;
    busy(submit, false);
    update();
  });

  return card(t('work.show'),
    way('mic', t('work.voice'), recorder.node),
    way('camera', t('work.photos', { count: MAX_PHOTOS }),
      el('label', { class: 'drop' }, photos, icon('camera'), el('span', {}, t('work.add_photos'))), thumbs),
    way('keyboard', t('work.type'), typed,
      data.sample && el('button', {
        type: 'button', class: 'ghost small',
        onclick: () => { typed.value = data.sample; update(); },
      }, t('work.sample'))),
    submit, reading, failed);
}

function draftCard(draft, context) {
  const open = draft.suggestions.filter((s) => !s.already);
  const choice = new Map(); // skill -> true (tick) or false (cross)
  const saveButton = el('button', { type: 'button', disabled: open.length > 0 }, icon('check'), t('work.save'));
  const discard = el('button', { type: 'button', class: 'secondary' }, t(open.length ? 'work.discard' : 'work.done'));
  const send = (add, control) => {
    saveButton.disabled = discard.disabled = true;
    busy(control, true);
    saved = null;
    return save(context, { draft: draft.id, add }).catch((error) => {
      toast(error.message, 'bad');
      busy(control, false);
      saveButton.disabled = discard.disabled = false;
    });
  };
  saveButton.addEventListener('click', () =>
    send(open.filter((s) => choice.get(s.skill)).map((s) => s.skill), saveButton));
  discard.addEventListener('click', () => send([], discard));

  const answer = (suggestion) => {
    const buttons = [true, false].map((value) =>
      el('button', {
        type: 'button', class: value ? 'yes' : 'no', 'aria-pressed': 'false',
        onclick: () => {
          choice.set(suggestion.skill, value);
          buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === (value ? 0 : 1))));
          saveButton.disabled = choice.size < open.length;
        },
      }, icon(value ? 'check' : 'x'), t(value ? 'work.yes' : 'work.no')));
    return el('div', { class: 'toggle', role: 'group', 'aria-label': suggestion.name }, buttons);
  };

  return card(t('work.found'),
    draft.from === 'recorded'
      ? el('p', {}, chip(t('work.recorded'), 'info'))
      : el('p', { class: 'muted' }, t('work.read_by', { model: draft.model })),
    el('p', { class: 'muted' }, open.length ? t('work.confirm_help') : t('work.nothing_new')),
    el('ul', { class: 'found' }, draft.suggestions.map((s) =>
      el('li', {},
        el('div', { class: 'found-head' }, el('strong', {}, s.name),
          chip(t(`work.source.${s.source}`), 'neutral', SOURCE_ICONS[s.source])),
        el('q', {}, s.proof),
        s.confidence !== 'high' && el('p', {}, chip(t('work.unsure'), 'warn', 'alert')),
        s.already ? el('p', {}, chip(t('work.already'), 'good', 'check')) : answer(s)))),
    draft.transcript && el('details', {},
      el('summary', {}, t('work.transcript', { language: draft.language })),
      el('p', {}, draft.transcript)),
    el('div', { class: 'pair' }, open.length > 0 && saveButton, discard));
}

function manualCard(data, context) {
  const boxes = data.missing.map(({ skill, name }) =>
    el('label', { class: 'check' }, el('input', { type: 'checkbox', value: skill }), el('span', {}, name)));
  const addButton = el('button', { type: 'button' }, icon('check'), t('work.save'));
  addButton.addEventListener('click', () => {
    const add = boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
    if (!add.length) return;
    busy(addButton, true);
    saved = null;
    save(context, { add }).catch((error) => { toast(error.message, 'bad'); busy(addButton, false); });
  });
  return el('section', { class: 'card' },
    el('details', { id: 'by-hand', open: byHand },
      el('summary', {}, t('work.by_hand')),
      el('p', { class: 'muted' }, t('work.by_hand_help')),
      boxes, data.missing.length ? addButton : el('p', {}, t('work.all_held'))));
}

const savedCard = (changes) =>
  el('section', { class: 'card success' },
    el('h2', {}, icon('confirm'), t('work.saved')),
    el('ul', { class: 'meters' }, changes.map((c) =>
      el('li', { class: tradeClass(c.name) }, el('span', { class: 'tile-icon' }, applianceArt(c.name)), el('span', {}, c.name),
        el('b', {}, t('work.change', { before: Math.round(c.before * 100), after: Math.round(c.after * 100) })),
        meter(Math.round(c.after * 100), c.name)))));

function render(data, context) {
  const shown = saved;
  saved = null;
  return [
    note('warn', 'lock', t('work.privacy')),
    shown && savedCard(shown),
    el('div', { class: 'cards' },
      data.draft ? draftCard(data.draft, context) : inputCard(data, context),
      manualCard(data, context)),
  ];
}

export const addWork = {
  id: 'add-work',
  label: 'menu.add_work',
  icon: 'add',
  load: (call) => call('/workers/me/evidence'),
  render,
};
