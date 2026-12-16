import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';

export function createRoninController(scene, onNotify) {
  const root = new THREE.Group();
  scene.add(root);

  const parts = {};
  let customModel = null;
  let customMixer = null;
  let slashAnim = 0;

  function buildProceduralRonin() {
    const g = new THREE.Group();
    const robeMat = new THREE.MeshStandardMaterial({ color: 0xb8c2d1, roughness: 0.72, metalness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3f4756, roughness: 0.8 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xdce4f0, roughness: 0.65, side: THREE.DoubleSide });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xff9d2e, emissiveIntensity: 0.45, metalness: 0.9, roughness: 0.2,
    });

    const hakama = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 1.1, 10), robeMat);
    hakama.position.y = 0.62;
    hakama.castShadow = true;
    g.add(hakama);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.31, 0.85, 10), darkMat);
    torso.position.y = 1.5;
    torso.castShadow = true;
    g.add(torso);

    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.45), robeMat);
    shoulders.position.y = 1.85;
    g.add(shoulders);

    const headGroup = new THREE.Group();
    headGroup.position.y = 2.08;
    headGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), darkMat));

    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.34, 18, 1, true), hatMat);
    hatCone.position.y = 0.18;
    hatCone.castShadow = true;
    headGroup.add(hatCone);

    const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.04, 8, 24), hatMat);
    hatRim.rotation.x = Math.PI / 2;
    hatRim.position.y = 0.02;
    headGroup.add(hatRim);
    g.add(headGroup);

    const swordPivot = new THREE.Group();
    swordPivot.position.set(0.45, 1.65, 0.1);
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.65, 8), robeMat);
    armR.position.set(0, -0.25, 0.1);
    armR.rotation.x = -0.4;
    swordPivot.add(armR);

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.36, 6), new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x7c2d12 }));
    hilt.position.set(0.05, -0.5, 0.32);
    hilt.rotation.x = Math.PI * 0.42;
    swordPivot.add(hilt);

    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 10), new THREE.MeshStandardMaterial({ color: 0xfde68a }));
    guard.position.set(0.05, -0.53, 0.5);
    guard.rotation.x = Math.PI * 0.42;
    swordPivot.add(guard);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 1.55), bladeMat);
    blade.position.set(0.05, -0.62, 1.28);
    blade.rotation.x = 0.14;
    swordPivot.add(blade);
    g.add(swordPivot);

    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.68, 8), robeMat);
    armL.position.set(-0.46, 1.4, 0.05);
    armL.rotation.z = 0.15;
    g.add(armL);

    parts.root = g;
    parts.head = headGroup;
    parts.swordPivot = swordPivot;
    parts.armL = armL;
    return g;
  }

  const defaultRonin = buildProceduralRonin();
  root.add(defaultRonin);

  const gltfLoader = new GLTFLoader();

  function loadCustomGLB(file, onLoaded) {
    const url = URL.createObjectURL(file);
    onNotify(`⏳ Завантажую ${file.name}...`);
    gltfLoader.load(
      url,
      (gltf) => {
        URL.revokeObjectURL(url);
        if (customModel) root.remove(customModel);
        defaultRonin.visible = false;

        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        model.scale.setScalar(2.45 / maxDim);

        box.setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= box.min.y;

        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            if (obj.material && obj.material.color) {
              obj.material.roughness = Math.min(obj.material.roughness ?? 0.7, 0.8);
            }
          }
        });

        customModel = model;
        root.add(customModel);

        customMixer = null;
        if (gltf.animations && gltf.animations.length > 0) {
          customMixer = new THREE.AnimationMixer(customModel);
          customMixer.clipAction(gltf.animations[0]).play();
        }
        onLoaded?.();
        onNotify(`✅ Завантажено: ${file.name} (масштаб вирівняно під ASCII)`);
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
    if (customModel) {
      root.remove(customModel);
      customModel = null;
      customMixer = null;
    }
    defaultRonin.visible = true;
    onNotify('⚔️ Повернуто Самурая');
  }

  function triggerSlash() {
    if (slashAnim <= 0) slashAnim = 0.42;
  }

  function update(t, dt, keys, camYaw) {
    let mx = 0, mz = 0;
    if (keys['KeyW'] || keys['ArrowUp']) mz -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) mz += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mx += 1;

    const moving = mx !== 0 || mz !== 0;
    if (moving) {
      const moveAngle = Math.atan2(mx, mz) + camYaw;
      const speed = 4.2 * dt;
      root.position.x = Math.max(-14, Math.min(14, root.position.x + Math.sin(moveAngle) * speed));
      root.position.z = Math.max(-5.5, Math.min(12, root.position.z + Math.cos(moveAngle) * speed));
      let diff = moveAngle - root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      root.rotation.y += diff * Math.min(1, dt * 10);
    }

    if (defaultRonin.visible) {
      const bob = moving ? Math.abs(Math.sin(t * 9)) * 0.11 : Math.sin(t * 2.4) * 0.03;
      parts.root.position.y = bob;
      parts.head.rotation.z = Math.sin(t * 1.8) * 0.04;
      parts.armL.rotation.x = moving ? Math.sin(t * 9) * 0.45 : Math.sin(t * 2) * 0.05;

      if (slashAnim > 0) {
        slashAnim -= dt;
        const prog = 1 - Math.max(0, slashAnim) / 0.42;
        parts.swordPivot.rotation.y = -1.6 + prog * 3.4;
        parts.swordPivot.rotation.x = -0.35 + Math.sin(prog * Math.PI) * 0.65;
      } else {
        parts.swordPivot.rotation.y = Math.sin(t * 2.2) * 0.08;
        parts.swordPivot.rotation.x = moving ? -Math.sin(t * 9) * 0.35 : 0;
      }
    } else if (slashAnim > 0) {
      slashAnim -= dt;
    }

    if (customMixer) customMixer.update(dt);
    return slashAnim > 0;
  }

  return { root, loadCustomGLB, resetToRonin, triggerSlash, update };
}
