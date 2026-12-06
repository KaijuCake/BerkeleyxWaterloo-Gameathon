import * as THREE from 'three';
import { moveOnGround } from './collision.js';
import { createCombatEffects } from './combat-effects.js';
import { applyCombatDamage, COMBO_DAMAGE } from './combat-damage.js';
import { createGameAudio } from './game-audio.js';
import { createInventory } from './inventory.js';
import { createTutorialWorld } from './tutorial-world.js';
import { clearGroundSight, monitorSees } from './vision-cone.js';
import { makeWalkingDirections } from './walking-directions.js';
import { createWeaponView } from './weapon-view.js';
import { rollChestWeapon } from './weapons.js';
import { SprintMeter } from './sprint.js';

const point = (x, z) => ({ x, z });
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const get = (id) => document.getElementById(id);
const CHECKPOINT_KEY = 'berkeley-after-bell-checkpoint-v1';
const SOUND_KEY = 'berkeley-after-bell-sound-v1';
const COMBO_IMPACT = [0.17, 0.18, 0.2, 0.43];
const COMBO_RECOVERY = [0.55, 0.55, 0.58, 1.2];
const COMBO_WINDOW = 0.9;
const CHAIN_COOLDOWN = 1.74;
const ATTACK_BUFFER = 0.22;
const SHADOW_FALL = 0.36;
const DODGE_COOLDOWN = 1.05;
const DODGE_DURATION = 0.22;
const DODGE_INVULNERABILITY = 0.19;
const PLAYABLE_PHASES = new Set(['gate', 'chest', 'fight', 'checkpoint', 'safe', 'campus']);
const objectives = {
  gate: 'Approach Sather Gate',
  chest: 'Follow the marker to the chest',
  fight: 'Defeat the shadows',
  checkpoint: 'Reach the Campanile',
  safe: 'Campanile checkpoint',
};

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}

export function createTutorial({ atlas, viewport, camera, scene, map, paths, isOpen, player, campus, setNight, campusSound, reducedMotion, walk, explore, teleport, focus, stop, getDodgeDirection }) {
  const touch = matchMedia('(pointer: coarse)').matches;
  const tower = map.landmarks.find(({ name }) => name === 'Campanile');
  const gate = map.landmarks.find(({ name }) => name === 'Sather Gate');
  const points = {
    gate,
    start: point(-174, 150),
    arrival: point(-170, 109),
    chest: point(-167, 70),
    safe: point(-22, -60),
    enemies: [point(-175, 57), point(-161, 54), point(-150, 58)],
  };
  const world = createTutorialWorld(scene, map, player, points);
  const sightWorld = { height: map.heightAt, opaque: map.blocked,
    clearSight: (from, to) => clearGroundSight(from, to, sightWorld) };
  const shadowEye = new THREE.Vector3(), playerEye = new THREE.Vector3();
  const weaponView = createWeaponView(world.weapon, player);
  const character = player.group.position;
  const targetPosition = new THREE.Vector3();
  const projection = new THREE.Vector3();
  const dragStart = new THREE.Vector3();
  const hitFlash = new THREE.Color(0xe162aa);
  const finisherFlash = new THREE.Color(0xffc071);
  const menu = get('game-menu');
  const menuPlay = get('menu-play');
  const menuCheckpoint = get('menu-checkpoint');
  const panelHome = get('menu-home');
  const settings = get('settings-panel');
  const about = get('about-panel');
  const sound = get('game-sound');
  const volume = get('game-volume');
  const hud = get('story-hud');
  const objective = get('game-objective');
  const healthBar = get('game-health');
  const healthText = get('health-text');
  const staminaBar = get('game-stamina');
  const staminaText = get('stamina-text');
  const sprintVital = get('sprint-vital');
  const sprintButton = get('game-sprint');
  const dodgeButton = get('game-dodge');
  const dodgeLabel = get('game-dodge-label');
  const marker = get('objective-marker');
  const prompt = get('game-prompt');
  const interactButton = get('game-interact');
  const attackButton = get('game-attack');
  const cinematic = get('game-cinematic');
  const caption = get('cinematic-caption');
  const skip = get('cinematic-skip');
  const fade = get('game-fade');
  const inventoryPanel = get('game-inventory');
  const result = get('game-result');
  const resultTitle = get('result-title');
  const resultDescription = get('result-description');
  const resultAction = get('result-action');
  const soundPref = read(SOUND_KEY);
  sound.checked = !campusSound.muted;
  if (Number.isFinite(soundPref?.volume)) volume.value = String(THREE.MathUtils.clamp(soundPref.volume, 0, 100));
  const audio = createGameAudio(() => sound.checked ? Number(volume.value) / 100 : 0);
  campusSound.setVolume(Number(volume.value) / 100);
  const combatEffects = createCombatEffects({ viewport, camera, reducedMotion });

  let session = 'menu';
  let phase = 'idle';
  let resumePhase = false;
  let inventoryOpen = false;
  let checkpoint = read(CHECKPOINT_KEY);
  let checkpointDurable = Boolean(checkpoint?.worn);
  let stageTime = 0;
  let worldTime = 0;
  let checkpointDirections;
  let bellIndex = 0;
  let currentShot = -1;
  let dark = false;
  let health = 100;
  const stamina = new SprintMeter();
  let touchSprint = false;
  let invulnerable = 0;
  let comboIndex = 0;
  let comboUntil = 0;
  let attackDelay = 0;
  let chainCooldown = 0;
  let pendingStrike = null;
  let attackHeld = false;
  let attackBuffer = 0;
  let dodgeCooldown = 0;
  let dodgeTime = 0;
  const dodgeVector = new THREE.Vector3();
  let notice = '';
  let noticeTime = 0;
  let action = null;
  const bells = [[0.12, 196], [1.62, 246.94], [3.2, 293.66], [4.85, 246.94], [6.18, 196]];
  const rewards = ['hood', 'boots', 'charm'];
  const inventory = createInventory(get('equipment-slots'), get('backpack-slots'), () => {
    if (phase === 'safe' && inventoryOpen) {
      checkpoint = inventory.snapshot();
      checkpointDurable = save(CHECKPOINT_KEY, checkpoint);
    }
  });

  function resetCombatState(preserveDodgeCooldown = false, preserveFeedback = false) {
    comboIndex = 0;
    comboUntil = 0;
    attackDelay = 0;
    chainCooldown = 0;
    pendingStrike = null;
    attackHeld = false;
    attackBuffer = 0;
    if (!preserveDodgeCooldown) dodgeCooldown = 0;
    dodgeTime = 0;
    dodgeVector.set(0, 0, 0);
    if (!preserveFeedback) {
      player.clearCombatPose();
      combatEffects.clear();
    }
    dodgeButton.setAttribute('aria-pressed', 'false');
    dodgeButton.disabled = dodgeCooldown > 0;
    dodgeLabel.textContent = dodgeCooldown > 0.05 ? `Dodge ${dodgeCooldown.toFixed(1)}s` : 'Dodge';
  }

  function viewDirection() {
    const facing = camera.getWorldDirection(new THREE.Vector3());
    facing.y = 0;
    if (facing.lengthSq() < 0.001) {
      facing.set(-Math.sin(player.group.rotation.y), 0, -Math.cos(player.group.rotation.y));
    }
    return facing.normalize();
  }

  function nearestEnemy() {
    const facing = viewDirection();
    let nearest = null;
    let nearestScore = Infinity;
    for (const enemy of phase === 'campus' ? campus.combatTargets() : world.enemies) {
      if (enemy.hp <= 0 || !enemy.group.visible) continue;
      const offset = new THREE.Vector3(enemy.group.position.x - character.x, 0, enemy.group.position.z - character.z);
      const range = offset.length();
      if (range > 4.1 || range < 0.001) continue;
      const dot = offset.normalize().dot(facing);
      if (dot < 0.18) continue;
      const score = range - dot * 1.8;
      if (score < nearestScore) {
        nearest = enemy;
        nearestScore = score;
      }
    }
    return nearest;
  }

  function resolveStrike(strike) {
    const enemy = strike.enemy;
    if (!enemy || enemy.hp <= 0 || !enemy.group.visible || distance(enemy.group.position, character) > strike.range) return;
    if (phase === 'campus') {
      const damage = campus.strike(enemy, strike);
      if (damage) {
        combatEffects.showHit(enemy.group.position, damage, strike.finisher);
        audio.hit(strike.finisher);
      }
      return;
    }
    const damageDealt = applyCombatDamage(enemy, strike.damage);
    enemy.hit = strike.finisher ? 0.44 : 0.22;
    enemy.heavy = strike.finisher;
    enemy.windup = 0;
    enemy.clue = { x: character.x, z: character.z };
    enemy.cooldown = strike.finisher ? 0.9 : 0.72;
    combatEffects.showHit(enemy.group.position, damageDealt, strike.finisher);
    audio.hit(strike.finisher);

    if (enemy.hp === 0) {
      enemy.defeat = SHADOW_FALL;
      enemy.signal.visible = false;
      enemy.field.mesh.visible = false;
      inventory.collect(rewards[world.enemies.indexOf(enemy)]);
    } else if (strike.finisher) {
      const awayX = enemy.group.position.x - character.x;
      const awayZ = enemy.group.position.z - character.z;
      const length = Math.hypot(awayX, awayZ) || 1;
      moveOnGround(enemy.group.position, awayX / length * 1.25, awayZ / length * 1.25, map, 0.7);
    }

    const remaining = world.enemies.filter((target) => target.hp > 0).length;
    if (remaining === 0) {
      transition('checkpoint', true);
    } else {
      objective.textContent = `Defeat the shadows · ${remaining} left`;
    }
  }

  function canStartAttack() {
    return session === 'game' && !inventoryOpen && result.hidden &&
      ['fight', 'checkpoint', 'safe', 'campus'].includes(phase) && inventory.hasWeapon() && attackDelay <= 0 && chainCooldown <= 0;
  }

  function engage() {
    if (!canStartAttack()) return;
    if (worldTime > comboUntil) comboIndex = 0;
    const index = comboIndex + 1;
    const recovery = COMBO_RECOVERY[index - 1];
    const finisher = index === 4;
    const enemy = nearestEnemy();
    const facing = enemy
      ? new THREE.Vector3(enemy.group.position.x - character.x, 0, enemy.group.position.z - character.z).normalize()
      : viewDirection();
    player.group.rotation.y = Math.atan2(-facing.x, -facing.z);
    attackDelay = recovery;
    pendingStrike = {
      enemy,
      damage: COMBO_DAMAGE[index - 1],
      finisher,
      range: finisher ? 4.7 : 4.1,
      time: COMBO_IMPACT[index - 1],
    };
    player.playAttack(index, recovery, COMBO_IMPACT[index - 1]);
    audio.swing(finisher);

    if (finisher) {
      comboIndex = 0;
      comboUntil = 0;
      chainCooldown = CHAIN_COOLDOWN;
    } else {
      comboIndex = index;
      comboUntil = worldTime + recovery + COMBO_WINDOW;
    }
  }

  function pressAttack() {
    attackHeld = true;
    attackBuffer = ATTACK_BUFFER;
    if (canStartAttack()) {
      attackBuffer = 0;
      engage();
    }
  }

  function releaseAttack() {
    attackHeld = false;
  }

  function dodge() {
    if (session !== 'game' || inventoryOpen || !result.hidden || !PLAYABLE_PHASES.has(phase) ||
        dodgeCooldown > 0 || pendingStrike) return;
    const direction = getDodgeDirection?.() ?? viewDirection();
    dodgeVector.copy(direction);
    dodgeVector.y = 0;
    if (dodgeVector.lengthSq() < 0.001) dodgeVector.copy(viewDirection());
    dodgeVector.normalize();
    const right = new THREE.Vector3(Math.cos(player.group.rotation.y), 0, -Math.sin(player.group.rotation.y));
    player.playDodge(dodgeVector.dot(right), DODGE_DURATION);
    combatEffects.showDodge(character, dodgeVector);
    invulnerable = Math.max(invulnerable, DODGE_INVULNERABILITY);
    dodgeTime = DODGE_DURATION;
    dodgeCooldown = DODGE_COOLDOWN;
    attackDelay = 0;
    dodgeButton.setAttribute('aria-pressed', 'true');
  }

  function dodgeMovement(dt) {
    if (dodgeTime <= 0 || session !== 'game' || inventoryOpen || !PLAYABLE_PHASES.has(phase)) return { x: 0, z: 0 };
    const step = Math.min(dt, dodgeTime);
    dodgeTime = Math.max(0, dodgeTime - step);
    const distance = 18.5 * step;
    return { x: dodgeVector.x * distance, z: dodgeVector.z * distance };
  }

  function setDark(value) {
    dark = value;
    setNight(value);
  }

  function setHealth(value) {
    health = Math.max(0, Math.min(100, value));
    healthBar.value = health;
    healthText.textContent = String(health);
    healthBar.parentElement.dataset.low = String(health <= 25);
  }

  function cancelTouchSprint() {
    touchSprint = false;
    sprintButton.setAttribute('aria-pressed', 'false');
  }

  function renderStamina(active) {
    const value = Math.round(stamina.value);
    if (staminaBar.value !== value) {
      staminaBar.value = value;
      staminaText.textContent = `${value}%`;
    }
    const state = stamina.exhausted ? 'exhausted' : active ? 'active' : 'ready';
    if (sprintVital.dataset.state !== state) sprintVital.dataset.state = state;
  }

  function refillStamina() {
    stamina.reset();
    cancelTouchSprint();
    renderStamina(false);
  }

  function trackSprint(dt, active) {
    if (session !== 'game') return;
    stamina.update(dt, active);
    if (active && stamina.exhausted) cancelTouchSprint();
    renderStamina(active);
  }

  function showMenuPanel(panel) {
    panelHome.hidden = panel !== 'main';
    settings.hidden = panel !== 'settings';
    about.hidden = panel !== 'about';
    if (panel !== 'main') {
      (panel === 'settings' ? sound : about.querySelector('button')).focus();
    } else if (!menuPlay.disabled) {
      menuPlay.focus();
    }
  }

  function showSession(value) {
    session = value;
    cancelTouchSprint();
    if (value !== 'game') {
      resetCombatState();
      combatEffects.setVisible(false);
    } else {
      combatEffects.setVisible(PLAYABLE_PHASES.has(phase) && !inventoryOpen && result.hidden);
    }
    atlas.dataset.session = value;
    viewport.querySelector('canvas').tabIndex = value === 'menu' ? -1 : 0;
    menu.hidden = value !== 'menu';
    hud.hidden = value !== 'game' || phase === 'intro' || phase === 'rift';
    if (value !== 'game') cinematic.hidden = true;
  }

  function transition(next, preserveFeedback = false) {
    phase = next;
    atlas.dataset.phase = next;
    stageTime = 0;
    resetCombatState(true, preserveFeedback);
    combatEffects.setVisible(session === 'game' && PLAYABLE_PHASES.has(next) && !inventoryOpen && result.hidden);
    const movie = next === 'intro' || next === 'rift';
    cinematic.hidden = session !== 'game' || !movie;
    hud.hidden = session !== 'game' || movie;
    skip.hidden = next !== 'intro';
    atlas.dataset.cinematic = String(movie && session === 'game');
    world.portal.visible = next === 'rift';
    world.chest.visible = dark && ['chest', 'fight', 'checkpoint', 'safe'].includes(next);
    world.safe.visible = dark && ['checkpoint', 'safe'].includes(next);
    world.dust.visible = dark;
    if (next !== 'fight') for (const enemy of world.enemies) enemy.field.mesh.visible = false;
    marker.hidden = true;
    world.beacon.visible = false;
    action = null;
    prompt.hidden = true;
    interactButton.hidden = true;
    attackButton.hidden = true;
    dodgeButton.hidden = !PLAYABLE_PHASES.has(next);
    objective.textContent = objectives[next] ?? '';
    fade.style.opacity = '0';
  }

  function resetEncounter() {
    setHealth(100);
    refillStamina();
    resetCombatState();
    invulnerable = 0;
    noticeTime = 0;
    world.lid.rotation.x = 0;
    for (const enemy of world.enemies) {
      const { x, z } = enemy.origin;
      enemy.group.position.set(x, map.heightAt(x, z), z);
      enemy.group.rotation.y = Math.atan2(points.chest.x - x, points.chest.z - z);
      enemy.clue = null;
      enemy.field.mesh.visible = false;
      enemy.hp = 24;
      enemy.windup = 0;
      enemy.cooldown = 0.3;
      enemy.hit = 0;
      enemy.defeat = 0;
      enemy.heavy = false;
      enemy.model.rotation.set(0, 0, 0);
      enemy.model.scale.setScalar(1);
      enemy.group.visible = false;
      enemy.signal.visible = false;
    }
  }

  function openMenu() {
    stop();
    inventoryOpen = false;
    inventoryPanel.hidden = true;
    result.hidden = true;
    resumePhase = session === 'game' && !['dead', 'safe'].includes(phase);
    get('menu-campus').hidden = phase === 'campus';
    get('menu-explore').hidden = resumePhase;
    menuPlay.textContent = resumePhase ? 'Resume' : 'Play campaign';
    menuCheckpoint.hidden = !checkpoint?.worn || resumePhase;
    showSession('menu');
    showMenuPanel('main');
  }

  function start() {
    campusSound.setPaused(false);
    campusSound.unlock();
    audio.enable();
    if (resumePhase) {
      showSession('game');
      const movie = phase === 'intro' || phase === 'rift';
      cinematic.hidden = !movie;
      atlas.dataset.cinematic = String(movie);
      focus();
      return;
    }
    inventory.reset();
    setDark(false);
    resetEncounter();
    world.root.visible = true;
    bellIndex = 0;
    currentShot = -1;
    walk();
    teleport(points.start, points.gate);
    showSession('game');
    transition('intro');
    caption.textContent = 'The Campanile bells begin to ring.';
    focus();
  }

  function finishIntro() {
    if (phase !== 'intro') return;
    teleport(points.start, points.gate);
    transition('gate');
    focus();
  }

  function retry() {
    inventory.reset();
    resetEncounter();
    setDark(true);
    world.root.visible = true;
    result.hidden = true;
    walk();
    teleport(points.arrival, points.chest);
    showSession('game');
    transition('chest');
    focus();
  }

  function restoreCheckpoint() {
    if (!checkpoint?.worn) return;
    inventory.reset(checkpoint);
    enterCampus();
  }

  function enterCampus() {
    if (phase === 'campus') return;
    walk();
    campusSound.setPaused(false);
    campusSound.unlock();
    audio.enable();
    if (!inventory.ownsWeapon()) {
      inventory.collect(rollChestWeapon().id, true);
    }
    world.root.visible = false;
    result.hidden = true;
    invulnerable = 0;
    setDark(false);
    showSession('game');
    transition('campus');
    campus.start();
    focus();
  }

  function goExplore() {
    resumePhase = false;
    phase = 'idle';
    atlas.dataset.phase = phase;
    setDark(false);
    world.root.visible = false;
    world.weapon.visible = false;
    fade.style.opacity = '0';
    showSession('explore');
    atlas.dataset.cinematic = 'false';
    explore();
  }

  function openInventory(value) {
    if (session !== 'game' || !PLAYABLE_PHASES.has(phase) || !result.hidden) return;
    inventoryOpen = value;
    inventoryPanel.hidden = !value;
    if (value) {
      resetCombatState();
      combatEffects.setVisible(false);
    } else {
      combatEffects.setVisible(PLAYABLE_PHASES.has(phase));
    }
    cancelTouchSprint();
    stop();
    if (value) get('inventory-close').focus();
    else focus();
  }

  function lootChest() {
    if (phase !== 'chest' || distance(character, points.chest) > 4.2) return;
    const weapon = rollChestWeapon();
    inventory.collect(weapon.id, true);
    audio.chest();
    notice = `${weapon.name} equipped`;
    noticeTime = 3.5;
    for (const enemy of world.enemies) {
      enemy.group.visible = true;
      enemy.clue = { x: points.chest.x, z: points.chest.z };
    }
    transition('fight');
    focus();
  }

  function updateEnemy(enemy, dt, sneaking) {
    if (enemy.hp === 0) return;
    const position = enemy.group.position;
    const near = distance(position, character);
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    enemy.hit = Math.max(0, enemy.hit - dt);
    shadowEye.copy(position).y += 2.02;
    playerEye.copy(character).y += sneaking ? 1.24 : 1.65;
    const seen = !enemy.hit && monitorSees(shadowEye, enemy.group.rotation.y, playerEye, sneaking, enemy.profile, sightWorld);
    if (seen) enemy.clue = { x: character.x, z: character.z };
    const clue = enemy.clue;
    const gap = clue ? distance(position, clue) : 0;
    if (clue && gap > 0.1 && !enemy.windup && !enemy.hit) {
      const delta = Math.atan2(clue.x - position.x, clue.z - position.z) - enemy.group.rotation.y;
      enemy.group.rotation.y += THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -dt * 3, dt * 3);
    }
    enemy.field.update(near < 37 && !enemy.hit && sightWorld.clearSight(shadowEye, playerEye),
      dt, position, enemy.group.rotation.y, shadowEye.y, sneaking ? enemy.profile.sneakRange : enemy.profile.range,
      enemy.profile.halfAngle, enemy.profile.color, sightWorld);
    const recoil = Math.min(1, enemy.hit / (enemy.heavy ? 0.34 : 0.14));
    enemy.body.emissive.setHex(0x0b0518);
    if (recoil > 0) enemy.body.emissive.lerp(enemy.heavy ? finisherFlash : hitFlash, recoil * recoil);
    enemy.model.rotation.x = reducedMotion ? 0 : -recoil * (enemy.heavy ? 0.58 : 0.34);
    enemy.signal.visible = enemy.windup > 0;
    enemy.left.rotation.x = enemy.windup ? -0.85 : recoil * 0.58;
    enemy.right.rotation.x = enemy.windup ? -0.85 : recoil * 0.67;
    if (near > 1.72 && near < 30) {
      const chasePace = enemy.windup > 0 ? 7.5 : 9.9;
      const step = Math.min((enemy.hit ? 1 : chasePace) * dt, near - 1.55) / near;
      moveOnGround(position, (character.x - position.x) * step, (character.z - position.z) * step, map, 0.7);
    }
    if (enemy.windup > 0) {
      enemy.windup = Math.max(0, enemy.windup - dt);
      if (enemy.windup === 0) {
        enemy.cooldown = 1.48;
        if (seen && near < 2.55 && character.y < position.y + 2.18 && invulnerable === 0) {
          invulnerable = 0.52;
          setHealth(health - (19 - inventory.defense() * 3));
          audio.hurt();
        }
      }
    } else if (seen && near <= 1.72 && enemy.cooldown === 0) {
      enemy.windup = 0.56;
    } else if (clue && gap > (seen ? 1.72 : 0.25)) {
      const speed = Math.min(1, (enemy.hit ? 1 : 4.15) * dt / gap);
      moveOnGround(position, (clue.x - position.x) * speed, (clue.z - position.z) * speed, map, 0.7);
    } else if (!seen) {
      enemy.clue = null;
    }
  }

  function finish() {
    setHealth(100);
    refillStamina();
    transition('safe');
    checkpoint = inventory.snapshot();
    checkpointDurable = save(CHECKPOINT_KEY, checkpoint);
    audio.checkpoint();
    stop();
    result.hidden = false;
    resultTitle.textContent = 'Campanile checkpoint';
    resultDescription.textContent = checkpointDurable
      ? 'The tower is safe. Your equipment and checkpoint are saved in this browser.'
      : 'The tower is safe. You can continue from this checkpoint while this tab stays open.';
    resultAction.textContent = 'Enter the campus loop';
    action = enterCampus;
    resultAction.focus();
  }

  function showDefeat() {
    transition('dead');
    stop();
    result.hidden = false;
    resultTitle.textContent = 'Lost in the crossing';
    resultDescription.textContent = 'Try the crossing again from Sather Gate.';
    resultAction.textContent = 'Retry';
    action = retry;
    resultAction.focus();
  }

  function updateIntro() {
    while (bellIndex < bells.length && stageTime >= bells[bellIndex][0]) audio.bell(bells[bellIndex++][1]);
    const base = map.heightAt(tower.x, tower.z);
    const gateGround = map.heightAt(gate.x, gate.z);
    const shot = stageTime < 2.65 ? 0 : stageTime < 5.18 ? 1 : 2;
    const motion = reducedMotion ? 0 : stageTime;
    if (shot === 0) {
      camera.position.set(tower.x - 172 + motion * 9, base + 138 - motion * 4, tower.z + 168);
      camera.lookAt(tower.x, base + 53, tower.z);
    } else if (shot === 1) {
      camera.position.set(tower.x + 37 - motion * 1.8, base + 85, tower.z + 52);
      camera.lookAt(tower.x, base + 81, tower.z);
    } else {
      camera.position.set(gate.x + 14 - motion * 0.7, gateGround + 10 - motion * 0.48, gate.z + 24);
      camera.lookAt(gate.x, gateGround + 3.1, gate.z);
    }
    if (shot !== currentShot) {
      caption.textContent = ['The Campanile bells begin to ring.', 'A second tone answers from below.', 'Sather Gate'][shot];
      currentShot = shot;
    }
    if (stageTime >= 7.65) finishIntro();
  }

  function openRift() {
    dragStart.copy(character);
    transition('rift');
    stop();
    caption.textContent = 'The crossing opens.';
    audio.rift();
  }

  const riftProgress = () => Math.min(stageTime / 2.55, 1);
  function updateRift() {
    const fraction = riftProgress();
    world.portal.scale.set(0.86 * (0.67 + fraction * 0.33), 0.67 + fraction * 0.33, 1);
    world.swirl.rotation.z = -stageTime * 3.2;
    world.outer.rotation.z = stageTime * 2;
    const pull = THREE.MathUtils.smoothstep(fraction, 0.21, 0.84);
    character.x = THREE.MathUtils.lerp(dragStart.x, gate.x, pull);
    character.z = THREE.MathUtils.lerp(dragStart.z, gate.z + 0.25, pull);
    character.y = map.heightAt(character.x, character.z) + Math.sin(pull * Math.PI / 2) * 1.65;
    player.group.visible = true;
    const ground = map.heightAt(gate.x, gate.z);
    camera.position.set(gate.x + 6 - fraction * 5, ground + 5 - fraction, gate.z + 16 - fraction * 10);
    camera.lookAt(gate.x, ground + 2.8, gate.z);
    fade.style.opacity = String(THREE.MathUtils.smoothstep(fraction, 0.62, 0.91));
    if (fraction === 1) {
      setDark(true);
      teleport(points.arrival, points.chest);
      transition('chest');
      notice = 'Find something to defend yourself with.';
      noticeTime = 3.8;
    }
  }

  function updateMarker(target, label) {
    marker.hidden = !target;
    world.beacon.visible = Boolean(target);
    if (!target) return;
    const ground = map.heightAt(target.x, target.z);
    world.beacon.position.set(target.x, ground + 0.66, target.z);
    world.crystal.position.y = 1.18 + (reducedMotion ? 0 : Math.sin(worldTime * 3) * 0.26);
    world.crystal.rotation.y = worldTime;
    camera.updateMatrixWorld();
    targetPosition.set(target.x, ground + 3.4, target.z);
    projection.copy(targetPosition).applyMatrix4(camera.matrixWorldInverse);
    const behind = projection.z >= -0.12;
    const direction = projection.x;
    projection.copy(targetPosition).project(camera);
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const clampedX = behind ? (direction < 0 ? 96 : width - 96) : THREE.MathUtils.clamp((projection.x + 1) * width / 2, 91, width - 91);
    const clampedY = behind ? height * 0.52 : THREE.MathUtils.clamp((1 - projection.y) * height / 2, 134, height - 115);
    marker.style.left = `${clampedX}px`;
    marker.style.top = `${clampedY}px`;
    const arrow = behind || Math.abs(projection.x) > 1 ? (direction < 0 ? '← ' : '→ ') : '';
    const name = `${arrow}${label} · ${Math.round(distance(character, target))} m`;
    if (marker.textContent !== name) marker.textContent = name;
  }

  function update(dt, sneaking = false) {
    combatEffects.update(dt);
    if (session !== 'game' || inventoryOpen || !result.hidden) return;
    stageTime += dt;
    worldTime += dt;
    if (phase === 'intro') { updateIntro(); return; }
    if (phase === 'rift') { updateRift(); return; }

    invulnerable = Math.max(0, invulnerable - dt);
    attackDelay = Math.max(0, attackDelay - dt);
    chainCooldown = Math.max(0, chainCooldown - dt);
    dodgeCooldown = Math.max(0, dodgeCooldown - dt);
    if (pendingStrike) {
      pendingStrike.time -= dt;
      if (pendingStrike.time <= 0) {
        const strike = pendingStrike;
        pendingStrike = null;
        resolveStrike(strike);
      }
    }
    attackBuffer = Math.max(0, attackBuffer - dt);
    if (canStartAttack() && (attackHeld || attackBuffer > 0)) {
      attackBuffer = 0;
      engage();
    }
    dodgeButton.hidden = !PLAYABLE_PHASES.has(phase);
    dodgeButton.disabled = dodgeCooldown > 0 || Boolean(pendingStrike);
    dodgeButton.setAttribute('aria-pressed', String(dodgeTime > 0));
    const dodgeCopy = dodgeCooldown > 0.05 ? `Dodge ${dodgeCooldown.toFixed(1)}s` : 'Dodge';
    if (dodgeLabel.textContent !== dodgeCopy) dodgeLabel.textContent = dodgeCopy;
    noticeTime = Math.max(0, noticeTime - dt);
    weaponView.select(inventory.weapon());
    weaponView.attach();
    world.weapon.visible = (dark || phase === 'campus') && inventory.hasWeapon();
    combatEffects.traceSwing(world.weapon.visible && player.swinging ? weaponView.tip() : null, player.attackIndex === 4);
    for (const enemy of world.enemies) {
      if (!enemy.defeat) continue;
      enemy.defeat = Math.max(0, enemy.defeat - dt);
      const progress = 1 - enemy.defeat / SHADOW_FALL;
      if (!reducedMotion) {
        enemy.model.rotation.x = -0.24 - 1.18 * progress;
        enemy.model.scale.setScalar(1 - progress * progress * 0.7);
      }
      enemy.group.visible = enemy.defeat > 0;
    }
    if (phase === 'campus') {
      attackButton.hidden = !inventory.hasWeapon();
      return;
    }
    world.dust.position.y = reducedMotion ? 0 : Math.sin(worldTime * 0.4) * 0.68;
    if (dark && phase !== 'chest') {
      world.lid.rotation.x = Math.max(-1.3, world.lid.rotation.x - dt * 3.4);
      world.chestLight.intensity = 7;
    } else {
      world.chestLight.intensity = 18;
    }

    let target = null;
    let label = '';
    let message = noticeTime ? notice : '';
    const canLoot = phase === 'chest' && distance(character, points.chest) <= 4.2;
    interactButton.hidden = !canLoot;
    attackButton.hidden = phase !== 'fight' || !inventory.hasWeapon();
    if (phase === 'gate') {
      if (distance(character, gate) < 8.8) { openRift(); return; }
      target = gate;
      label = 'Sather Gate';
      message ||= touch ? 'Use the arrows to move. Drag the view to look around.' : 'WASD to move · Right-drag to look · X to sprint';
    } else if (phase === 'chest') {
      target = points.chest;
      label = 'Chest';
      if (canLoot) message = touch ? 'Tap Open chest to equip your weapon.' : 'Press E to open the chest';
    } else if (phase === 'fight') {
      for (const enemy of world.enemies) updateEnemy(enemy, dt, sneaking);
      if (health === 0) { showDefeat(); return; }
      if (!message) message = !inventory.hasWeapon() ? 'Open Inventory to equip a weapon.' : touch
        ? 'Hold Attack to chain four hits. Tap Dodge to evade.' : 'Hold F or left-click for four hits · Q to dodge';
    } else if (phase === 'checkpoint') {
      if (distance(character, points.safe) < 5.2) { finish(); return; }
      checkpointDirections ??= makeWalkingDirections(paths, (x, z) => !isOpen(x, z));
      target = checkpointDirections(character, points.safe);
      label = target === points.safe ? 'Campanile safe zone' : 'Campanile trail';
    }
    const messageChanged = prompt.textContent !== message;
    if (messageChanged) prompt.textContent = message;
    prompt.hidden = !message;
    updateMarker(target, label);
  }

  const settingChanged = () => {
    audio.setVolume();
    campusSound.setMuted(!sound.checked);
    campusSound.setVolume(Number(volume.value) / 100);
    save(SOUND_KEY, { enabled: sound.checked, volume: Number(volume.value) });
  };
  sound.addEventListener('change', settingChanged);
  volume.addEventListener('input', settingChanged);
  get('menu-settings').addEventListener('click', () => showMenuPanel('settings'));
  get('menu-about').addEventListener('click', () => showMenuPanel('about'));
  for (const button of menu.querySelectorAll('.menu-back')) button.addEventListener('click', () => showMenuPanel('main'));
  menuPlay.addEventListener('click', start);
  get('menu-campus').addEventListener('click', enterCampus);
  menuCheckpoint.addEventListener('click', restoreCheckpoint);
  get('menu-explore').addEventListener('click', goExplore);
  get('explorer-menu').addEventListener('click', openMenu);
  get('game-menu-open').addEventListener('click', openMenu);
  get('inventory-open').addEventListener('click', () => openInventory(true));
  get('inventory-close').addEventListener('click', () => openInventory(false));
  interactButton.addEventListener('click', lootChest);
  attackButton.addEventListener('pointerdown', pressAttack);
  attackButton.addEventListener('click', (event) => {
    if (event.detail === 0) {
      pressAttack();
      releaseAttack();
    }
    focus();
  });
  dodgeButton.addEventListener('click', () => { dodge(); focus(); });
  sprintButton.addEventListener('click', () => {
    if (stamina.exhausted) return;
    touchSprint = !touchSprint;
    sprintButton.setAttribute('aria-pressed', String(touchSprint));
    focus();
  });
  skip.addEventListener('click', finishIntro);
  resultAction.addEventListener('click', () => action?.());
  get('result-menu').addEventListener('click', openMenu);

  inventory.reset();
  showSession('menu');
  menuPlay.disabled = false;
  get('menu-campus').disabled = false;
  get('menu-explore').disabled = false;
  menuCheckpoint.hidden = !checkpoint?.worn;
  get('game-loading').hidden = true;

  return {
    update, enterCampus, goExplore,
    resetCombatState() { invulnerable = 0; resetCombatState(); },
    showStun: combatEffects.showStun,
    get cinematic() { return session === 'game' && (phase === 'intro' || phase === 'rift'); },
    get inTutorial() { return session === 'game' && phase !== 'campus'; },
    get invulnerable() { return invulnerable > 0; },
    get defense() { return inventory.defense(); },
    get night() { return dark; },
    get riftProgress() { return session === 'game' && phase === 'rift' ? riftProgress() : null; },
    syncMute() { sound.checked = !campusSound.muted; audio.setVolume(); },
    canSprint: (shiftHeld) => session === 'game' && !stamina.exhausted && (shiftHeld || touchSprint),
    trackSprint,
    dodgeMovement,
    cancelTouchSprint,
    selectingInMenu: () => session === 'menu',
    blocksMovement: () => session === 'menu' || session === 'game' &&
      (inventoryOpen || phase === 'intro' || phase === 'rift' || !result.hidden),
    attack: pressAttack,
    releaseAttack,
    handleKey(event) {
      if (event.code === 'Escape') {
        if (session === 'menu' && !panelHome.hidden) {
          if (resumePhase) start();
          return true;
        }
        if (session === 'menu') showMenuPanel('main');
        else if (inventoryOpen) openInventory(false);
        else openMenu();
        return true;
      }
      if (session !== 'game') return false;
      if (event.code === 'KeyI') {
        if (!event.repeat) openInventory(!inventoryOpen);
      } else if (event.code === 'KeyE' && phase !== 'campus') {
        if (!event.repeat && !inventoryOpen && result.hidden) lootChest();
      } else if (event.code === 'KeyQ') {
        if (!event.repeat) dodge();
      } else if (event.code === 'KeyF') {
        if (!event.repeat) pressAttack();
      } else return false;
      return true;
    },
  };
}
