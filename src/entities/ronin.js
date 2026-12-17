import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';

export function createRoninController(scene, onNotify) {
  const root = new THREE.Group();
  scene.add(root);

  const parts = {};
  let activeGlbModel = null;
  let activeMixer = null;
  let slashAnim = 0;

  // Запасний процедурний самурай (показується лише поки вантажиться GLB)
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
    g.add(hakama);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.31, 0.85, 10), darkMat);
    torso.position.y = 1.5;
    g.add(torso);

    const headGroup = new THREE.Group();
    headGroup.position.y = 2.08;
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.34, 18, 1, true), hatMat);
    hatCone.position.y = 0.18;
    headGroup.add(hatCone);
    g.add(headGroup);

    const swordPivot = new THREE.Group();
    swordPivot.position.set(0.45, 1.65, 0.1);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 1.55), bladeMat);
    blade.position.set(0.05, -0.62, 1.28);
    swordPivot.add(blade);
    g.add(swordPivot);

    parts.root = g;
    parts.head = headGroup;
    parts.swordPivot = swordPivot;
    return g;
  }

  const fallbackRonin = buildProceduralRonin();
  root.add(fallbackRonin);

  const gltfLoader = new GLTFLoader();

  function mountGltfScene(gltf, label, yawOffset = 0, onLoaded) {
    if (activeGlbModel) root.remove(activeGlbModel);
    fallbackRonin.visible = false;

    const wrapper = new THREE.Group();
    const model = gltf.scene;

    // Вирівнюємо масштаб під сцену (висота ~2.6 м)
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    model.scale.setScalar(2.6 / maxDim);
    model.rotation.y = yawOffset;

    box.setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;

    // Скульптурний матеріал для чіткого рельєфу в ASCII-шейдері
    const sculptMat = new THREE.MeshStandardMaterial({
      color: 0xd5deeb,
      roughness: 0.56,
      metalness: 0.24,
      side: THREE.DoubleSide,
    });

    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.geometry && !obj.geometry.attributes.normal) {
          obj.geometry.computeVertexNormals();
        }
        // Якщо модель без текстури (чиста геометрія з Hunyuan3D), ставимо скульптурний матеріал
        const hasTex = obj.material && (obj.material.map || obj.material.vertexColors);
        if (!hasTex) {
          obj.material = sculptMat;
        } else if (obj.material && obj.material.color) {
          obj.material.roughness = Math.min(obj.material.roughness ?? 0.7, 0.75);
        }
      }
    });

    wrapper.add(model);
    activeGlbModel = wrapper;
    root.add(activeGlbModel);

    activeMixer = null;
    if (gltf.animations && gltf.animations.length > 0) {
      activeMixer = new THREE.AnimationMixer(model);
      activeMixer.clipAction(gltf.animations[0]).play();
    }
    onLoaded?.();
    onNotify(`⚔️ Завантажено 3D-модель: ${label}`);
  }

  function loadDefaultHunyuanRonin() {
    gltfLoader.load(
      './assets/ronin_3d.glb',
      (gltf) => mountGltfScene(gltf, 'Hunyuan3D Самурай-Ронін', 0),
      undefined,
      (err) => {
        console.warn('Fallback to procedural ronin:', err);
        fallbackRonin.visible = true;
      }
    );
  }

  // Автозавантаження нашого згенерованого в Colab Самурая!
  loadDefaultHunyuanRonin();

  function loadCustomGLB(file, onLoaded) {
    const url = URL.createObjectURL(file);
    onNotify(`⏳ Завантажую ${file.name}...`);
    gltfLoader.load(
      url,
      (gltf) => {
        URL.revokeObjectURL(url);
        mountGltfScene(gltf, file.name, 0, onLoaded);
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
    loadDefaultHunyuanRonin();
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

    if (activeGlbModel) {
      const bob = moving ? Math.abs(Math.sin(t * 9.5)) * 0.1 : Math.sin(t * 2.2) * 0.025;
      activeGlbModel.position.y = bob;
      activeGlbModel.rotation.x = moving ? 0.08 : 0;
      activeGlbModel.rotation.z = moving ? Math.sin(t * 9.5) * 0.05 : Math.sin(t * 1.6) * 0.015;

      if (slashAnim > 0) {
        slashAnim -= dt;
        const prog = 1 - Math.max(0, slashAnim) / 0.42;
        activeGlbModel.rotation.y = Math.sin(prog * Math.PI) * 1.6;
      } else {
        activeGlbModel.rotation.y = 0;
      }
    } else if (fallbackRonin.visible) {
      parts.root.position.y = Math.sin(t * 2.4) * 0.03;
      if (slashAnim > 0) slashAnim -= dt;
    }

    if (activeMixer) activeMixer.update(dt);
    return slashAnim > 0;
  }

  return { root, loadCustomGLB, resetToRonin, triggerSlash, update };
}
