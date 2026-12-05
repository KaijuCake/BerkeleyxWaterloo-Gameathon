const path = (file) => new URL('./sound-review/clips/' + file, document.baseURI);
const stepFiles = (surface) => Array.from({ length: 4 }, (_, i) => 'step-' + surface + '-0' + (i + 1));
const footsteps = { stone: stepFiles('stone'), grass: stepFiles('grass') };

export function createCampusAudio(map) {
  const AudioEngine = window.AudioContext ?? window.webkitAudioContext;
  const landmarks = Object.fromEntries(map.landmarks.map((point) => [point.name, point]));
  const zones = [
    ['amb-bench', landmarks['Doe Library'], 125, .34],
    ['amb-glade', map.glade, 115, .35],
    ['amb-esplanade', landmarks.Campanile, 145, .39],
    ['amb-creek', landmarks['Sather Gate'], 44, .25],
    ['amb-campus-edge', null, 0, .19],
  ].filter(([, point, radius]) => point || !radius);
  const pending = new Map();
  const buffers = new Map();
  const beds = new Map();
  let context, master, panner, bellFilter;
  let walking = false;
  let muted = false;
  let distanceSinceStep = 0;
  let previousStep = '';
  let bellSource = null;
  let rangThisWalk = false;

  function gainNode(level) {
    const node = context.createGain();
    node.gain.value = level;
    return node;
  }

  function file(id, extension) {
    if (!pending.has(id)) {
      pending.set(id, fetch(path(id + '.' + extension)).then(async (result) => {
        if (!result.ok) throw new Error('Could not load ' + id);
        const buffer = await context.decodeAudioData(await result.arrayBuffer());
        buffers.set(id, buffer);
        return buffer;
      }).catch(() => { pending.delete(id); }));
    }
    return pending.get(id);
  }

  function source(id, target, loop = false) {
    if (!buffers.has(id)) return null;
    const player = context.createBufferSource();
    player.buffer = buffers.get(id);
    player.loop = loop;
    player.connect(target);
    return player;
  }

  function enable() {
    if (!AudioEngine) return false;
    if (!context) {
      context = new AudioEngine();
      master = gainNode(0);
      master.connect(context.destination);
      const tower = landmarks.Campanile;
      if (tower) {
        panner = context.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = 60;
        panner.rolloffFactor = 1.05;
        panner.maxDistance = 1000;
        panner.positionX.value = tower.x;
        panner.positionY.value = tower.y;
        panner.positionZ.value = tower.z;
        bellFilter = context.createBiquadFilter();
        bellFilter.type = 'lowpass';
        bellFilter.connect(panner).connect(master);
        file('tower-bell', 'm4a');
      }
      for (const [id] of zones) file(id, 'flac');
      for (const id of [...footsteps.stone, ...footsteps.grass]) file(id, 'm4a');
    }
    context.resume().catch(() => {});
    applyMaster();
    return true;
  }

  function applyMaster() {
    if (!context) return;
    master.gain.setTargetAtTime(walking && !muted && !document.hidden ? .72 : 0, context.currentTime, .012);
  }

  function setMuted(value) {
    muted = value;
    applyMaster();
  }

  function setWalking(value) {
    if (walking === value) return;
    walking = value;
    distanceSinceStep = 0;
    rangThisWalk = false;
    applyMaster();
    if (!walking) {
      for (const { player } of beds.values()) player.stop();
      beds.clear();
      if (bellSource) bellSource.stop();
    }
  }

  function updateListener(position, yaw, pitch) {
    const listener = context.listener;
    const parameters = [
      [listener.positionX, position.x], [listener.positionY, position.y], [listener.positionZ, position.z],
      [listener.forwardX, -Math.sin(yaw)*Math.cos(pitch)], [listener.forwardY, Math.sin(pitch)],
      [listener.forwardZ, -Math.cos(yaw)*Math.cos(pitch)],
      [listener.upX, Math.sin(yaw)*Math.sin(pitch)], [listener.upY, Math.cos(pitch)],
      [listener.upZ, Math.cos(yaw)*Math.sin(pitch)],
    ];
    for (const [parameter, value] of parameters) parameter.value = value;
  }

  function playStep(position) {
    const variants = footsteps[map.stepSurface(position.x, position.z)].filter(
      (id) => id !== previousStep && buffers.has(id)
    );
    if (!variants.length) return;
    const id = variants[Math.floor(Math.random() * variants.length)];
    const volume = gainNode(.59 + Math.random() * .095);
    volume.connect(master);
    const step = source(id, volume);
    step.playbackRate.value = .95 + Math.random() * .1;
    step.start();
    step.onended = () => volume.disconnect();
    previousStep = id;
  }

  function update(position, yaw, pitch, displacement) {
    if (!walking || !context || context.state !== 'running' || document.hidden) return;
    const now = context.currentTime;
    const dist = (point) => Math.hypot(point.x - position.x, point.z - position.z);
    for (const [id, point, radius, level] of zones) {
      if (!beds.has(id) && buffers.has(id)) {
        const gain = gainNode(0);
        gain.connect(master);
        const player = source(id, gain, true);
        player.onended = () => gain.disconnect();
        player.start(0, Math.random() * player.buffer.duration);
        beds.set(id, { player, gain });
      }
      const amount = point ? Math.max(0, 1 - dist(point) / radius) : 1;
      beds.get(id)?.gain.gain.setTargetAtTime(level * amount, now, .28);
    }

    if (panner) {
      updateListener(position, yaw, pitch);
      const distance = dist(landmarks.Campanile);
      bellFilter.frequency.setTargetAtTime(Math.max(770, 5900 - distance * 11.5), now, .14);
      if (!muted && !rangThisWalk && distance < 260 && buffers.has('tower-bell')) {
        const strike = source('tower-bell', bellFilter);
        bellSource = strike;
        strike.onended = () => { if (bellSource === strike) bellSource = null; };
        strike.start();
        rangThisWalk = true;
      }
    }

    if (!muted && displacement > .001) {
      distanceSinceStep += displacement;
      if (distanceSinceStep >= 5.6) {
        distanceSinceStep -= 5.6;
        playStep(position);
      }
    }
  }

  document.addEventListener('visibilitychange', applyMaster);
  return { available: Boolean(AudioEngine), enable, setMuted, setWalking, update };
}
