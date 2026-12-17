import * as THREE from 'three';

/**
 * Точний 14-кістковий гуманоїдний авто-ригінг (включно зі стопами lFoot / rFoot),
 * відкалібрований за реальними анатомічними зрізами ronin_3d_opt.glb (висота 0..2.60 м).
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

  // 2. Точна 14-кісткова ієрархія (виміряно по зрізах ronin_3d_opt.glb!)
  //    Таз: y=1.12, шия: y=2.22, плечі: ±0.32 y=1.92, лікті: ±0.54 y=1.62, кисті: ±0.76 y=1.24
  //    Стегна: ±0.22 y=1.06, коліна: ±0.23 y=0.60, щиколотки/стопи: ±0.26 y=0.14
  const hips  = new THREE.Bone(); hips.name  = 'hips';  hips.position.set(0, 1.12, 0.02);
  const spine = new THREE.Bone(); spine.name = 'spine'; spine.position.set(0, 0.36, 0);      // y=1.48
  const chest = new THREE.Bone(); chest.name = 'chest'; chest.position.set(0, 0.42, 0.01);   // y=1.90
  const head  = new THREE.Bone(); head.name  = 'head';  head.position.set(0, 0.32, 0.01);    // y=2.22 (реальна шия!)

  const lUpperArm = new THREE.Bone(); lUpperArm.name = 'lUpperArm'; lUpperArm.position.set( 0.32,  0.02, 0.02); // ( 0.32, 1.92, 0.04)
  const lForearm  = new THREE.Bone(); lForearm.name  = 'lForearm';  lForearm.position.set( 0.22, -0.30, 0.04);  // ( 0.54, 1.62, 0.08)

  const rUpperArm = new THREE.Bone(); rUpperArm.name = 'rUpperArm'; rUpperArm.position.set(-0.32,  0.02, 0.02); // (-0.32, 1.92, 0.04)
  const rForearm  = new THREE.Bone(); rForearm.name  = 'rForearm';  rForearm.position.set(-0.22, -0.30, 0.04);  // (-0.54, 1.62, 0.08)

  const lThigh = new THREE.Bone(); lThigh.name = 'lThigh'; lThigh.position.set( 0.22, -0.06, 0);    // ( 0.22, 1.06, 0.02)
  const lShin  = new THREE.Bone(); lShin.name  = 'lShin';  lShin.position.set(  0.01, -0.46, 0);    // ( 0.23, 0.60, 0.02)
  const lFoot  = new THREE.Bone(); lFoot.name  = 'lFoot';  lFoot.position.set(  0.03, -0.46, 0.03); // ( 0.26, 0.14, 0.05)

  const rThigh = new THREE.Bone(); rThigh.name = 'rThigh'; rThigh.position.set(-0.22, -0.06, 0);    // (-0.22, 1.06, 0.02)
  const rShin  = new THREE.Bone(); rShin.name  = 'rShin';  rShin.position.set( -0.01, -0.46, 0);    // (-0.23, 0.60, 0.02)
  const rFoot  = new THREE.Bone(); rFoot.name  = 'rFoot';  rFoot.position.set( -0.03, -0.46, 0.03); // (-0.26, 0.14, 0.05)

  hips.add(spine);
  spine.add(chest);
  chest.add(head, lUpperArm, rUpperArm);
  lUpperArm.add(lForearm);
  rUpperArm.add(rForearm);
  hips.add(lThigh, rThigh);
  lThigh.add(lShin);
  lShin.add(lFoot);
  rThigh.add(rShin);
  rShin.add(rFoot);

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
    lFoot,      // 10
    rThigh,     // 11
    rShin,      // 12
    rFoot,      // 13
  ];

  // Капсульні відрізки кожної кістки у світових координатах нормалізованого меша + радіус sigma
  const segments = [
    [ 0.00, 1.06, 0.02,   0.00, 1.44, 0.02, 0.24], // 0: hips
    [ 0.00, 1.44, 0.02,   0.00, 1.82, 0.03, 0.24], // 1: spine
    [ 0.00, 1.82, 0.03,   0.00, 2.16, 0.03, 0.25], // 2: chest (плечі вільні від голови!)
    [ 0.00, 2.24, 0.03,   0.00, 2.58, 0.03, 0.34], // 3: head + kasa hat
    [ 0.32, 1.92, 0.04,   0.54, 1.62, 0.08, 0.16], // 4: lUpperArm
    [ 0.54, 1.62, 0.08,   0.77, 1.22, 0.16, 0.17], // 5: lForearm + кисть (до y=1.15!)
    [-0.32, 1.92, 0.04,  -0.54, 1.62, 0.08, 0.16], // 6: rUpperArm
    [-0.54, 1.62, 0.08,  -0.77, 1.22, 0.16, 0.17], // 7: rForearm + кисть (до y=1.15!)
    [ 0.22, 1.04, 0.02,   0.23, 0.60, 0.02, 0.17], // 8: lThigh
    [ 0.23, 0.60, 0.02,   0.26, 0.16, 0.04, 0.15], // 9: lShin
    [ 0.26, 0.12, 0.04,   0.28, 0.03, 0.28, 0.12], // 10: lFoot
    [-0.22, 1.04, 0.02,  -0.23, 0.60, 0.02, 0.17], // 11: rThigh
    [-0.23, 0.60, 0.02,  -0.26, 0.16, 0.04, 0.15], // 12: rShin
    [-0.26, 0.12, 0.04,  -0.28, 0.03, 0.28, 0.12], // 13: rFoot
  ];

  // 3. Розрахунок чистих анатомічних ваг (жодного склеювання стегон чи заморожування плечей!)
  const posAttr = geo.attributes.position;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const tmpW = new Float32Array(boneList.length);

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);

    tmpW.fill(0);

    // 1) Піхви на поясі (виступають по Z > 0.34 або Z < -0.34 на рівні талії) — чітко на hips!
    const isScabbard = (y > 1.08 && y < 1.65 && Math.abs(x) < 0.44 && Math.abs(z) > 0.34);
    if (isScabbard) {
      tmpW[0] = 1.0;
    } else {
      // 2) Плавні анатомічні маски по зонах
      const headMask   = smoothstep(2.18, 2.30, y);
      const bodyBelow  = 1.0 - headMask;

      // Руки: починаються від x=±0.26 і опускаються разом із кистями до y=1.10 (далі від тулуба по X!)
      const armReachX  = smoothstep(0.24, 0.44, Math.abs(x));
      const armReachY  = smoothstep(1.08, 1.24, y) * (1.0 - smoothstep(2.04, 2.18, y));
      const lArmMask   = (x > 0 ? armReachX : 0) * armReachY;
      const rArmMask   = (x < 0 ? armReachX : 0) * armReachY;

      // Торс (hips / spine / chest) НЕ тече нижче y=0.72, щоб стегна вільно крокували!
      const torsoOnly  = 1.0 - Math.max(lArmMask, rArmMask) * 0.94;
      const hipsLow    = smoothstep(0.72, 1.04, y);
      const upperTorso = smoothstep(1.18, 1.44, y);

      // Ноги + стопи: вільний крок нижче y=1.16, без перетікання між лівою і правою ногою
      const legYMask   = 1.0 - smoothstep(1.02, 1.22, y);
      const lLegMask   = legYMask * smoothstep(-0.04, 0.06, x);
      const rLegMask   = legYMask * smoothstep(-0.04, 0.06, -x);
      const footMask   = 1.0 - smoothstep(0.11, 0.22, y);
      const shinMask   = smoothstep(0.08, 0.19, y);

      for (let b = 0; b < boneList.length; b++) {
        let mask = 1.0;
        if (b === 3) {
          mask = smoothstep(2.14, 2.26, y);
        } else if (b === 0) {
          mask = bodyBelow * torsoOnly * hipsLow;
        } else if (b === 1 || b === 2) {
          mask = bodyBelow * torsoOnly * upperTorso;
        } else if (b === 4 || b === 5) {
          mask = lArmMask;
        } else if (b === 6 || b === 7) {
          mask = rArmMask;
        } else if (b === 8) {
          mask = lLegMask * smoothstep(0.45, 0.68, y);
        } else if (b === 9) {
          mask = lLegMask * shinMask * (1.0 - smoothstep(0.68, 0.92, y));
        } else if (b === 10) {
          mask = lLegMask * footMask;
        } else if (b === 11) {
          mask = rLegMask * smoothstep(0.45, 0.68, y);
        } else if (b === 12) {
          mask = rLegMask * shinMask * (1.0 - smoothstep(0.68, 0.92, y));
        } else if (b === 13) {
          mask = rLegMask * footMask;
        }

        if (mask <= 1e-4) continue;
        const s = segments[b];
        const d2 = distToSegmentSq(x, y, z, s[0], s[1], s[2], s[3], s[4], s[5]);
        const invSig = 1.0 / (s[6] * s[6]);
        tmpW[b] = mask * Math.exp(-d2 * invSig * 1.45);
      }

      // Жорсткий фікс конуса капелюха-каси вище 2.30 (шия вже на 2.22!)
      if (headMask > 0.99) {
        tmpW.fill(0);
        tmpW[3] = 1.0;
      }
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

  // 5. Катана Іайдо (схована в піхвах у спокої -> з'являється в правій кисті ЛИШЕ при атаці!)
  const katanaGroup = new THREE.Group();
  katanaGroup.position.set(-0.22, -0.34, 0.08);
  katanaGroup.rotation.set(1.42, 0.05, -0.22);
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
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.026, 1.32, 0.062), bladeMat);
  blade.position.y = 0.85;
  katanaGroup.add(blade);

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
    lThigh, lShin, lFoot,
    rThigh, rShin, rFoot,
  };

  return { skinned, bones, katanaGroup, bladeMat, slashTrail, trailMat };
}
