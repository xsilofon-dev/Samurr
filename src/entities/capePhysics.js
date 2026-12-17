import * as THREE from 'three';

/**
 * Реалістична Verlet-симуляція плаща роніна у світових координатах:
 * - Прив'язка коміра до плечей (chest bone) з плавним обгинанням спини
 * - Аеродинамічний опір, пориви нічного вітру, інерція в поворотах, стрибках і перекатах
 * - 6 ітерацій обмежень розтягування + діагональний shear (щоб тканина тримала форму й хвилі)
 * - Колізія з капсулою тіла (щоб плащ не проходив крізь груди чи ноги) та землею (y >= 0.04)
 * - Динамічний перерахунок 3D-нормалей кожного кадру для чітких складок у 4px ASCII-шейдері!
 */

export function createRoninCape(scene) {
  const COLS = 11;
  const ROWS = 13;
  const N = COLS * ROWS;

  const pos = new Float32Array(N * 3);
  const prev = new Float32Array(N * 3);
  const pinned = new Uint8Array(N);

  // Локальні точки кріплення коміра на кістці chest (обгортають плечі та спину)
  const collarLocal = [];
  for (let c = 0; c < COLS; c++) {
    const u = c / (COLS - 1);          // 0..1
    const s = (u - 0.5) * 2.0;         // -1..+1
    const x = s * 0.34;
    // Комір плавно згинається по плечах уперед по краях і трохи позаду шиї в центрі
    const z = -0.22 + (s * s) * 0.14;
    const y = 0.08 - (s * s) * 0.05;
    collarLocal.push(new THREE.Vector3(x, y, z));
    pinned[c] = 1;
  }

  // Початкова геометрія та списки пружин-обмежень (structural + shear + bend)
  const restGrid = [];
  for (let r = 0; r < ROWS; r++) {
    const v = r / (ROWS - 1);
    const widthScale = 1.0 + v * 0.72; // плащ елегантно розширюється донизу
    for (let c = 0; c < COLS; c++) {
      const u = c / (COLS - 1);
      const s = (u - 0.5) * 2.0;
      // Легкий «пошарпаний» клиноподібний край плаща мандрівного роніна
      const hemMod = 1.0 + (1.0 - Math.abs(s)) * 0.10 - Math.sin(u * Math.PI * 5) * 0.025 * v;
      const lx = s * 0.34 * widthScale;
      const ly = -v * 1.56 * hemMod;
      const lz = -0.22 + (s * s) * 0.14 * (1 - v * 0.55) - v * 0.14;
      restGrid.push([lx, ly, lz]);
    }
  }

  const constraints = []; // [idxA, idxB, restLen, stiffness]
  function addConstraint(a, b, stiff) {
    const pa = restGrid[a], pb = restGrid[b];
    const len = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
    constraints.push([a, b, len, stiff]);
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      if (c + 1 < COLS) addConstraint(idx, idx + 1, 0.92);       // горизонталь
      if (r + 1 < ROWS) addConstraint(idx, idx + COLS, 1.0);     // вертикаль (тримає довжину!)
      if (c + 1 < COLS && r + 1 < ROWS) {
        addConstraint(idx, idx + COLS + 1, 0.45);                // діагональ shear 1
        addConstraint(idx + 1, idx + COLS, 0.45);                // діагональ shear 2
      }
      if (r + 2 < ROWS) addConstraint(idx, idx + COLS * 2, 0.25);// жорсткість на згин (плавні хвилі!)
    }
  }

  // Будуємо BufferGeometry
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
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Темна благородна тканина роніна, яка яскраво ловить Rim Light на складках!
  const mat = new THREE.MeshStandardMaterial({
    color: 0x38282c,
    roughness: 0.72,
    metalness: 0.16,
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
      const v = r / (ROWS - 1);
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const rg = restGrid[idx];
        tmpV.set(rg[0], 0.08 + rg[1], rg[2]);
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

    // Оновлюємо закріплений комір плаща точно по плечах самурая
    for (let c = 0; c < COLS; c++) {
      tmpV.copy(collarLocal[c]);
      chestBone.localToWorld(tmpV);
      const o = c * 3;
      pos[o] = prev[o] = tmpV.x;
      pos[o + 1] = prev[o + 1] = tmpV.y;
      pos[o + 2] = prev[o + 2] = tmpV.z;
    }

    // Напрямок «назад від спини» героя (для аеродинамічного піддуву при бігу)
    const yaw = rootGroup.rotation.y;
    tmpBack.set(-Math.sin(yaw), 0.14, -Math.cos(yaw));

    // Нічний готичний вітер із живими поривами
    const gust = 0.65 + 0.35 * Math.sin(t * 1.3) + 0.25 * Math.sin(t * 2.9);
    const windBaseX = 2.6 * gust;
    const windBaseZ = -1.9 * gust;

    // 1. Verlet-інтеграція (інерція + гравітація + хвилястий вітер + підйом на швидкості)
    const damping = 0.962;
    for (let i = COLS; i < N; i++) {
      const o = i * 3;
      const x = pos[o], y = pos[o + 1], z = pos[o + 2];
      let vx = (x - prev[o]) * damping;
      let vy = (y - prev[o + 1]) * damping;
      let vz = (z - prev[o + 2]) * damping;

      // Захист від надмірних стрибків швидкості (стабільність при перекатах)
      const vLen = Math.hypot(vx, vy, vz);
      if (vLen > 0.42) {
        const cap = 0.42 / vLen;
        vx *= cap; vy *= cap; vz *= cap;
      }

      prev[o] = x; prev[o + 1] = y; prev[o + 2] = z;

      const r = (i / COLS) | 0;
      const c = i % COLS;
      const vFrac = r / (ROWS - 1);
      // Хвиля тканини, що біжить від плечей донизу
      const flutter = Math.sin(t * 6.5 - r * 0.75 + c * 0.55) * (1.8 + speedRatio * 4.5) * vFrac;
      const liftBack = (2.2 + speedRatio * 9.5) * vFrac;

      const ax = windBaseX * (0.45 + vFrac * 0.75) + tmpBack.x * liftBack + Math.cos(yaw) * flutter * 0.55;
      const ay = -15.2 + (speedRatio * 3.8 + Math.abs(flutter) * 0.4) * vFrac;
      const az = windBaseZ * (0.45 + vFrac * 0.75) + tmpBack.z * liftBack - Math.sin(yaw) * flutter * 0.55;

      pos[o]     = x + vx + ax * dt2;
      pos[o + 1] = y + vy + ay * dt2;
      pos[o + 2] = z + vz + az * dt2;
    }

    // Центри сфер колізії тіла самурая (щоб плащ обтікав спину/стегна й не ліз крізь груди!)
    cTorso.set(0, -0.08, 0.04); chestBone.localToWorld(cTorso);
    cHips.set(0, 0.05, 0.04);   hipsBone.localToWorld(cHips);
    cLegs.set(0, -0.45, 0.04);  hipsBone.localToWorld(cLegs);

    const colliders = [
      [cTorso.x, cTorso.y, cTorso.z, 0.34],
      [cHips.x,  cHips.y,  cHips.z,  0.37],
      [cLegs.x,  cLegs.y,  cLegs.z,  0.34],
    ];

    // 2. Ітеративний солвер обмежень тканини + колізії тіла й землі
    for (let iter = 0; iter < 6; iter++) {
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

      // Колізія зі сферами тулуба + площина землі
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
