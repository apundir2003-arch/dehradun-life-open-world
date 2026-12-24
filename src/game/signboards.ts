import * as THREE from 'three';

export type SignboardStyle =
  | 'landmark'
  | 'closed'
  | 'shop'
  | 'hospital'
  | 'school'
  | 'hotel'
  | 'religious'
  | 'office'
  | 'road'
  | 'generic';

interface StylePalette {
  bg: string;
  border: string;
  accent: string;
  text: string;
  subtext: string;
  emissive: number;
  emissiveIntensity: number;
}

const PALETTES: Record<SignboardStyle, StylePalette> = {
  landmark: {
    bg: '#1c2633',
    border: '#e5b869',
    accent: '#9e3b2b',
    text: '#fffaf0',
    subtext: '#e5b869',
    emissive: 0xffe4b5,
    emissiveIntensity: 0.22,
  },
  closed: {
    bg: '#5c1414',
    border: '#fca5a5',
    accent: '#ef4444',
    text: '#ffffff',
    subtext: '#fde047',
    emissive: 0xff6b6b,
    emissiveIntensity: 0.28,
  },
  shop: {
    bg: '#1e324a',
    border: '#f2c97d',
    accent: '#c77a2b',
    text: '#fff9ec',
    subtext: '#f2c97d',
    emissive: 0xffe0a3,
    emissiveIntensity: 0.24,
  },
  hospital: {
    bg: '#f4f8fb',
    border: '#1d6fa5',
    accent: '#dc2626',
    text: '#0f2940',
    subtext: '#b91c1c',
    emissive: 0xdcf0ff,
    emissiveIntensity: 0.25,
  },
  school: {
    bg: '#2b3e54',
    border: '#d9c598',
    accent: '#3b82f6',
    text: '#f8fafc',
    subtext: '#cbd5e1',
    emissive: 0xdbeafe,
    emissiveIntensity: 0.14,
  },
  hotel: {
    bg: '#381e2c',
    border: '#e8c47a',
    accent: '#b8862d',
    text: '#fff8ea',
    subtext: '#e8c47a',
    emissive: 0xffdfb0,
    emissiveIntensity: 0.26,
  },
  religious: {
    bg: '#6e2d0e',
    border: '#f7c46c',
    accent: '#ea580c',
    text: '#fff7e8',
    subtext: '#fde68a',
    emissive: 0xffbe78,
    emissiveIntensity: 0.2,
  },
  office: {
    bg: '#222b36',
    border: '#94a3b8',
    accent: '#475569',
    text: '#f1f5f9',
    subtext: '#cbd5e1',
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.14,
  },
  road: {
    bg: '#14532d',
    border: '#f8fafc',
    accent: '#166534',
    text: '#ffffff',
    subtext: '#bbf7d0',
    emissive: 0xdcfce7,
    emissiveIntensity: 0.12,
  },
  generic: {
    bg: '#2c3540',
    border: '#b8a88a',
    accent: '#5c6670',
    text: '#f3efe6',
    subtext: '#cbd5e1',
    emissive: 0xffe4b8,
    emissiveIntensity: 0.12,
  },
};

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 4 && ctx.measureText(trimmed + '…').width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed + '…';
}

/**
 * Generates a crisp procedural CanvasTexture for a 3D architectural signboard.
 * Returns null safely in non-DOM (Node verification) environments.
 */
export function createSignboardTexture(
  title: string,
  subtitle: string | undefined,
  style: SignboardStyle,
  maxAnisotropy = 4
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = subtitle ? 160 : 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const pal = PALETTES[style];
  const w = canvas.width;
  const h = canvas.height;

  // Base signboard plate
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle top accent bar
  ctx.fillStyle = pal.accent;
  ctx.fillRect(0, 0, w, 12);

  // Crisp inner metallic/painted frame
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Hospital red cross emblem if hospital style
  let textLeftOffset = 0;
  if (style === 'hospital') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(28, h / 2 - 22, 14, 44);
    ctx.fillRect(13, h / 2 - 7, 44, 14);
    textLeftOffset = 30;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const centerX = w / 2 + textLeftOffset * 0.45;
  const maxTextW = w - 56 - textLeftOffset;

  // Title text
  ctx.fillStyle = pal.text;
  const cleanTitle = title.trim();
  const baseFontSize = cleanTitle.length > 26 ? 28 : cleanTitle.length > 18 ? 34 : 40;
  ctx.font = `700 ${baseFontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const fittedTitle = fitText(ctx, cleanTitle, maxTextW);
  ctx.fillText(fittedTitle, centerX, subtitle ? h * 0.44 : h * 0.54);

  // Optional subtitle (category / region / status)
  if (subtitle) {
    ctx.fillStyle = pal.subtext;
    ctx.font = '700 20px system-ui, -apple-system, "Segoe UI", sans-serif';
    const fittedSub = fitText(ctx, subtitle.toUpperCase(), maxTextW);
    ctx.fillText(fittedSub, centerX, h * 0.77);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a realistic framed 3D signboard assembly (metal backing plate + crisp textured front face).
 * All textures/materials created here are tagged `userData.ownMaterial = true` so chunk/landmark
 * disposal cleanly frees GPU memory without touching shared architectural materials.
 */
export function buildSignboardMesh(options: {
  title: string;
  subtitle?: string;
  style: SignboardStyle;
  width: number;
  height: number;
  withPosts?: boolean;
  postHeight?: number;
}): THREE.Group {
  const { title, subtitle, style, width, height, withPosts = false, postHeight = 2.4 } = options;
  const group = new THREE.Group();
  const pal = PALETTES[style];

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x262d36,
    roughness: 0.48,
    metalness: 0.55,
  });
  frameMat.userData.ownMaterial = true;

  // Metal backing housing
  const backing = new THREE.Mesh(new THREE.BoxGeometry(width + 0.14, height + 0.12, 0.12), frameMat);
  backing.castShadow = true;
  backing.receiveShadow = true;
  group.add(backing);

  const tex = createSignboardTexture(title, subtitle, style);
  const faceMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : pal.bg,
    map: tex ?? undefined,
    roughness: 0.42,
    metalness: 0.08,
    emissive: pal.emissive,
    emissiveMap: tex ?? undefined,
    emissiveIntensity: pal.emissiveIntensity,
  });
  faceMat.userData.ownMaterial = true;
  if (tex) {
    faceMat.userData.ownTexture = tex;
  }

  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  frontFace.position.z = 0.068;
  group.add(frontFace);

  if (withPosts) {
    const postGeo = new THREE.CylinderGeometry(0.06, 0.07, postHeight, 8);
    const offsetX = Math.max(0.35, width * 0.38);
    for (const sx of [-offsetX, offsetX]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(sx, -postHeight * 0.5, 0);
      post.castShadow = true;
      group.add(post);
    }
  }

  return group;
}

/**
 * Safely disposes any signboard-owned textures/materials inside an Object3D subtree.
 */
export function disposeOwnedSignboardResources(root: THREE.Object3D) {
  const disposedMats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || disposedMats.has(m)) continue;
      if (m.userData?.ownMaterial) {
        if (m.userData.ownTexture && typeof m.userData.ownTexture.dispose === 'function') {
          m.userData.ownTexture.dispose();
        }
        m.dispose();
        disposedMats.add(m);
      }
    }
  });
}
