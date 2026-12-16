import * as THREE from 'three';

/**
 * Перші 16 символів — шкала яскравості від темного до найщільнішого.
 * Останні 4 символи (індекси 16..19) — напрямні контури Sobel: |  -  /  \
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

const ASCII_FRAG = `
  precision highp float;

  uniform sampler2D tScene;
  uniform sampler2D tAtlas;
  uniform vec2 uResolution;
  uniform float uCellSize;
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

    vec2 grid = floor(uResolution / uCellSize);
    vec2 cellIdx = floor(vUv * grid);
    vec2 cellCenter = (cellIdx + 0.5) / grid;
    vec2 localUv = fract(vUv * grid);

    // Детектор контурів Sobel (сусідні клітинки)
    vec2 stepUv = 1.0 / grid;
    vec3 col = texture2D(tScene, cellCenter).rgb;
    float cL = luma(texture2D(tScene, cellCenter + vec2(-stepUv.x, 0.0)).rgb);
    float cR = luma(texture2D(tScene, cellCenter + vec2( stepUv.x, 0.0)).rgb);
    float cU = luma(texture2D(tScene, cellCenter + vec2(0.0,  stepUv.y)).rgb);
    float cD = luma(texture2D(tScene, cellCenter + vec2(0.0, -stepUv.y)).rgb);

    float gx = cR - cL;
    float gy = cU - cD;
    float edgeMag = length(vec2(gx, gy));

    // Гамма-корекція для чітких півтонів землі й одягу
    float br = clamp(pow(max(luma(col), 0.0001), 0.65) * uContrast, 0.0, 1.0);

    float glyphIdx = floor(br * 15.99);
    bool isEdge = (edgeMag > (0.42 - uEdgeWeight * 0.24)) && (uEdgeWeight > 0.01) && (br > 0.06);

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
      vec3 coldSteel = vec3(0.84, 0.90, 0.98) * (0.34 + br * 1.05);
      vec3 warmAmber = vec3(1.0, 0.68, 0.22) * (0.52 + br * 1.2);
      tint = mix(coldSteel, warmAmber, warmth);
      if (isEdge) tint *= 1.25;
    } else if (uPalette == 1) {
      tint = pow(col, vec3(0.82)) * 1.35;
    } else if (uPalette == 2) {
      tint = vec3(0.18, 0.96, 0.44) * (0.22 + br * 1.15);
    } else {
      tint = vec3(0.92) * (0.2 + br * 1.1);
    }

    vec3 bgCol = vec3(0.025, 0.03, 0.045);
    vec3 finalCol = mix(bgCol, tint, mask);

    if (uViewMode == 1 && abs(vUv.x - 0.5) < 0.002) {
      finalCol = vec3(0.96, 0.62, 0.05);
    }

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export function createAsciiPostPass(renderTarget) {
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const atlasTex = createAsciiAtlasTexture();

  const uniforms = {
    tScene: { value: renderTarget.texture },
    tAtlas: { value: atlasTex },
    uResolution: { value: new THREE.Vector2(800, 600) },
    uCellSize: { value: 8.0 },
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
