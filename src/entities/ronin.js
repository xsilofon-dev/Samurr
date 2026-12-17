import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';
import { buildAutoRiggedSkinnedMesh } from './autoRig.js?v=5';

export function createRoninController(scene, onNotify) {
  const root = new THREE.Group();
  scene.add(root);

  let activeRig = null;       // { skinned, bones, katanaGroup, slashTrail, trailMat }
  let customGlb = null;       // зовнішня модель із вбудованим скелетом
  let activeMixer = null;

  // Бойовий стан і механіка
  let speedBlend = 0;         // плавний перехід 0=стійка .. 1=хода .. 1.5=біг
  let walkPhase = 0;
  let comboStep = 0;          // 0, 1, 2 (3-ударне комбо катаною!)
  let comboWindow = 0;
  let slashTimer = 0;
  let slashDuration = 0.38;
  let dashTimer = 0;
  let dashCooldown = 0;
  const dashDir = new THREE.Vector3(0, 0, 1);

  const gltfLoader = new GLTFLoader();

  const sculptMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4f2,
    roughness: 0.52,
    metalness: 0.26,
    side: THREE.DoubleSide,
  });

  function clearHero() {
    if (activeRig) {
      root.remove(activeRig.skinned);
      root.remove(activeRig.slashTrail);
      activeRig = null;
    }
    if (customGlb) {
      root.remove(customGlb);
      customGlb = null;
    }
    activeMixer = null;
  }

  function mountAutoRiggedGltf(gltf, label, onLoaded) {
    clearHero();

    // Якщо у зовнішнього .glb вже є власна скелетна анімація — використовуємо її
    if (gltf.animations && gltf.animations.length > 0) {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.scale.setScalar(2.6 / (Math.max(size.x, size.y, size.z) || 1));
      box.setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -box.min.y, -center.z);
      customGlb = model;
      root.add(customGlb);
      activeMixer = new THREE.AnimationMixer(customGlb);
      activeMixer.clipAction(gltf.animations[0]).play();
      onLoaded?.();
      onNotify(`⚔️ Завантажено анімовану модель: ${label}`);
      return;
    }

    // Знаходимо головний Mesh і вбудовуємо наш 12-кістковий гуманоїдний скелет!
    let firstMesh = null;
    gltf.scene.traverse((obj) => {
      if (!firstMesh && obj.isMesh && obj.geometry) firstMesh = obj;
    });
    if (!firstMesh) {
      onNotify('❌ У файлі .glb не знайдено 3D-геометрії');
      return;
    }

    const hasTex = firstMesh.material && (firstMesh.material.map || firstMesh.material.vertexColors);
    const mat = hasTex ? firstMesh.material : sculptMat;

    activeRig = buildAutoRiggedSkinnedMesh(firstMesh.geometry, mat);
    root.add(activeRig.skinned);
    root.add(activeRig.slashTrail);

    onLoaded?.();
    onNotify(`⚔️ ${label}: вбудовано 12-кістковий скелет + 3-ударне комбо!`);
  }

  function loadDefaultRonin() {
    // Завантажуємо оптимізовану версію (51K полігонів -> 60 FPS!) з резервом на оригінал
    gltfLoader.load(
      './assets/ronin_3d_opt.glb',
      (gltf) => mountAutoRiggedGltf(gltf, 'Самурай-Ронін (Hunyuan3D + Авто-скелет)'),
      undefined,
      () => {
        gltfLoader.load('./assets/ronin_3d.glb', (gltf) => mountAutoRiggedGltf(gltf, 'Самурай-Ронін'));
      }
    );
  }

  loadDefaultRonin();

  function loadCustomGLB(file, onLoaded) {
    const url = URL.createObjectURL(file);
    onNotify(`⏳ Ригінг та завантаження ${file.name}...`);
    gltfLoader.load(
      url,
      (gltf) => {
        URL.revokeObjectURL(url);
        mountAutoRiggedGltf(gltf, file.name, onLoaded);
      },
      undefined,
      (err) => {
        URL.revokeObjectURL(url);
        console.error(err);
        onNotify('❌ Не вдалося прочитати .GLB/.GLTF файл');
      }
    );
  }

  function resetToRonin() {
    loadDefaultRonin();
  }

  function triggerSlash() {
    if (slashTimer > 0.1) return; // невелике вікно буфера комбо
    comboStep = comboWindow > 0 ? (comboStep + 1) % 3 : 0;
    slashDuration = comboStep === 2 ? 0.46 : 0.34;
    slashTimer = slashDuration;
    comboWindow = 0.85;
  }

  function triggerDash(camYaw, keys) {
    if (dashCooldown > 0 || dashTimer > 0) return;
    let mx = 0, mz = 0;
    if (keys['KeyW'] || keys['ArrowUp']) mz -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) mz += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
    const ang = (mx !== 0 || mz !== 0) ? (Math.atan2(mx, mz) + camYaw) : root.rotation.y;
    root.rotation.y = ang;
    dashDir.set(Math.sin(ang), 0, Math.cos(ang));
    dashTimer = 0.22;
    dashCooldown = 0.65;
  }

  function update(t, dt, keys, camYaw) {
    if (comboWindow > 0) comboWindow -= dt;
    if (dashCooldown > 0) dashCooldown -= dt;

    let mx = 0, mz = 0;
    if (keys['KeyW'] || keys['ArrowUp']) mz -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) mz += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;

    const moving = mx !== 0 || mz !== 0;
    const sprinting = moving && (keys['ShiftLeft'] || keys['ShiftRight']);

    // Рух (ривок або плавний біг/крок)
    if (dashTimer > 0) {
      dashTimer -= dt;
      const dSpeed = 14.5 * dt;
      root.position.x = Math.max(-14, Math.min(14, root.position.x + dashDir.x * dSpeed));
      root.position.z = Math.max(-5.5, Math.min(12, root.position.z + dashDir.z * dSpeed));
    } else if (moving) {
      const moveAngle = Math.atan2(mx, mz) + camYaw;
      const moveSpeed = (sprinting ? 6.6 : 4.2) * (slashTimer > 0 ? 0.45 : 1.0) * dt;
      root.position.x = Math.max(-14, Math.min(14, root.position.x + Math.sin(moveAngle) * moveSpeed));
      root.position.z = Math.max(-5.5, Math.min(12, root.position.z + Math.cos(moveAngle) * moveSpeed));
      let diff = moveAngle - root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      root.rotation.y += diff * Math.min(1, dt * 12);
    }

    // Плавне перемикання швидкості анімації
    const targetSpeed = dashTimer > 0 ? 1.6 : (sprinting ? 1.45 : (moving ? 1.0 : 0.0));
    speedBlend += (targetSpeed - speedBlend) * Math.min(1, dt * 10);
    walkPhase += dt * (4.5 + speedBlend * 5.8);

    // Скелетна анімація 12 кісток!
    if (activeRig) {
      const b = activeRig.bones;
      const w = Math.min(1.3, speedBlend);
      const s = Math.sin(walkPhase);
      const c = Math.cos(walkPhase);

      // 1. Таз (посадка + крок вгору/вниз + розгойдування стегон)
      const crouch = dashTimer > 0 ? -0.18 : (-0.04 * w);
      b.hips.position.y = 1.22 + crouch + Math.abs(s) * 0.075 * w + Math.sin(t * 2.4) * 0.014 * (1 - Math.min(1, w));
      b.hips.rotation.set(0, s * 0.14 * w, c * 0.045 * w);

      // 2. Ноги: справжні кроки стегнами та згинання колін!
      const legAmp = 0.62 * w;
      b.lThigh.rotation.set(-s * legAmp - (dashTimer > 0 ? 0.35 : 0), 0, 0);
      b.rThigh.rotation.set( s * legAmp + (dashTimer > 0 ? 0.45 : 0), 0, 0);
      b.lShin.rotation.set(Math.max(0,  c * 0.85 * w) + (dashTimer > 0 ? 0.5 : 0.08), 0, 0);
      b.rShin.rotation.set(Math.max(0, -c * 0.85 * w) + (dashTimer > 0 ? 0.5 : 0.08), 0, 0);

      // 3. Торс, груди та голова (дихання + нахил вперед при бігу/ривку)
      const lean = dashTimer > 0 ? 0.38 : (0.14 * w);
      b.spine.rotation.set(lean + Math.sin(t * 2.4) * 0.025, -s * 0.16 * w, 0);
      b.chest.rotation.set(0.05 * w, -s * 0.12 * w, 0);
      b.head.rotation.set(-lean * 0.55 + Math.sin(t * 1.9) * 0.03, 0, Math.sin(t * 1.4) * 0.035);

      // 4. Руки: виводимо з A-пози у спокійну бойову стійку (завжди скидаємо ВСІ 3 осі X/Y/Z!)
      b.lUpperArm.rotation.set(0.18 + s * 0.52 * w, 0, -0.46);
      b.lForearm.rotation.set(-0.48 - Math.max(0, -s) * 0.35 * w, 0, -0.15);

      b.rUpperArm.rotation.set(-0.12 - s * 0.40 * w, 0, 0.48);
      b.rForearm.rotation.set(-0.35, 0.12, 0.14);

      // 5. 3-ударне комбо катаною: меч спалахує й з'являється дуга ТІЛЬКИ під час удару!
      if (slashTimer > 0) {
        slashTimer = Math.max(0, slashTimer - dt);
        const p = 1 - slashTimer / slashDuration;
        const swing = Math.sin(p * Math.PI);

        if (comboStep === 0) {
          // Удар 1: швидкий діагональний розріз справа-наліво
          b.chest.rotation.y = -0.75 + p * 1.55;
          b.rUpperArm.rotation.set(-0.85 + p * 1.2, -0.9 + p * 2.1, 0.85);
          b.rForearm.rotation.set(-0.25, 0.12, 0.14);
          activeRig.slashTrail.rotation.set(Math.PI / 2 - 0.25, 0, -0.5 + p * 1.4);
        } else if (comboStep === 1) {
          // Удар 2: зворотний висхідний розріз зліва-направо
          b.chest.rotation.y = 0.8 - p * 1.65;
          b.rUpperArm.rotation.set(0.25 - p * 1.35, 1.1 - p * 2.2, 0.7);
          b.rForearm.rotation.set(-0.35, 0.12, 0.14);
          activeRig.slashTrail.rotation.set(Math.PI / 2 + 0.3, 0, 1.2 - p * 1.8);
        } else {
          // Удар 3: потужний вертикальний рублячий удар зверху-вниз!
          b.spine.rotation.x = -0.25 + p * 0.72;
          b.chest.rotation.y = (1 - p) * 0.5;
          b.rUpperArm.rotation.set(-2.35 + p * 2.85, 0, 0.25);
          b.rForearm.rotation.set(-0.2, 0.12, 0.14);
          activeRig.slashTrail.rotation.set(0.1, Math.PI / 2, -0.8 + p * 1.6);
        }

        const showTrail = slashTimer > 0 && p > 0.1 && p < 0.9;
        activeRig.katanaGroup.visible = true;
        activeRig.slashTrail.visible = showTrail;
        activeRig.trailMat.opacity = showTrail ? Math.pow(swing, 1.4) * 0.85 : 0;
        activeRig.slashTrail.scale.setScalar(0.88 + swing * 0.26);
        if (activeRig.bladeMat) activeRig.bladeMat.emissiveIntensity = showTrail ? swing * 1.9 : 0.4;
      } else {
        // Катана тримається в руці коротку мить для серії комбо, потім автоматично ховається в піхви!
        activeRig.katanaGroup.visible = comboWindow > 0.55;
        activeRig.slashTrail.visible = false;
        activeRig.trailMat.opacity = 0;
        if (activeRig.bladeMat) activeRig.bladeMat.emissiveIntensity = 0;
      }
    }

    if (activeMixer) activeMixer.update(dt);
    return slashTimer > 0 || dashTimer > 0;
  }

  function setFxVisible(v) {
    if (activeRig && activeRig.slashTrail) {
      if (!v) {
        activeRig._trailWasVis = activeRig.slashTrail.visible;
        activeRig.slashTrail.visible = false;
      } else if (activeRig._trailWasVis) {
        activeRig.slashTrail.visible = true;
      }
    }
  }

  return { root, loadCustomGLB, resetToRonin, triggerSlash, triggerDash, setFxVisible, update };
}
