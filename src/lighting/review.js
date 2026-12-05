import * as THREE from 'three';
import { lampSite } from './fixtures.js';

const views = {
  gate: {
    name: 'Sather Gate',
    setting: 'Campus threshold',
    day: 'Afternoon light across the bronze arch.',
    night: 'The two gate lamps pick out the piers and the path between them.',
    eye: [6, 2.55, 18],
    aim: [0, 3.3, 0],
    fov: 47,
  },
  sproul: {
    name: 'Upper Sproul',
    setting: 'Plaza walk',
    day: 'Low sunlight catches the portico and the lamp along the walk.',
    night: 'A warm pool on the paving holds the edge of the plaza.',
    eye: [-9, 2.1, 8],
    aim: [1, 3.0, -1],
    fov: 52,
  },
  doe: {
    name: 'Doe Library',
    setting: 'North Reading Room',
    day: 'Window light falls across the reading tables and into the aisle.',
    night: 'The desk lamps hold the foreground as the shelves recede.',
    eye: [-10.3, 2.15, -5.3],
    aim: [-6.5, 1.25, -13.7],
    fov: 62,
  },
  tower: {
    name: 'Campanile',
    setting: 'Sather Tower',
    day: 'Late sun separates the stone faces and the belfry.',
    night: 'The clock face stays warm against the blue-gray tower.',
    eye: [-43, 12, 60],
    aim: [0, 42, 0],
    fov: 69,
  },
};

export function startReview({
  viewport,
  renderer,
  scene,
  map,
  art,
  lighting,
  interiors,
  camera,
  sound,
  preview,
  player,
}) {
  const atlas = document.querySelector('.atlas');
  const canvas = renderer.domElement;
  document.title = 'Lighting Review · Flip Side: Berkeley';
  document.body.classList.replace('review-loading', 'lighting-review');
  atlas.className = 'review-layout';
  atlas.innerHTML = `
    <header class="review-head"><div><p>Flip Side <span>/</span> Berkeley</p><h1>Lighting Review</h1></div>
      <a href="../?lighting=preview">Play campaign <span aria-hidden="true">↗</span></a></header>
    <section class="review-film" aria-label="Fixed camera comparison">
      <div class="film-stage"></div>
      <footer class="film-caption"><div><h2 id="shot-title"></h2><p id="shot-notes"></p></div><output id="shot-state"></output></footer>
    </section>
    <aside class="review-desk" aria-label="Lighting controls">
      <fieldset><legend>Camera position</legend><div class="shot-list"></div></fieldset>
      <fieldset><legend>Time of day</legend><div class="review-switch"><button data-time="day">Day</button><button data-time="night">Night</button></div></fieldset>
      <fieldset><legend>Lighting treatment</legend><div class="review-switch"><button data-look="original">Original</button><button data-look="preview">Preview</button></div></fieldset>
      <fieldset><legend>Replay an event</legend><button data-event="crossing">Sather Gate crossing <span>↻</span></button><button data-event="fault">Streetlamp short circuit <span>↻</span></button>
      <p class="review-status" role="status" id="review-status"></p></fieldset>
      <div class="review-links"><button id="review-mute"></button><a href="../lighting-review/day-night.jpg" download>Comparison sheet ↓</a></div>
    </aside>`;
  const $ = (q) => atlas.querySelector(q);
  const stage = $('.film-stage');
  stage.append(canvas);
  canvas.tabIndex = -1;
  canvas.setAttribute('aria-label', 'Fixed campus camera');
  player.group.visible = player.shadow.visible = false;
  for (const [key, v] of Object.entries(views)) {
    const button = document.createElement('button');
    button.dataset.shot = key;
    button.innerHTML = `<strong>${v.name}</strong><small>${v.setting}</small>`;
    $('.shot-list').append(button);
  }
  const focus = new THREE.Vector3();
  let shot,
    room = null,
    night = false,
    enabled = true,
    replay = null,
    clock = 0,
    previous = 0,
    serial = 0;
  let frame;
  const locationFor = (name) => map.landmarks.find((l) => l.name === name);
  function setShot(id) {
    if (room) interiors.leave();
    room = null;
    shot = id;
    const v = views[id];
    let base;
    if (id === 'doe') {
      room = interiors.enter(interiors.forBuilding('Doe Library'), 1);
      base = room.origin;
    } else {
      const anchor =
        id === 'gate' ? locationFor('Sather Gate') : id === 'tower' ? locationFor('Campanile') : lampSite;
      base = { x: anchor.x, z: anchor.z, y: map.heightAt(anchor.x, anchor.z) };
    }
    const [x, y, z] = v.eye,
      [tx, ty, tz] = v.aim;
    camera.position.set(base.x + x, base.y + y, base.z + z);
    camera.fov = v.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(base.x + tx, base.y + ty, base.z + tz);
    focus.set(base.x + tx, base.y + (id === 'tower' ? 2 : ty), base.z + tz);
    renderer.shadowMap.needsUpdate = true;
  }
  function label() {
    for (const b of atlas.querySelectorAll('[data-shot]'))
      b.setAttribute('aria-pressed', String(b.dataset.shot === shot));
    for (const b of atlas.querySelectorAll('[data-look]'))
      b.setAttribute('aria-pressed', String((b.dataset.look === 'preview') === enabled));
    for (const b of atlas.querySelectorAll('[data-time]'))
      b.setAttribute('aria-pressed', String((b.dataset.time === 'night') === night));
    $('#shot-title').textContent = views[shot].name;
    $('#shot-notes').textContent = enabled
      ? views[shot][night ? 'night' : 'day']
      : 'Current campus build, viewed from the same camera.';
    $('#shot-state').textContent = (enabled ? 'Preview' : 'Original') + ' / ' + (night ? 'Night' : 'Day');
    $('#review-mute').textContent = sound.muted ? 'Unmute audio' : 'Mute audio';
    $('#review-mute').setAttribute('aria-pressed', String(sound.muted));
  }
  function applyBase() {
    if (night) lighting.enterNight();
    else lighting.enterDay();
    art.night.value = Number(night);
    label();
  }
  function stopReplay() {
    serial++;
    replay = null;
    clock = 0;
    preview.cancelFault();
    $('#review-status').textContent = '';
  }
  async function begin(event) {
    stopReplay();
    const token = serial;
    enabled = true;
    night = event === 'fault';
    setShot(event === 'fault' ? 'sproul' : 'gate');
    applyBase();
    await sound.prepareLamp();
    if (token !== serial) return;
    replay = event;
    if (event === 'fault') {
      preview.replayFault();
      $('#review-status').textContent = 'Playing the lamp fault';
    } else {
      sound.cue('bell-campanile', 0.85);
      $('#review-status').textContent = 'Playing the crossing';
    }
  }
  atlas.addEventListener('click', (event) => {
    const b = event.target.closest('button');
    if (!b) return;
    if (b.id === 'review-mute') {
      sound.setMuted(!sound.muted);
      sound.unlock();
      label();
      return;
    }
    if (b.dataset.event) {
      void begin(b.dataset.event);
      return;
    }
    stopReplay();
    if (b.dataset.shot) setShot(b.dataset.shot);
    if (b.dataset.time) night = b.dataset.time === 'night';
    if (b.dataset.look) enabled = b.dataset.look === 'preview';
    applyBase();
  });
  function resize() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  setShot('gate');
  applyBase();
  resize();
  function draw(time) {
    const elapsed = Math.min(0.25, Math.max(0, (time - (previous || time)) / 1000));
    previous = time;
    if (!document.hidden) clock += elapsed;
    let fraction;
    if (replay === 'crossing') {
      fraction = Math.min(1, clock / 2.55);
      if (fraction >= 1) {
        night = true;
        applyBase();
        replay = null;
        $('#review-status').textContent = 'Crossing complete';
      }
    }
    lighting.update(camera, focus, true, night);
    const active = preview.update({
      focus,
      room,
      enabled,
      night,
      fraction,
      dt: elapsed,
      paused: document.hidden,
    });
    if (replay === 'fault' && !active) {
      replay = null;
      $('#review-status').textContent = 'Power restored';
    }
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    cancelAnimationFrame(frame);
    $('#review-status').textContent = 'Restoring the 3D view…';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    previous = 0;
    renderer.shadowMap.needsUpdate = true;
    $('#review-status').textContent = '';
    frame = requestAnimationFrame(draw);
  });
  document.addEventListener('visibilitychange', () => {
    previous = 0;
  });
  frame = requestAnimationFrame(draw);
}
