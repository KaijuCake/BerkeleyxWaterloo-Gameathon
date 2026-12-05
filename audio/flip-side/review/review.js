'use strict';

const $ = (key) => document.getElementById(key);
const data = window.flipSideReview;
const index = new Map(data.catalog.map((entry) => [entry.id, entry]));
const audio = $('audio');
let current;
let selectedGroup = 'featured';
let frame;
const featuredIds = ['bell-campanile','scene-flip','scene-sather','scene-chest-seal','scene-monster','scene-checkpoint','scene-interior-links'];
const outdoor = new Set(data.coverage.filter((row) => row.kind === 'outdoor').map((row) => row.id));
const groups = [
  ['featured', 'Featured', (entry) => featuredIds.includes(entry.id)],
  ['outdoors', 'Outdoors', (entry) => outdoor.has(entry.id) || entry.category === 'Ambience'],
  ['interiors', 'Interiors', (entry) => ['Interior Bed','Interior Walk'].includes(entry.category)],
  ['events', 'Game cues', (entry) => ['Gameplay','Creature','Transition','Lighting','Bell A/B'].includes(entry.category)],
  ['movement', 'Movement', (entry) => entry.category === 'Footsteps'],
  ['all', 'All sounds', () => true],
];
const groupFilters = new Map(groups.map(([id, , passes]) => [id, passes]));

function make(tag, value, cls) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (cls) node.className = cls;
  return node;
}

function playButton(entry) {
  const button = make('button', 'Play');
  button.type = 'button';
  button.dataset.sound = entry.id;
  button.setAttribute('aria-label', 'Play ' + entry.title);
  button.addEventListener('click', () => select(entry, true, true));
  return button;
}

function results() {
  const search = $('query').value.trim().toLowerCase();
  const filter = search && selectedGroup === 'featured' ? () => true : groupFilters.get(selectedGroup);
  const found = data.catalog.filter((entry) => filter(entry) && [entry.title,entry.scene,entry.category,entry.description].join(' ').toLowerCase().includes(search));
  $('results').replaceChildren(...found.map((entry) => {
    const row = make('article', undefined, 'result');
    const about = make('div');
    about.append(make('h3', entry.title), make('p', entry.category + ' · ' + entry.seconds.toFixed(1) + ' s' + (entry.loop ? ' · Loop' : '')));
    row.append(about, playButton(entry));
    return row;
  }));
  $('result-count').textContent = found.length + (found.length === 1 ? ' sound' : ' sounds');
  $('empty').hidden = found.length > 0;
  paint();
}

function status(message = '') {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

function play() {
  status();
  return audio.play().catch((error) => {
    if (error.name !== 'AbortError') status('Audio could not play. Extract the entire review ZIP before opening the page.');
  });
}

function select(entry, autoplay = false, changeHash = false) {
  if (!entry) return;
  if (entry !== current) {
    audio.pause();
    status();
    current = entry;
    audio.src = entry.file;
    audio.loop = $('loop').checked = entry.loop;
    $('category').textContent = entry.category.toUpperCase();
    $('art-title').textContent = entry.scene.toUpperCase();
    $('selected-title').textContent = entry.title;
    $('selected-description').textContent = entry.description;
    $('download').href = entry.file;
    $('download').download = entry.file.split('/').at(-1);
    $('timeline').replaceChildren(...(entry.cues ?? []).map((cue) => {
      const button = make('button', cue.at.toFixed(2) + ' s · ' + cue.label);
      button.type = 'button';
      button.addEventListener('click', () => { audio.currentTime = cue.at; updateCue(); play(); });
      return button;
    }));
    updateCue();
    paint();
  }
  if (changeHash) history.replaceState(null, '', '#sound-' + entry.id);
  if (autoplay) play();
}

function updateCue() {
  const cues = current?.cues ?? [];
  const position = cues.findLastIndex((cue) => cue.at <= audio.currentTime + .002);
  const caption = cues[position]?.caption ?? '';
  $('caption').hidden = !caption;
  if ($('caption').textContent !== caption) $('caption').textContent = caption;
  for (const [i, button] of [...$('timeline').children].entries()) {
    button.setAttribute('aria-current', String(i === position));
  }
}

function tick() {
  updateCue();
  if (!audio.paused) frame = requestAnimationFrame(tick);
}

function paint() {
  $('play').textContent = audio.paused ? 'Play' : 'Pause';
  $('compare-a').setAttribute('aria-pressed', String(current?.id === 'bell-original'));
  $('compare-b').setAttribute('aria-pressed', String(current?.id === 'bell-campanile'));
  for (const button of document.querySelectorAll('[data-sound]')) {
    const active = button.dataset.sound === current?.id;
    button.dataset.selected = String(active);
    button.textContent = active && !audio.paused ? 'Playing' : 'Play';
  }
}

for (const id of featuredIds) {
  const entry = index.get(id);
  const box = make('article',undefined,'feature-card');
  box.append(make('h3',entry.title),make('p',entry.description),playButton(entry));
  $('featured').append(box);
}
for (const [id,label] of groups) {
  const button = make('button',label);
  button.type = 'button';
  button.dataset.group = id;
  button.setAttribute('aria-pressed',String(id === selectedGroup));
  button.addEventListener('click', () => {
    selectedGroup = id;
    for (const control of $('groups').children) control.setAttribute('aria-pressed',String(control.dataset.group === id));
    results();
  });
  $('groups').append(button);
}
$('play').addEventListener('click', () => audio.paused ? play() : audio.pause());
$('stop').addEventListener('click', () => { audio.pause(); audio.currentTime = 0; updateCue(); });
$('loop').addEventListener('change', () => { audio.loop = $('loop').checked; });
$('query').addEventListener('input',results);
$('compare-a').addEventListener('click', () => select(index.get('bell-original'),true,true));
$('compare-b').addEventListener('click', () => select(index.get('bell-campanile'),true,true));
audio.addEventListener('play', () => { paint(); cancelAnimationFrame(frame); tick(); });
for (const event of ['pause','ended','timeupdate','seeked','loadedmetadata']) {
  audio.addEventListener(event, () => { if (event !== 'timeupdate') paint(); updateCue(); });
}
audio.addEventListener('error',() => status('This file could not load. Keep the clips folder beside index.html.'));
window.addEventListener('hashchange', () => select(index.get(location.hash.slice(7))));
select(index.get(location.hash.slice(7)) ?? index.get('bell-campanile'));
results();
