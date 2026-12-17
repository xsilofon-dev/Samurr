import * as THREE from 'three';

function createGroundTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d3544';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1100; i++) {
    const v = 42 + Math.floor(Math.random() * 68);
    ctx.fillStyle = `rgb(${v},${v + 6},${v + 14})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 5 + Math.random() * 10, 2 + Math.random() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(14, 14);
  return t;
}

export function buildCathedralWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  scene.background = new THREE.Color(0x06080e);
  scene.fog = new THREE.FogExp2(0x06080e, 0.032);

  // Освітлення: півсфера + місячне світло + Rim Light (силует) + вогонь героя
  const hemi = new THREE.HemisphereLight(0x7c93bd, 0x262d3d, 0.95);
  scene.add(hemi);

  const moonLight = new THREE.DirectionalLight(0xdceaff, 1.85);
  moonLight.position.set(10, 18, 8);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  scene.add(moonLight);

  const rimLight = new THREE.DirectionalLight(0xc2dcff, 1.6);
  rimLight.position.set(-10, 9, -12);
  scene.add(rimLight);

  const heroTorch = new THREE.PointLight(0xff8c24, 2.2, 9);
  heroTorch.position.set(0.8, 1.6, 0.8);
  scene.add(heroTorch);

  // Земля
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({ map: createGroundTexture(), roughness: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  worldGroup.add(ground);

  // Готичний собор
  const church = new THREE.Group();
  church.position.set(0, 0, -9.5);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x202530, roughness: 0.85 });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffa838, emissive: 0xff7b1c, emissiveIntensity: 2.2, roughness: 0.3,
  });

  const nave = new THREE.Mesh(new THREE.BoxGeometry(14, 5.2, 6.2), stoneMat);
  nave.position.y = 2.6;
  nave.castShadow = true;
  nave.receiveShadow = true;
  church.add(nave);

  const roofGeo = new THREE.CylinderGeometry(0, 4.7, 14.4, 4, 1);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.rotateZ(Math.PI / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.set(0, 6.7, 0);
  roof.scale.set(1, 0.72, 1.06);
  church.add(roof);

  const churchLights = [];
  for (let i = -2; i <= 2; i++) {
    if (i === 0) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.0, 0.3), new THREE.MeshStandardMaterial({ color: 0x241910 }));
      door.position.set(0, 1.5, 3.12);
      church.add(door);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.3, 0.16), windowGlowMat);
      frame.position.set(0, 1.65, 3.06);
      church.add(frame);
      continue;
    }
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.5, 0.2), windowGlowMat);
    win.position.set(i * 2.55, 2.5, 3.1);
    church.add(win);

    const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.2, 12), windowGlowMat);
    arch.rotation.x = Math.PI / 2;
    arch.position.set(i * 2.55, 3.75, 3.1);
    church.add(arch);

    const pt = new THREE.PointLight(0xff8c24, 1.8, 10);
    pt.position.set(i * 2.55, 2.5, 4.3);
    church.add(pt);
    churchLights.push(pt);
  }
  worldGroup.add(church);

  // Кована огорожа з ліхтарями
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x5c6678, metalness: 0.4, roughness: 0.7 });
  for (let x = -11; x <= 11; x += 1.0) {
    if (Math.abs(x) < 1.6) continue;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), fenceMat);
    bar.position.set(x, 0.75, -3.2);
    worldGroup.add(bar);
  }
  const railTop = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.1, 0.12), fenceMat);
  railTop.position.set(-6.3, 1.35, -3.2);
  worldGroup.add(railTop);
  const railTopR = railTop.clone();
  railTopR.position.x = 6.3;
  worldGroup.add(railTopR);

  [-1.9, 1.9, -7.5, 7.5].forEach((lx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.7, 6), fenceMat);
    post.position.set(lx, 1.35, -3.2);
    worldGroup.add(post);
    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), windowGlowMat);
    lamp.position.set(lx, 2.85, -3.2);
    worldGroup.add(lamp);
    const pl = new THREE.PointLight(0xff9d2e, 1.6, 8);
    pl.position.set(lx, 2.9, -2.9);
    scene.add(pl);
    churchLights.push(pl);
  });

  // Дерево ліворуч від собору
  const tree = new THREE.Group();
  tree.position.set(-6.8, 0, -5.2);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 3.6, 7), new THREE.MeshStandardMaterial({ color: 0x3b312a }));
  trunk.position.y = 1.8;
  tree.add(trunk);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x9aa8b8, roughness: 0.9 });
  [
    [0, 4.1, 0, 1.6],
    [-1.1, 3.5, 0.5, 1.1],
    [1.0, 3.6, -0.4, 1.2],
    [0.2, 4.9, 0.4, 1.0],
  ].forEach(([x, y, z, r]) => {
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), crownMat);
    b.position.set(x, y, z);
    tree.add(b);
  });
  worldGroup.add(tree);

  function updateWorld(t, dt, playerPos, isSlashing) {
    heroTorch.position.set(playerPos.x + 0.8, 1.8, playerPos.z + 0.8);
    heroTorch.intensity = 2.0 + Math.sin(t * 11) * 0.35 + (isSlashing ? 1.8 : 0);

    churchLights.forEach((l, idx) => {
      l.intensity = 1.6 + Math.sin(t * 7 + idx * 1.9) * 0.28;
    });
  }

  return { worldGroup, rimLight, updateWorld };
}
