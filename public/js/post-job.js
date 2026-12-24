// "Post a job": say or type it, check the card that comes back, post it.
import { el, post, showError, t } from './common.js';
import { recorderWidget } from './record.js';
import { card } from './shell.js';

const option = (value, text) => el('option', { value }, text);

// The job card. Filled by hand, or from a note; either way the person checks it.
function jobForm(data) {
  const trade = el('select', {}, option('', t('post.choose')), data.trades.map((x) => option(x.id, x.name)));
  const fault = el('select', {});
  const area = el('select', {}, option('', t('post.choose')), data.areas.map((x) => option(x.id, x.name)));
  const date = el('input', { type: 'date', min: data.today });
  const time = el('input', { type: 'time' });
  const labour = el('input', { type: 'number', inputmode: 'numeric', min: 100, max: 100000, step: 50 });
  const notes = el('textarea', { rows: 2, maxlength: 500 });
  const info = el('p', { class: 'muted', hidden: true });
  const missing = el('p', { class: 'warn', role: 'alert', hidden: true });
  const button = el('button', { type: 'button' }, t('post.post'));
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

  button.addEventListener('click', async () => {
    if (showMissing()) return;
    button.disabled = true;
    try {
      await data.call('/jobs', post({
        trade: trade.value, fault: fault.value || null, area: area.value,
        date: date.value, time: time.value, labourRupees: Number(labour.value), notes: notes.value,
      }));
      showError(null);
      location.hash = '#jobs';
    } catch (error) {
      showError(error);
      button.disabled = false;
    }
  });

  const field = (name, input) => el('label', {}, t(`post.${name}`), input);
  const node = card(t('post.card'), info,
    field('trade', trade), field('fault', fault), field('area', area),
    el('div', { class: 'pair' }, field('date', date), field('time', time)),
    field('labour', labour), field('notes', notes), missing, button);
  return { node, fill };
}

function render(data, context) {
  const recorder = recorderWidget(() => update());
  const note = el('textarea', { rows: 3, maxlength: 1000, oninput: () => update() });
  const read = el('button', { type: 'button', disabled: true }, t('post.read'));
  const status = el('p', { class: 'muted', hidden: true }, t('work.reading'));
  const failed = el('p', { class: 'warn', role: 'alert', hidden: true });
  const update = () => { read.disabled = !(recorder.blob || note.value.trim()); };
  const form = jobForm({ ...data, call: context.call });

  read.addEventListener('click', async () => {
    read.disabled = true;
    status.hidden = false;
    failed.hidden = true;
    try {
      const body = new FormData();
      if (note.value.trim()) body.append('note', note.value.trim());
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
      showError(error);
    }
    status.hidden = true;
    update();
  });

  return [
    el('p', { class: 'warn' }, t('work.privacy')),
    el('div', { class: 'cards' },
      card(t('post.say'), recorder.node,
        el('label', {}, el('h3', {}, t('work.type')), note),
        data.samples.map((sample) =>
          el('button', {
            type: 'button', class: 'secondary sample',
            onclick: () => { note.value = sample.text; update(); },
          }, t('post.sample', { text: sample.text }))),
        read, status, failed),
      form.node),
  ];
}

export const postJob = {
  id: 'post',
  label: 'menu.post_job',
  load: (call) => call('/jobs/new'),
  render,
};
