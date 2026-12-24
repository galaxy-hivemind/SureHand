// The start page: start or join a demo, then pick who to be.
import {
  $, api, applyText, el, homeUrl, loadText, post, roomFromUrl, session, showError, t,
} from './common.js';

const GROUPS = [
  ['login.workers', ['worker']],
  ['login.supervisors', ['skill_reviewer', 'lesson_reviewer', 'assessor']],
  ['login.others', ['contractor', 'customer']],
];

const code = roomFromUrl();
const openRoom = (room) => location.assign(`/index.html?room=${encodeURIComponent(room)}`);

$('#create').addEventListener('click', async (event) => {
  event.target.disabled = true;
  try {
    openRoom((await api('/rooms', { method: 'POST' })).code);
  } catch (error) {
    showError(error);
    event.target.disabled = false;
  }
});

$('#join').addEventListener('submit', (event) => {
  event.preventDefault();
  openRoom($('#code').value.trim().toUpperCase());
});

function accountCard(account) {
  return el('button', {
    type: 'button',
    class: 'account',
    onclick: () => {
      $('#id').value = account.id;
      $('#pin').value = account.pin;
      $('#login').scrollIntoView({ behavior: 'smooth' });
      $('#login-button').focus({ preventScroll: true });
    },
  },
  el('strong', {}, account.name),
  el('span', {}, account.role === 'worker' ? account.purpose : t(`role.${account.role}`)),
  el('span', { class: 'muted' }, t('login.card_id', account)));
}

async function showRoom() {
  const room = await api(`/rooms/${encodeURIComponent(code)}`);
  const accounts = await api('/accounts');
  $('#room').hidden = false;
  $('#room-code').textContent = room.code;
  $('#qr').src = `/api/rooms/${room.code}/qr.svg`;
  $('#recorder-link').href = `/recorder.html?room=${room.code}`;

  const signedIn = session.get(room.code);
  if (signedIn) {
    $('#continue').hidden = false;
    $('#continue').href = homeUrl(signedIn.role, room.code);
    $('#continue').textContent = t('login.continue', signedIn);
  }

  $('#accounts').replaceChildren(...GROUPS.map(([title, roles]) =>
    el('div', {},
      el('h2', {}, t(title)),
      el('div', { class: 'accounts' }, accounts.filter((a) => roles.includes(a.role)).map(accountCard)))));

  $('#login').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#login-button');
    button.disabled = true;
    try {
      const { token, person } = await api('/login', post({ room: room.code, id: $('#id').value, pin: $('#pin').value }));
      session.set(room.code, { token, name: person.name, role: person.role });
      location.assign(homeUrl(person.role, room.code));
    } catch (error) {
      showError(error);
      $('#error').scrollIntoView({ behavior: 'smooth' });
      button.disabled = false;
    }
  });
}

await loadText();
applyText();
if (code) {
  showRoom().catch((error) => {
    $('#start').hidden = false;
    showError(error);
  });
} else {
  $('#start').hidden = false;
}
