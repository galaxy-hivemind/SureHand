import { $, api, deviceName, roomFromUrl, showError, watchRoom } from './common.js';

const code = roomFromUrl();
const openRoom = (room) => location.assign(`/index.html?room=${encodeURIComponent(room)}`);

function render(room) {
  const { count, last } = room.state.syncTest;
  $('#sync-status').textContent = count
    ? `Tapped ${count} ${count === 1 ? 'time' : 'times'}. Last tap from the ${last.toLowerCase()}.`
    : 'Not tapped yet.';
}

// Runs a button's action once at a time and shows what went wrong.
function onClick(button, action) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await action();
      showError(null);
    } catch (error) {
      showError(error);
    } finally {
      button.disabled = false;
    }
  });
}

onClick($('#create'), async () => openRoom((await api('/rooms', { method: 'POST' })).code));

$('#join').addEventListener('submit', (event) => {
  event.preventDefault();
  openRoom($('#code').value.trim().toUpperCase());
});

async function showRoom() {
  const room = await api(`/rooms/${encodeURIComponent(code)}`);
  $('#room').hidden = false;
  $('#room-code').textContent = room.code;
  $('#qr').src = `/api/rooms/${room.code}/qr.svg`;
  $('#recorder-link').href = `/recorder.html?room=${room.code}`;
  render(room);

  onClick($('#sync'), async () => render(await api(`/rooms/${room.code}/sync-test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device: deviceName() }),
  })));

  // Two taps, so a stray touch cannot wipe the room mid-demo.
  const reset = $('#reset');
  let armed;
  onClick(reset, async () => {
    if (!armed) {
      reset.textContent = 'Tap again to reset';
      armed = setTimeout(() => { armed = undefined; reset.textContent = 'Reset this room'; }, 4000);
      return;
    }
    clearTimeout(armed);
    armed = undefined;
    reset.textContent = 'Reset this room';
    render(await api(`/rooms/${room.code}/reset`, { method: 'POST' }));
  });

  watchRoom(room.code, room.version, async () => render(await api(`/rooms/${room.code}`)));
}

if (code) {
  showRoom().catch((error) => {
    $('#start').hidden = false;
    showError(error);
  });
} else {
  $('#start').hidden = false;
}
