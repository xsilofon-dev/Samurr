/**
 * Мультитач-контролер для планшетів і смартфонів:
 * - Лівий аналоговий джойстик (плавний біг -> автоспринт при відхиленні > 76%)
 * - Праві бойові кнопки (Удар / Перекат / Стрибок)
 * - Огляд камерою одним пальцем по екрану + Pinch-to-Zoom двома пальцями
 */

export function createTouchControls({ canvas, onSlash, onJump, onDash, onOrbitDelta, onZoomDelta }) {
  const hud = document.getElementById('touch-hud');
  const joyZone = document.getElementById('joy-zone');
  const joyKnob = document.getElementById('joy-knob');
  const btnSlash = document.getElementById('tbtn-slash');
  const btnJump = document.getElementById('tbtn-jump');
  const btnRoll = document.getElementById('tbtn-roll');

  let enabled = false;
  const moveInput = { x: 0, z: 0, sprint: false };

  // === 1. Лівий віртуальний джойстик ===
  let joyTouchId = null;
  let joyCenterX = 0, joyCenterY = 0;
  const MAX_RAD = 48;

  function resetJoystick() {
    joyTouchId = null;
    moveInput.x = 0;
    moveInput.z = 0;
    moveInput.sprint = false;
    joyKnob.style.transform = 'translate(-50%, -50%)';
    joyZone.classList.remove('sprinting');
  }

  function updateJoystick(clientX, clientY) {
    let dx = clientX - joyCenterX;
    let dy = clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RAD) {
      dx = (dx / dist) * MAX_RAD;
      dy = (dy / dist) * MAX_RAD;
    }
    joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const norm = Math.min(1, dist / MAX_RAD);
    if (norm < 0.14) {
      moveInput.x = 0;
      moveInput.z = 0;
      moveInput.sprint = false;
      joyZone.classList.remove('sprinting');
    } else {
      moveInput.x = dx / MAX_RAD;
      moveInput.z = dy / MAX_RAD;
      moveInput.sprint = norm > 0.76;
      joyZone.classList.toggle('sprinting', moveInput.sprint);
    }
  }

  joyZone.addEventListener('pointerdown', (e) => {
    if (!enabled) return;
    e.preventDefault();
    e.stopPropagation();
    joyZone.setPointerCapture(e.pointerId);
    joyTouchId = e.pointerId;
    const r = joyZone.getBoundingClientRect();
    joyCenterX = r.left + r.width / 2;
    joyCenterY = r.top + r.height / 2;
    updateJoystick(e.clientX, e.clientY);
  });

  joyZone.addEventListener('pointermove', (e) => {
    if (!enabled || e.pointerId !== joyTouchId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  });

  const endJoy = (e) => {
    if (e.pointerId === joyTouchId) resetJoystick();
  };
  joyZone.addEventListener('pointerup', endJoy);
  joyZone.addEventListener('pointercancel', endJoy);

  // === 2. Кнопки бою (підтримують швидкі натискання під час утримання джойстика) ===
  function bindActionBtn(el, fn) {
    el.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('pressed');
      fn();
    });
    const rel = () => el.classList.remove('pressed');
    el.addEventListener('pointerup', rel);
    el.addEventListener('pointercancel', rel);
    el.addEventListener('pointerleave', rel);
  }

  bindActionBtn(btnSlash, () => onSlash());
  bindActionBtn(btnJump, () => onJump());
  bindActionBtn(btnRoll, () => onDash());

  // === 3. Камера пальцями по canvas (1 палець — обертання, 2 пальці — зум) ===
  const activeCamPointers = new Map();
  let prevPinchDist = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled) return;
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    activeCamPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeCamPointers.size === 2) {
      const pts = [...activeCamPointers.values()];
      prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!enabled || !activeCamPointers.has(e.pointerId)) return;
    e.preventDefault();
    const prev = activeCamPointers.get(e.pointerId);
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    activeCamPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activeCamPointers.size === 1) {
      onOrbitDelta(dx, dy);
    } else if (activeCamPointers.size === 2) {
      const pts = [...activeCamPointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (prevPinchDist > 0) {
        onZoomDelta((prevPinchDist - dist) * 0.03);
      }
      prevPinchDist = dist;
    }
  });

  const endCamPtr = (e) => {
    activeCamPointers.delete(e.pointerId);
    if (activeCamPointers.size < 2) prevPinchDist = 0;
  };
  canvas.addEventListener('pointerup', endCamPtr);
  canvas.addEventListener('pointercancel', endCamPtr);

  function setEnabled(flag) {
    enabled = !!flag;
    hud.classList.toggle('show', enabled);
    if (!enabled) {
      resetJoystick();
      activeCamPointers.clear();
    }
  }

  return { moveInput, setEnabled, isEnabled: () => enabled };
}
