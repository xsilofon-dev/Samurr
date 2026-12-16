import * as THREE from 'three';

/**
 * Перші 16 символів — шкала яскравості від темного до найщільнішого.
 * Останні 4 символи (індекси 16..19) — напрямні контури: |  -  /  \
 */
export const DENSITY_GLYPHS = [' ', '.', ',', ':', ';', '~', '+', '-', '=', '<', '>', '*', '#', 'H', 'N', '@'];
export const EDGE_GLYPHS = ['|', '-', '/', '\\'];
export const ALL_GLYPHS = [...DENSITY_GLYPHS, ...EDGE_GLYPHS];

export function createAsciiAtlasTexture() {
  const glyphSize = 32;
  const cols = ALL_GLYPHS.length;
  const canvas = document.createElement('canvas');
  canvas.width = cols * glyphSize;
  canvas.height = glyphSize;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ALL_GLYPHS.forEach((ch, idx) => {
    ctx.fillText(ch, idx * glyphSize + glyphSize * 0.5, glyphSize * 0.54);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const ASCII_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/**
 * ПРОСУНУТИЙ DUAL-RESOLUTION GLSL ASCII-ШЕЙДЕР:
 * - Шар Героя (tHeroNormal.a > 0.5): дрібна деталізована сітка (uHeroCellSize)
 *   + справжній 3D-детектор контурів по векторах нормалей геометрії!
 * - Шар Світу (фон/земля/собор): крупніша атмосферна сітка (uWorldCellSize)
 *   + Sobel-контури по яскравості.
 */
const ASCII_FRAG = `
  precision highp float;

  uniform sampler2D tScene;
  uniform sampler2D tHeroNormal;
  uniform sampler2D tAtlas;
  uniform vec2 uResolution;
  uniform float uWorldCellSize;
  uniform float uHeroCellSize;
  uniform float uContrast;
  uniform float uEdgeWeight;
  uniform int uPalette;     // 0=Готика, 1=Повний колір, 2=Матриця, 3=Ч/Б
  uniform int uViewMode;    // 0=ASCII, 1=Split(3D|ASCII), 2=Raw 3D
  uniform float uGlyphCount;

  varying vec2 vUv;

  float luma(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  void main() {
    if (uViewMode == 2 || (uViewMode == 1 && vUv.x < 0.5)) {
      vec3 raw = texture2D(tScene, vUv).rgb;
      if (uViewMode == 1 && abs(vUv.x - 0.5) < 0.002) {
        gl_FragColor = vec4(0.96, 0.62, 0.05, 1.0);
        return;
      }
      gl_FragColor = vec4(raw, 1.0);
      return;
    }

    // Перевіряємо, чи поточний піксель належить герою (по буферу нормалей із z-окклюзією)
    vec2 heroGrid = floor(uResolution / uHeroCellSize);
    vec2 heroCellCenter = (floor(vUv * heroGrid) + 0.5) / heroGrid;
    vec4 heroSample = texture2D(tHeroNormal, heroCellCenter);
    bool isHero = heroSample.a > 0.45;

    float cellSize = isHero ? uHeroCellSize : uWorldCellSize;
    vec2 grid = floor(uResolution / cellSize);
    vec2 cellIdx = floor(vUv * grid);
    vec2 cellCenter = (cellIdx + 0.5) / grid;
    vec2 localUv = fract(vUv * grid);
    vec2 stepUv = 1.0 / grid;

    vec3 col = texture2D(tScene, cellCenter).rgb;
    float gx = 0.0;
    float gy = 0.0;
    float edgeMag = 0.0;

    if (isHero) {
      // 3D-контури по нормалях та силуету героя (супер-чіткі складки, капелюх і катана!)
      vec4 nL = texture2D(tHeroNormal, cellCenter + vec2(-stepUv.x, 0.0));
      vec4 nR = texture2D(tHeroNormal, cellCenter + vec2( stepUv.x, 0.0));
      vec4 nU = texture2D(tHeroNormal, cellCenter + vec2(0.0,  stepUv.y));
      vec4 nD = texture2D(tHeroNormal, cellCenter + vec2(0.0, -stepUv.y));

      float diffX = length(nR.rgb - nL.rgb) + abs(nR.a - nL.a) * 1.4;
      float diffY = length(nU.rgb - nD.rgb) + abs(nU.a - nD.a) * 1.4;
      gx = (nR.a - nL.a) + (luma(nR.rgb) - luma(nL.rgb));
      gy = (nU.a - nD.a) + (luma(nU.rgb) - luma(nD.rgb));
      edgeMag = length(vec2(diffX, diffY)) * 0.55;
    } else {
      // Sobel по яскравості для фону, землі та собору
      float cL = luma(texture2D(tScene, cellCenter + vec2(-stepUv.x, 0.0)).rgb);
      float cR = luma(texture2D(tScene, cellCenter + vec2( stepUv.x, 0.0)).rgb);
      float cU = luma(texture2D(tScene, cellCenter + vec2(0.0,  stepUv.y)).rgb);
      float cD = luma(texture2D(tScene, cellCenter + vec2(0.0, -stepUv.y)).rgb);
      gx = cR - cL;
      gy = cU - cD;
      edgeMag = length(vec2(gx, gy));
    }

    // Гамма-корекція для півтонів (на герої трохи вищий контраст)
    float br = clamp(pow(max(luma(col), 0.0001), isHero ? 0.58 : 0.68) * uContrast, 0.0, 1.0);

    float glyphIdx = floor(br * 15.99);
    float thresh = isHero ? (0.48 - uEdgeWeight * 0.26) : (0.42 - uEdgeWeight * 0.24);
    bool isEdge = (edgeMag > thresh) && (uEdgeWeight > 0.01) && (br > 0.05);

    if (isEdge) {
      float ang = atan(gy, gx);
      float deg = abs(degrees(ang));
      if (deg < 22.5 || deg > 157.5) {
        glyphIdx = 16.0; // '|'
      } else if (deg > 67.5 && deg < 112.5) {
        glyphIdx = 17.0; // '-'
      } else if ((gx * gy) > 0.0) {
        glyphIdx = 19.0; // '\\'
      } else {
        glyphIdx = 18.0; // '/'
      }
    }

    vec2 atlasUv = vec2((glyphIdx + localUv.x) / uGlyphCount, localUv.y);
    float mask = texture2D(tAtlas, atlasUv).r;

    vec3 tint;
    if (uPalette == 0) {
      float warmth = clamp((col.r - col.b) * 2.6, 0.0, 1.0);
      vec3 coldSteel = vec3(0.86, 0.91, 0.99) * (isHero ? (0.42 + br * 1.12) : (0.30 + br * 0.96));
      vec3 warmAmber = vec3(1.0, 0.68, 0.22) * (0.54 + br * 1.22);
      tint = mix(coldSteel, warmAmber, warmth);
      if (isEdge) tint *= 1.25;
    } else if (uPalette == 1) {
      tint = pow(col, vec3(0.80)) * (isHero ? 1.45 : 1.30);
    } else if (uPalette == 2) {
      tint = vec3(0.18, 0.96, 0.44) * (0.24 + br * 1.18);
    } else {
      tint = vec3(0.94) * (0.22 + br * 1.12);
    }

    vec3 bgCol = vec3(0.022, 0.026, 0.04);
    vec3 finalCol = mix(bgCol, tint, mask);

    if (uViewMode == 1 && abs(vUv.x - 0.5) < 0.002) {
      finalCol = vec3(0.96, 0.62, 0.05);
    }

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export function createAsciiPostPass(sceneRT, heroNormalRT) {
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const atlasTex = createAsciiAtlasTexture();

  const uniforms = {
    tScene: { value: sceneRT.texture },
    tHeroNormal: { value: heroNormalRT.texture },
    tAtlas: { value: atlasTex },
    uResolution: { value: new THREE.Vector2(800, 600) },
    uWorldCellSize: { value: 11.0 },
    uHeroCellSize: { value: 6.0 },
    uContrast: { value: 1.25 },
    uEdgeWeight: { value: 0.85 },
    uPalette: { value: 0 },
    uViewMode: { value: 0 },
    uGlyphCount: { value: ALL_GLYPHS.length },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: ASCII_VERT,
    fragmentShader: ASCII_FRAG,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });

  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  return { postScene, postCam, uniforms };
}
