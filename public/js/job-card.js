// One live job: where it has got to, and what this person can do with it.
import { el, rupees, t } from './common.js';
import { jobLine, jobTitle } from './jobs.js';
import { card } from './shell.js';

function candidate(person) {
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
      el('ul', { class: 'chips' }, person.skills.map((skill) => el('li', {}, skill)))));
}

const choose = (job) => [
  el('h3', {}, t('jobs.choose_worker')),
  job.candidates.length
    ? el('ol', { class: 'rows' }, job.candidates.map(candidate))
    : el('p', {}, t('jobs.no_workers')),
  job.leftOut.length > 0 && el('details', {},
    el('summary', {}, t('jobs.left_out')),
    el('ul', {}, job.leftOut.map((p) => el('li', {}, `${p.name}: ${t(`jobs.why.${p.why}`, { km: p.km })}`)))),
];

export function jobCard(job) {
  return card(jobTitle(job),
    el('p', {}, el('span', { class: `status ${job.status}` }, t(`jobs.status.${job.status}`))),
    el('p', { class: 'muted' }, jobLine(job)),
    job.notes && el('p', {}, job.notes),
    job.worker && el('p', {}, t('jobs.worker', { name: job.worker.name })),
    job.candidates && choose(job));
}
