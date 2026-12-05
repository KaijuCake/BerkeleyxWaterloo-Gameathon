// Captured mouse movement is relative, so a turn can continue past the screen edge.
// An uncaptured mouse (or a finger) only steers during a drag.
export function createMouseLook(canvas, { canLook, turn, updateHint }) {
  let drag = null;
  let requesting = false;
  let lockFailed = false;
  const locked = () => document.pointerLockElement === canvas;

  function refreshHint() {
    const touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    if (locked()) updateHint('Move mouse to look · Esc releases');
    else if (touch) updateHint('Drag on the view to look');
    else if (lockFailed || !canvas.requestPointerLock) updateHint('Drag to look · Hold at a side edge to keep turning');
    else updateHint('Click the view or press F for mouse look');
  }

  function endDrag() {
    if (!drag) return;
    const id = drag.id;
    drag = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function release() {
    endDrag();
    if (locked()) document.exitPointerLock();
  }

  async function capture() {
    if (!canLook() || locked() || requesting || !canvas.requestPointerLock) return;
    requesting = true;
    try {
      try {
        await canvas.requestPointerLock({ unadjustedMovement: true });
      } catch (error) {
        if (error?.name !== 'NotSupportedError' && error?.name !== 'TypeError') throw error;
        if (canLook()) await canvas.requestPointerLock();
      }
    } catch {
      lockFailed = true;
      refreshHint();
    } finally {
      requesting = false;
    }
  }

  document.addEventListener('pointerlockchange', () => {
    if (locked()) {
      if (!canLook()) { release(); return; }
      endDrag();
      canvas.focus({ preventScroll: true });
      lockFailed = false;
    }
    refreshHint();
  });
  document.addEventListener('pointerlockerror', () => {
    lockFailed = !locked();
    refreshHint();
  });
  document.addEventListener('mousemove', event => {
    if (locked() && canLook()) turn(event.movementX, event.movementY);
  });

  canvas.addEventListener('pointerdown', event => {
    if (!canLook() || locked() || drag || (event.button !== 0 && event.button !== 2)) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, edge: 0, bounds: canvas.getBoundingClientRect() };
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    if (event.pointerType === 'mouse' && event.button === 0) void capture();
  });
  canvas.addEventListener('pointermove', event => {
    if (!canLook() || locked() || drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    turn(dx, event.clientY - drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (event.pointerType === 'mouse' && dx) {
      const { left, right } = drag.bounds;
      const edgeBand = 24;
      // Deliberately drag outward into the edge band to sustain a turn.
      const edge = dx > 0 ? 1 - (right - drag.x) / edgeBand : 1 - (drag.x - left) / edgeBand;
      drag.edge = Math.sign(dx) * Math.max(0, Math.min(1, edge));
    }
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => { if (drag?.id === event.pointerId) endDrag(); });
  }

  return {
    capture, release, endDrag, refreshHint, locked,
    tick(dt) {
      if (drag?.edge && canLook() && !locked()) turn(drag.edge * 820 * dt, 0);
    },
  };
}
