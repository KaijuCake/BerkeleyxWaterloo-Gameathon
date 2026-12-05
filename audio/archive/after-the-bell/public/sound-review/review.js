'use strict';

const byId = (id) => document.getElementById(id);
const catalog = window.doeAudioCatalog;
const entries = new Map(catalog.map((entry) => [entry.id, entry]));
const audio = byId('audio');
const sceneGrid = byId('scene-grid');
const list = byId('list');
const query = byId('query');
const category = byId('category');
const place = byId('place');
const character = byId('character');
const reduced = byId('reduced');
const markers = byId('markers');
const status = byId('player-status');
const subtitle = byId('subtitle');
const playMain = byId('main-play');
const lightView = byId('light-view');
const lightCaption = byId('light-caption');
let selected;
let markerButtons = [];
let frame;
let lastCue = -2;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function download(entry, text) {
  const link = element('a', text);
  link.href = entry.file;
  link.download = entry.file.split('/').pop();
  link.setAttribute('aria-label', 'Download ' + entry.title);
  return link;
}

function playButton(entry) {
  const button = element('button', 'Play');
  button.type = 'button';
  button.dataset.entry = entry.id;
  button.setAttribute('aria-label', 'Play ' + entry.title);
  button.addEventListener('click', () => select(entry, true));
  return button;
}

function uniqueOptions(control, values) {
  for (const value of [...new Set(values)].sort()) control.add(new Option(value, value));
}

function searchRows() {
  const search = query.value.trim().toLowerCase();
  const results = catalog.filter((entry) =>
    (!category.value || category.value === entry.category) &&
    (!place.value || place.value === entry.place) &&
    (!character.value || character.value === entry.character) &&
    (!search || [entry.title, entry.place, entry.description, entry.id, entry.transcript, entry.role].join(' ').toLowerCase().includes(search))
  );
  list.replaceChildren(...results.map((entry) => {
    const row = element('article', undefined, 'sound-row');
    const text = element('div');
    const meta = entry.place + ' · ' + entry.category + ' · ' + entry.seconds.toFixed(2) + ' s' + (entry.loop ? ' · Loop' : '');
    text.append(element('div', meta, 'meta'), element('h3', entry.title),
      element('p', entry.description));
    if (entry.transcript) text.append(element('p', '“' + entry.transcript + '”'));
    const controls = element('div', undefined, 'row-controls');
    controls.append(playButton(entry), download(entry, 'Download'));
    row.append(text, controls);
    return row;
  }));
  byId('count').textContent = results.length + (results.length === 1 ? ' item' : ' items');
  byId('empty').hidden = results.length !== 0;
  paintButtons();
}

function paintButtons() {
  for (const button of document.querySelectorAll('[data-entry]')) {
    const isSelected = button.dataset.entry === selected?.id;
    button.setAttribute('aria-pressed', String(isSelected));
    button.textContent = isSelected && !audio.paused ? 'Playing' : 'Play';
  }
  playMain.textContent = audio.paused ? 'Play preview' : 'Pause';
}

function cueLabel(time) {
  return Math.floor(time / 60) + ':' + (time % 60).toFixed(2).padStart(5, '0');
}

function paintTimeline() {
  if (!selected) return;
  const time = audio.currentTime;
  const cues = selected.cues ?? [];
  let index = -1;
  for (let i = 0; i < cues.length && cues[i].at <= time + .002; i++) index = i;
  if (lastCue !== index) {
    lastCue = index;
    const cue = cues[index];
    // Keep labels and timing intact in reduced mode, but avoid a near-total blackout.
    const brightness = cue?.light ?? .78;
    lightView.style.setProperty('--light', reduced.checked ? .50 + .33 * brightness : brightness);
    lightCaption.textContent = cue?.label || (selected.id === 'scene-lamp' ? 'Lamp on' : selected.place);
    lightView.dataset.visual = selected.id === 'scene-lamp' || selected.category === 'Lighting' ? 'lamp' : 'gate';
    lightView.dataset.cut = String(brightness < .12 && !reduced.checked);
    markerButtons.forEach((button, i) => button.setAttribute('aria-current', String(i === index)));
  }
  const current = selected.subtitles?.find((cue) => cue.at <= time && cue.until > time);
  const line = current?.text || selected.transcript || '';
  if (subtitle.textContent !== line) subtitle.textContent = line;
  subtitle.hidden = !line;
}

function paintFrame() {
  paintTimeline();
  if (!audio.paused) frame = requestAnimationFrame(paintFrame);
}

function showStatus(message = '') {
  status.textContent = message;
  status.hidden = !message;
}

function play() {
  showStatus();
  return audio.play().catch((error) => {
    if (error.name !== 'AbortError') showStatus('This audio file could not play. Try downloading it and opening it locally.');
  });
}

function select(entry, autoplay = false, updateLink = true) {
  if (selected?.id !== entry.id) {
    audio.pause();
    selected = entry;
    showStatus();
    audio.src = entry.file;
    audio.loop = byId('loop').checked = entry.loop;
    byId('active-title').textContent = entry.title;
    byId('active-category').textContent = entry.category.toUpperCase() + ' / ' + entry.place.toUpperCase();
    const activeDownload = byId('active-download');
    activeDownload.href = entry.file;
    activeDownload.download = entry.file.split('/').pop();
    markerButtons = (entry.cues ?? []).map((cue) => {
      const button = element('button', cueLabel(cue.at) + ' ' + cue.label);
      button.type = 'button';
      button.addEventListener('click', () => {
        audio.currentTime = cue.at;
        paintTimeline();
        play();
      });
      return button;
    });
    markers.replaceChildren(...markerButtons);
    lastCue = -2;
    paintTimeline();
    paintButtons();
  }
  if (updateLink) history.replaceState(null, '', '#sound-' + entry.id);
  if (autoplay) play();
}

function quickItem(entry, label = entry.title) {
  const item = element('div', undefined, 'quick-item');
  const title = element('span', label);
  const controls = element('div', undefined, 'row-controls');
  controls.append(playButton(entry), download(entry, 'Download'));
  item.append(title, controls);
  return item;
}

byId('bell-picks').append(
  quickItem(entries.get('tower-bell-original'), 'Original · matched level'),
  quickItem(entries.get('tower-bell'), 'Revised · near'),
  quickItem(entries.get('tower-bell-far'), 'Revised · across campus'),
  quickItem(entries.get('scene-campanile-opening'), 'Campanile Opening · Five strikes')
);
const gateIds = ['scene-sather-crossing', 'sather-exterior', 'sather-resonance', 'sather-open',
  'sather-pull', 'sather-arrival', 'shadow-campus-bed', 'shadow-chest-bed'];
byId('gate-picks').append(...gateIds.map((id) => quickItem(entries.get(id))));
byId('item-picks').append(...catalog.filter((entry) => entry.category === 'Items').map((entry) => quickItem(entry)));

function paintCast(player) {
  const opponent = player === 'Oski' ? 'King Warrior' : 'Oski';
  for (const button of document.querySelectorAll('[data-cast]')) {
    button.setAttribute('aria-pressed', String(button.dataset.cast === player));
  }
  const grid = byId('cast-grid');
  function panel(title, rows, description) {
    const card = element('article', undefined, 'cast-card');
    card.append(element('h3', title), element('p', description));
    for (const entry of rows) card.append(quickItem(entry, entry.title.split(' · ').at(-1)));
    return card;
  }
  grid.replaceChildren(
    panel(player, catalog.filter((entry) => entry.character === player && entry.role === 'Player'),
      'Player · footsteps and exertion'),
    panel(opponent, catalog.filter((entry) => entry.character === opponent && entry.role === 'Rival'),
      'Rival · approach and English scratch dialogue'),
    ...[1, 2, 3].map((index) => {
      const rows = catalog.filter((entry) => entry.role === 'Shadow' && entry.id.startsWith('shadow-' + index + '-'));
      return panel(rows[0].character, rows, 'Shadow encounter · positional cues');
    })
  );
  paintButtons();
}

for (const button of document.querySelectorAll('[data-cast]')) {
  button.addEventListener('click', () => paintCast(button.dataset.cast));
}
paintCast('Oski');

for (const entry of catalog.filter((item) => item.category === 'Scene')) {
  const card = element('article', undefined, 'scene-card');
  card.append(element('p', entry.place.toUpperCase(), 'eyebrow'), element('h3', entry.title),
    element('p', entry.description), playButton(entry));
  sceneGrid.append(card);
}

playMain.addEventListener('click', () => audio.paused ? play() : audio.pause());
byId('stop').addEventListener('click', () => {
  audio.pause();
  audio.currentTime = 0;
  paintTimeline();
});
const volume = byId('volume');
audio.volume = Number(volume.value);
volume.addEventListener('input', () => { audio.volume = Number(volume.value); });
byId('copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(new URL('#sound-' + selected.id, location.href).href);
    showStatus('Clip link copied.');
  } catch {
    history.replaceState(null, '', '#sound-' + selected.id);
    showStatus('Copy the link from the address bar.');
  }
});
byId('loop').addEventListener('change', (event) => { audio.loop = event.target.checked; });
reduced.checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
reduced.addEventListener('change', () => {
  lastCue = -2;
  paintTimeline();
});
audio.addEventListener('play', () => {
  paintButtons();
  cancelAnimationFrame(frame);
  paintFrame();
});
for (const event of ['pause', 'ended', 'seeked', 'timeupdate', 'loadedmetadata']) {
  audio.addEventListener(event, () => {
    if (event !== 'timeupdate') paintButtons();
    paintTimeline();
  });
}
audio.addEventListener('error', () => showStatus('This audio file could not load. If you opened a ZIP, extract the whole folder first.'));
query.addEventListener('input', searchRows);
category.addEventListener('change', searchRows);
place.addEventListener('change', searchRows);
character.addEventListener('change', searchRows);
window.addEventListener('hashchange', () => {
  const id = location.hash.startsWith('#sound-') ? location.hash.slice(7) : '';
  if (entries.has(id)) select(entries.get(id), false, false);
});
uniqueOptions(category, catalog.map((entry) => entry.category));
uniqueOptions(place, catalog.map((entry) => entry.place));
uniqueOptions(character, catalog.map((entry) => entry.character).filter(Boolean));
const initial = location.hash.startsWith('#sound-') ? entries.get(location.hash.slice(7)) : null;
select(initial ?? entries.get('tower-bell'), false, false);
searchRows();
