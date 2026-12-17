import * as THREE from 'three';

/**
 * Важка реалістична Verlet-симуляція плаща роніна у світових координатах:
 * - Природна гравітація й інерція (плащ струменить під кутом за спиною, а не стирчить дошкою!)
 * - Вертикальні складки + біжуча хвиля вітру + пориви + колізія з тілом і землею
 * - Градієнт тканини (сталеві плечі -> теплий янтарно-димчастий поділ), щоб складки ідеально читались у 4px ASCII!
 */

export function createRoninCape(scene) {
  const COLS = 13;
  const ROWS = 14;
  const N = COLS * ROWS;

  const pos = new Float32Array(N * 3);
  const prev = new Float32Array(N * 3);
  const colors = new Float32Array(N * 3);
  const pinned = new Uint8Array(N);

  // Комір плаща обгортає саме ШИЮ (під капелюхом: chest y=1.90 + 0.27 = 2.17 м!) і м'яко лягає на плечі
  const collarLocal = [];
  for (let c = 0; c < COLS; c++) {
    const u = c / (COLS - 1);
    const s = (u - 0.5) * 2.0; // -1..+1
    // Вужче півколо навколо шиї спереду-позаду, щоб тканина спадала з шиї на плечі!
    const angle = s * (Math.PI * 0.62); // обгортає задню та бічні сторони шиї (~225°)
    const radX = 0.21;
    const radZ = 0.17;
    const x = Math.sin(angle) * radX;
    const z = -Math.cos(angle) * radZ + 0.01;
    const y = 0.27 - (s * s) * 0.05;
    collarLocal.push(new THREE.Vector3(x, y, z));
    pinned[c] = 1;
  }

  // Початкова сітка з легкими об'ємними складками та пошарпаним подолом роніна
  const restGrid = [];
  const colTop = new THREE.Color(0x9fb0c8);   // світла сталь (чудово ловить Rim Light в ASCII)
  const colMid = new THREE.Color(0x6d7d96);   // темний індиго-сланець
  const colHem = new THREE.Color(0xc97b36);   // пошарпаний янтарно-мідний край плаща
  const tmpCol = new THREE.Color();

  for (let r = 0; r < ROWS; r++) {
    const v = r / (ROWS - 1);
    // Від вузького коміра на шиї (0.21) плавно розширюється на плечах і далі до широкого подолу!
    const widthScale = 1.0 + Math.pow(v, 0.72) * 2.15;
    for (let c = 0; c < COLS; c++) {
      const u = c / (COLS - 1);
      const s = (u - 0.5) * 2.0;
      const idx = r * COLS + c;

      // Пошарпаний клиноподібний край роніна + вертикальні фалди тканини
      const pleat = Math.sin(u * Math.PI * 6.0) * 0.045 * v;
      const hemMod = 1.0 + (1.0 - Math.abs(s)) * 0.10 - Math.abs(Math.sin(u * Math.PI * 5.0)) * 0.045 * v;
      const colP = collarLocal[c];
      const lx = colP.x * widthScale;
      const ly = colP.y - v * 1.74 * hemMod;
      const lz = colP.z - v * 0.22 + pleat;
      restGrid.push([lx, ly, lz]);

      // Градієнт кольору вздовж тканини (додає глибини та контурів на контрасті 2.2)
      if (v < 0.65) {
        tmpCol.copy(colTop).lerp(colMid, v / 0.65);
      } else {
        tmpCol.copy(colMid).lerp(colHem, (v - 0.65) / 0.35);
      }
      // Легке затемнення у внутрішніх складках
      const shade = 0.88 + 0.12 * Math.cos(u * Math.PI * 6.0);
      colors[idx * 3]     = tmpCol.r * shade;
      colors[idx * 3 + 1] = tmpCol.g * shade;
      colors[idx * 3 + 2] = tmpCol.b * shade;
    }
  }

  const constraints = [];
  function addConstraint(a, b, stiff) {
    const pa = restGrid[a], pb = restGrid[b];
    const len = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
    constraints.push([a, b, len, stiff]);
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      if (c + 1 < COLS) addConstraint(idx, idx + 1, 0.85);
      if (r + 1 < ROWS) addConstraint(idx, idx + COLS, 1.0);
      if (c + 1 < COLS && r + 1 < ROWS) {
        addConstraint(idx, idx + COLS + 1, 0.38);
        addConstraint(idx + 1, idx + COLS, 0.38);
      }
      if (r + 2 < ROWS) addConstraint(idx, idx + COLS * 2, 0.16);
    }
  }

  const indices = [];
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      const a = r * COLS + c;
      const b = a + 1;
      const d = a + COLS;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);

  let initialized = false;
  const tmpV = new THREE.Vector3();
  const tmpBack = new THREE.Vector3();
  const cTorso = new THREE.Vector3();
  const cHips = new THREE.Vector3();
  const cLegs = new THREE.Vector3();

  function resetToBone(chestBone, rootGroup) {
    rootGroup.updateMatrixWorld(true);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const rg = restGrid[idx];
        tmpV.set(rg[0], rg[1], rg[2]);
        chestBone.localToWorld(tmpV);
        const o = idx * 3;
        pos[o] = prev[o] = tmpV.x;
        pos[o + 1] = prev[o + 1] = Math.max(0.06, tmpV.y);
        pos[o + 2] = prev[o + 2] = tmpV.z;
      }
    }
    initialized = true;
  }

  function update(t, dt, chestBone, hipsBone, rootGroup, speedRatio) {
    if (!chestBone || !hipsBone) return;
    const stepDt = Math.min(0.025, Math.max(0.004, dt));
    const dt2 = stepDt * stepDt;

    rootGroup.updateMatrixWorld(true);
    if (!initialized) {
      resetToBone(chestBone, rootGroup);
    }

    // Закріплений комір на плечах
    for (let c = 0; c < COLS; c++) {
      tmpV.copy(collarLocal[c]);
      chestBone.localToWorld(tmpV);
      const o = c * 3;
      pos[o] = prev[o] = tmpV.x;
      pos[o + 1] = prev[o + 1] = tmpV.y;
      pos[o + 2] = prev[o + 2] = tmpV.z;
    }

    const yaw = rootGroup.rotation.y;
    const backX = -Math.sin(yaw);
    const backZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Поривчастий нічний вітер (м'який, щоб плащ дихав хвилями, а не стирчав)
    const gust = 0.55 + 0.45 * Math.sin(t * 1.4) + 0.25 * Math.sin(t * 3.1);
    const windX = 1.9 * gust;
    const windZ = -1.4 * gust;

    // 1. Важка реалістична Verlet-інтеграція (гравітація -21.5 + живі біжучі хвилі!)
    const damping = 0.948;
    for (let i = COLS; i < N; i++) {
      const o = i * 3;
      const x = pos[o], y = pos[o + 1], z = pos[o + 2];
      let vx = (x - prev[o]) * damping;
      let vy = (y - prev[o + 1]) * damping;
      let vz = (z - prev[o + 2]) * damping;

      const vLen = Math.hypot(vx, vy, vz);
      if (vLen > 0.36) {
        const cap = 0.36 / vLen;
        vx *= cap; vy *= cap; vz *= cap;
      }

      prev[o] = x; prev[o + 1] = y; prev[o + 2] = z;

      const r = (i / COLS) | 0;
      const c = i % COLS;
      const vFrac = r / (ROWS - 1);
      const s = (c / (COLS - 1) - 0.5) * 2.0;

      // Біжуча хвиля складок від плечей донизу + легке тріпотіння країв на швидкості
      const wave1 = Math.sin(t * 7.2 - r * 0.85 + c * 0.72) * (2.6 + speedRatio * 7.5) * vFrac;
      const wave2 = Math.cos(t * 11.5 - r * 1.15 - c * 0.55) * (1.2 + speedRatio * 4.2) * vFrac;
      // Помірний тиск зустрічного потоку повітря (БЕЗ підкидання вгору вище спини!)
      const airBack = (0.9 + speedRatio * 3.2) * vFrac;
      const flareSide = s * (0.6 + speedRatio * 2.4) * vFrac;

      const ax = windX * (0.4 + vFrac * 0.65) + backX * (airBack + wave2 * 0.55) + rightX * (wave1 * 0.65 + flareSide);
      const ay = -21.5 + Math.sin(t * 6.0 - r * 0.7 + c * 0.8) * (1.5 + speedRatio * 3.8) * vFrac;
      const az = windZ * (0.4 + vFrac * 0.65) + backZ * (airBack + wave2 * 0.55) + rightZ * (wave1 * 0.65 + flareSide);

      pos[o]     = x + vx + ax * dt2;
      pos[o + 1] = y + vy + ay * dt2;
      pos[o + 2] = z + vz + az * dt2;
    }

    // Колізія з плечима, спиною, тазом і ногами (плащ м'яко обтікає верх спини від шиї!)
    cTorso.set(0, 0.04, 0.05);  chestBone.localToWorld(cTorso);
    cHips.set(0, 0.02, 0.08);   hipsBone.localToWorld(cHips);
    cLegs.set(0, -0.44, 0.08);  hipsBone.localToWorld(cLegs);

    const colliders = [
      [cTorso.x, cTorso.y, cTorso.z, 0.31],
      [cHips.x,  cHips.y,  cHips.z,  0.37],
      [cLegs.x,  cLegs.y,  cLegs.z,  0.33],
    ];

    // 2. 7 ітерацій солвера для чіткої, важкої, нерозтяжної тканини
    for (let iter = 0; iter < 7; iter++) {
      for (let k = 0; k < constraints.length; k++) {
        const [a, b, restLen, stiff] = constraints[k];
        const oa = a * 3, ob = b * 3;
        const dx = pos[ob] - pos[oa];
        const dy = pos[ob + 1] - pos[oa + 1];
        const dz = pos[ob + 2] - pos[oa + 2];
        const d = Math.hypot(dx, dy, dz);
        if (d < 1e-5) continue;
        const diff = ((d - restLen) / d) * stiff;
        const pa = pinned[a], pb = pinned[b];
        if (pa && pb) continue;
        if (pa) {
          pos[ob]     -= dx * diff;
          pos[ob + 1] -= dy * diff;
          pos[ob + 2] -= dz * diff;
        } else if (pb) {
          pos[oa]     += dx * diff;
          pos[oa + 1] += dy * diff;
          pos[oa + 2] += dz * diff;
        } else {
          const half = diff * 0.5;
          pos[oa]     += dx * half;
          pos[oa + 1] += dy * half;
          pos[oa + 2] += dz * half;
          pos[ob]     -= dx * half;
          pos[ob + 1] -= dy * half;
          pos[ob + 2] -= dz * half;
        }
      }

      for (let i = COLS; i < N; i++) {
        const o = i * 3;
        let x = pos[o], y = pos[o + 1], z = pos[o + 2];

        for (let ci = 0; ci < 3; ci++) {
          const [cx, cy, cz, rad] = colliders[ci];
          const dx = x - cx, dy = y - cy, dz = z - cz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < rad * rad && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = rad / d;
            x = cx + dx * push;
            y = cy + dy * push;
            z = cz + dz * push;
          }
        }

        if (y < 0.05) y = 0.05;
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      }
    }

    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }

  return { mesh, resetToBone, update };
}
