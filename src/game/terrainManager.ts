import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getElevationASL,
  getTerrainHeight,
  getTerrainSlopeDeg,
  latLonToWorld,
} from '../osm/geoProjection';
import { getMappedOsmNaturalData } from '../osm/corridors';
import { CHUNK_SIZE, OsmWorldManager } from './osmWorldManager';
import { UTTARAKHAND_LANDMARKS } from './landmarks';
import { ProceduralTextures } from './textures';
import { GraphicsQualityPreset } from './saveSystem';

interface ForestPolygon {
  id: string;
  name: string;
  kind: 'forest' | 'wood' | 'park';
  points: Array<{ x: number; z: number }>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface TerrainChunk {
  key: string;
  cx: number;
  cz: number;
  detail: 'high' | 'low';
  group: THREE.Group;
  treeCount: number;
}

export interface TerrainStats {
  activeTerrainChunks: number;
  activeTreesRendered: number;
  mappedOsmForestPolygons: number;
  mappedOsmWaterways: number;
}

const _dummy = new THREE.Object3D();
const _tint = new THREE.Color();

function hash2D(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function pointInPoly(px: number, pz: number, poly: Array<{ x: number; z: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Builds an organic multi-lobe Sal/Mango/Neem broadleaf canopy cluster (merged 5 sub-crowns)
 * so every instanced valley tree has a rich natural silhouette instead of a single sphere/dodecahedron.
 */
function createBroadleafCrownGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lobes: Array<[number, number, number, number, number, number]> = [
    [0, 4.5, 0, 2.05, 1.55, 1.95],
    [1.15, 4.1, 0.72, 1.45, 1.15, 1.4],
    [-1.1, 4.15, 0.65, 1.4, 1.12, 1.38],
    [0.2, 4.2, -1.15, 1.5, 1.18, 1.42],
    [-0.25, 5.45, -0.1, 1.35, 1.05, 1.3],
  ];
  for (const [x, y, z, sx, sy, sz] of lobes) {
    const g = new THREE.IcosahedronGeometry(1.0, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const jitter = 0.88 + 0.22 * Math.sin(vx * 5.3 + vy * 3.7 + vz * 4.1);
      pos.setXYZ(i, vx * sx * jitter + x, vy * sy * jitter + y, vz * sz * jitter + z);
    }
    g.computeVertexNormals();
    parts.push(g.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged!;
}

/**
 * Builds a branched broadleaf tree trunk + 3 diverging upper boughs (single instanced draw call).
 */
function createBranchedTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(0.19, 0.38, 3.6, 8);
  main.translate(0, 1.8, 0);
  parts.push(main.toNonIndexed());

  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI * 2 + 0.4;
    const limb = new THREE.CylinderGeometry(0.08, 0.14, 1.8, 6);
    limb.rotateZ(-Math.cos(a) * 0.58);
    limb.rotateX(Math.sin(a) * 0.58);
    limb.translate(Math.cos(a) * 0.52, 3.35, Math.sin(a) * 0.52);
    parts.push(limb.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged!;
}

/**
 * Builds a 4-tiered Himalayan Deodar / Chir Pine conifer foliage stack (authentic Mussoorie silhouette).
 */
function createHimalayanPineFoliageGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tiers: Array<[number, number, number]> = [
    [2.55, 2.5, 3.6],
    [2.1, 2.4, 5.15],
    [1.58, 2.3, 6.65],
    [1.02, 2.35, 8.15],
  ];
  for (let t = 0; t < tiers.length; t++) {
    const [r, h, y] = tiers[t];
    const cone = new THREE.ConeGeometry(r, h, 9, 1);
    cone.rotateY(t * 0.55);
    cone.translate(0, y, 0);
    parts.push(cone.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged!;
}

/**
 * Builds a crossed 3-card wild grass / foothill shrub tuft for dense ground cover instancing.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const blade = new THREE.ConeGeometry(0.14, 0.58, 3);
    blade.scale(1.6, 1.0, 0.22);
    blade.rotateY(a);
    blade.rotateZ((i - 1) * 0.18);
    blade.translate(Math.cos(a) * 0.12, 0.28, Math.sin(a) * 0.12);
    parts.push(blade.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged!;
}

/**
 * Builds an organically fractured Himalayan shale/riverbank boulder.
 */
function createRockBoulderGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 0.78 + 0.34 * Math.abs(Math.sin(vx * 3.1 + vz * 2.7)) - 0.12 * Math.cos(vy * 4.2);
    pos.setXYZ(i, vx * n, vy * n * 0.74, vz * n);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Step 6 + Phase 1 Graphics Upgrade:
 * Chunk-streamed Copernicus DEM GLO-90 3D Terrain, Multi-Crown Sal & Deodar Pine Forests,
 * Valley Grass Tufts, Fractured Riverbank Boulders & Dynamic LOD Presets (LOW/MEDIUM/HIGH).
 */
export class TerrainManager {
  private readonly scene: THREE.Scene;
  private readonly osmWorld: OsmWorldManager;
  private readonly root = new THREE.Group();
  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly trunkMat: THREE.MeshStandardMaterial;
  private readonly broadleafMat: THREE.MeshStandardMaterial;
  private readonly pineMat: THREE.MeshStandardMaterial;
  private readonly grassTuftMat: THREE.MeshStandardMaterial;
  private readonly boulderMat: THREE.MeshStandardMaterial;

  private readonly trunkGeo: THREE.BufferGeometry;
  private readonly pineTrunkGeo: THREE.CylinderGeometry;
  private readonly broadleafGeo: THREE.BufferGeometry;
  private readonly pineFoliageGeo: THREE.BufferGeometry;
  private readonly grassTuftGeo: THREE.BufferGeometry;
  private readonly boulderGeo: THREE.BufferGeometry;

  private readonly forestPolysByChunk = new Map<string, ForestPolygon[]>();
  private readonly totalMappedForests: number;
  private readonly totalMappedWaterways: number;

  private readonly activeChunks = new Map<string, TerrainChunk>();
  private lastCx = Number.NaN;
  private lastCz = Number.NaN;
  private activeTreeCount = 0;
  private qualityPreset: GraphicsQualityPreset = 'medium';

  constructor(scene: THREE.Scene, textures: ProceduralTextures, osmWorld: OsmWorldManager) {
    this.scene = scene;
    this.osmWorld = osmWorld;
    this.scene.add(this.root);

    this.terrainMat = new THREE.MeshStandardMaterial({
      map: textures.grass,
      normalMap: textures.grassNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    });

    this.trunkMat = new THREE.MeshStandardMaterial({
      map: textures.bark,
      normalMap: textures.barkNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.94,
      metalness: 0.0,
    });
    this.broadleafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: textures.grassNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      metalness: 0.0,
    });
    this.pineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: textures.grassNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.9,
      metalness: 0.0,
    });
    this.grassTuftMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.boulderMat = new THREE.MeshStandardMaterial({
      color: 0x7a756c,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.93,
      metalness: 0.02,
    });

    // Shared multi-part procedural instanced geometries
    this.trunkGeo = createBranchedTrunkGeometry();
    this.pineTrunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 4.8, 7);
    this.pineTrunkGeo.translate(0, 2.4, 0);
    this.broadleafGeo = createBroadleafCrownGeometry();
    this.pineFoliageGeo = createHimalayanPineFoliageGeometry();
    this.grassTuftGeo = createGrassTuftGeometry();
    this.boulderGeo = createRockBoulderGeometry();

    // Index all 328 mapped OSM forest/wood/park polygons into spatial chunks
    const natural = getMappedOsmNaturalData();
    this.totalMappedForests = natural.forests.length;
    this.totalMappedWaterways = natural.waterways.length;

    for (const f of natural.forests) {
      if (!f.coords || f.coords.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      const pts: Array<{ x: number; z: number }> = [];
      for (const [lon, lat] of f.coords) {
        const p = latLonToWorld(lat, lon);
        pts.push(p);
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      const fp: ForestPolygon = {
        id: f.osmId,
        name: f.name,
        kind: f.kind,
        points: pts,
        minX,
        maxX,
        minZ,
        maxZ,
      };
      const cMinX = Math.floor(minX / CHUNK_SIZE);
      const cMaxX = Math.floor(maxX / CHUNK_SIZE);
      const cMinZ = Math.floor(minZ / CHUNK_SIZE);
      const cMaxZ = Math.floor(maxZ / CHUNK_SIZE);
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        for (let cz = cMinZ; cz <= cMaxZ; cz++) {
          const key = `${cx},${cz}`;
          let arr = this.forestPolysByChunk.get(key);
          if (!arr) {
            arr = [];
            this.forestPolysByChunk.set(key, arr);
          }
          arr.push(fp);
        }
      }
    }
  }

  public setGraphicsPreset(preset: GraphicsQualityPreset, playerX: number, playerZ: number) {
    if (this.qualityPreset === preset) return;
    this.qualityPreset = preset;
    // Rebuild active chunks cleanly for live LOD / grass / detail transition without restart
    for (const chunk of this.activeChunks.values()) {
      this.disposeChunk(chunk);
    }
    this.activeChunks.clear();
    this.update(playerX, playerZ, true);
  }

  public isPointInMappedForest(x: number, z: number): boolean {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const arr = this.forestPolysByChunk.get(`${cx},${cz}`);
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      if (x < f.minX || x > f.maxX || z < f.minZ || z > f.maxZ) continue;
      if (pointInPoly(x, z, f.points)) return true;
    }
    return false;
  }

  public getStats(): TerrainStats {
    return {
      activeTerrainChunks: this.activeChunks.size,
      activeTreesRendered: this.activeTreeCount,
      mappedOsmForestPolygons: this.totalMappedForests,
      mappedOsmWaterways: this.totalMappedWaterways,
    };
  }

  public update(playerX: number, playerZ: number, force = false) {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);
    if (!force && pcx === this.lastCx && pcz === this.lastCz) return;
    this.lastCx = pcx;
    this.lastCz = pcz;

    const ringRadius = this.qualityPreset === 'low' ? 2 : this.qualityPreset === 'high' ? 4 : 3;

    const desired = new Map<string, { cx: number; cz: number; detail: 'high' | 'low' }>();
    for (let dx = -ringRadius; dx <= ringRadius; dx++) {
      for (let dz = -ringRadius; dz <= ringRadius; dz++) {
        const cheb = Math.max(Math.abs(dx), Math.abs(dz));
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = `${cx},${cz}`;
        desired.set(key, { cx, cz, detail: cheb <= 1 ? 'high' : 'low' });
      }
    }

    for (const [key, chunk] of this.activeChunks.entries()) {
      const want = desired.get(key);
      if (!want || want.detail !== chunk.detail) {
        this.disposeChunk(chunk);
        this.activeChunks.delete(key);
      }
    }

    for (const [key, spec] of desired.entries()) {
      if (this.activeChunks.has(key)) continue;
      const chunk = this.buildTerrainChunk(spec.cx, spec.cz, spec.detail);
      this.root.add(chunk.group);
      this.activeChunks.set(key, chunk);
    }

    let trees = 0;
    for (const c of this.activeChunks.values()) trees += c.treeCount;
    this.activeTreeCount = trees;
  }

  private buildTerrainChunk(cx: number, cz: number, detail: 'high' | 'low'): TerrainChunk {
    const group = new THREE.Group();
    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const segs =
      detail === 'high'
        ? this.qualityPreset === 'high'
          ? 18
          : this.qualityPreset === 'low'
            ? 10
            : 14
        : 6;
    const step = CHUNK_SIZE / segs;

    const vertCount = (segs + 1) * (segs + 1);
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    const cValley = new THREE.Color(0x6b8851);
    const cFoothill = new THREE.Color(0x587143);
    const cAlpine = new THREE.Color(0x3a553c);
    const cRock = new THREE.Color(0x7d7569);
    const cRiverbank = new THREE.Color(0x9b9078);
    const tmpCol = new THREE.Color();

    let vi = 0;
    for (let iz = 0; iz <= segs; iz++) {
      const wz = z0 + iz * step;
      for (let ix = 0; ix <= segs; ix++) {
        const wx = x0 + ix * step;
        const wy = getTerrainHeight(wx, wz) - 0.04;
        const asl = getElevationASL(wx, wz);
        const slope = getTerrainSlopeDeg(wx, wz, 8.0);

        positions[vi * 3] = wx;
        positions[vi * 3 + 1] = wy;
        positions[vi * 3 + 2] = wz;

        uvs[vi * 2] = (wx / 16) % 1000;
        uvs[vi * 2 + 1] = (wz / 16) % 1000;

        if (asl < 410) {
          tmpCol.copy(cValley).lerp(cRiverbank, 0.36);
        } else if (asl < 950) {
          tmpCol.copy(cValley).lerp(cFoothill, Math.max(0, (asl - 650) / 300));
        } else {
          tmpCol.copy(cFoothill).lerp(cAlpine, Math.min(1, (asl - 950) / 900));
        }

        if (slope > 20) {
          const rockFactor = Math.min(1, (slope - 20) / 24);
          tmpCol.lerp(cRock, rockFactor * 0.88);
        }

        colors[vi * 3] = tmpCol.r;
        colors[vi * 3 + 1] = tmpCol.g;
        colors[vi * 3 + 2] = tmpCol.b;
        vi++;
      }
    }

    for (let iz = 0; iz < segs; iz++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iz * (segs + 1) + ix;
        const b = a + 1;
        const c = a + (segs + 1);
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    let treeCount = 0;

    if (detail === 'high') {
      const broadleafSpecs: Array<{ x: number; y: number; z: number; s: number; hue: number }> = [];
      const pineSpecs: Array<{ x: number; y: number; z: number; s: number; hue: number }> = [];
      const boulderSpecs: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
      const grassSpecs: Array<{ x: number; y: number; z: number; s: number; rot: number; hue: number }> = [];

      const gridCells = this.qualityPreset === 'high' ? 11 : this.qualityPreset === 'low' ? 7 : 9;
      const cellSize = CHUNK_SIZE / gridCells;

      for (let gx = 0; gx < gridCells; gx++) {
        for (let gz = 0; gz < gridCells; gz++) {
          const h1 = hash2D(cx * 31 + gx, cz * 31 + gz);
          const h2 = hash2D(cx * 73 + gx + 19, cz * 73 + gz + 11);
          const wx = x0 + (gx + 0.18 + h1 * 0.64) * cellSize;
          const wz = z0 + (gz + 0.18 + h2 * 0.64) * cellSize;

          if (Math.hypot(wx, wz) < 34) continue;

          let nearLandmark = false;
          for (let l = 0; l < UTTARAKHAND_LANDMARKS.length; l++) {
            const lm = UTTARAKHAND_LANDMARKS[l];
            if (Math.hypot(wx - lm.worldX, wz - lm.worldZ) < lm.footprintRadius + 8) {
              nearLandmark = true;
              break;
            }
          }
          if (nearLandmark) continue;

          const asl = getElevationASL(wx, wz);
          const slope = getTerrainSlopeDeg(wx, wz, 5.0);
          if (slope > 44) continue;

          const inForest = this.isPointInMappedForest(wx, wz);
          const threshold = inForest ? 0.85 : asl > 980 ? 0.64 : 0.28;
          const h3 = hash2D(cx * 101 + gx, cz * 101 + gz);

          if (this.osmWorld.isPointObstructedByRoadOrBuilding(wx, wz, 5.5)) {
            continue;
          }

          const wy = getTerrainHeight(wx, wz);
          const hueShift = hash2D(gx * 53 + cx, gz * 41 + cz);

          // Valley meadow grass tufts & foothill wild shrubs (Medium & High presets)
          if (this.qualityPreset !== 'low' && slope < 34) {
            const tuftCount = this.qualityPreset === 'high' ? 3 : 2;
            for (let g = 0; g < tuftCount; g++) {
              const ox = (hash2D(gx * 19 + g, gz * 37 + cx) - 0.5) * 6.5;
              const oz = (hash2D(gx * 43 + cz, gz * 23 + g) - 0.5) * 6.5;
              const tx = wx + ox;
              const tz = wz + oz;
              grassSpecs.push({
                x: tx,
                y: getTerrainHeight(tx, tz) - 0.03,
                z: tz,
                s: 0.75 + hash2D(gx + g * 7, gz + g * 13) * 0.95,
                rot: hueShift * Math.PI * 2 + g,
                hue: hueShift,
              });
            }
          }

          if (h3 > threshold) continue;

          const scale = 0.85 + hash2D(gx * 17 + cx, gz * 29 + cz) * 0.45;
          if (asl >= 1020 || (inForest && asl > 820 && hueShift > 0.45)) {
            pineSpecs.push({ x: wx, y: wy, z: wz, s: scale * 1.15, hue: hueShift });
          } else {
            broadleafSpecs.push({ x: wx, y: wy, z: wz, s: scale, hue: hueShift });
          }

          if ((asl < 460 || slope > 22) && h1 > 0.62) {
            boulderSpecs.push({
              x: wx + 2.8,
              y: getTerrainHeight(wx + 2.8, wz - 1.6) + 0.15,
              z: wz - 1.6,
              s: 0.65 + h2 * 1.35,
              rot: h3 * Math.PI * 2,
            });
          }
        }
      }

      treeCount = broadleafSpecs.length + pineSpecs.length;
      const castTreeShadows = this.qualityPreset !== 'low';

      if (broadleafSpecs.length > 0) {
        const blTrunk = new THREE.InstancedMesh(this.trunkGeo, this.trunkMat, broadleafSpecs.length);
        const blCrown = new THREE.InstancedMesh(this.broadleafGeo, this.broadleafMat, broadleafSpecs.length);
        blTrunk.castShadow = castTreeShadows;
        blCrown.castShadow = castTreeShadows;
        blCrown.receiveShadow = true;

        for (let i = 0; i < broadleafSpecs.length; i++) {
          const t = broadleafSpecs[i];
          _dummy.position.set(t.x, t.y - 0.18, t.z);
          _dummy.rotation.set(0, t.hue * Math.PI * 2, 0);
          _dummy.scale.set(t.s, t.s, t.s);
          _dummy.updateMatrix();
          blTrunk.setMatrixAt(i, _dummy.matrix);
          blCrown.setMatrixAt(i, _dummy.matrix);
          _tint.setHSL(0.28 + (t.hue - 0.5) * 0.06, 0.4, 0.25 + t.hue * 0.1);
          blCrown.setColorAt(i, _tint);
        }
        blTrunk.instanceMatrix.needsUpdate = true;
        blCrown.instanceMatrix.needsUpdate = true;
        if (blCrown.instanceColor) blCrown.instanceColor.needsUpdate = true;
        blTrunk.computeBoundingSphere();
        blCrown.computeBoundingSphere();
        group.add(blTrunk);
        group.add(blCrown);
      }

      if (pineSpecs.length > 0) {
        const pTrunk = new THREE.InstancedMesh(this.pineTrunkGeo, this.trunkMat, pineSpecs.length);
        const pCrown = new THREE.InstancedMesh(this.pineFoliageGeo, this.pineMat, pineSpecs.length);
        pTrunk.castShadow = castTreeShadows;
        pCrown.castShadow = castTreeShadows;
        pCrown.receiveShadow = true;

        for (let i = 0; i < pineSpecs.length; i++) {
          const t = pineSpecs[i];
          _dummy.position.set(t.x, t.y - 0.22, t.z);
          _dummy.rotation.set(0, t.hue * Math.PI * 2, 0);
          _dummy.scale.set(t.s, t.s, t.s);
          _dummy.updateMatrix();
          pTrunk.setMatrixAt(i, _dummy.matrix);
          pCrown.setMatrixAt(i, _dummy.matrix);
          _tint.setHSL(0.36 + (t.hue - 0.5) * 0.05, 0.34, 0.18 + t.hue * 0.07);
          pCrown.setColorAt(i, _tint);
        }
        pTrunk.instanceMatrix.needsUpdate = true;
        pCrown.instanceMatrix.needsUpdate = true;
        if (pCrown.instanceColor) pCrown.instanceColor.needsUpdate = true;
        pTrunk.computeBoundingSphere();
        pCrown.computeBoundingSphere();
        group.add(pTrunk);
        group.add(pCrown);
      }

      if (grassSpecs.length > 0) {
        const gInst = new THREE.InstancedMesh(this.grassTuftGeo, this.grassTuftMat, grassSpecs.length);
        for (let i = 0; i < grassSpecs.length; i++) {
          const g = grassSpecs[i];
          _dummy.position.set(g.x, g.y, g.z);
          _dummy.rotation.set(0, g.rot, 0);
          _dummy.scale.set(g.s, g.s * 0.9, g.s);
          _dummy.updateMatrix();
          gInst.setMatrixAt(i, _dummy.matrix);
          _tint.setHSL(0.26 + (g.hue - 0.5) * 0.07, 0.38, 0.28 + g.hue * 0.12);
          gInst.setColorAt(i, _tint);
        }
        gInst.instanceMatrix.needsUpdate = true;
        if (gInst.instanceColor) gInst.instanceColor.needsUpdate = true;
        gInst.computeBoundingSphere();
        group.add(gInst);
      }

      if (boulderSpecs.length > 0) {
        const bInst = new THREE.InstancedMesh(this.boulderGeo, this.boulderMat, boulderSpecs.length);
        bInst.castShadow = castTreeShadows;
        bInst.receiveShadow = true;
        for (let i = 0; i < boulderSpecs.length; i++) {
          const b = boulderSpecs[i];
          _dummy.position.set(b.x, b.y, b.z);
          _dummy.rotation.set(b.rot * 0.4, b.rot, 0);
          _dummy.scale.set(b.s * 1.25, b.s * 0.72, b.s);
          _dummy.updateMatrix();
          bInst.setMatrixAt(i, _dummy.matrix);
        }
        bInst.instanceMatrix.needsUpdate = true;
        bInst.computeBoundingSphere();
        group.add(bInst);
      }
    }

    return { key: `${cx},${cz}`, cx, cz, detail, group, treeCount };
  }

  private disposeChunk(chunk: TerrainChunk) {
    this.root.remove(chunk.group);
    chunk.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !(obj as THREE.InstancedMesh).isInstancedMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
  }

  public dispose() {
    for (const c of this.activeChunks.values()) {
      this.disposeChunk(c);
    }
    this.activeChunks.clear();
    this.scene.remove(this.root);
    this.terrainMat.dispose();
    this.trunkMat.dispose();
    this.broadleafMat.dispose();
    this.pineMat.dispose();
    this.grassTuftMat.dispose();
    this.boulderMat.dispose();
    this.trunkGeo.dispose();
    this.pineTrunkGeo.dispose();
    this.broadleafGeo.dispose();
    this.pineFoliageGeo.dispose();
    this.grassTuftGeo.dispose();
    this.boulderGeo.dispose();
  }
}
