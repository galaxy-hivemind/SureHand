// The sample data is consistent and matches the plan.
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { photoKey } from '../src/ai/compare-photos.js';
import { JobReply, cardFrom, jobKey } from '../src/ai/read-job.js';
import { SkillsReply, recordingKey } from '../src/ai/read-skills.js';
import recordings from '../data/ai-recordings/index.json' with { type: 'json' };
import samples from '../data/samples/notes.json' with { type: 'json' };
import * as data from '../src/data.js';
import { gap } from '../src/domain/match.js';
import { distanceKm } from '../src/domain/rank-workers.js';

const { accounts, areas, faults, jobs, skills, trades, workers, lessons, checklists } = data;
const ids = (list) => list.map((item) => item.id);
const unique = (list) => new Set(list).size === list.length;
const count = (status) => jobs.filter((job) => job.status === status).length;

test('each of the five trades has exactly 10 known skills', () => {
  assert.equal(trades.length, 5);
  for (const trade of trades) {
    assert.equal(trade.skills.length, 10, trade.id);
    assert.ok(unique(trade.skills));
    assert.ok(trade.skills.every((id) => ids(skills).includes(id)), trade.id);
  }
  assert.ok(unique(ids(skills)));
  assert.ok(ids(skills).every((id) => trades.some((t) => t.skills.includes(id))), 'no unused skill');
});

test('every fault uses skills of its own trade', () => {
  assert.ok(unique(ids(faults)));
  for (const fault of faults) {
    const trade = trades.find((t) => t.id === fault.trade);
    assert.ok(fault.skills.length && fault.skills.every((s) => trade.skills.includes(s)), fault.id);
  }
});

test('15 accounts with the planned IDs, roles and PIN', () => {
  assert.deepEqual(accounts.map((a) => `${a.id}:${a.role}`), [
    ...['ramesh', 'suresh', 'imran', 'vijay', 'sanjay', 'deepak', 'ganesh', 'akash', 'nilesh', 'farhan'].map((id) => `${id}:worker`),
    'meena:skill_reviewer', 'joseph:lesson_reviewer', 'prakash:assessor', 'patil:contractor', 'kulkarni:customer',
  ]);
  assert.ok(accounts.every((a) => a.pin === '1234'));
});

test('workers refer to real areas, skills and trades', () => {
  for (const w of workers) {
    assert.ok(ids(areas.areas).includes(w.area), w.id);
    assert.ok(w.skills.every((s) => ids(skills).includes(s)) && unique(w.skills), w.id);
    assert.ok(Object.keys(w.trades).every((t) => ids(trades).includes(t)), w.id);
    assert.ok(w.onTime <= w.acceptedJobs, w.id);
  }
});

test('8 areas with a distance between every pair', () => {
  assert.equal(areas.areas.length, 8);
  assert.equal(areas.km.length, 28);
  for (const a of ids(areas.areas)) {
    for (const b of ids(areas.areas)) {
      assert.ok(distanceKm(areas, a, b) > 0);
      assert.equal(distanceKm(areas, a, b), distanceKm(areas, b, a));
    }
  }
});

test('60 jobs: 50 done, 7 open, 3 cancelled or held', () => {
  assert.equal(jobs.length, 60);
  assert.ok(unique(ids(jobs)));
  assert.deepEqual([count('completed'), count('accepted'), count('cancelled') + count('held')], [50, 7, 3]);
  for (const job of jobs) {
    assert.equal(faults.find((f) => f.id === job.fault).trade, job.trade, job.id);
    assert.ok(ids(areas.areas).includes(job.area), job.id);
    assert.ok(workers.find((w) => w.id === job.workerId).trades[job.trade], job.id);
  }
});

test('the geyser and AC lessons teach the three missing skills', () => {
  for (const [tradeId, known] of [['geyser', 'ac'], ['ac', 'geyser']]) {
    const missing = gap(
      trades.find((t) => t.id === known).skills,
      trades.find((t) => t.id === tradeId).skills,
    );
    const lesson = lessons[tradeId];
    assert.deepEqual(lesson.sections.map((s) => s.skill), missing);
    assert.match(lesson.warning, /Do not use for real repairs/);
    assert.ok(lesson.quiz.every((q) => missing.includes(q.skill) && q.options[q.answer] !== undefined));
    assert.ok(lesson.passMark <= lesson.quiz.length);
    assert.ok(unique(ids(lesson.quiz)) && unique(ids(checklists[tradeId].items)));
  }
});

test('what each supervisor finds approved and waiting', () => {
  assert.deepEqual(
    trades.map((t) => [t.id, t.listReview]),
    [['ac', 'approved'], ['geyser', 'approved'], ['washing_machine', 'waiting'], ['water_purifier', 'waiting'], ['refrigerator', 'waiting']],
  );
  assert.deepEqual([lessons.geyser.review, lessons.ac.review], ['approved', 'waiting']);
  assert.deepEqual([checklists.geyser.review, checklists.ac.review], ['approved', 'waiting']);
  const waiting = workers.filter((w) => Object.values(w.trades).some((t) => t.approvalRequested));
  assert.deepEqual(ids(waiting), ['sanjay']);
});

test('each sample note has a recorded result from a real reply', () => {
  for (const sample of samples.filter((s) => s.kind === 'skills')) {
    const saved = recordings.find((r) => r.kind === 'skills' && r.key === recordingKey({ note: sample.text }));
    assert.ok(saved, `${sample.id}: record it again, its text has changed`);
    assert.ok(SkillsReply.safeParse(saved.reply).success, sample.id);
    const found = saved.reply.skills.map((s) => s.skill);
    for (const skill of ['power_isolation', 'multimeter_testing', 'wiring_earthing']) {
      assert.ok(found.includes(skill), `${sample.id}: ${skill}`);
    }
  }
});

test('each sample job note has a recorded card that says what the note says', () => {
  const cards = samples.filter((s) => s.kind === 'job').map((sample) => {
    const saved = recordings.find((r) => r.kind === 'job' && r.key === jobKey({ note: sample.text }));
    assert.ok(saved, `${sample.id}: record it again, its text has changed`);
    return cardFrom(JobReply.parse(saved.reply));
  });
  const [short, full] = cards;
  for (const card of cards) assert.deepEqual([card.trade, card.area, card.daysFromToday, card.time], ['geyser', 'wakad', 0, '11:00']);
  assert.deepEqual([short.fault, short.labourRupees], [null, null], 'no fault or price is said');
  assert.deepEqual([full.fault, full.labourRupees], ['geyser_not_heating', 1000]);
});

test('the two sample photos have a recorded check', () => {
  const read = (name) => ({ bytes: fs.readFileSync(new URL(`../public/samples/${name}.jpg`, import.meta.url)) });
  const key = photoKey(read('geyser-before'), read('geyser-after'));
  const saved = recordings.find((r) => r.kind === 'photos' && r.key === key);
  assert.equal(saved?.reply.result, 'match', 'record the check again if a sample photo changes');
});
