// One live job: where it has got to, and what this person can do with it.
import { el, post, rupees, showError, t } from './common.js';
import { jobLine, jobTitle } from './jobs.js';
import { shrink } from './photo.js';
import { card } from './shell.js';

// Runs one request, then redraws. The buttons stay off while it runs.
function doing(context, request) {
  return async (event) => {
    const control = event.currentTarget;
    control.disabled = true;
    try {
      await request();
      showError(null);
      await context.refresh();
    } catch (error) {
      showError(error);
      control.disabled = false;
    }
  };
}

const button = (label, onclick, secondary = false) =>
  el('button', { type: 'button', class: secondary ? 'secondary' : '', onclick }, t(label));

// Two taps, for steps that cannot be undone.
function careful(label, onclick) {
  let armed = false;
  const node = button(label, (event) => {
    if (armed) return onclick(event);
    armed = true;
    node.textContent = t('jobs.tap_again');
    setTimeout(() => { armed = false; node.textContent = t(label); }, 4000);
  }, true);
  return node;
}

function candidate(person, job, context) {
  return el('li', {},
    el('strong', {}, person.name), ' ',
    person.badge === 'new' && el('span', { class: 'status' }, t('jobs.new_badge')),
    el('div', {}, t(`reason.${person.reason.key}`, person.reason)),
    el('div', { class: 'muted' },
      [t('jobs.km', { km: person.km }), rupees(person.usualRate * 100),
        person.reason.key !== 'on_time' && t('worker.on_time', { onTime: person.onTime, accepted: person.accepted })]
        .filter(Boolean).join(' · ')),
    el('details', {},
      el('summary', {}, t('jobs.profile', { name: person.name })),
      el('p', {}, `${person.about} · ${person.area}`),
      el('p', {}, `${t(`status.${person.status}`)} · ${t('worker.verified_jobs', { count: person.verifiedJobs })}`),
      el('ul', { class: 'chips' }, person.skills.map((skill) => el('li', {}, skill)))),
    button('jobs.offer', doing(context, () => context.call(`/jobs/${job.id}/offers`, post({ workerId: person.id }))), true));
}

const choose = (job, context) => [
  el('h3', {}, t('jobs.choose_worker')),
  job.candidates.length
    ? el('ol', { class: 'rows' }, job.candidates.map((person) => candidate(person, job, context)))
    : el('p', {}, t('jobs.no_workers')),
  job.leftOut.length > 0 && el('details', {},
    el('summary', {}, t('jobs.left_out')),
    el('ul', {}, job.leftOut.map((p) => el('li', {}, `${p.name}: ${t(`jobs.why.${p.why}`, { km: p.km })}`)))),
];

const photos = (job) => (job.photos.before || job.photos.after) && el('div', { class: 'photos' },
  ['before', 'after'].map((kind) => job.photos[kind] && el('figure', {},
    el('img', { src: job.photos[kind], alt: t(`jobs.photo.${kind}`) }),
    el('figcaption', { class: 'muted' }, t(`jobs.photo.${kind}`)))));

const check = (result) => el('div', { class: result.result === 'match' ? '' : 'warn' },
  el('strong', {}, `${t('jobs.check_title')}: ${t(`jobs.check.${result.result}`)}`),
  result.from === 'recorded' && el('span', {}, ` · ${t('work.recorded')}`),
  result.reasons.map((reason) => el('div', {}, reason)),
  el('div', { class: 'muted' }, t('jobs.check_advice')));

// Before or after: take or choose a photo, or use the staged sample.
function addPhoto(job, kind, context) {
  const send = async (blob) => {
    const form = new FormData();
    form.append('kind', kind);
    form.append('photo', blob, 'photo.jpg');
    await context.call(`/jobs/${job.id}/media`, { method: 'POST', body: form });
  };
  const label = job.photos[kind] ? `jobs.replace.${kind}` : `jobs.add.${kind}`;
  return el('div', {},
    el('label', {}, el('h3', {}, t(label)),
      el('input', {
        type: 'file', accept: 'image/*',
        onchange: (event) => {
          const [file] = event.currentTarget.files;
          if (file) return doing(context, async () => send(await shrink(file)))(event);
        },
      })),
    button('jobs.sample_photo', doing(context, async () => {
      const sample = await fetch(`/samples/geyser-${kind}.jpg`);
      await send(await sample.blob()); // sent as it is, so its recorded check still fits
    }), true));
}

function money(job, role) {
  if (role === 'customer') return null;
  if (!job.split) return job.held && el('p', {}, t('jobs.held_money', { amount: rupees(job.held) }));
  const { contractorPays, worker, trainer, platform } = job.split;
  const rows = role === 'contractor'
    ? [['paid', contractorPays], ['worker', worker], ['trainer', trainer], ['platform', platform]].filter(([, x]) => x)
    : [['yours', worker]];
  return el('div', {},
    el('h3', {}, t('jobs.payment')),
    el('dl', { class: 'facts' }, rows.flatMap(([name, amount]) => [el('dt', {}, t(`jobs.split.${name}`)), el('dd', {}, rupees(amount))])));
}

function controls(job, context) {
  const can = (name) => job.actions.includes(name);
  const status = (to, extra) => doing(context, () => context.call(`/jobs/${job.id}/status`, post({ to, ...extra })));
  const respond = (accept) => doing(context, () => context.call(`/offers/${job.id}/respond`, post({ accept })));
  const holdReason = job.photoCheck?.result === 'mismatch' ? 'mismatch' : 'complaint';
  return [
    can('accept') && el('div', { class: 'answer' }, button('jobs.accept', respond(true)), button('jobs.decline', respond(false), true)),
    (can('before_photo') || can('after_photo')) && el('p', { class: 'warn' }, t('work.privacy')),
    can('before_photo') && addPhoto(job, 'before', context),
    can('start') && button('jobs.start', status('started')),
    can('after_photo') && addPhoto(job, 'after', context),
    can('send_proof') && button('jobs.send_proof', status('proof_sent')),
    can('confirm') && el('div', {},
      el('h3', {}, t('jobs.confirm_question')),
      el('div', { class: 'answer' },
        button('jobs.confirm', status('customer_ok', { working: true })),
        careful('jobs.complain', status('held', { reason: 'complaint' })))),
    can('approve') && button('jobs.approve', status('completed')),
    can('unsafe') && careful('jobs.unsafe', status('held', { reason: 'unsafe_site' })),
    can('hold') && careful('jobs.hold', status('held', { reason: holdReason })),
    can('cancel') && careful('jobs.cancel', status('cancelled')),
  ];
}

export function jobCard(job, context) {
  const { role } = context.room.me;
  return card(jobTitle(job),
    el('p', {}, el('span', { class: `status ${job.status}` }, t(`jobs.status.${job.status}`))),
    el('p', { class: 'muted' }, jobLine(job)),
    job.notes && el('p', {}, job.notes),
    job.worker && role !== 'worker' && el('p', {}, t('jobs.worker', { name: job.worker.name })),
    job.status === 'offered' && role === 'contractor' && el('p', {}, t('jobs.waiting_answer', { name: job.worker.name })),
    job.declined.length > 0 && role === 'contractor' && el('p', { class: 'muted' }, t('jobs.declined', { names: job.declined.join(', ') })),
    job.heldReason && el('p', { class: 'warn' }, t(`jobs.held.${job.heldReason}`)),
    job.candidates && choose(job, context),
    photos(job),
    job.photoCheck && check(job.photoCheck),
    money(job, role),
    controls(job, context));
}
