import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { ProceduralTextures } from './textures';
import { GraphicsQualityPreset } from './saveSystem';

export type LitterKind = 'bottle' | 'wrapper' | 'paper' | 'cardboard' | 'can' | 'bag';
export type BinKind = 'wet-dry-pair' | 'public-bin' | 'shop-bin' | 'municipal-container' | 'household-point';
export type LitterDensityPreset = 'low' | 'medium' | 'high';

interface LitterItem {
  id: string;
  zoneId: string;
  kind: LitterKind;
  x: number;
  z: number;
  collected: boolean;
  mesh: THREE.Mesh;
}

interface DustbinProp {
  id: string;
  zoneId: string;
  kind: BinKind;
  label: string;
  x: number;
  z: number;
  group: THREE.Group;
}

export interface CleanlinessMission {
  id: string;
  title: string;
  regionName: string;
  targetCount: number;
  collectedCount: number;
  disposedCount: number;
  rewardInr: number;
  completed: boolean;
}

export interface SanitationStats {
  carryingLitterCount: number;
  totalDisposed: number;
  rainEnabled: boolean;
  litterDensity: LitterDensityPreset;
  activeMission: CleanlinessMission | null;
  nearbyLitter: { id: string; kind: LitterKind; distance: number } | null;
  nearbyBin: { id: string; label: string; distance: number } | null;
}

interface SanitationZoneSpec {
  id: string;
  title: string;
  regionName: string;
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  binKind: BinKind;
  litterCount: number;
  rewardInr: number;
  lowLyingPuddle?: boolean;
}

const SANITATION_ZONES: SanitationZoneSpec[] = [
  {
    id: 'clean-ghanta-paltan',
    title: 'Clean Ghanta Ghar & Paltan Bazaar',
    regionName: 'Dehradun',
    lat: 30.324,
    lon: 78.0419,
    ...(() => {
      const p = latLonToWorld(30.324, 78.0419);
      return { worldX: p.x, worldZ: p.z };
    })(),
    binKind: 'wet-dry-pair',
    litterCount: 6,
    rewardInr: 350,
    lowLyingPuddle: true,
  },
  {
    id: 'clean-rishikesh-ghat',
    title: 'Keep Triveni Ghat & Ganga Clean',
    regionName: 'Rishikesh',
    lat: 30.1055,
    lon: 78.2977,
    ...(() => {
      const p = latLonToWorld(30.1055, 78.2977);
      return { worldX: p.x, worldZ: p.z };
    })(),
    binKind: 'wet-dry-pair',
    litterCount: 5,
    rewardInr: 400,
    lowLyingPuddle: false,
  },
  {
    id: 'clean-bhaniyawala-lane',
    title: 'Bhaniyawala Village Collection Drive',
    regionName: 'Bhaniyawala',
    lat: 30.1865,
    lon: 78.1515,
    ...(() => {
      const p = latLonToWorld(30.1865, 78.1515);
      return { worldX: p.x, worldZ: p.z };
    })(),
    binKind: 'household-point',
    litterCount: 5,
    rewardInr: 300,
    lowLyingPuddle: true,
  },
  {
    id: 'clean-mussoorie-mall',
    title: 'Eco-Care Mussoorie Mall Road',
    regionName: 'Mussoorie',
    lat: 30.4548,
    lon: 78.0819,
    ...(() => {
      const p = latLonToWorld(30.4548, 78.0819);
      return { worldX: p.x, worldZ: p.z };
    })(),
    binKind: 'wet-dry-pair',
    litterCount: 5,
    rewardInr: 450,
    lowLyingPuddle: false,
  },
  {
    id: 'clean-isbt-drain',
    title: 'ISBT Transit Plaza & Drain Cleanup',
    regionName: 'Dehradun',
    lat: 30.2878,
    lon: 77.998,
    ...(() => {
      const p = latLonToWorld(30.2878, 77.998);
      return { worldX: p.x, worldZ: p.z };
    })(),
    binKind: 'municipal-container',
    litterCount: 6,
    rewardInr: 380,
    lowLyingPuddle: true,
  },
];

const LITTER_KINDS: LitterKind[] = ['bottle', 'wrapper', 'paper', 'cardboard', 'can', 'bag'];

/**
 * Step 11: Garbage, Sanitation, Drains & Selective Rain Waterlogging Manager.
 * - All litter placements & municipal pickup points are explicitly marked as simulated gameplay props
 *   (never claiming to represent real-world dumping sites).
 * - Includes animated sanitation sweepers, patrolling Swachh municipal garbage vans, roadside stormwater
 *   drains, selective low-lying rainwater puddles during Monsoon Rain mode, and rewarding cleanup missions.
 */
export class SanitationManager {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly puddleGroup = new THREE.Group();
  private readonly rainStreaks: THREE.LineSegments;
  private readonly rainDropCount = 700;
  private readonly rainBaseX: Float32Array;
  private readonly rainBaseY: Float32Array;
  private readonly rainBaseZ: Float32Array;
  private readonly puddleNormalMap: THREE.Texture | null;

  private readonly litterItems: LitterItem[] = [];
  private readonly bins: DustbinProp[] = [];
  private readonly missions = new Map<string, CleanlinessMission>();
  private readonly garbageVan: THREE.Group;
  private readonly sweeperGroup: THREE.Group;
  private sweeperArm: THREE.Object3D;

  private carryingCount = 0;
  private carryingZoneId: string | null = null;
  private totalDisposed = 0;
  private rainEnabled = false;
  private litterDensity: LitterDensityPreset = 'medium';
  private vanAngle = 0;
  private sweeperPhase = 0;

  constructor(
    scene: THREE.Scene,
    completedMissions: string[] = [],
    textures?: ProceduralTextures
  ) {
    this.scene = scene;
    this.scene.add(this.root);
    this.puddleGroup.visible = false;
    this.root.add(this.puddleGroup);
    this.puddleNormalMap = textures?.waterNormal ?? null;

    // Build wind-slanted 3D rain streaks (LineSegments) scaled dynamically by graphics preset
    const n = this.rainDropCount;
    this.rainBaseX = new Float32Array(n);
    this.rainBaseY = new Float32Array(n);
    this.rainBaseZ = new Float32Array(n);
    const rainPos = new Float32Array(n * 2 * 3);
    for (let i = 0; i < n; i++) {
      const rx = (Math.random() - 0.5) * 52;
      const ry = Math.random() * 24;
      const rz = (Math.random() - 0.5) * 52;
      this.rainBaseX[i] = rx;
      this.rainBaseY[i] = ry;
      this.rainBaseZ[i] = rz;
      const idx = i * 6;
      rainPos[idx] = rx;
      rainPos[idx + 1] = ry;
      rainPos[idx + 2] = rz;
      rainPos[idx + 3] = rx - 0.14;
      rainPos[idx + 4] = ry - 0.95;
      rainPos[idx + 5] = rz - 0.08;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    rainGeo.setDrawRange(0, 480 * 2);
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd4eaf7,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.rainStreaks = new THREE.LineSegments(rainGeo, rainMat);
    this.rainStreaks.visible = false;
    this.rainStreaks.frustumCulled = false;
    this.scene.add(this.rainStreaks);

    // Build Swachh Municipal Garbage Collection Truck patrolling near Clock Tower loop
    this.garbageVan = this.buildGarbageTruck();
    this.root.add(this.garbageVan);

    // Build Animated Street Sweeper NPC near Ghanta Ghar / Paltan Bazaar verge
    const sw = this.buildSanitationSweeper();
    this.sweeperGroup = sw.group;
    this.sweeperArm = sw.broomArm;
    this.root.add(this.sweeperGroup);

    // Populate zones with simulated dustbins, drains, selective low-lying puddles, and pickup litter
    for (const z of SANITATION_ZONES) {
      const done = completedMissions.includes(z.id);
      this.missions.set(z.id, {
        id: z.id,
        title: z.title,
        regionName: z.regionName,
        targetCount: z.litterCount,
        collectedCount: done ? z.litterCount : 0,
        disposedCount: done ? z.litterCount : 0,
        rewardInr: z.rewardInr,
        completed: done,
      });

      this.spawnZoneProps(z);
    }
  }

  public setGraphicsPreset(preset: GraphicsQualityPreset) {
    const activeDrops = preset === 'low' ? 260 : preset === 'high' ? this.rainDropCount : 480;
    this.rainStreaks.geometry.setDrawRange(0, activeDrops * 2);
  }

  private buildGarbageTruck(): THREE.Group {
    const g = new THREE.Group();
    const cabMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f4f0,
      roughness: 0.3,
      metalness: 0.2,
      clearcoat: 0.72,
    });
    const hopperMat = new THREE.MeshStandardMaterial({ color: 0x187643, roughness: 0.56, metalness: 0.14 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.48 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1a2a38, roughness: 0.1, clearcoat: 1.0 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd2da, roughness: 0.3, metalness: 0.8 });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.2,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfff1ba,
      emissiveIntensity: 0.6,
    });

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.92, 1.76, 1.82), cabMat);
    cab.position.set(0, 1.24, 1.6);
    cab.castShadow = true;
    g.add(cab);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.72, 0.08), glassMat);
    ws.position.set(0, 1.56, 2.52);
    ws.rotation.x = -0.14;
    g.add(ws);

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10), beaconMat);
    beacon.position.set(0, 2.22, 1.7);
    g.add(beacon);

    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.08), headMat);
      hl.position.set(sx, 0.84, 2.52);
      g.add(hl);
    }

    const hopper = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.92, 3.08), hopperMat);
    hopper.position.set(0, 1.38, -0.9);
    hopper.castShadow = true;
    g.add(hopper);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.34, 3.1), stripeMat);
    stripe.position.set(0, 1.38, -0.9);
    g.add(stripe);

    for (const [wx, wz] of [
      [-0.96, 1.4],
      [0.96, 1.4],
      [-0.96, -1.5],
      [0.96, -1.5],
    ]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 14), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.42, wz);
      g.add(w);
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.3, 10), rimMat);
      r.rotation.z = Math.PI / 2;
      r.position.set(wx, 0.42, wz);
      g.add(r);
    }
    return g;
  }

  private buildSanitationSweeper(): { group: THREE.Group; broomArm: THREE.Group } {
    const group = new THREE.Group();
    const vestMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.72 });
    const reflectiveMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    const pantMat = new THREE.MeshStandardMaterial({ color: 0x2a3441, roughness: 0.84 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xb87b56, roughness: 0.72 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.75 });
    const broomMat = new THREE.MeshStandardMaterial({ color: 0x9c7442, roughness: 0.92 });
    const bristleMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.95 });

    for (const ox of [-0.1, 0.1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.52, 4, 8), pantMat);
      leg.position.set(ox, 0.42, 0);
      group.add(leg);
    }

    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.165, 0.5, 10), vestMat);
    vest.scale.set(1.08, 1, 0.68);
    vest.position.y = 1.04;
    vest.castShadow = true;
    group.add(vest);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.08, 10), reflectiveMat);
    band.scale.set(1.1, 1, 0.7);
    band.position.y = 0.98;
    group.add(band);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), skinMat);
    head.position.y = 1.48;
    group.add(head);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.126, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
    cap.position.y = 1.5;
    group.add(cap);

    const broomArm = new THREE.Group();
    broomArm.position.set(0.26, 1.12, 0.08);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.5, 6), broomMat);
    stick.position.set(0, -0.45, 0.34);
    stick.rotation.x = 0.58;
    broomArm.add(stick);

    const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 7), bristleMat);
    bristles.position.set(0, -1.04, 0.72);
    bristles.rotation.x = 0.58;
    broomArm.add(bristles);
    group.add(broomArm);

    const sx = 12.5;
    const sz = 14.5;
    group.position.set(sx, getTerrainHeight(sx, sz), sz);
    return { group, broomArm };
  }

  private buildDustbin(kind: BinKind): THREE.Group {
    const g = new THREE.Group();
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x1b8a4b, roughness: 0.55 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x1d68b8, roughness: 0.55 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x62707d, roughness: 0.45, metalness: 0.5 });

    if (kind === 'wet-dry-pair') {
      const wet = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.95, 10), greenMat);
      wet.position.set(-0.42, 0.48, 0);
      wet.castShadow = true;
      g.add(wet);

      const dry = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.95, 10), blueMat);
      dry.position.set(0.42, 0.48, 0);
      dry.castShadow = true;
      g.add(dry);

      const stand = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.55), steelMat);
      stand.position.y = 0.04;
      g.add(stand);
    } else if (kind === 'municipal-container') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.25, 1.25), greenMat);
      box.position.y = 0.65;
      box.castShadow = true;
      g.add(box);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.14, 1.3), steelMat);
      lid.position.y = 1.32;
      g.add(lid);
    } else {
      const bin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.28, 0.9, 10),
        kind === 'household-point' ? greenMat : blueMat
      );
      bin.position.y = 0.45;
      bin.castShadow = true;
      g.add(bin);
    }
    return g;
  }

  private buildLitterMesh(kind: LitterKind): THREE.Mesh {
    let geo: THREE.BufferGeometry;
    let color = 0xe2e8f0;
    switch (kind) {
      case 'bottle':
        geo = new THREE.CylinderGeometry(0.06, 0.06, 0.28, 7);
        geo.rotateZ(Math.PI / 2);
        color = 0x7dd3fc;
        break;
      case 'wrapper':
        geo = new THREE.BoxGeometry(0.24, 0.04, 0.16);
        color = 0xf59e0b;
        break;
      case 'paper':
        geo = new THREE.BoxGeometry(0.28, 0.02, 0.22);
        color = 0xf8fafc;
        break;
      case 'cardboard':
        geo = new THREE.BoxGeometry(0.44, 0.24, 0.36);
        color = 0xa97c50;
        break;
      case 'can':
        geo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 7);
        color = 0xef4444;
        break;
      case 'bag':
        geo = new THREE.DodecahedronGeometry(0.18, 0);
        color = 0x94a3b8;
        break;
    }
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  }

  private spawnZoneProps(z: SanitationZoneSpec) {
    // 1. Place accessible public Wet/Dry or Municipal Dustbin safely beside walkway
    const bx = z.worldX + 11.5;
    const bz = z.worldZ + 18.5;
    const binGroup = this.buildDustbin(z.binKind);
    binGroup.position.set(bx, getTerrainHeight(bx, bz), bz);
    this.root.add(binGroup);

    const binLabels: Record<BinKind, string> = {
      'wet-dry-pair': 'Dry & Wet Waste Bins (Simulated)',
      'public-bin': 'Public Dustbin (Simulated)',
      'shop-bin': 'Shop-side Bin (Simulated)',
      'municipal-container': 'Municipal Waste Container (Simulated)',
      'household-point': 'Village Collection Point (Simulated)',
    };
    this.bins.push({
      id: `bin-${z.id}`,
      zoneId: z.id,
      kind: z.binKind,
      label: binLabels[z.binKind],
      x: bx,
      z: bz,
      group: binGroup,
    });

    // 2. Roadside Stormwater Drain Grate
    const dx = z.worldX + 13.5;
    const dz = z.worldZ + 16.0;
    const drain = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.06, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.7, metalness: 0.55 })
    );
    drain.position.set(dx, getTerrainHeight(dx, dz) + 0.06, dz);
    this.root.add(drain);

    // 3. Selective Low-Lying Reflective Rainwater Puddle (visible ONLY during Monsoon Rain mode!)
    if (z.lowLyingPuddle) {
      const puddle = new THREE.Mesh(
        new THREE.CircleGeometry(4.4, 24),
        new THREE.MeshPhysicalMaterial({
          color: 0x2b556b,
          normalMap: this.puddleNormalMap,
          normalScale: new THREE.Vector2(0.42, 0.42),
          roughness: 0.06,
          metalness: 0.24,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          reflectivity: 0.96,
          transparent: true,
          opacity: 0.72,
        })
      );
      puddle.rotation.x = -Math.PI / 2;
      puddle.scale.set(1.18, 0.86, 1);
      puddle.position.set(dx - 2.5, getTerrainHeight(dx - 2.5, dz) + 0.13, dz + 1.5);
      this.puddleGroup.add(puddle);
    }

    // 4. Selectable Simulated Litter Items around the zone (respecting configurable density)
    for (let i = 0; i < z.litterCount; i++) {
      const angle = (i / z.litterCount) * Math.PI * 2 + 0.4;
      const rad = 11 + (i % 3) * 4.5;
      const lx = z.worldX + Math.cos(angle) * rad;
      const lz = z.worldZ + Math.sin(angle) * rad + 12;
      const kind = LITTER_KINDS[i % LITTER_KINDS.length];
      const mesh = this.buildLitterMesh(kind);
      mesh.position.set(lx, getTerrainHeight(lx, lz) + 0.14, lz);
      mesh.rotation.y = i * 1.1;
      this.root.add(mesh);

      this.litterItems.push({
        id: `lit-${z.id}-${i}`,
        zoneId: z.id,
        kind,
        x: lx,
        z: lz,
        collected: false,
        mesh,
      });
    }
  }

  public setRainEnabled(enabled: boolean) {
    this.rainEnabled = enabled;
    this.puddleGroup.visible = enabled;
    this.rainStreaks.visible = enabled;
  }

  public isRainEnabled(): boolean {
    return this.rainEnabled;
  }

  public setLitterDensity(preset: LitterDensityPreset) {
    this.litterDensity = preset;
    const ratio = preset === 'low' ? 0.5 : preset === 'medium' ? 0.8 : 1.0;
    for (let i = 0; i < this.litterItems.length; i++) {
      const item = this.litterItems[i];
      const keepVisible = !item.collected && (i % 10) / 10 < ratio;
      item.mesh.visible = keepVisible;
    }
  }

  public tryInteract(px: number, pz: number): {
    action: 'pickup' | 'dispose' | 'none';
    message?: string;
    rewardInr?: number;
    completedMissionId?: string;
  } {
    // 1. If carrying litter and near any bin -> dispose cleanly!
    if (this.carryingCount > 0) {
      for (const b of this.bins) {
        if (Math.hypot(px - b.x, pz - b.z) <= 5.5) {
          const disposed = this.carryingCount;
          this.carryingCount = 0;
          this.totalDisposed += disposed;

          const mission = this.missions.get(b.zoneId) || (this.carryingZoneId ? this.missions.get(this.carryingZoneId) : undefined);
          let reward = disposed * 25;
          let completedId: string | undefined;

          if (mission && !mission.completed) {
            mission.disposedCount = Math.min(mission.targetCount, mission.disposedCount + disposed);
            if (mission.disposedCount >= mission.targetCount) {
              mission.completed = true;
              reward += mission.rewardInr;
              completedId = mission.id;
              return {
                action: 'dispose',
                message: `Mission Complete: ${mission.title}! Earned ₹${reward}`,
                rewardInr: reward,
                completedMissionId: completedId,
              };
            }
          }

          return {
            action: 'dispose',
            message: `Disposed ${disposed} item(s) in ${b.label} (+₹${reward})`,
            rewardInr: reward,
          };
        }
      }
    }

    // 2. Otherwise check nearby uncollected litter item within 4.2m
    let best: LitterItem | null = null;
    let bestD = 4.2;
    for (const item of this.litterItems) {
      if (item.collected || !item.mesh.visible) continue;
      const d = Math.hypot(px - item.x, pz - item.z);
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }

    if (best) {
      best.collected = true;
      best.mesh.visible = false;
      this.carryingCount++;
      this.carryingZoneId = best.zoneId;
      const m = this.missions.get(best.zoneId);
      if (m && !m.completed) {
        m.collectedCount = Math.min(m.targetCount, m.collectedCount + 1);
      }
      return {
        action: 'pickup',
        message: `Picked up ${best.kind} (${this.carryingCount} held). Drop in nearest Dry/Wet Dustbin [E].`,
      };
    }

    return { action: 'none' };
  }

  public getStats(px: number, pz: number): SanitationStats {
    let nearbyLitter: SanitationStats['nearbyLitter'] = null;
    let bestLD = 4.5;
    for (const item of this.litterItems) {
      if (item.collected || !item.mesh.visible) continue;
      const d = Math.hypot(px - item.x, pz - item.z);
      if (d < bestLD) {
        bestLD = d;
        nearbyLitter = { id: item.id, kind: item.kind, distance: Math.round(d) };
      }
    }

    let nearbyBin: SanitationStats['nearbyBin'] = null;
    let bestBD = 6.0;
    for (const b of this.bins) {
      const d = Math.hypot(px - b.x, pz - b.z);
      if (d < bestBD) {
        bestBD = d;
        nearbyBin = { id: b.id, label: b.label, distance: Math.round(d) };
      }
    }

    // Nearest incomplete cleanliness mission
    let activeMission: CleanlinessMission | null = null;
    let bestMD = Infinity;
    for (const z of SANITATION_ZONES) {
      const m = this.missions.get(z.id);
      if (!m || m.completed) continue;
      const d = Math.hypot(px - z.worldX, pz - z.worldZ);
      if (d < bestMD) {
        bestMD = d;
        activeMission = { ...m };
      }
    }

    return {
      carryingLitterCount: this.carryingCount,
      totalDisposed: this.totalDisposed,
      rainEnabled: this.rainEnabled,
      litterDensity: this.litterDensity,
      activeMission,
      nearbyLitter,
      nearbyBin,
    };
  }

  public update(dt: number, playerX: number, playerY: number, playerZ: number) {
    // 1. Patrol Swachh municipal garbage van smoothly around Clock Tower outer ring (r = 38m, slow safe speed)
    this.vanAngle += dt * 0.16;
    const vx = Math.cos(this.vanAngle) * 38;
    const vz = Math.sin(this.vanAngle) * 38;
    const vy = getTerrainHeight(vx, vz);
    this.garbageVan.position.set(vx, vy + 0.08, vz);
    this.garbageVan.rotation.y = -this.vanAngle;

    // 2. Animate street sweeper gently sweeping near plaza verge
    this.sweeperPhase += dt * 3.4;
    this.sweeperArm.rotation.z = Math.sin(this.sweeperPhase) * 0.35;

    // 3. Animate wind-slanted Monsoon Rain streaks around player when rain mode is active
    if (this.rainEnabled) {
      this.rainStreaks.position.set(playerX, playerY, playerZ);
      const attr = this.rainStreaks.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const activeCount = Math.min(this.rainDropCount, this.rainStreaks.geometry.drawRange.count / 2);
      const fall = 21.5 * dt;
      for (let i = 0; i < activeCount; i++) {
        let ry = this.rainBaseY[i] - fall;
        if (ry < -1.5) ry = 22 + (i % 5) * 0.4;
        this.rainBaseY[i] = ry;
        const rx = this.rainBaseX[i];
        const rz = this.rainBaseZ[i];
        const idx = i * 6;
        arr[idx] = rx;
        arr[idx + 1] = ry;
        arr[idx + 2] = rz;
        arr[idx + 3] = rx - 0.14;
        arr[idx + 4] = ry - 0.95;
        arr[idx + 5] = rz - 0.08;
      }
      attr.needsUpdate = true;
    }
  }

  public dispose() {
    this.scene.remove(this.root);
    this.scene.remove(this.rainStreaks);
    this.rainStreaks.geometry.dispose();
    (this.rainStreaks.material as THREE.Material).dispose();
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
  }
}
