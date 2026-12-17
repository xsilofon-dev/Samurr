import * as THREE from 'three';
import { createAsciiPostPass } from './shaders/asciiShader.js?v=11';
import { buildCathedralWorld } from './world/cathedralScene.js?v=11';
import { createRoninController } from './entities/ronin.js?v=11';
import { createTouchControls } from './touchControls.js?v=11';

const viewport = document.getElementById('viewport');
const canvas = document.getElementById('webgl-canvas');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
}

// 1. WebGL Renderer + два Offscreen буфери:
//    sceneRT       — повна освітлена 3D-сцена
//    heroNormalRT  — 3D-нормалі та маска видимого героя (для подвійної сітки ASCII + 3D-контурів!)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
// DPR = 1 ідеально для чіткої ASCII-сітки і дає до 4× більший FPS на HiDPI екранах
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 140);

const rtOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat };
const sceneRT = new THREE.WebGLRenderTarget(800, 600, rtOpts);
const heroNormalRT = new THREE.WebGLRenderTarget(800, 600, {
  minFilter: THREE.NearestFilter,
  magFilter: THREE.NearestFilter,
  format: THREE.RGBAFormat,
});

// Матеріали для проходу нормалей героя з коректним перекриттям світом (Z-occlusion)
const depthOnlyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true });
const heroNormalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });

// 2. Модулі проєкту: Dual-Res GLSL-шейдер + 3D-світ + Герой
const { postScene, postCam, uniforms: postUniforms } = createAsciiPostPass(sceneRT, heroNormalRT);
const { worldGroup, rimLight, updateWorld } = buildCathedralWorld(scene);
const ronin = createRoninController(scene, showToast);

function handleResize() {
  const rect = viewport.getBoundingClientRect();
  const w = Math.max(320, Math.floor(rect.width));
  const h = Math.max(240, Math.floor(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();

  const pr = renderer.getPixelRatio();
  const rw = Math.floor(w * pr);
  const rh = Math.floor(h * pr);
  sceneRT.setSize(rw, rh);
  heroNormalRT.setSize(rw, rh);
  postUniforms.uResolution.value.set(rw, rh);

  const gx = Math.floor(rw / postUniforms.uHeroCellSize.value);
  const gy = Math.floor(rh / postUniforms.uHeroCellSize.value);
  document.getElementById('stat-grid').textContent = `${gx} × ${gy} (герой)`;
}
window.addEventListener('resize', handleResize);

// 3. Керування камерою, клавіатурою, тачскріном та UI лабораторії
const keys = {};
let camYaw = 0.52, camPitch = 0.34, camDist = 5.4;
let targetCamYaw = camYaw, targetCamPitch = camPitch, targetCamDist = camDist;

const touchCtrl = createTouchControls({
  canvas,
  onSlash: () => ronin.triggerSlash(),
  onJump: () => ronin.triggerJump(),
  onDash: () => ronin.triggerDash(camYaw, keys, touchCtrl.moveInput),
  onOrbitDelta: (dx, dy) => {
    targetCamYaw -= dx * 0.0085;
    targetCamPitch = Math.max(0.12, Math.min(1.15, targetCamPitch + dy * 0.007));
  },
  onZoomDelta: (delta) => {
    targetCamDist = Math.max(3.2, Math.min(24.0, targetCamDist + delta));
  },
});

const deviceModal = document.getElementById('device-modal');
const btnInputMode = document.getElementById('btn-input-mode');
const hintBar = document.querySelector('.hint-bar');
const labPanel = document.getElementById('lab-panel');

// Підсвічуємо рекомендований варіант залежно від наявності сенсора
const likelyTouch = (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
document.getElementById(likelyTouch ? 'tag-rec-touch' : 'tag-rec-pc').style.display = 'inline-block';

function applyInputMode(isTouch) {
  touchCtrl.setEnabled(isTouch);
  deviceModal.classList.add('hidden');
  btnInputMode.textContent = isTouch ? '📱 Тач' : '🖥️ ПК';
  hintBar.style.display = isTouch ? 'none' : 'block';
  if (isTouch) {
    labPanel.classList.add('collapsed');
    showToast('📱 Режим планшета: лівий стік — біг/спринт, екран — камера, кнопки праворуч — бій!');
  } else {
    showToast('🖥️ Режим ПК: WASD + Shift, Пробіл — стрибок, ЛКМ/F — комбо, ПКМ/E — перекат');
  }
}

document.getElementById('btn-choose-pc').addEventListener('click', () => applyInputMode(false));
document.getElementById('btn-choose-touch').addEventListener('click', () => applyInputMode(true));
btnInputMode.addEventListener('click', () => applyInputMode(!touchCtrl.isEnabled()));

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); ronin.triggerJump(); }
  if (e.code === 'KeyF' || e.code === 'KeyJ') { ronin.triggerSlash(); }
  if (e.code === 'KeyE' || e.code === 'ControlLeft') { ronin.triggerDash(camYaw, keys, touchCtrl.moveInput); }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

let dragging = false, lastX = 0, lastY = 0, dragMoved = false;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.pointerType === 'pen') return; // обробляє touchControls
  if (e.button === 2) { ronin.triggerDash(camYaw, keys, touchCtrl.moveInput); return; }
  dragging = true; dragMoved = false; lastX = e.clientX; lastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragging || e.pointerType === 'touch' || e.pointerType === 'pen') return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  if (Math.hypot(dx, dy) > 4) dragMoved = true;
  lastX = e.clientX; lastY = e.clientY;
  targetCamYaw -= dx * 0.007;
  targetCamPitch = Math.max(0.12, Math.min(1.15, targetCamPitch + dy * 0.006));
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch' || e.pointerType === 'pen') return;
  if (dragging && !dragMoved) ronin.triggerSlash();
  dragging = false;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  targetCamDist = Math.max(3.2, Math.min(24.0, targetCamDist + e.deltaY * 0.008));
}, { passive: false });

function setViewMode(m) {
  postUniforms.uViewMode.value = m;
  document.getElementById('mode-ascii').classList.toggle('active', m === 0);
  document.getElementById('mode-split').classList.toggle('active', m === 1);
  document.getElementById('mode-raw').classList.toggle('active', m === 2);
  document.getElementById('split-badges').classList.toggle('show', m === 1);
}
document.getElementById('mode-ascii').addEventListener('click', () => setViewMode(0));
document.getElementById('mode-split').addEventListener('click', () => setViewMode(1));
document.getElementById('mode-raw').addEventListener('click', () => setViewMode(2));

document.getElementById('cam-close').addEventListener('click', (e) => {
  targetCamDist = 5.4; targetCamPitch = 0.34; targetCamYaw = 0.52;
  e.target.classList.add('active');
  document.getElementById('cam-iso').classList.remove('active');
});
document.getElementById('cam-iso').addEventListener('click', (e) => {
  targetCamDist = 17.5; targetCamPitch = 0.72; targetCamYaw = 0.65;
  e.target.classList.add('active');
  document.getElementById('cam-close').classList.remove('active');
});

document.getElementById('btn-toggle-lab').addEventListener('click', () => {
  document.getElementById('lab-panel').classList.toggle('collapsed');
});

document.getElementById('sl-hero-cell').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  postUniforms.uHeroCellSize.value = v;
  document.getElementById('val-hero-cell').textContent = `${v} px`;
  handleResize();
});
document.getElementById('sl-cell').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  postUniforms.uWorldCellSize.value = v;
  document.getElementById('val-cell').textContent = `${v} px`;
});
document.getElementById('sl-contrast').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  postUniforms.uContrast.value = v;
  document.getElementById('val-contrast').textContent = v.toFixed(2);
});
document.getElementById('sl-edge').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  postUniforms.uEdgeWeight.value = v;
  document.getElementById('val-edge').textContent = `${Math.round(v * 100)}%`;
});
document.getElementById('sl-rim').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  rimLight.intensity = v;
  document.getElementById('val-rim').textContent = v.toFixed(2);
});
document.getElementById('sel-palette').addEventListener('change', (e) => {
  postUniforms.uPalette.value = Number(e.target.value);
});

const glbInput = document.getElementById('glb-input');
const btnReset = document.getElementById('btn-reset-ronin');
const onModelPick = (file) => ronin.loadCustomGLB(file, () => { btnReset.style.display = 'inline-flex'; });

document.getElementById('btn-load-glb').addEventListener('click', () => glbInput.click());
document.getElementById('btn-pick-glb2').addEventListener('click', () => glbInput.click());
glbInput.addEventListener('change', (e) => { if (e.target.files[0]) onModelPick(e.target.files[0]); });
btnReset.addEventListener('click', () => {
  ronin.resetToRonin();
  btnReset.style.display = 'none';
});

const dropOverlay = document.getElementById('drop-overlay');
viewport.addEventListener('dragover', (e) => { e.preventDefault(); dropOverlay.classList.add('show'); });
viewport.addEventListener('dragleave', (e) => { if (e.target === dropOverlay) dropOverlay.classList.remove('show'); });
viewport.addEventListener('drop', (e) => {
  e.preventDefault();
  dropOverlay.classList.remove('show');
  if (e.dataTransfer.files && e.dataTransfer.files[0]) onModelPick(e.dataTransfer.files[0]);
});

// 4. Головний цикл (3 GPU-проходи: 3D-сцена -> 3D-нормалі героя -> Dual-Res ASCII)
handleResize();
let prevTs = 0, fpsFrames = 0, fpsAccum = 0;
const smoothLookTarget = new THREE.Vector3(0, 1.35, 0);

function renderHeroNormalMask() {
  const prevBg = scene.background;
  const prevFog = scene.fog;
  const prevAutoClear = renderer.autoClear;

  scene.background = null;
  scene.fog = null;
  renderer.setRenderTarget(heroNormalRT);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.autoClear = false;

  // Записуємо глибину світу (щоб стіни/огорожа перекривали героя і плащ)
  const heroVis = ronin.root.visible;
  const capeVis = ronin.capeMesh.visible;
  ronin.root.visible = false;
  ronin.capeMesh.visible = false;
  scene.overrideMaterial = depthOnlyMat;
  renderer.render(scene, camera);

  // Рендеримо нормалі героя + плаща з alpha = 1 (без FX-шлейфу меча!)
  const worldVis = worldGroup.visible;
  worldGroup.visible = false;
  ronin.root.visible = heroVis;
  ronin.capeMesh.visible = capeVis;
  ronin.setFxVisible(false);
  scene.overrideMaterial = heroNormalMat;
  renderer.render(scene, camera);
  ronin.setFxVisible(true);

  // Відновлюємо стан сцени
  scene.overrideMaterial = null;
  worldGroup.visible = worldVis;
  scene.background = prevBg;
  scene.fog = prevFog;
  renderer.autoClear = prevAutoClear;
}

function animate(ts) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, prevTs ? (ts - prevTs) / 1000 : 0.016);
  prevTs = ts;
  const t = ts * 0.001;

  fpsFrames++; fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    document.getElementById('stat-fps').textContent = String(Math.round(fpsFrames / fpsAccum));
    fpsFrames = 0; fpsAccum = 0;
  }

  const state = ronin.update(t, dt, keys, camYaw, touchCtrl.moveInput);
  updateWorld(t, dt, ronin.root.position, state.isSlashing);

  camYaw += (targetCamYaw - camYaw) * Math.min(1, dt * 8);
  camPitch += (targetCamPitch - camPitch) * Math.min(1, dt * 8);
  camDist += (targetCamDist - camDist) * Math.min(1, dt * 8);

  // Пружинна камера з плавним відставанням + мікротряска при ударі/приземленні
  const desiredLookX = ronin.root.position.x;
  const desiredLookY = 1.32 + ronin.root.position.y * 0.65;
  const desiredLookZ = ronin.root.position.z - (camDist > 11 ? 2.2 : 0);
  const camLerp = Math.min(1, dt * 9.5);
  smoothLookTarget.x += (desiredLookX - smoothLookTarget.x) * camLerp;
  smoothLookTarget.y += (desiredLookY - smoothLookTarget.y) * camLerp;
  smoothLookTarget.z += (desiredLookZ - smoothLookTarget.z) * camLerp;

  const sx = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 0.35 : 0;
  const sy = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 0.35 : 0;
  const dynDist = camDist + state.speedRatio * 0.55;

  camera.position.set(
    smoothLookTarget.x + Math.sin(camYaw) * Math.cos(camPitch) * dynDist + sx,
    smoothLookTarget.y + Math.sin(camPitch) * dynDist + sy,
    smoothLookTarget.z + Math.cos(camYaw) * Math.cos(camPitch) * dynDist
  );
  camera.lookAt(smoothLookTarget);

  // Прохід 1: Повна 3D-сцена у sceneRT
  renderer.setRenderTarget(sceneRT);
  renderer.setClearColor(0x06080e, 1);
  renderer.clear();
  renderer.render(scene, camera);

  // Прохід 2: 3D-нормалі та маска героя у heroNormalRT
  renderHeroNormalMask();

  // Прохід 3: Dual-Resolution GLSL ASCII на екран
  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);
}

requestAnimationFrame(animate);
