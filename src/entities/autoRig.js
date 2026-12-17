import * as THREE from 'three';

/**
 * Автоматичний 12-кістковий гуманоїдний ригінг для симетричних 3D-мешів в A-позі.
 * Перетворює статичну 3D-скульптуру (наприклад, із Hunyuan3D) на живий THREE.SkinnedMesh
 * із плавними капсульними вагами вершин — без сторонніх сервісів.
 */

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegmentSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = abLenSq > 1e-6 ? (apx * abx + apy * aby + apz * abz) / abLenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + abx * t - px;
  const cy = ay + aby * t - py;
  const cz = az + abz * t - pz;
  return cx * cx + cy * cy + cz * cz;
}

export function buildAutoRiggedSkinnedMesh(sourceGeometry, material) {
  // 1. Нормалізуємо геометрію: висота = 2.60 м, ступні на y = 0, центр по X/Z = 0
  const geo = sourceGeometry.clone();
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = 2.6 / (size.y || 1);
  geo.translate(-center.x, -box.min.y, -center.z);
  geo.scale(scale, scale, scale);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.computeBoundingBox();

  // 2. Будуємо 12-кісткову ієрархію скелета (у координатах нормалізованого меша 0..2.60)
  const hips = new THREE.Bone();      hips.name = 'hips';       hips.position.set(0, 1.22, 0);
  const spine = new THREE.Bone();     spine.name = 'spine';     spine.position.set(0, 0.34, 0);
  const chest = new THREE.Bone();     chest.name = 'chest';     chest.position.set(0, 0.32, 0);
  const head = new THREE.Bone();      head.name = 'head';       head.position.set(0, 0.24, 0);

  const lUpperArm = new THREE.Bone(); lUpperArm.name = 'lUpperArm'; lUpperArm.position.set(0.25, 0.02, 0);
  const lForearm = new THREE.Bone();  lForearm.name = 'lForearm';   lForearm.position.set(0.26, -0.26, 0);

  const rUpperArm = new THREE.Bone(); rUpperArm.name = 'rUpperArm'; rUpperArm.position.set(-0.25, 0.02, 0);
  const rForearm = new THREE.Bone();  rForearm.name = 'rForearm';   rForearm.position.set(-0.26, -0.26, 0);

  const lThigh = new THREE.Bone();    lThigh.name = 'lThigh';   lThigh.position.set(0.16, -0.06, 0);
  const lShin = new THREE.Bone();     lShin.name = 'lShin';     lShin.position.set(0, -0.52, 0);

  const rThigh = new THREE.Bone();    rThigh.name = 'rThigh';   rThigh.position.set(-0.16, -0.06, 0);
  const rShin = new THREE.Bone();     rShin.name = 'rShin';     rShin.position.set(0, -0.52, 0);

  hips.add(spine);
  spine.add(chest);
  chest.add(head, lUpperArm, rUpperArm);
  lUpperArm.add(lForearm);
  rUpperArm.add(rForearm);
  hips.add(lThigh, rThigh);
  lThigh.add(lShin);
  rThigh.add(rShin);

  const boneList = [
    hips,       // 0
    spine,      // 1
    chest,      // 2
    head,       // 3
    lUpperArm,  // 4
    lForearm,   // 5
    rUpperArm,  // 6
    rForearm,   // 7
    lThigh,     // 8
    lShin,      // 9
    rThigh,     // 10
    rShin,      // 11
  ];

  // Капсульні відрізки кожної кістки в позі спокою (світові координати A -> B) + радіус плавності sigma
  const segments = [
    [0.00, 1.15, 0,  0.00, 1.44, 0, 0.24], // 0: hips
    [0.00, 1.44, 0,  0.00, 1.76, 0, 0.24], // 1: spine
    [0.00, 1.76, 0,  0.00, 2.04, 0, 0.25], // 2: chest
    [0.00, 2.08, 0,  0.00, 2.58, 0, 0.34], // 3: head + kasa hat
    [0.24, 1.90, 0,  0.51, 1.64, 0, 0.16], // 4: lUpperArm
    [0.51, 1.64, 0,  0.76, 1.32, 0, 0.16], // 5: lForearm
    [-0.24, 1.90, 0, -0.51, 1.64, 0, 0.16],// 6: rUpperArm
    [-0.51, 1.64, 0, -0.76, 1.32, 0, 0.16],// 7: rForearm
    [0.16, 1.14, 0,  0.16, 0.64, 0, 0.19], // 8: lThigh
    [0.16, 0.64, 0,  0.16, 0.02, 0, 0.18], // 9: lShin
    [-0.16, 1.14, 0, -0.16, 0.64, 0, 0.19],// 10: rThigh
    [-0.16, 0.64, 0, -0.16, 0.02, 0, 0.18],// 11: rShin
  ];

  // 3. Розрахунок плавних ваг вершин (skinIndex + skinWeight, 4 кістки на вершину)
  const posAttr = geo.attributes.position;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const tmpW = new Float32Array(boneList.length);

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);

    // Занулюємо ваги й застосовуємо ПЛАВНІ (smoothstep) анатомічні маски — без різких заломів на плащі!
    tmpW.fill(0);

    // Плавні маски по зонах тіла (0..1)
    const headMask  = smoothstep(1.98, 2.16, y);
    const bodyBelow = 1.0 - headMask;
    const armYMask  = smoothstep(1.26, 1.48, y) * (1.0 - smoothstep(2.00, 2.12, y));
    const lArmMask  = armYMask * smoothstep(0.18, 0.36, x);
    const rArmMask  = armYMask * smoothstep(0.18, 0.36, -x);
    const torsoOnly = 1.0 - Math.max(lArmMask, rArmMask) * 0.92;
    const legYMask  = 1.0 - smoothstep(1.06, 1.28, y);
    const lLegMask  = legYMask * smoothstep(-0.07, 0.08, x);
    const rLegMask  = legYMask * smoothstep(-0.07, 0.08, -x);

    for (let b = 0; b < boneList.length; b++) {
      let mask = 1.0;
      if (b === 3) {
        mask = smoothstep(1.92, 2.08, y);
      } else if (b === 0 || b === 1 || b === 2) {
        mask = bodyBelow * torsoOnly;
      } else if (b === 4 || b === 5) {
        mask = lArmMask;
      } else if (b === 6 || b === 7) {
        mask = rArmMask;
      } else if (b === 8 || b === 9) {
        mask = lLegMask;
      } else if (b === 10 || b === 11) {
        mask = rLegMask;
      }
      if (mask <= 1e-4) continue;

      const s = segments[b];
      const d2 = distToSegmentSq(x, y, z, s[0], s[1], s[2], s[3], s[4], s[5]);
      const invSig = 1.0 / (s[6] * s[6]);
      tmpW[b] = mask * Math.exp(-d2 * invSig * 1.35);
    }

    // Жорсткіший фікс конуса капелюха (каса), щоб не деформувався
    if (headMask > 0.99) {
      tmpW.fill(0);
      tmpW[3] = 1.0;
    }

    // Вибираємо топ-4 кістки з найбільшою вагою
    let i0 = 0, i1 = 0, i2 = 0, i3 = 0;
    let w0 = 0, w1 = 0, w2 = 0, w3 = 0;
    for (let b = 0; b < boneList.length; b++) {
      const w = tmpW[b];
      if (w > w0) {
        w3 = w2; i3 = i2; w2 = w1; i2 = i1; w1 = w0; i1 = i0; w0 = w; i0 = b;
      } else if (w > w1) {
        w3 = w2; i3 = i2; w2 = w1; i2 = i1; w1 = w; i1 = b;
      } else if (w > w2) {
        w3 = w2; i3 = i2; w2 = w; i2 = b;
      } else if (w > w3) {
        w3 = w; i3 = b;
      }
    }

    const sum = w0 + w1 + w2 + w3;
    const base = i * 4;
    if (sum > 1e-6) {
      skinIndices[base] = i0;     skinWeights[base] = w0 / sum;
      skinIndices[base + 1] = i1; skinWeights[base + 1] = w1 / sum;
      skinIndices[base + 2] = i2; skinWeights[base + 2] = w2 / sum;
      skinIndices[base + 3] = i3; skinWeights[base + 3] = w3 / sum;
    } else {
      skinIndices[base] = 0;      skinWeights[base] = 1.0;
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  // 4. Створюємо SkinnedMesh і прив'язуємо скелет
  const skinned = new THREE.SkinnedMesh(geo, material);
  skinned.castShadow = true;
  skinned.receiveShadow = true;
  skinned.frustumCulled = false;
  skinned.add(hips);
  const skeleton = new THREE.Skeleton(boneList);
  skinned.bind(skeleton);

  // 5. Прикріплюємо 3D-катану (схована в піхвах у спокої -> з'являється в руці ЛИШЕ під час удару/комбо!)
  const katanaGroup = new THREE.Group();
  katanaGroup.position.set(-0.24, -0.30, 0.05);
  katanaGroup.rotation.set(1.45, 0.05, -0.22);
  katanaGroup.visible = false;

  const hilt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.030, 0.34, 8),
    new THREE.MeshStandardMaterial({ color: 0x252832, roughness: 0.85, metalness: 0.15 })
  );
  katanaGroup.add(hilt);

  const tsuba = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.024, 12),
    new THREE.MeshStandardMaterial({ color: 0x8c7348, metalness: 0.8, roughness: 0.3 })
  );
  tsuba.position.y = 0.18;
  katanaGroup.add(tsuba);

  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xc2d0e2,
    emissive: 0xff8c1a,
    emissiveIntensity: 0.0,
    metalness: 0.88,
    roughness: 0.24,
  });
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.026, 1.32, 0.062),
    bladeMat
  );
  blade.position.y = 0.85;
  katanaGroup.add(blade);

  // Тонка енергетична дуга удару (з'являється ЛИШЕ в момент помаху катаною!)
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffa630,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const slashTrail = new THREE.Mesh(new THREE.RingGeometry(1.02, 1.48, 24, 1, -1.0, 2.0), trailMat);
  slashTrail.rotation.x = Math.PI / 2;
  slashTrail.position.set(0, 1.42, 0.22);
  slashTrail.visible = false;
  slashTrail.userData.isFx = true;

  rForearm.add(katanaGroup);

  const bones = {
    hips, spine, chest, head,
    lUpperArm, lForearm,
    rUpperArm, rForearm,
    lThigh, lShin,
    rThigh, rShin,
  };

  return { skinned, bones, katanaGroup, bladeMat, slashTrail, trailMat };
}
