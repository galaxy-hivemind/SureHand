// "Post a job": say or type it, check the card that comes back, post it.
import { busy } from './actions.js';
import { applianceArt, tradeClass } from './art.js';
import { el, post, showError, t } from './common.js';
import { icon } from './icons.js';
import { recorderWidget } from './record.js';
import { card } from './shell.js';
import { note, toast } from './ui.js';

const option = (value, text) => el('option', { value }, text);

// A choice shown as picture tiles. It behaves enough like a <select> for the form.
function tiles(legend, name, choices) {
  const inputs = choices.map((choice) => el('input', { type: 'radio', name, value: choice.value }));
  const node = el('fieldset', { class: 'field' }, el('legend', {}, legend),
    el('div', { class: 'tiles' }, choices.map((choice, i) =>
      el('label', { class: `tile ${tradeClass(choice.value)}` }, inputs[i],
        el('span', {}, applianceArt(choice.value), choice.label)))));
  return {
    node,
    classList: node.classList,
    addEventListener: (type, listener) => node.addEventListener(type, listener),
    get value() { return inputs.find((input) => input.checked)?.value ?? ''; },
    set value(next) { for (const input of inputs) input.checked = input.value === next; },
  };
}

// The job card. Filled by hand, or from a note; either way the person checks it.
function jobForm(data) {
  const trade = tiles(t('post.trade'), 'trade', data.trades.map((x) => ({ value: x.id, label: x.name })));
  const fault = el('select', {});
  const area = el('select', {}, option('', t('post.choose')), data.areas.map((x) => option(x.id, x.name)));
  const date = el('input', { type: 'date', min: data.today });
  const time = el('input', { type: 'time' });
  const labour = el('input', { type: 'number', inputmode: 'numeric', min: 100, max: 100000, step: 50 });
  const notes = el('textarea', { rows: 2, maxlength: 500 });
  const info = el('p', { class: 'note info', hidden: true });
  const missing = el('p', { class: 'note warn', role: 'alert', hidden: true });
  const submit = el('button', { type: 'button', class: 'block' }, icon('arrow'), t('post.post'));
  const required = { trade, area, date, time, labour };

  const faults = () => fault.replaceChildren(
    option('', t('post.fault_unknown')),
    ...data.faults.filter((x) => x.trade === trade.value).map((x) => option(x.id, x.name)));
  faults();

  // Says which required fields are still empty.
  function showMissing() {
    const names = Object.entries(required).filter(([, input]) => !input.value).map(([name, input]) => {
      input.classList.add('needed');
      return t(`post.${name}`);
    });
    missing.textContent = names.length ? t('post.missing', { fields: names.join(', ') }) : '';
    missing.hidden = names.length === 0;
    return names.length;
  }

  trade.addEventListener('change', faults);
  for (const input of Object.values(required)) {
    input.addEventListener('input', () => {
      input.classList.remove('needed');
      if (!missing.hidden) showMissing();
    });
  }

  function fill(result) {
    const { card: found } = result;
    trade.value = found.trade ?? '';
    faults();
    fault.value = found.fault ?? '';
    area.value = found.area ?? '';
    date.value = found.date ?? '';
    time.value = found.time ?? '';
    labour.value = found.labourRupees ?? '';
    notes.value = found.notes;
    for (const input of Object.values(required)) input.classList.remove('needed');
    info.textContent = `${result.from === 'recorded' ? t('work.recorded') : t('work.read_by', { model: result.model })}. ${t('post.check')}`;
    info.hidden = false;
    showMissing();
  }

  submit.addEventListener('click', async () => {
    if (showMissing()) return;
    busy(submit, true);
    try {
      await data.call('/jobs', post({
        trade: trade.value, fault: fault.value || null, area: area.value,
        date: date.value, time: time.value, labourRupees: Number(labour.value), notes: notes.value,
      }));
      showError(null);
      toast(t('toast.posted'));
      location.hash = '#jobs';
    } catch (error) {
      toast(error.message, 'bad');
      busy(submit, false);
    }
  });

  const field = (name, input) => el('label', { class: 'field' }, t(`post.${name}`), input);
  const node = card(t('post.card'), info,
    trade.node, field('fault', fault), field('area', area),
    el('div', { class: 'pair' }, field('date', date), field('time', time)),
    field('labour', labour), field('notes', notes), missing, submit);
  return { node, fill };
}

function render(data, context) {
  const recorder = recorderWidget(() => update());
  const typed = el('textarea', { rows: 3, maxlength: 1000, oninput: () => update() });
  const read = el('button', { type: 'button', class: 'block', disabled: true }, icon('next'), t('post.read'));
  const reading = el('div', { class: 'reading', role: 'status', hidden: true },
    el('span', { class: 'scan' }), el('p', {}, t('work.reading')));
  const failed = el('p', { class: 'note warn', role: 'alert', hidden: true });
  const update = () => { read.disabled = !(recorder.blob || typed.value.trim()); };
  const form = jobForm({ ...data, call: context.call });

  read.addEventListener('click', async () => {
    busy(read, true);
    reading.hidden = false;
    failed.hidden = true;
    try {
      const body = new FormData();
      if (typed.value.trim()) body.append('note', typed.value.trim());
      if (recorder.blob) body.append('audio', recorder.blob, 'voice');
      const result = await context.call('/jobs/read', { method: 'POST', body });
      showError(null);
      if (result.manual) {
        failed.textContent = `${t('post.not_read')} ${t(`post.reason.${result.reason}`)}`;
        failed.hidden = false;
      } else {
        form.fill(result);
        form.node.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      toast(error.message, 'bad');
    }
    reading.hidden = true;
    busy(read, false);
    update();
  });

  return [
    note('warn', 'lock', t('work.privacy')),
    el('div', { class: 'cards' },
      card(t('post.say'), recorder.node,
        el('label', { class: 'field' }, t('work.type'), typed),
        el('div', { class: 'samples' }, data.samples.map((sample) =>
          el('button', {
            type: 'button', class: 'ghost sample',
            onclick: () => { typed.value = sample.text; update(); },
          }, t('post.sample', { text: sample.text })))),
        read, reading, failed),
      form.node),
  ];
}

export const postJob = {
  id: 'post',
  label: 'menu.post_job',
  icon: 'post',
  load: (call) => call('/jobs/new'),
  render,
};
