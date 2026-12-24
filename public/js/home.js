// The start page: start or join a demo, then pick who to be.
import { busy } from './actions.js';
import { applianceArt, tradeClass } from './art.js';
import {
  $, api, applyText, el, homeUrl, loadText, post, roomFromUrl, session, showError, t,
} from './common.js';
import { icon } from './icons.js';
import { avatar, confirmSheet, skeleton, toast } from './ui.js';

const GROUPS = [
  ['login.workers', ['worker']],
  ['login.supervisors', ['skill_reviewer', 'lesson_reviewer', 'assessor']],
  ['login.others', ['contractor', 'customer']],
];
const ROLE_ICONS = {
  skill_reviewer: 'lists', lesson_reviewer: 'lesson', assessor: 'approve', contractor: 'jobs', customer: 'home',
};
const TRADES = ['ac', 'geyser', 'washing_machine', 'water_purifier', 'refrigerator'];

const code = roomFromUrl();
const openRoom = (room) => location.assign(`/index.html?room=${encodeURIComponent(room)}`);

$('#create').addEventListener('click', async (event) => {
  const control = event.currentTarget;
  busy(control, true);
  try {
    openRoom((await api('/rooms', { method: 'POST' })).code);
  } catch (error) {
    showError(error);
    busy(control, false);
  }
});

$('#join').addEventListener('submit', (event) => {
  event.preventDefault();
  openRoom($('#code').value.trim().toUpperCase());
});

// The browser's "back" can bring the page back with a spinner still turning.
window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

async function signIn(room, id, pin, control) {
  busy(control, true);
  try {
    const { token, person } = await api('/login', post({ room, id, pin }));
    session.set(room, { token, name: person.name, role: person.role });
    location.assign(homeUrl(person.role, room));
  } catch (error) {
    toast(error.message, 'bad');
    busy(control, false);
  }
}

const accountCard = (room) => (account) =>
  el('button', {
    type: 'button', class: 'person',
    onclick: (event) => signIn(room, account.id, account.pin, event.currentTarget),
  },
  el('span', { class: 'face' }, avatar(account.name),
    ROLE_ICONS[account.role] && el('span', { class: 'badge' }, icon(ROLE_ICONS[account.role]))),
  el('span', { class: 'grow' },
    el('strong', {}, account.name),
    el('span', {}, account.role === 'worker' ? account.purpose : t(`role.${account.role}`)),
    el('small', {}, t('login.card_id', account))),
  icon('chevron'));

// Whoever this tab is signed in as, with a way to carry on or log out.
function signedIn(room) {
  const me = session.get(room);
  const box = $('#signed-in');
  box.hidden = !me;
  if (!me) return box.replaceChildren();
  return box.replaceChildren(
    el('div', { class: 'identity' }, avatar(me.name),
      el('div', {}, el('strong', {}, t('login.signed_in', me)), el('p', { class: 'muted' }, t(`role.${me.role}`)))),
    el('div', { class: 'stack' },
      el('a', { class: 'button', href: homeUrl(me.role, room) }, t('login.continue', me), icon('arrow')),
      el('button', {
        type: 'button', class: 'secondary',
        onclick: async () => {
          const agreed = await confirmSheet({
            title: t('logout.title', me), body: t('logout.body'), yes: t('app.logout'), no: t('logout.stay'),
          });
          if (!agreed) return;
          session.clear(room);
          signedIn(room);
          toast(t('logout.done'));
        },
      }, icon('logout'), t('app.logout'))));
}

async function showRoom() {
  document.body.classList.add('in-room');
  $('#room').hidden = false;
  $('#accounts').replaceChildren(skeleton());
  const room = await api(`/rooms/${encodeURIComponent(code)}`);
  const accounts = await api('/accounts');
  $('#room-code').textContent = room.code;
  $('#qr').src = `/api/rooms/${room.code}/qr.svg`;
  $('#recorder-link').href = `/recorder.html?room=${room.code}`;
  signedIn(room.code);

  $('#accounts').replaceChildren(...GROUPS.map(([title, roles]) =>
    el('section', {},
      el('h3', { class: 'group' }, t(title)),
      el('div', { class: 'people' }, accounts.filter((a) => roles.includes(a.role)).map(accountCard(room.code))))));

  $('#login').addEventListener('submit', (event) => {
    event.preventDefault();
    signIn(room.code, $('#id').value, $('#pin').value, $('#login-button'));
  });
}

function showStart() {
  document.body.classList.remove('in-room');
  $('#room').hidden = true;
  $('#start').hidden = false;
  $('#covers').replaceChildren(...TRADES.map((trade) =>
    el('li', { class: tradeClass(trade) },
      el('span', { class: 'art-tile' }, applianceArt(trade, true)), el('span', {}, t(`trade.${trade}`)))));
}

await loadText();
applyText();
for (const spot of document.querySelectorAll('[data-icon]')) spot.append(icon(spot.dataset.icon));
const notice = sessionStorage.getItem('surehand:notice');
if (notice) {
  sessionStorage.removeItem('surehand:notice');
  toast(t(notice));
}
if (code) {
  showRoom().catch((error) => {
    showStart();
    showError(error);
  });
} else {
  showStart();
}
