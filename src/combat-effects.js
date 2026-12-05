import * as THREE from 'three';
import './combat-feedback.css';

const MAX_ACTIVE = 32;

export function createCombatEffects({ viewport, camera, reducedMotion }) {
  const layer = document.createElement('div');
  layer.className = 'combat-feedback';
  layer.setAttribute('aria-hidden', 'true');
  layer.hidden = true;
  viewport.append(layer);

  const active = [];
  const up = new THREE.Vector3(0, 1, 0);
  let driftDirection = 1;
  let lastTip = null;

  function remove(item) {
    item.element.remove();
    active.splice(active.indexOf(item), 1);
  }

  function add(className, position, lifetime, details = {}) {
    if (layer.hidden) return;
    if (active.length >= MAX_ACTIVE) remove(active[0]);
    const element = document.createElement('span');
    element.className = className;
    element.hidden = true;
    if (details.text !== undefined) element.textContent = details.text;
    layer.append(element);
    active.push({ element, position: position.clone(), age: 0, lifetime, ...details });
  }

  function showContact(position, text, finisher, stunned, height) {
    if (layer.hidden) return;
    driftDirection *= -1;
    const origin = position.clone();
    const variant = stunned ? ' is-stun' : finisher ? ' is-finisher' : '';
    add(`combat-impact${variant}`, origin.clone().addScaledVector(up, height), finisher ? 0.3 : 0.23, {
      finisher,
      direction: driftDirection,
      kind: 'impact',
    });
    add(`combat-number${variant}`, origin.addScaledVector(up, height + 0.38), finisher ? 0.94 : 0.82, {
      finisher,
      direction: driftDirection,
      drift: stunned ? 15 : 28 + Math.random() * 12,
      lift: finisher ? 58 : 46,
      kind: 'number',
      text,
    });
  }

  function showHit(position, amount, finisher) {
    showContact(position, String(amount), finisher, false, 1.55);
  }

  function showStun(position, height) {
    showContact(position, 'STUNNED', false, true, height);
  }

  function traceSwing(tip, finisher = false) {
    if (!tip || layer.hidden || reducedMotion) {
      lastTip = null;
      return;
    }
    if (lastTip && lastTip.distanceToSquared(tip) > 0.0025 && lastTip.distanceToSquared(tip) < 16) {
      add(finisher ? 'combat-trail is-finisher' : 'combat-trail', tip, finisher ? 0.19 : 0.12, {
        kind: 'trail', tail: lastTip,
      });
    }
    lastTip = tip.clone();
  }

  function showDodge(position, direction) {
    if (reducedMotion || layer.hidden) return;
    const origin = position.clone().addScaledVector(up, 1.08);
    const tail = origin.clone().addScaledVector(direction, -2.5);
    add('combat-dash', origin, 0.2, { kind: 'dash', tail });
  }

  function project(position) {
    const projected = position.clone().project(camera);
    if (projected.z <= -1 || projected.z >= 1) return null;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return null;
    const x = (projected.x + 1) * width / 2;
    const y = (1 - projected.y) * height / 2;
    if (x < -120 || x > width + 120 || y < -100 || y > height + 100) return null;
    return { x, y, width, height };
  }

  function update(dt) {
    if (layer.hidden || active.length === 0) return;
    camera.updateMatrixWorld(true);
    for (let index = active.length - 1; index >= 0; index--) {
      const item = active[index];
      item.age += dt;
      if (item.age >= item.lifetime) {
        remove(item);
        continue;
      }

      const point = project(item.position);
      item.element.hidden = !point;
      if (!point) continue;
      const progress = item.age / item.lifetime;
      const fadeStart = item.kind === 'number' ? 0.63 : 0;
      const fade = Math.max(0, (progress - fadeStart) / (1 - fadeStart));
      const easedFade = fade * fade * (3 - 2 * fade);
      const viewportScale = THREE.MathUtils.clamp(point.height / 720, 0.66, 1.22);

      if (item.kind === 'number') {
        if (reducedMotion) {
          item.element.style.left = `${point.x}px`;
          item.element.style.top = `${point.y}px`;
          item.element.style.opacity = String(1 - easedFade);
          item.element.style.transform = 'translate(-50%, -50%)';
          item.element.style.rotate = '0deg';
          continue;
        }
        const pop = progress < 0.1
          ? 0.66 + 0.64 * (1 - (1 - progress / 0.1) ** 3)
          : 1 + 0.3 * Math.max(0, (0.24 - progress) / 0.14) ** 2;
        const lateral = progress * (1.26 - 0.26 * progress);
        const height = item.lift * 4 * progress * (1 - progress) - 19 * progress ** 2;
        const shake = item.finisher && !reducedMotion ? Math.sin(item.age * 100) * 4 * (1 - progress) : 0;
        item.element.style.left = `${point.x + item.direction * (8 + item.drift * lateral) * viewportScale + shake}px`;
        item.element.style.top = `${point.y - height * viewportScale}px`;
        item.element.style.opacity = String(1 - easedFade);
        item.element.style.transform = `translate(-50%, -50%) scale(${pop})`;
        item.element.style.rotate = item.finisher && !reducedMotion ? `${Math.sin(item.age * 86) * 5 * (1 - progress)}deg` : '0deg';
      } else if (item.kind === 'impact') {
        const scale = reducedMotion ? 1 : 0.72 + progress * (item.finisher ? 1.8 : 1.3);
        item.element.style.left = `${point.x}px`;
        item.element.style.top = `${point.y}px`;
        item.element.style.opacity = String(1 - progress);
        item.element.style.transform = `translate(-50%, -50%) scale(${scale}) rotate(${reducedMotion ? 0 : item.direction * progress * 38}deg)`;
      } else {
        const tail = project(item.tail);
        item.element.hidden = !tail;
        if (!tail) continue;
        const dx = point.x - tail.x;
        const dy = point.y - tail.y;
        const length = Math.hypot(dx, dy);
        item.element.style.left = `${(point.x + tail.x) / 2}px`;
        item.element.style.top = `${(point.y + tail.y) / 2}px`;
        item.element.style.width = `${Math.max(item.kind === 'trail' ? 2 : 18, length)}px`;
        item.element.style.opacity = String(0.82 * (1 - progress));
        item.element.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(dy, dx)}rad) scaleX(${1 - progress * 0.35})`;
      }
    }
  }

  function clear() {
    for (const item of active) item.element.remove();
    active.length = 0;
    lastTip = null;
  }

  function setVisible(visible) {
    layer.hidden = !visible;
    if (!visible) clear();
  }

  return { clear, setVisible, showDodge, showHit, showStun, traceSwing, update };
}
