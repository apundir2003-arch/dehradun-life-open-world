import * as THREE from 'three';
import { getTerrainHeight, getTerrainSlopeDeg, latLonToWorld } from '../osm/geoProjection';
import { OsmWorldManager } from './osmWorldManager';
import { ColliderBox } from './player';
import { ProceduralTextures } from './textures';
import { buildSignboardMesh, disposeOwnedSignboardResources } from './signboards';

export interface VillageZonePoint {
  id: string;
  label: string;
  regionId: 'bhaniyawala' | 'doiwala';
  kind: 'farm' | 'cattle-yard' | 'tea-stall' | 'courtyard' | 'lane';
  x: number;
  z: number;
  radius: number;
  isSimulated: true;
}

export interface VillageStats {
  activeSettlementClusters: number;
  simulatedFarms: number;
  simulatedTeaStalls: number;
  simulatedCattleYards: number;
}

interface VillageClusterSpec {
  id: string;
  name: string;
  regionId: 'bhaniyawala' | 'doiwala';
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  hasFarm: boolean;
  hasCattleYard: boolean;
  stallName: string; // Strictly neutral fictional name (never invented real business)
}

interface ActiveVillageCluster {
  spec: VillageClusterSpec;
  group: THREE.Group;
  colliders: ColliderBox[];
}

function makeCluster(
  raw: Omit<VillageClusterSpec, 'worldX' | 'worldZ'>
): VillageClusterSpec {
  const pt = latLonToWorld(raw.lat, raw.lon);
  return { ...raw, worldX: pt.x, worldZ: pt.z };
}

/**
 * Step 8: Authentic Village & Semi-Urban Environments around Bhaniyawala & Doiwala.
 * - Strictly preserves all real mapped OSM buildings (never overwrites mapped footprints!).
 * - Adds simulated rural homestead courtyards (aangan), brick compound walls, village lanes connecting
 *   to NH-7 & Jolly Grant Road, flat valley agricultural fields (sugarcane/wheat), irrigation channels (gools),
 *   cattle sheds/yards, and neutral fictional roadside tea stalls & small markets.
 */
const VILLAGE_CLUSTERS: VillageClusterSpec[] = [
  makeCluster({
    id: 'bhaniyawala-east-hamlet',
    name: 'Bhaniyawala Eastern Hamlet (Simulated Rural Belt)',
    regionId: 'bhaniyawala',
    lat: 30.1884,
    lon: 78.1558,
    hasFarm: true,
    hasCattleYard: true,
    stallName: 'Gramin Chai & Snacks (Fictional)',
  }),
  makeCluster({
    id: 'bhaniyawala-south-fields',
    name: 'Bhaniyawala South Agricultural Lanes (Simulated)',
    regionId: 'bhaniyawala',
    lat: 30.1832,
    lon: 78.1504,
    hasFarm: true,
    hasCattleYard: true,
    stallName: 'Valley Roadside Tea Stall (Fictional)',
  }),
  makeCluster({
    id: 'bhaniyawala-airport-edge',
    name: 'Bhaniyawala–Jolly Grant Semi-Urban Row (Simulated)',
    regionId: 'bhaniyawala',
    lat: 30.1916,
    lon: 78.1652,
    hasFarm: true,
    hasCattleYard: false,
    stallName: 'Highway Dhaba & Tea Point (Fictional)',
  }),
  makeCluster({
    id: 'doiwala-sugar-belt-farms',
    name: 'Doiwala Sugarcane & Valley Farms (Simulated)',
    regionId: 'doiwala',
    lat: 30.1726,
    lon: 78.1244,
    hasFarm: true,
    hasCattleYard: true,
    stallName: 'Doon Kisan Tea & Store (Fictional)',
  }),
  makeCluster({
    id: 'doiwala-north-courtyards',
    name: 'Doiwala North Village Courtyards (Simulated)',
    regionId: 'doiwala',
    lat: 30.1794,
    lon: 78.1172,
    hasFarm: true,
    hasCattleYard: true,
    stallName: 'Bazaar Corner Chai (Fictional)',
  }),
];

export class VillageManager {
  private readonly scene: THREE.Scene;
  private readonly osmWorld: OsmWorldManager;
  private readonly root = new THREE.Group();

  private readonly brickMat: THREE.MeshStandardMaterial;
  private readonly plasterMat: THREE.MeshStandardMaterial;
  private readonly tinRoofMat: THREE.MeshStandardMaterial;
  private readonly thatchMat: THREE.MeshStandardMaterial;
  private readonly soilMat: THREE.MeshStandardMaterial;
  private readonly cropGreenMat: THREE.MeshStandardMaterial;
  private readonly cropGoldMat: THREE.MeshStandardMaterial;
  private readonly channelWaterMat: THREE.MeshStandardMaterial;
  private readonly laneMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly awningMat: THREE.MeshStandardMaterial;

  private readonly active = new Map<string, ActiveVillageCluster>();
  private readonly zonePoints: VillageZonePoint[] = [];
  private readonly streamRadius = 560;
  private lastX = Number.NaN;
  private lastZ = Number.NaN;

  constructor(scene: THREE.Scene, textures: ProceduralTextures, osmWorld: OsmWorldManager) {
    this.scene = scene;
    this.osmWorld = osmWorld;
    this.scene.add(this.root);

    this.brickMat = new THREE.MeshStandardMaterial({ map: textures.brick, roughness: 0.86 });
    this.plasterMat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      color: 0xf1e6cf,
      roughness: 0.8,
    });
    this.tinRoofMat = new THREE.MeshStandardMaterial({
      color: 0x56687a,
      roughness: 0.52,
      metalness: 0.42,
    });
    this.thatchMat = new THREE.MeshStandardMaterial({ color: 0xb69553, roughness: 0.94 });
    this.soilMat = new THREE.MeshStandardMaterial({ color: 0x6b533b, roughness: 0.96 });
    this.cropGreenMat = new THREE.MeshStandardMaterial({ color: 0x457d34, roughness: 0.9 });
    this.cropGoldMat = new THREE.MeshStandardMaterial({ color: 0xc2a148, roughness: 0.9 });
    this.channelWaterMat = new THREE.MeshStandardMaterial({
      color: 0x3b8ea5,
      roughness: 0.25,
      metalness: 0.12,
    });
    this.laneMat = new THREE.MeshStandardMaterial({ color: 0x9b8970, roughness: 0.94 });
    this.woodMat = new THREE.MeshStandardMaterial({ color: 0x6c4c2f, roughness: 0.88 });
    this.awningMat = new THREE.MeshStandardMaterial({ color: 0x1d6896, roughness: 0.72 });

    // Pre-register domestic animal & pedestrian anchor zones for Steps 9 & 10
    for (const c of VILLAGE_CLUSTERS) {
      if (c.hasFarm) {
        this.zonePoints.push({
          id: `${c.id}-farm`,
          label: c.name,
          regionId: c.regionId,
          kind: 'farm',
          x: c.worldX + 26,
          z: c.worldZ - 14,
          radius: 26,
          isSimulated: true,
        });
      }
      if (c.hasCattleYard) {
        this.zonePoints.push({
          id: `${c.id}-cattle`,
          label: `${c.name} Cattle Yard`,
          regionId: c.regionId,
          kind: 'cattle-yard',
          x: c.worldX - 24,
          z: c.worldZ + 12,
          radius: 14,
          isSimulated: true,
        });
      }
      this.zonePoints.push({
        id: `${c.id}-stall`,
        label: c.stallName,
        regionId: c.regionId,
        kind: 'tea-stall',
        x: c.worldX + 2,
        z: c.worldZ + 22,
        radius: 10,
        isSimulated: true,
      });
    }
  }

  public getVillageZonePoints(): VillageZonePoint[] {
    return this.zonePoints;
  }

  public getStats(): VillageStats {
    let farms = 0;
    let stalls = 0;
    let cattle = 0;
    for (const a of this.active.values()) {
      if (a.spec.hasFarm) farms++;
      if (a.spec.hasCattleYard) cattle++;
      stalls++;
    }
    return {
      activeSettlementClusters: this.active.size,
      simulatedFarms: farms,
      simulatedTeaStalls: stalls,
      simulatedCattleYards: cattle,
    };
  }

  public appendActiveColliders(px: number, pz: number, outBoxes: ColliderBox[]) {
    for (const inst of this.active.values()) {
      if (Math.abs(px - inst.spec.worldX) > 95 || Math.abs(pz - inst.spec.worldZ) > 95) continue;
      for (const b of inst.colliders) outBoxes.push(b);
    }
  }

  public update(playerX: number, playerZ: number, force = false) {
    if (!force && Math.hypot(playerX - this.lastX, playerZ - this.lastZ) < 48) return;
    this.lastX = playerX;
    this.lastZ = playerZ;

    for (const spec of VILLAGE_CLUSTERS) {
      const dist = Math.hypot(playerX - spec.worldX, playerZ - spec.worldZ);
      const isLoaded = this.active.has(spec.id);
      if (dist <= this.streamRadius && !isLoaded) {
        const built = this.buildCluster(spec);
        this.root.add(built.group);
        this.active.set(spec.id, built);
      } else if (dist > this.streamRadius + 160 && isLoaded) {
        const inst = this.active.get(spec.id)!;
        this.disposeCluster(inst);
        this.active.delete(spec.id);
      }
    }
  }

  private buildCluster(spec: VillageClusterSpec): ActiveVillageCluster {
    const group = new THREE.Group();
    const colliders: ColliderBox[] = [];

    const placeGroundedBox = (
      wx: number,
      wz: number,
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      addCollider = false,
      label?: string,
      yExtra = 0
    ) => {
      const gy = getTerrainHeight(wx, wz);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(wx, gy + h * 0.5 + yExtra, wz);
      mesh.castShadow = h > 0.5;
      mesh.receiveShadow = true;
      group.add(mesh);
      if (addCollider) {
        colliders.push({
          minX: wx - w * 0.5,
          maxX: wx + w * 0.5,
          minZ: wz - d * 0.5,
          maxZ: wz + d * 0.5,
          label,
        });
      }
    };

    const canPlace = (wx: number, wz: number, margin: number) =>
      getTerrainSlopeDeg(wx, wz, 5) < 14 &&
      !this.osmWorld.isPointObstructedByRoadOrBuilding(wx, wz, margin);

    // 1. Rural connecting brick/gravel village lane linking cluster cleanly to nearby road network
    for (let i = -3; i <= 3; i++) {
      const lx = spec.worldX + i * 9;
      const lz = spec.worldZ + 12;
      placeGroundedBox(lx, lz, 9.2, 0.08, 4.2, this.laneMat, false, undefined, 0.02);
    }

    // 2. Varied Village Homestead Courtyard (Aangan) + Compound Walls (only if clear of real OSM footprints)
    const homeOffsets: Array<{ dx: number; dz: number; w: number; h: number; d: number; tin: boolean }> = [
      { dx: -10, dz: -10, w: 9.5, h: 4.4, d: 7.5, tin: false },
      { dx: 8, dz: -14, w: 8.0, h: 6.8, d: 7.0, tin: true },
    ];
    for (const ho of homeOffsets) {
      const hx = spec.worldX + ho.dx;
      const hz = spec.worldZ + ho.dz;
      if (!canPlace(hx, hz, 7.5)) continue;

      // Grounded village house with foundation skirt
      placeGroundedBox(
        hx,
        hz,
        ho.w,
        ho.h + 1.2,
        ho.d,
        ho.tin ? this.plasterMat : this.brickMat,
        true,
        'Village House (Simulated)',
        -1.2
      );
      // Verandah / courtyard paving in front
      placeGroundedBox(hx, hz + ho.d * 0.5 + 2.8, ho.w + 2.4, 0.14, 5.2, this.laneMat, false);
      // Courtyard boundary wall with open gate gap
      placeGroundedBox(hx - ho.w * 0.5 - 1.0, hz + 1.5, 0.35, 1.4, ho.d + 5.6, this.brickMat, true, 'Courtyard Wall');
      placeGroundedBox(hx + ho.w * 0.5 + 1.0, hz + 1.5, 0.35, 1.4, ho.d + 5.6, this.brickMat, true, 'Courtyard Wall');

      // Sloped tin roof or flat Doon parapet
      if (ho.tin) {
        const gy = getTerrainHeight(hx, hz);
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(ho.w + 0.8, 0.22, ho.d + 1.2),
          this.tinRoofMat
        );
        roof.position.set(hx, gy + ho.h + 0.55, hz);
        roof.rotation.x = 0.14;
        roof.castShadow = true;
        group.add(roof);
      }
    }

    // 3. Simulated Agricultural Plots (Sugarcane & Wheat/Paddy beds) + Irrigation Channel (Gool)
    if (spec.hasFarm) {
      const fx = spec.worldX + 26;
      const fz = spec.worldZ - 14;
      if (canPlace(fx, fz, 12)) {
        // Furrowed valley soil plot
        placeGroundedBox(fx, fz, 34, 0.16, 26, this.soilMat, false, undefined, 0.02);

        // Raised crop rows (sugarcane green + wheat gold strips)
        const cropMat = spec.regionId === 'doiwala' ? this.cropGreenMat : this.cropGoldMat;
        for (let r = -10; r <= 10; r += 3.2) {
          placeGroundedBox(fx, fz + r, 30, 1.05, 1.25, cropMat, false, undefined, 0.12);
        }

        // Shallow concrete/stone irrigation channel ("gool") skirting the farm edge
        placeGroundedBox(fx - 18.2, fz, 1.2, 0.24, 28, this.brickMat, false);
        placeGroundedBox(fx - 18.2, fz, 0.75, 0.28, 28, this.channelWaterMat, false, undefined, 0.02);
      }
    }

    // 4. Simulated Cattle Shed & Hay Enclosure (prepared for Step 10 cows/buffaloes/goats)
    if (spec.hasCattleYard) {
      const cx = spec.worldX - 24;
      const cz = spec.worldZ + 12;
      if (canPlace(cx, cz, 8)) {
        // Mud-packed cattle yard floor
        placeGroundedBox(cx, cz, 16, 0.1, 13, this.soilMat, false, undefined, 0.02);
        // Open-sided thatched/tin cattle shelter
        const gy = getTerrainHeight(cx, cz - 3.5);
        for (const px of [-5, 0, 5]) {
          for (const pz of [-5.5, -1.5]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.0, 6), this.woodMat);
            post.position.set(cx + px, gy + 1.5, cz + pz);
            post.castShadow = true;
            group.add(post);
          }
        }
        const shedRoof = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.26, 5.2), this.thatchMat);
        shedRoof.position.set(cx, gy + 3.1, cz - 3.5);
        shedRoof.rotation.x = 0.12;
        shedRoof.castShadow = true;
        group.add(shedRoof);

        // Water trough + fodder manger
        placeGroundedBox(cx + 3.5, cz + 2.5, 2.8, 0.7, 0.9, this.brickMat, true, 'Cattle Water Trough');
        placeGroundedBox(cx + 3.5, cz + 2.5, 2.4, 0.74, 0.6, this.channelWaterMat, false);
      }
    }

    // 5. Neutral Fictional Roadside Tea Stall & Vegetable Cart
    const sx = spec.worldX + 2;
    const sz = spec.worldZ + 22;
    if (canPlace(sx, sz, 5)) {
      placeGroundedBox(sx, sz, 4.6, 2.8, 3.2, this.plasterMat, true, spec.stallName);
      // Sloped blue tarpaulin/tin awning
      const gy = getTerrainHeight(sx, sz);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.14, 2.2), this.awningMat);
      awning.position.set(sx, gy + 2.6, sz + 2.1);
      awning.rotation.x = 0.22;
      group.add(awning);
      // Wooden seating bench beside tea stall
      placeGroundedBox(sx + 3.8, sz + 1.6, 2.0, 0.55, 0.55, this.woodMat, false);

      const sign = buildSignboardMesh({
        title: spec.stallName.replace(' (Fictional)', ''),
        subtitle: 'SIMULATED VILLAGE STALL',
        style: 'shop',
        width: 3.1,
        height: 0.72,
        withPosts: false,
      });
      sign.position.set(sx, gy + 3.15, sz + 1.72);
      group.add(sign);
    }

    return { spec, group, colliders };
  }

  private disposeCluster(inst: ActiveVillageCluster) {
    this.root.remove(inst.group);
    disposeOwnedSignboardResources(inst.group);
    inst.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
  }

  public dispose() {
    for (const inst of this.active.values()) {
      this.disposeCluster(inst);
    }
    this.active.clear();
    this.scene.remove(this.root);
    this.brickMat.dispose();
    this.plasterMat.dispose();
    this.tinRoofMat.dispose();
    this.thatchMat.dispose();
    this.soilMat.dispose();
    this.cropGreenMat.dispose();
    this.cropGoldMat.dispose();
    this.channelWaterMat.dispose();
    this.laneMat.dispose();
    this.woodMat.dispose();
    this.awningMat.dispose();
  }
}
