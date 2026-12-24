// One live job: where it has got to, and what this person can do with it.
import { button, careful, doing } from './actions.js';
import { applianceArt, stamp, tradeClass } from './art.js';
import { el, formatWhen, post, rupees, t } from './common.js';
import { icon } from './icons.js';
import { jobTitle } from './jobs.js';
import { shrink } from './photo.js';
import { avatar, celebrate, chip, note, statusChip, steps } from './ui.js';

const OFFER_SECONDS = 15 * 60;
// Which of the five steps a job is at. A finished job has passed all of them.
const STEP = { posted: 0, offered: 0, accepted: 1, started: 2, proof_sent: 3, customer_ok: 3, completed: 5 };
const STEP_NAMES = ['offer', 'booked', 'work', 'check', 'paid'];
// Until the work is sent for checking, the appliance drawing moves.
const MOVING = ['posted', 'offered', 'accepted', 'started'];

function progress(job) {
  if (job.status === 'cancelled') return null;
  const held = job.status === 'held';
  // A held job stops where the photos say it had got to.
  const at = held ? (job.photos.after ? 3 : job.photos.before ? 2 : 1) : STEP[job.status];
  return steps(STEP_NAMES.map((name) => t(`jobs.step.${name}`)), at, held);
}

// Time left to answer an offer. When it runs out the screen is fetched again.
function countdown(seconds, context) {
  const started = Date.now();
  const words = el('b', {});
  const bar = el('span', {});
  const node = el('div', { class: 'countdown', role: 'timer' }, icon('clock'), words, el('div', { class: 'meter' }, bar));
  const paint = () => {
    const left = Math.max(0, seconds - Math.floor((Date.now() - started) / 1000));
    words.textContent = t('jobs.time_left', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` });
    bar.style.width = `${(left / OFFER_SECONDS) * 100}%`;
    return left;
  };
  paint();
  const every = setInterval(() => {
    if (!node.isConnected) return clearInterval(every);
    if (paint()) return;
    clearInterval(every);
    setTimeout(() => context.refresh().catch(() => {}), 2000);
  }, 1000);
  return node;
}

function candidate(person, job, context, first) {
  return el('li', {},
    el('div', { class: 'identity' }, avatar(person.name),
      el('div', { class: 'grow' }, el('strong', {}, person.name),
        el('span', { class: 'reason' }, t(`reason.${person.reason.key}`, person.reason))),
      person.badge === 'new' && chip(t('jobs.new_badge'), 'info')),
    el('ul', { class: 'meta' },
      el('li', {}, icon('pin'), t('jobs.km', { km: person.km })),
      el('li', {}, `${t('worker.rate')}: ${rupees(person.usualRate * 100)}`),
      person.reason.key !== 'on_time' &&
        el('li', {}, icon('clock'), t('worker.on_time', { onTime: person.onTime, accepted: person.accepted }))),
    el('details', {},
      el('summary', {}, t('jobs.profile', { name: person.name })),
      el('p', {}, `${person.about} · ${person.area}`),
      el('p', {}, `${t(`status.${person.status}`)} · ${t('worker.verified_jobs', { count: person.verifiedJobs })}`),
      el('ul', { class: 'chips' }, person.skills.map((skill) => el('li', {}, skill)))),
    button('jobs.offer',
      doing(context, () => context.call(`/jobs/${job.id}/offers`, post({ workerId: person.id })),
        t('toast.offer_sent', { name: person.name })),
      first ? 'block' : 'secondary block', 'arrow'));
}

const choose = (job, context) => [
  el('h3', {}, t('jobs.choose_worker')),
  job.candidates.length
    ? el('ol', { class: 'candidates' }, job.candidates.map((person, i) => candidate(person, job, context, i === 0)))
    : el('p', {}, t('jobs.no_workers')),
  job.leftOut.length > 0 && el('details', {},
    el('summary', {}, t('jobs.left_out')),
    el('ul', {}, job.leftOut.map((p) => el('li', {}, `${p.name}: ${t(`jobs.why.${p.why}`, { km: p.km })}`)))),
];

// A photo filling the screen, closed by a tap.
function enlarge(src, label) {
  const dialog = el('dialog', { class: 'viewer', 'aria-label': label, tabindex: -1, autofocus: true },
    el('img', { src, alt: label }),
    el('button', { type: 'button', class: 'secondary' }, t('app.close')));
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  document.body.append(dialog);
  dialog.showModal();
}

const photos = (job) => (job.photos.before || job.photos.after) && el('div', { class: 'photos' },
  ['before', 'after'].map((kind) => job.photos[kind] && el('figure', {},
    el('button', {
      type: 'button', class: 'photo',
      onclick: () => enlarge(job.photos[kind], t(`jobs.photo.${kind}`)),
    }, el('img', { src: job.photos[kind], alt: t(`jobs.photo.${kind}`) })),
    el('figcaption', {}, t(`jobs.photo.${kind}`)))));

const check = (result) => note(result.result === 'match' ? 'good' : 'warn',
  result.result === 'match' ? 'confirm' : 'alert',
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
  return el('div', { class: 'way' },
    el('label', { class: 'drop' },
      el('input', {
        type: 'file', accept: 'image/*', class: 'hidden-input',
        onchange: (event) => {
          const [file] = event.currentTarget.files;
          if (file) return doing(context, async () => send(await shrink(file)), t('toast.photo_added'))(event);
        },
      }),
      icon('camera'), el('span', {}, t(label))),
    button('jobs.sample_photo', doing(context, async () => {
      const sample = await fetch(`/samples/geyser-${kind}.jpg`);
      await send(await sample.blob()); // sent as it is, so its recorded check still fits
    }, t('toast.photo_added')), 'ghost small', 'upload'));
}

function money(job, role) {
  if (role === 'customer') return null;
  if (!job.split) return job.held && note('info', 'lock', t('jobs.held_money', { amount: rupees(job.held) }));
  const { contractorPays, worker, trainer, platform } = job.split;
  const rows = role === 'contractor'
    ? [['paid', contractorPays], ['worker', worker], ['trainer', trainer], ['platform', platform]].filter(([, x]) => x)
    : [['yours', worker]];
  return el('div', { class: 'money' },
    el('h3', {}, t('jobs.payment')),
    el('dl', { class: 'facts' }, rows.flatMap(([name, amount]) =>
      [el('dt', {}, t(`jobs.split.${name}`)), el('dd', {}, rupees(amount))])));
}

function controls(job, context) {
  const can = (name) => job.actions.includes(name);
  const move = (body) => context.call(`/jobs/${job.id}/status`, post(body));
  const status = (to, done, extra) => doing(context, () => move({ to, ...extra }), done);
  const respond = (accept) => doing(context,
    () => context.call(`/offers/${job.id}/respond`, post({ accept })),
    t(accept ? 'toast.accepted' : 'toast.declined'));
  const holdReason = job.photoCheck?.result === 'mismatch' ? 'mismatch' : 'complaint';
  // These two are big moments, so they get a stamp.
  const stamped = (to, word, done, extra) => doing(context, async () => {
    await move({ to, ...extra });
    celebrate(t(word));
  }, done);
  const pay = stamped('completed', 'stamp.paid', t('toast.paid'));
  return [
    can('accept') && el('div', { class: 'pair' },
      button('jobs.accept', respond(true), '', 'check'), button('jobs.decline', respond(false), 'secondary', 'x')),
    (can('before_photo') || can('after_photo')) && note('warn', 'lock', t('work.privacy')),
    can('before_photo') && addPhoto(job, 'before', context),
    can('start') && button('jobs.start', status('started', t('toast.started')), 'block', 'wrench'),
    can('after_photo') && addPhoto(job, 'after', context),
    can('send_proof') && button('jobs.send_proof', status('proof_sent', t('toast.proof_sent')), 'block', 'arrow'),
    can('confirm') && el('div', { class: 'confirm-box' },
      el('h3', {}, t('jobs.confirm_question')),
      button('jobs.confirm', stamped('customer_ok', 'stamp.done', t('toast.confirmed'), { working: true }), 'block big', 'check'),
      careful({
        label: 'jobs.complain', title: 'confirm.complain_title', body: 'confirm.complain_body',
        yes: 'confirm.complain_yes', iconName: 'alert',
      }, status('held', t('toast.complaint'), { reason: 'complaint' }), 'quiet-danger block')),
    can('approve') && careful({
      label: 'jobs.approve', title: 'confirm.pay_title', body: 'confirm.pay_body',
      yes: 'confirm.pay_yes', iconName: 'rupee', danger: false,
    }, pay, 'block'),
    can('unsafe') && careful({
      label: 'jobs.unsafe', title: 'confirm.unsafe_title', body: 'confirm.unsafe_body',
      yes: 'confirm.unsafe_yes', iconName: 'alert',
    }, status('held', t('toast.held'), { reason: 'unsafe_site' })),
    can('hold') && careful({
      label: 'jobs.hold', title: 'confirm.hold_title', body: 'confirm.hold_body',
      yes: 'confirm.hold_yes', iconName: 'lock',
    }, status('held', t('toast.held'), { reason: holdReason })),
    can('cancel') && careful({
      label: 'jobs.cancel', title: 'confirm.cancel_title', body: 'confirm.cancel_body',
      yes: 'jobs.cancel', no: 'confirm.keep_job', iconName: 'x',
    }, status('cancelled', t('toast.cancelled'))),
  ];
}

export function jobCard(job, context) {
  const { role } = context.room.me;
  return el('section', { class: `card trade-band ${tradeClass(job.trade)} job ${job.status}` },
    el('div', { class: 'job-head' },
      el('span', { class: 'tile-icon' }, applianceArt(job.trade, MOVING.includes(job.status))),
      el('div', { class: 'grow' }, el('h2', {}, jobTitle(job)), statusChip(job.status, t(`jobs.status.${job.status}`)))),
    el('ul', { class: 'meta' },
      el('li', {}, icon('calendar'), formatWhen(job.when)),
      el('li', {}, icon('pin'), job.area),
      el('li', {}, rupees(job.labourPaise))),
    progress(job),
    job.notes && el('p', {}, job.notes),
    job.worker && role !== 'worker' && el('div', { class: 'identity' }, avatar(job.worker.name),
      el('span', {}, t('jobs.worker', { name: job.worker.name }))),
    job.status === 'offered' && role === 'contractor' && el('p', {}, t('jobs.waiting_answer', { name: job.worker.name })),
    job.offerSecondsLeft !== undefined && countdown(job.offerSecondsLeft, context),
    job.declined.length > 0 && role === 'contractor' && el('p', { class: 'muted' }, t('jobs.declined', { names: job.declined.join(', ') })),
    job.heldReason && el('div', { class: 'stamped' },
      note('bad', 'alert', t(`jobs.held.${job.heldReason}`)), stamp(t('stamp.held'))),
    job.candidates && choose(job, context),
    photos(job),
    job.photoCheck && check(job.photoCheck),
    job.status === 'completed' && el('div', { class: 'stamp-row' },
      stamp(t(role === 'customer' ? 'stamp.done' : 'stamp.paid'), 'green')),
    money(job, role),
    controls(job, context));
}
