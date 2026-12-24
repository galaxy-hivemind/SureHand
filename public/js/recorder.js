import { $, api, loadText, roomFromUrl, showError, watchRoom } from './common.js';
import { recorderWidget } from './record.js';

const code = roomFromUrl();
const size = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`;
let widget;

$('#save').addEventListener('click', async () => {
  const button = $('#save');
  button.disabled = true;
  try {
    const form = new FormData();
    form.append('file', widget.blob, 'note');
    await api(`/rooms/${code}/media`, { method: 'POST', body: form });
    $('#save').hidden = true;
    showError(null);
    await refresh();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
});

// Adds new recordings and leaves existing players alone, so playback is not cut off.
function renderList(media) {
  const list = $('#list');
  const ids = new Set(media.map((item) => item.id));
  for (const row of [...list.children]) if (!ids.has(row.dataset.id)) row.remove();
  media.forEach((item, index) => {
    if (list.querySelector(`[data-id="${item.id}"]`)) return;
    const row = document.createElement('li');
    row.dataset.id = item.id;
    const title = document.createElement('p');
    title.textContent = `Recording ${index + 1} · ${item.mime} · ${size(item.size)}`;
    const player = document.createElement('audio');
    player.controls = true;
    player.preload = 'metadata';
    player.src = `/api/rooms/${code}/media/${item.id}`;
    row.append(title, player);
    if (!player.canPlayType(item.mime)) {
      const warning = document.createElement('p');
      warning.className = 'error';
      warning.textContent = `This device may not be able to play ${item.mime}.`;
      row.append(warning);
    }
    list.append(row);
  });
  $('#empty').hidden = media.length > 0;
}

async function refresh() {
  const room = await api(`/rooms/${code}`);
  renderList(room.media);
  return room;
}

async function start() {
  if (!code) throw new Error('Open the recorder from a demo room.');
  await loadText();
  widget = recorderWidget(() => { $('#save').hidden = false; });
  $('#recorder').replaceChildren(widget.node);
  const room = await refresh();
  $('#tools').hidden = false;
  $('#back').href = `/index.html?room=${room.code}`;
  watchRoom(code, room.version, refresh);
}

start().catch(showError);
