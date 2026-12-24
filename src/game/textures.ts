import * as THREE from 'three';

/**
 * Deterministic PRNG for consistent, repeatable procedural PBR textures (zero flicker/drift).
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  if (repeatX !== 1 || repeatY !== 1) {
    texture.repeat.set(repeatX, repeatY);
  }
  texture.needsUpdate = true;
  return texture;
}

function configureLinearDataTexture(
  data: Uint8Array,
  width: number,
  height: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  if (repeatX !== 1 || repeatY !== 1) {
    texture.repeat.set(repeatX, repeatY);
  }
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a tileable tangent-space Normal Map directly from a grayscale height canvas
 * using a wrapped 3x3 Sobel kernel. Keeps data in linear space (NoColorSpace).
 */
function createNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dZ = 1.0;
      const invLen = 1 / Math.hypot(dX, dY, dZ);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dZ * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  return configureLinearDataTexture(out, w, h, maxAnisotropy, repeatX, repeatY);
}

/**
 * Generates a linear grayscale Roughness/Metalness map from a canvas.
 */
function configureLinearCanvasTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextures {
  // Roads & Ground PBR
  asphalt: THREE.CanvasTexture;
  asphaltMarked: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  sidewalkNormal: THREE.DataTexture;
  cobble: THREE.CanvasTexture;
  cobbleNormal: THREE.DataTexture;
  grass: THREE.CanvasTexture;
  grassNormal: THREE.DataTexture;

  // Architectural Masonry & Plaster PBR
  brick: THREE.CanvasTexture;
  brickNormal: THREE.DataTexture;
  brickRoughness: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  plasterNormal: THREE.DataTexture;
  plasterRoughness: THREE.CanvasTexture;
  clockFace: THREE.CanvasTexture;

  // Detailed Indian Architectural Facades + Normal + Roughness + Night Emissive
  buildingFacadeA: THREE.CanvasTexture;
  buildingNormalA: THREE.DataTexture;
  buildingRoughnessA: THREE.CanvasTexture;
  buildingEmissiveA: THREE.CanvasTexture;

  buildingFacadeB: THREE.CanvasTexture;
  buildingNormalB: THREE.DataTexture;
  buildingRoughnessB: THREE.CanvasTexture;
  buildingEmissiveB: THREE.CanvasTexture;

  facadeGlass: THREE.CanvasTexture;
  normalGlass: THREE.DataTexture;
  roughnessGlass: THREE.CanvasTexture;
  emissiveGlass: THREE.CanvasTexture;

  facadeShop: THREE.CanvasTexture;
  normalShop: THREE.DataTexture;
  roughnessShop: THREE.CanvasTexture;
  emissiveShop: THREE.CanvasTexture;

  facadeInstitutional: THREE.CanvasTexture;
  facadeHospital: THREE.CanvasTexture;
  facadeIndustrial: THREE.CanvasTexture;
  normalIndustrial: THREE.DataTexture;

  // Nature, Water & Fabric PBR
  bark: THREE.CanvasTexture;
  barkNormal: THREE.DataTexture;
  rockNormal: THREE.DataTexture;
  waterNormal: THREE.DataTexture;
  fabricNormal: THREE.DataTexture;
  roofTile: THREE.CanvasTexture;
  roofTileNormal: THREE.DataTexture;

  setAnisotropy: (anisotropy: number) => void;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const allTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };
  const rand = mulberry32(202607);

  // =========================================================================
  // 1. ASPHALT ROAD PBR (512x512 weathered aggregate + cracks + road markings)
  // =========================================================================
  const [asphC, actx] = makeCanvas(512, 512);
  const [asphH, ahctx] = makeCanvas(512, 512);
  const [asphR, arctx] = makeCanvas(512, 512);

  actx.fillStyle = '#2a2e33';
  actx.fillRect(0, 0, 512, 512);
  ahctx.fillStyle = '#808080';
  ahctx.fillRect(0, 0, 512, 512);
  arctx.fillStyle = '#e0e0e0'; // High base roughness ~0.88 (matte bitumen)
  arctx.fillRect(0, 0, 512, 512);

  // Subtle tire-wear wheel tracks (slightly smoother, darker strips)
  for (const tx of [128, 384]) {
    const grad = actx.createLinearGradient(tx - 55, 0, tx + 55, 0);
    grad.addColorStop(0, 'rgba(18,20,24,0)');
    grad.addColorStop(0.5, 'rgba(18,20,24,0.22)');
    grad.addColorStop(1, 'rgba(18,20,24,0)');
    actx.fillStyle = grad;
    actx.fillRect(tx - 55, 0, 110, 512);

    const rgrad = arctx.createLinearGradient(tx - 50, 0, tx + 50, 0);
    rgrad.addColorStop(0, 'rgba(185,185,185,0)');
    rgrad.addColorStop(0.5, 'rgba(185,185,185,0.45)');
    rgrad.addColorStop(1, 'rgba(185,185,185,0)');
    arctx.fillStyle = rgrad;
    arctx.fillRect(tx - 50, 0, 100, 512);
  }

  // Fine mineral stone aggregate speckles
  for (let i = 0; i < 16000; i++) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const sz = rand() > 0.85 ? 2 : 1;
    const v = 30 + Math.floor(rand() * 44);
    const warm = Math.floor(rand() * 6);
    actx.fillStyle = `rgb(${v + warm},${v + warm},${v + 2})`;
    actx.fillRect(x, y, sz, sz);

    const hv = 95 + Math.floor(rand() * 70);
    ahctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ahctx.fillRect(x, y, sz, sz);

    const rv = 195 + Math.floor(rand() * 55);
    arctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    arctx.fillRect(x, y, sz, sz);
  }

  // Subtle weathered tar seam cracks
  actx.strokeStyle = 'rgba(16,18,20,0.55)';
  ahctx.strokeStyle = 'rgb(40,40,40)';
  actx.lineWidth = 1.2;
  ahctx.lineWidth = 1.5;
  for (let c = 0; c < 14; c++) {
    let cx = rand() * 512;
    let cy = rand() * 512;
    actx.beginPath();
    ahctx.beginPath();
    actx.moveTo(cx, cy);
    ahctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * 38;
      cy += (rand() - 0.5) * 38;
      actx.lineTo(cx, cy);
      ahctx.lineTo(cx, cy);
    }
    actx.stroke();
    ahctx.stroke();
  }

  // Unmarked asphalt (for roundabouts & plazas)
  const asphalt = track(configureColorTexture(asphC, maxAnisotropy, 10, 10));

  // Road-marked asphalt (Indian shoulder edge lines + dashed white/yellow centerline)
  const [asphMarkC, amctx] = makeCanvas(512, 512);
  amctx.drawImage(asphC, 0, 0);
  // Subtle road-edge dust/gravel weathering along outer 7%
  const edgeL = amctx.createLinearGradient(0, 0, 42, 0);
  edgeL.addColorStop(0, 'rgba(130,118,98,0.42)');
  edgeL.addColorStop(1, 'rgba(130,118,98,0)');
  amctx.fillStyle = edgeL;
  amctx.fillRect(0, 0, 42, 512);

  const edgeR = amctx.createLinearGradient(470, 0, 512, 0);
  edgeR.addColorStop(0, 'rgba(130,118,98,0)');
  edgeR.addColorStop(1, 'rgba(130,118,98,0.42)');
  amctx.fillStyle = edgeR;
  amctx.fillRect(470, 0, 42, 512);

  // Solid off-white shoulder lines
  amctx.fillStyle = 'rgba(232,228,214,0.72)';
  amctx.fillRect(26, 0, 7, 512);
  amctx.fillRect(479, 0, 7, 512);

  // Dashed center highway/arterial lane divider (weathered realistic road paint)
  amctx.fillStyle = 'rgba(242,216,132,0.82)';
  for (let y = 18; y < 512; y += 128) {
    amctx.fillRect(252, y, 8, 72);
  }
  // Subtle scuff marks across paint so it feels driven-on
  amctx.fillStyle = 'rgba(38,42,48,0.28)';
  for (let i = 0; i < 160; i++) {
    amctx.fillRect(250 + rand() * 12, rand() * 512, 4, 2);
  }

  const asphaltMarked = track(configureColorTexture(asphMarkC, maxAnisotropy, 1, 1));
  const asphaltNormal = track(createNormalMapFromHeightCanvas(asphH, 2.1, maxAnisotropy, 1, 1));
  const asphaltRoughness = track(configureLinearCanvasTexture(asphR, maxAnisotropy, 1, 1));

  // =========================================================================
  // 2. SIDEWALK / INTERLOCKING INDIAN PAVER BLOCKS + KERB PBR
  // =========================================================================
  const [swC, swctx] = makeCanvas(256, 256);
  const [swH, swhctx] = makeCanvas(256, 256);
  swctx.fillStyle = '#999286';
  swctx.fillRect(0, 0, 256, 256);
  swhctx.fillStyle = '#383838';
  swhctx.fillRect(0, 0, 256, 256);

  const tileS = 32;
  for (let y = 0; y < 256; y += tileS) {
    for (let x = 0; x < 256; x += tileS) {
      const alt = ((x / tileS + y / tileS) % 2) === 0;
      const v = (alt ? 156 : 144) + Math.floor(rand() * 18);
      const r = alt ? v + 6 : v;
      swctx.fillStyle = `rgb(${r},${v - 2},${v - 10})`;
      swctx.fillRect(x + 2, y + 2, tileS - 4, tileS - 4);
      swhctx.fillStyle = `rgb(${195 + Math.floor(rand() * 25)},${195},${195})`;
      swhctx.fillRect(x + 2, y + 2, tileS - 4, tileS - 4);
    }
  }
  // Classic Indian black-and-white kerb edge band along inner 14%
  for (let y = 0; y < 256; y += 64) {
    swctx.fillStyle = (y / 64) % 2 === 0 ? '#e8e4da' : '#26292e';
    swctx.fillRect(0, y, 22, 64);
    swctx.fillRect(234, y, 22, 64);
  }
  const sidewalk = track(configureColorTexture(swC, maxAnisotropy, 1, 1));
  const sidewalkNormal = track(createNormalMapFromHeightCanvas(swH, 2.2, maxAnisotropy, 1, 1));

  // =========================================================================
  // 3. COBBLESTONE / PLAZA STONE PAVING PBR
  // =========================================================================
  const [cobC, cctx] = makeCanvas(256, 256);
  const [cobH, chctx] = makeCanvas(256, 256);
  cctx.fillStyle = '#6f675e';
  cctx.fillRect(0, 0, 256, 256);
  chctx.fillStyle = '#2d2d2d';
  chctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const ox = (row % 2) * 16;
    for (let col = -1; col < 10; col++) {
      const x = col * 32 + ox;
      const y = row * 16;
      const v = 132 + Math.floor(rand() * 38);
      cctx.fillStyle = `rgb(${v + 4},${v},${v - 8})`;
      cctx.fillRect(x + 2, y + 2, 28, 12);
      chctx.fillStyle = `rgb(${185 + Math.floor(rand() * 40)},200,200)`;
      chctx.fillRect(x + 2, y + 2, 28, 12);
    }
  }
  const cobble = track(configureColorTexture(cobC, maxAnisotropy, 4, 4));
  const cobbleNormal = track(createNormalMapFromHeightCanvas(cobH, 2.5, maxAnisotropy, 4, 4));

  // =========================================================================
  // 4. HERITAGE RED BRICK PBR (Ghanta Ghar / FRI / Colonial Architecture)
  // =========================================================================
  const [brkC, bctx] = makeCanvas(512, 512);
  const [brkH, bhctx] = makeCanvas(512, 512);
  const [brkR, brctx] = makeCanvas(512, 512);

  bctx.fillStyle = '#b9ad99'; // lime mortar
  bctx.fillRect(0, 0, 512, 512);
  bhctx.fillStyle = '#323232'; // recessed mortar joint
  bhctx.fillRect(0, 0, 512, 512);
  brctx.fillStyle = '#f2f2f2'; // very rough mortar
  brctx.fillRect(0, 0, 512, 512);

  const brickH = 24;
  const brickW = 64;
  for (let row = 0; row < 512 / brickH + 1; row++) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < 512 / brickW + 2; col++) {
      const bx = col * brickW + offset;
      const by = row * brickH;
      const shade = 0.78 + rand() * 0.34;
      const r = Math.min(255, Math.floor(148 * shade));
      const g = Math.min(255, Math.floor(58 * shade));
      const b = Math.min(255, Math.floor(42 * shade));
      bctx.fillStyle = `rgb(${r},${g},${b})`;
      bctx.fillRect(bx + 2, by + 2, brickW - 4, brickH - 4);

      // Subtle brick surface grain & soot
      bctx.fillStyle = `rgba(30,15,10,${0.05 + rand() * 0.1})`;
      bctx.fillRect(bx + 2, by + brickH - 7, brickW - 4, 5);

      const hv = 195 + Math.floor(rand() * 45);
      bhctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      bhctx.fillRect(bx + 2, by + 2, brickW - 4, brickH - 4);

      const rv = 195 + Math.floor(rand() * 35);
      brctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      brctx.fillRect(bx + 2, by + 2, brickW - 4, brickH - 4);
    }
  }
  const brick = track(configureColorTexture(brkC, maxAnisotropy, 2, 4));
  const brickNormal = track(createNormalMapFromHeightCanvas(brkH, 3.0, maxAnisotropy, 2, 4));
  const brickRoughness = track(configureLinearCanvasTexture(brkR, maxAnisotropy, 2, 4));

  // =========================================================================
  // 5. COLONIAL STONE / SAND-PLASTER STUCCO PBR
  // =========================================================================
  const [plsC, pctx] = makeCanvas(256, 256);
  const [plsH, phctx] = makeCanvas(256, 256);
  const [plsR, prctx] = makeCanvas(256, 256);
  pctx.fillStyle = '#e7dac2';
  pctx.fillRect(0, 0, 256, 256);
  phctx.fillStyle = '#808080';
  phctx.fillRect(0, 0, 256, 256);
  prctx.fillStyle = '#d4d4d4';
  prctx.fillRect(0, 0, 256, 256);

  // Subtle ashlar stone joints
  pctx.strokeStyle = 'rgba(135,120,98,0.22)';
  phctx.strokeStyle = 'rgb(95,95,95)';
  for (let y = 0; y < 256; y += 64) {
    pctx.beginPath();
    pctx.moveTo(0, y);
    pctx.lineTo(256, y);
    pctx.stroke();
    phctx.beginPath();
    phctx.moveTo(0, y);
    phctx.lineTo(256, y);
    phctx.stroke();
  }
  for (let i = 0; i < 4500; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const v = 205 + Math.floor(rand() * 34);
    pctx.fillStyle = `rgb(${v},${v - 10},${v - 25})`;
    pctx.fillRect(x, y, 2, 2);
    const hv = 110 + Math.floor(rand() * 40);
    phctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    phctx.fillRect(x, y, 2, 2);
    const rv = 195 + Math.floor(rand() * 45);
    prctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    prctx.fillRect(x, y, 2, 2);
  }
  const plaster = track(configureColorTexture(plsC, maxAnisotropy, 2, 2));
  const plasterNormal = track(createNormalMapFromHeightCanvas(plsH, 1.4, maxAnisotropy, 2, 2));
  const plasterRoughness = track(configureLinearCanvasTexture(plsR, maxAnisotropy, 2, 2));

  // =========================================================================
  // 6. GHANTA GHAR HERITAGE CLOCK DIAL (512x512)
  // =========================================================================
  const [clockCanvas, kctx] = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;
  const dialGrad = kctx.createRadialGradient(cx, cy, 40, cx, cy, 246);
  dialGrad.addColorStop(0, '#fcf7ea');
  dialGrad.addColorStop(0.82, '#f2e7cd');
  dialGrad.addColorStop(1, '#d6c5a3');
  kctx.fillStyle = dialGrad;
  kctx.beginPath();
  kctx.arc(cx, cy, 246, 0, Math.PI * 2);
  kctx.fill();

  kctx.strokeStyle = '#2d241c';
  kctx.lineWidth = 14;
  kctx.beginPath();
  kctx.arc(cx, cy, 232, 0, Math.PI * 2);
  kctx.stroke();

  kctx.strokeStyle = '#b68c3a';
  kctx.lineWidth = 5;
  kctx.beginPath();
  kctx.arc(cx, cy, 212, 0, Math.PI * 2);
  kctx.stroke();

  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  kctx.fillStyle = '#1f1b18';
  kctx.font = 'bold 34px Georgia, serif';
  kctx.textAlign = 'center';
  kctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6 - Math.PI / 2;
    kctx.fillText(numerals[i], cx + Math.cos(angle) * 165, cy + Math.sin(angle) * 165);
    kctx.strokeStyle = '#2d241c';
    kctx.lineWidth = 6;
    kctx.beginPath();
    kctx.moveTo(cx + Math.cos(angle) * 204, cy + Math.sin(angle) * 204);
    kctx.lineTo(cx + Math.cos(angle) * 192, cy + Math.sin(angle) * 192);
    kctx.stroke();
  }
  kctx.lineWidth = 2;
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) continue;
    const angle = (i * Math.PI) / 30 - Math.PI / 2;
    kctx.beginPath();
    kctx.moveTo(cx + Math.cos(angle) * 204, cy + Math.sin(angle) * 204);
    kctx.lineTo(cx + Math.cos(angle) * 197, cy + Math.sin(angle) * 197);
    kctx.stroke();
  }
  kctx.strokeStyle = '#191716';
  kctx.lineCap = 'round';
  kctx.lineWidth = 14;
  kctx.beginPath();
  kctx.moveTo(cx, cy);
  kctx.lineTo(cx - 82, cy - 52);
  kctx.stroke();
  kctx.lineWidth = 9;
  kctx.beginPath();
  kctx.moveTo(cx, cy);
  kctx.lineTo(cx + 115, cy - 72);
  kctx.stroke();
  kctx.fillStyle = '#b68c3a';
  kctx.beginPath();
  kctx.arc(cx, cy, 14, 0, Math.PI * 2);
  kctx.fill();
  const clockFace = track(configureColorTexture(clockCanvas, maxAnisotropy));

  // Helper for tiled architectural facades
  const makeTiledFacade = (canvas: HTMLCanvasElement, repeat = 0.12) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.needsUpdate = true;
    return track(tex);
  };

  // =========================================================================
  // 7. DETAILED INDIAN RESIDENTIAL FACADE A (512x512 Albedo + Normal + Roughness + Emissive)
  // =========================================================================
  const [facAC, fctxA] = makeCanvas(512, 512);
  const [facAH, fhctxA] = makeCanvas(512, 512);
  const [facAR, frctxA] = makeCanvas(512, 512);
  const [emAC, ectxA] = makeCanvas(512, 512);

  fctxA.fillStyle = '#dccab0';
  fctxA.fillRect(0, 0, 512, 512);
  fhctxA.fillStyle = '#a8a8a8';
  fhctxA.fillRect(0, 0, 512, 512);
  frctxA.fillStyle = '#dedede'; // matte stucco ~0.87
  frctxA.fillRect(0, 0, 512, 512);
  ectxA.fillStyle = '#000000';
  ectxA.fillRect(0, 0, 512, 512);

  // Fine stucco micro-grain & subtle monsoon rain weathering streaks
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 198 + Math.floor(rand() * 32);
    fctxA.fillStyle = `rgb(${v + 12},${v},${v - 20})`;
    fctxA.fillRect(x, y, 2, 2);
  }
  for (let row = 0, y = 26; y < 480; y += 128, row++) {
    // Concrete floor slab cornice band + shadow AO underneath
    fctxA.fillStyle = '#c2b093';
    fctxA.fillRect(0, y - 16, 512, 12);
    fctxA.fillStyle = 'rgba(42,34,26,0.22)';
    fctxA.fillRect(0, y - 4, 512, 8);
    fhctxA.fillStyle = '#e5e5e5';
    fhctxA.fillRect(0, y - 16, 512, 12);

    for (let col = 0, x = 28; x < 470; x += 120, col++) {
      // Concrete Chajja sunshade overhang above window
      fctxA.fillStyle = '#c8baa2';
      fctxA.fillRect(x - 8, y + 6, 84, 10);
      fctxA.fillStyle = 'rgba(20,18,16,0.38)';
      fctxA.fillRect(x - 6, y + 16, 80, 10);
      fhctxA.fillStyle = '#ffffff';
      fhctxA.fillRect(x - 8, y + 6, 84, 10);

      // Recessed window box
      fctxA.fillStyle = '#334252';
      fctxA.fillRect(x, y + 20, 68, 76);
      fhctxA.fillStyle = '#242424'; // recessed depth
      fhctxA.fillRect(x, y + 20, 68, 76);
      frctxA.fillStyle = '#2e2e2e'; // glossy glass pane ~0.18 roughness!
      frctxA.fillRect(x + 4, y + 24, 60, 68);

      // Glass interior reflection gradient
      const gGrad = fctxA.createLinearGradient(x, y + 20, x + 68, y + 96);
      gGrad.addColorStop(0, '#5f7e98');
      gGrad.addColorStop(0.5, '#344759');
      gGrad.addColorStop(1, '#1f2b36');
      fctxA.fillStyle = gGrad;
      fctxA.fillRect(x + 4, y + 24, 60, 68);

      // Wooden frame + central mullion + iron security grille bars
      fctxA.strokeStyle = '#6b472c';
      fctxA.lineWidth = 5;
      fctxA.strokeRect(x + 2, y + 22, 64, 72);
      fctxA.fillStyle = '#6b472c';
      fctxA.fillRect(x + 32, y + 22, 4, 72);
      fctxA.fillRect(x + 2, y + 54, 64, 4);
      // Thin iron grille
      fctxA.fillStyle = 'rgba(30,34,38,0.65)';
      for (let gx = x + 12; gx < x + 62; gx += 12) {
        fctxA.fillRect(gx, y + 24, 1.5, 68);
      }

      // Window sill
      fctxA.fillStyle = '#e8dfd0';
      fctxA.fillRect(x - 4, y + 94, 76, 7);
      fhctxA.fillStyle = '#e0e0e0';
      fhctxA.fillRect(x - 4, y + 94, 76, 7);

      // Warm night interior window glow (varied rooms lit)
      if ((row * 3 + col) % 5 !== 0) {
        const warm = (row + col) % 2 === 0 ? '#ffd98a' : '#ffbc5e';
        ectxA.fillStyle = warm;
        ectxA.fillRect(x + 5, y + 25, 26, 28);
        ectxA.fillRect(x + 37, y + 25, 26, 28);
        ectxA.fillRect(x + 5, y + 59, 26, 31);
        ectxA.fillRect(x + 37, y + 59, 26, 31);
      }
    }
  }
  const buildingFacadeA = makeTiledFacade(facAC, 0.11);
  const buildingNormalA = track(createNormalMapFromHeightCanvas(facAH, 2.4, maxAnisotropy, 0.11, 0.11));
  const buildingRoughnessA = track(configureLinearCanvasTexture(facAR, maxAnisotropy, 0.11, 0.11));
  const buildingEmissiveA = makeTiledFacade(emAC, 0.11);

  // =========================================================================
  // 8. INDIAN APARTMENT FACADE B (512x512 Terracotta/Sandstone + Balconies + Railings)
  // =========================================================================
  const [facBC, fctxB] = makeCanvas(512, 512);
  const [facBH, fhctxB] = makeCanvas(512, 512);
  const [facBR, frctxB] = makeCanvas(512, 512);
  const [emBC, ectxB] = makeCanvas(512, 512);

  fctxB.fillStyle = '#c88c72';
  fctxB.fillRect(0, 0, 512, 512);
  fhctxB.fillStyle = '#a4a4a4';
  fhctxB.fillRect(0, 0, 512, 512);
  frctxB.fillStyle = '#d9d9d9';
  frctxB.fillRect(0, 0, 512, 512);
  ectxB.fillStyle = '#000000';
  ectxB.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const d = Math.floor((rand() - 0.5) * 24);
    fctxB.fillStyle = `rgb(${200 + d},${140 + d},${114 + d})`;
    fctxB.fillRect(x, y, 2, 2);
  }
  for (let row = 0, y = 20; y < 480; y += 124, row++) {
    // Horizontal cream concrete floor ledge & balcony parapet
    fctxB.fillStyle = '#e8dcc8';
    fctxB.fillRect(0, y - 10, 512, 14);
    fctxB.fillStyle = 'rgba(30,22,18,0.28)';
    fctxB.fillRect(0, y + 4, 512, 9);
    fhctxB.fillStyle = '#f0f0f0';
    fhctxB.fillRect(0, y - 10, 512, 14);

    for (let col = 0, x = 24; x < 470; x += 118, col++) {
      // Recessed balcony bay & sliding glass door
      fctxB.fillStyle = '#2d3b48';
      fctxB.fillRect(x, y + 16, 82, 84);
      fhctxB.fillStyle = '#202020';
      fhctxB.fillRect(x, y + 16, 82, 84);
      frctxB.fillStyle = '#282828';
      frctxB.fillRect(x + 4, y + 20, 74, 46);

      // Subtle sky reflection on upper balcony glass
      const bGrad = fctxB.createLinearGradient(x, y + 18, x + 82, y + 66);
      bGrad.addColorStop(0, '#5a7890');
      bGrad.addColorStop(1, '#263340');
      fctxB.fillStyle = bGrad;
      fctxB.fillRect(x + 4, y + 20, 74, 46);

      // Balcony wrought-iron railing & cream handrail across lower half
      fctxB.fillStyle = '#ebe1d0';
      fctxB.fillRect(x - 3, y + 64, 88, 6);
      fctxB.fillStyle = '#2c3036';
      for (let rx = x + 4; rx <= x + 78; rx += 9) {
        fctxB.fillRect(rx, y + 70, 2, 30);
      }
      fhctxB.fillStyle = '#e8e8e8';
      fhctxB.fillRect(x - 3, y + 64, 88, 36);

      // AC outdoor condenser box beside every third window
      if ((row + col) % 3 === 1) {
        fctxB.fillStyle = '#dde2e6';
        fctxB.fillRect(x + 86, y + 68, 22, 18);
        fctxB.fillStyle = '#3c434a';
        fctxB.beginPath();
        fctxB.arc(x + 94, y + 77, 6, 0, Math.PI * 2);
        fctxB.fill();
      }

      if ((row + col * 2) % 4 !== 0) {
        ectxB.fillStyle = (row + col) % 2 === 0 ? '#ffe09b' : '#ffc966';
        ectxB.fillRect(x + 6, y + 22, 32, 40);
        ectxB.fillRect(x + 44, y + 22, 32, 40);
      }
    }
  }
  const buildingFacadeB = makeTiledFacade(facBC, 0.11);
  const buildingNormalB = track(createNormalMapFromHeightCanvas(facBH, 2.6, maxAnisotropy, 0.11, 0.11));
  const buildingRoughnessB = track(configureLinearCanvasTexture(facBR, maxAnisotropy, 0.11, 0.11));
  const buildingEmissiveB = makeTiledFacade(emBC, 0.11);

  // =========================================================================
  // 9. MODERN COMMERCIAL / OFFICE CURTAIN WALL PBR (Reflective Glass + Matte Mullions)
  // =========================================================================
  const [glassC, glctx] = makeCanvas(512, 512);
  const [glassH, glhctx] = makeCanvas(512, 512);
  const [glassR, glrctx] = makeCanvas(512, 512);
  const [emGlassC, emGlctx] = makeCanvas(512, 512);

  glctx.fillStyle = '#3d4b59';
  glctx.fillRect(0, 0, 512, 512);
  glhctx.fillStyle = '#d8d8d8'; // raised aluminum mullions
  glhctx.fillRect(0, 0, 512, 512);
  glrctx.fillStyle = '#888888'; // brushed aluminum mullions
  glrctx.fillRect(0, 0, 512, 512);
  emGlctx.fillStyle = '#000000';
  emGlctx.fillRect(0, 0, 512, 512);

  for (let row = 0, y = 12; y < 500; y += 84, row++) {
    // Structural concrete/ACP spandrel band
    glctx.fillStyle = '#9aa8b8';
    glctx.fillRect(0, y - 12, 512, 16);
    glrctx.fillStyle = '#b4b4b4';
    glrctx.fillRect(0, y - 12, 512, 16);

    for (let col = 0, x = 10; x < 500; x += 72, col++) {
      const grad = glctx.createLinearGradient(x, y + 6, x + 64, y + 68);
      if ((row + col) % 2 === 0) {
        grad.addColorStop(0, '#6a96ba');
        grad.addColorStop(0.55, '#466a88');
        grad.addColorStop(1, '#2b4358');
      } else {
        grad.addColorStop(0, '#5a84a8');
        grad.addColorStop(0.55, '#3b5c78');
        grad.addColorStop(1, '#22384c');
      }
      glctx.fillStyle = grad;
      glctx.fillRect(x, y + 6, 62, 62);
      glhctx.fillStyle = '#404040';
      glhctx.fillRect(x, y + 6, 62, 62);
      glrctx.fillStyle = '#181818'; // glossy architectural glass ~0.09 roughness!
      glrctx.fillRect(x, y + 6, 62, 62);

      if ((row * 2 + col) % 3 !== 0) {
        emGlctx.fillStyle = (row + col) % 3 === 0 ? '#ffe5ad' : '#cfe7ff';
        emGlctx.fillRect(x + 4, y + 10, 54, 54);
      }
    }
  }
  const facadeGlass = makeTiledFacade(glassC, 0.1);
  const normalGlass = track(createNormalMapFromHeightCanvas(glassH, 2.2, maxAnisotropy, 0.1, 0.1));
  const roughnessGlass = track(configureLinearCanvasTexture(glassR, maxAnisotropy, 0.1, 0.1));
  const emissiveGlass = makeTiledFacade(emGlassC, 0.1);

  // =========================================================================
  // 10. INDIAN MARKET SHOPFRONT PBR (Shutters + Display Windows + Upper Balconies)
  // =========================================================================
  const [shopC, sctx] = makeCanvas(512, 512);
  const [shopH, shctx] = makeCanvas(512, 512);
  const [shopR, srctx] = makeCanvas(512, 512);
  const [emShopC, emSctx] = makeCanvas(512, 512);

  sctx.fillStyle = '#e1cea7';
  sctx.fillRect(0, 0, 512, 512);
  shctx.fillStyle = '#a0a0a0';
  shctx.fillRect(0, 0, 512, 512);
  srctx.fillStyle = '#d6d6d6';
  srctx.fillRect(0, 0, 512, 512);
  emSctx.fillStyle = '#000000';
  emSctx.fillRect(0, 0, 512, 512);

  // Bazaar signboard cornice & tiled lower ground shopfronts
  sctx.fillStyle = '#993629';
  sctx.fillRect(0, 344, 512, 42);
  sctx.fillStyle = '#f2d08f';
  sctx.fillRect(20, 355, 472, 20);
  shctx.fillStyle = '#f2f2f2';
  shctx.fillRect(0, 344, 512, 42);

  // Ground-floor shop bays: alternating warm glass showcase & corrugated shutter
  for (let i = 0, x = 20; x < 480; x += 120, i++) {
    sctx.fillStyle = '#25323d';
    sctx.fillRect(x, 396, 98, 108);
    shctx.fillStyle = '#2a2a2a';
    shctx.fillRect(x, 396, 98, 108);

    if (i % 3 === 2) {
      // Rolled corrugated metal shutter detail
      sctx.fillStyle = '#6f7c87';
      sctx.fillRect(x + 4, 400, 90, 98);
      for (let sy = 404; sy < 498; sy += 8) {
        sctx.fillStyle = '#55606a';
        sctx.fillRect(x + 4, sy, 90, 3);
        shctx.fillStyle = '#c8c8c8';
        shctx.fillRect(x + 4, sy, 90, 4);
      }
      srctx.fillStyle = '#909090';
      srctx.fillRect(x + 4, 400, 90, 98);
    } else {
      // Warm lit display window with merchandise shelf silhouettes
      sctx.fillStyle = '#4c5f70';
      sctx.fillRect(x + 5, 402, 88, 96);
      sctx.fillStyle = '#9c7853';
      sctx.fillRect(x + 8, 456, 82, 8);
      srctx.fillStyle = '#222222';
      srctx.fillRect(x + 5, 402, 88, 96);
      emSctx.fillStyle = '#ffd27a';
      emSctx.fillRect(x + 6, 404, 86, 92);
    }
  }

  // Upper residential/storage storeys with wooden shutters & chajja
  for (let row = 0, y = 30; y < 310; y += 112, row++) {
    sctx.fillStyle = '#c7b391';
    sctx.fillRect(0, y - 12, 512, 10);
    for (let col = 0, x = 28; x < 470; x += 116, col++) {
      sctx.fillStyle = '#3b4e5e';
      sctx.fillRect(x, y + 10, 66, 72);
      sctx.strokeStyle = '#f5ecd9';
      sctx.lineWidth = 4;
      sctx.strokeRect(x, y + 10, 66, 72);
      shctx.fillStyle = '#282828';
      shctx.fillRect(x, y + 10, 66, 72);
      srctx.fillStyle = '#303030';
      srctx.fillRect(x + 4, y + 14, 58, 64);

      if ((row + col) % 2 === 0) {
        emSctx.fillStyle = '#ffda8e';
        emSctx.fillRect(x + 6, y + 16, 54, 60);
      }
    }
  }
  const facadeShop = makeTiledFacade(shopC, 0.12);
  const normalShop = track(createNormalMapFromHeightCanvas(shopH, 2.5, maxAnisotropy, 0.12, 0.12));
  const roughnessShop = track(configureLinearCanvasTexture(shopR, maxAnisotropy, 0.12, 0.12));
  const emissiveShop = makeTiledFacade(emShopC, 0.12);

  // =========================================================================
  // 11. INSTITUTIONAL, HOSPITAL & INDUSTRIAL FACADES
  // =========================================================================
  const [instC, ictx] = makeCanvas(512, 512);
  ictx.fillStyle = '#b45f44';
  ictx.fillRect(0, 0, 512, 512);
  for (let y = 36; y < 480; y += 128) {
    ictx.fillStyle = '#efe2ca';
    ictx.fillRect(0, y - 18, 512, 14);
    for (let x = 36; x < 480; x += 116) {
      // Heritage arched window
      ictx.fillStyle = '#2d3b4a';
      ictx.fillRect(x, y + 18, 60, 68);
      ictx.beginPath();
      ictx.arc(x + 30, y + 18, 30, Math.PI, 0);
      ictx.fill();
      ictx.strokeStyle = '#f4ebd8';
      ictx.lineWidth = 5;
      ictx.strokeRect(x, y + 18, 60, 68);
    }
  }
  const facadeInstitutional = makeTiledFacade(instC, 0.1);

  const [hospC, hctx] = makeCanvas(512, 512);
  hctx.fillStyle = '#edf2f5';
  hctx.fillRect(0, 0, 512, 512);
  for (let y = 26; y < 480; y += 112) {
    hctx.fillStyle = '#288686';
    hctx.fillRect(0, y - 14, 512, 12);
    for (let x = 28; x < 480; x += 96) {
      hctx.fillStyle = '#42667a';
      hctx.fillRect(x, y + 6, 68, 68);
      hctx.fillStyle = '#d8e3ea';
      hctx.fillRect(x, y + 36, 68, 4);
    }
  }
  const facadeHospital = makeTiledFacade(hospC, 0.11);

  const [indC, idctx] = makeCanvas(256, 256);
  const [indH, idhctx] = makeCanvas(256, 256);
  idctx.fillStyle = '#7b8792';
  idctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    const ridge = (x / 8) % 2 === 0;
    idctx.fillStyle = ridge ? '#8d98a3' : '#68737d';
    idctx.fillRect(x, 0, 4, 256);
    idhctx.fillStyle = ridge ? '#e8e8e8' : '#323232';
    idhctx.fillRect(x, 0, 4, 256);
  }
  idctx.fillStyle = '#4b5660';
  idctx.fillRect(0, 198, 256, 58);
  const facadeIndustrial = makeTiledFacade(indC, 0.14);
  const normalIndustrial = track(createNormalMapFromHeightCanvas(indH, 2.8, maxAnisotropy, 0.14, 0.14));

  // =========================================================================
  // 12. NATURAL TERRAIN GRASS & SOIL + BARK + ROCK + WATER + FABRIC + ROOF TILE
  // =========================================================================
  const [grassC, gctx] = makeCanvas(512, 512);
  const [grassH, ghctx] = makeCanvas(512, 512);
  gctx.fillStyle = '#5a7846';
  gctx.fillRect(0, 0, 512, 512);
  ghctx.fillStyle = '#808080';
  ghctx.fillRect(0, 0, 512, 512);

  // Soft earth/moss patches so terrain looks organic rather than flat carpet
  for (let i = 0; i < 65; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const pr = 18 + rand() * 44;
    const g = gctx.createRadialGradient(px, py, 2, px, py, pr);
    const earthy = rand() > 0.62;
    g.addColorStop(0, earthy ? 'rgba(116,102,72,0.34)' : 'rgba(62,92,46,0.34)');
    g.addColorStop(1, 'rgba(90,120,70,0)');
    gctx.fillStyle = g;
    gctx.beginPath();
    gctx.arc(px, py, pr, 0, Math.PI * 2);
    gctx.fill();
  }
  // Fine grass blade strokes
  for (let i = 0; i < 12000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const shade = rand();
    gctx.fillStyle = shade > 0.65 ? '#6f8e54' : shade > 0.3 ? '#4c6a3b' : '#7f7852';
    gctx.fillRect(x, y, 2, 5);
    const hv = 90 + Math.floor(shade * 120);
    ghctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ghctx.fillRect(x, y, 2, 5);
  }
  const grass = track(configureColorTexture(grassC, maxAnisotropy, 1, 1));
  const grassNormal = track(createNormalMapFromHeightCanvas(grassH, 1.8, maxAnisotropy, 1, 1));

  // Tree Bark PBR (furrowed Sal & Himalayan Deodar bark)
  const [barkC, bkctx] = makeCanvas(256, 256);
  const [barkH, bkhctx] = makeCanvas(256, 256);
  bkctx.fillStyle = '#4e3928';
  bkctx.fillRect(0, 0, 256, 256);
  bkhctx.fillStyle = '#707070';
  bkhctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 620; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 2 + rand() * 5;
    const h = 18 + rand() * 52;
    const dark = rand() > 0.5;
    bkctx.fillStyle = dark ? '#35261a' : '#684f39';
    bkctx.fillRect(x, y, w, h);
    bkhctx.fillStyle = dark ? '#2a2a2a' : '#d0d0d0';
    bkhctx.fillRect(x, y, w, h);
  }
  const bark = track(configureColorTexture(barkC, maxAnisotropy, 1, 2));
  const barkNormal = track(createNormalMapFromHeightCanvas(barkH, 2.8, maxAnisotropy, 1, 2));

  // Himalayan Shale/Limestone Rock Normal Map
  const [rockH, rkhctx] = makeCanvas(256, 256);
  rkhctx.fillStyle = '#808080';
  rkhctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    const v = 50 + Math.floor(rand() * 165);
    rkhctx.fillStyle = `rgb(${v},${v},${v})`;
    rkhctx.fillRect(rand() * 256, rand() * 256, 12 + rand() * 44, 4 + rand() * 14);
  }
  const rockNormal = track(createNormalMapFromHeightCanvas(rockH, 3.2, maxAnisotropy, 2, 2));

  // Tileable Animated Water Ripple Normal Map (smooth multi-wave interference heightfield)
  const [watH, whctx] = makeCanvas(256, 256);
  const wImg = whctx.createImageData(256, 256);
  const wData = wImg.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const hVal =
        Math.sin(u * 3 + v * 2) * 0.35 +
        Math.cos(u * 5 - v * 4) * 0.25 +
        Math.sin(u * 8 + v * 7) * 0.2 +
        Math.cos(u * 2 + v * 9) * 0.2;
      const c = Math.max(0, Math.min(255, Math.round((hVal * 0.5 + 0.5) * 255)));
      const idx = (y * 256 + x) * 4;
      wData[idx] = c;
      wData[idx + 1] = c;
      wData[idx + 2] = c;
      wData[idx + 3] = 255;
    }
  }
  whctx.putImageData(wImg, 0, 0);
  const waterNormal = track(createNormalMapFromHeightCanvas(watH, 1.8, maxAnisotropy, 3, 6));

  // Subtle Woven Cotton/Denim Fabric Normal Map (eliminates plastic shine on character clothing!)
  const [fabH, fbhctx] = makeCanvas(128, 128);
  fbhctx.fillStyle = '#808080';
  fbhctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const weave = ((x + y) % 4 === 0) ? 168 : 96;
      fbhctx.fillStyle = `rgb(${weave},${weave},${weave})`;
      fbhctx.fillRect(x, y, 2, 2);
    }
  }
  const fabricNormal = track(createNormalMapFromHeightCanvas(fabH, 1.1, maxAnisotropy, 6, 6));

  // Himalayan Corrugated / Slate Hill Roof Tile PBR (Mussoorie & Foothills)
  const [rtC, rtctx] = makeCanvas(256, 256);
  const [rtH, rthctx] = makeCanvas(256, 256);
  rtctx.fillStyle = '#8c3528';
  rtctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    rtctx.fillStyle = '#6f271d';
    rtctx.fillRect(0, y, 256, 3);
    rthctx.fillStyle = '#404040';
    rthctx.fillRect(0, y, 256, 4);
    rthctx.fillStyle = '#d0d0d0';
    rthctx.fillRect(0, y + 4, 256, 12);
  }
  for (let x = 0; x < 256; x += 12) {
    rtctx.fillStyle = 'rgba(20,10,8,0.18)';
    rtctx.fillRect(x, 0, 3, 256);
  }
  const roofTile = track(configureColorTexture(rtC, maxAnisotropy, 3, 3));
  const roofTileNormal = track(createNormalMapFromHeightCanvas(rtH, 2.4, maxAnisotropy, 3, 3));

  return {
    asphalt,
    asphaltMarked,
    asphaltNormal,
    asphaltRoughness,
    sidewalk,
    sidewalkNormal,
    cobble,
    cobbleNormal,
    grass,
    grassNormal,
    brick,
    brickNormal,
    brickRoughness,
    plaster,
    plasterNormal,
    plasterRoughness,
    clockFace,
    buildingFacadeA,
    buildingNormalA,
    buildingRoughnessA,
    buildingEmissiveA,
    buildingFacadeB,
    buildingNormalB,
    buildingRoughnessB,
    buildingEmissiveB,
    facadeGlass,
    normalGlass,
    roughnessGlass,
    emissiveGlass,
    facadeShop,
    normalShop,
    roughnessShop,
    emissiveShop,
    facadeInstitutional,
    facadeHospital,
    facadeIndustrial,
    normalIndustrial,
    bark,
    barkNormal,
    rockNormal,
    waterNormal,
    fabricNormal,
    roofTile,
    roofTileNormal,
    setAnisotropy: (aniso: number) => {
      for (const tex of allTextures) {
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
      }
    },
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
