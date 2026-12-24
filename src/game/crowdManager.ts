import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { OsmWorldManager } from './osmWorldManager';

export type CrowdDensityPreset = 'low' | 'medium' | 'high';

export type NpcArchetype =
  | 'resident'
  | 'elder'
  | 'shopper'
  | 'vendor'
  | 'worker'
  | 'delivery'
  | 'tourist'
  | 'family';

type NpcBehavior = 'walk' | 'stand' | 'talk' | 'browse' | 'sit' | 'cross-wait';

interface CrowdNpc {
  id: number;
  archetype: NpcArchetype;
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speed: number;
  behavior: NpcBehavior;
  stateTimer: number;
  phase: number;
  waypoints: Array<{ x: number; z: number }>;
  wpIndex: number;
  wpDir: 1 | -1;
}

export interface CrowdStats {
  activeNpcs: number;
  densityPreset: CrowdDensityPreset;
  zoneLabel: string;
}

const ARCHETYPE_PALETTES: Record<
  NpcArchetype,
  { tops: number[]; bottoms: number[]; skins: number[]; scaleY: number }
> = {
  resident: {
    tops: [0x2a5a8c, 0x9e3b2b, 0x3b7a57, 0xd48b28, 0x6b4a7a, 0xe2d9c8],
    bottoms: [0x262c36, 0x3a3228, 0x1e3044, 0x454545],
    skins: [0xc68863, 0xb2734e, 0xd49b76, 0x9c6240],
    scaleY: 1.0,
  },
  elder: {
    tops: [0xf2ece1, 0xdfd3be, 0xc7bba4, 0x6c7d8c],
    bottoms: [0xded6c8, 0x454952, 0x5c5346],
    skins: [0xc28661, 0xad704c],
    scaleY: 0.94,
  },
  shopper: {
    tops: [0xc93b5b, 0x1b7a8a, 0xd97724, 0x7b3fa0, 0x2e8b57],
    bottoms: [0x222831, 0x3d2c3e, 0x2a3d4f],
    skins: [0xc98b65, 0xb87954, 0xd8a07b],
    scaleY: 0.98,
  },
  vendor: {
    tops: [0xc46a2b, 0x4b6e3c, 0x8c5630, 0xd4a438],
    bottoms: [0x3d362e, 0x2b3038],
    skins: [0xb47550, 0x9e6341],
    scaleY: 0.99,
  },
  worker: {
    tops: [0x3e6285, 0x5a6875, 0xd97706, 0x4f6d4c],
    bottoms: [0x2b313a, 0x3c352b],
    skins: [0xae704c, 0x9a603e],
    scaleY: 1.02,
  },
  delivery: {
    tops: [0xd94e2a, 0x1d7850, 0x2563eb],
    bottoms: [0x1f242b, 0x2c333d],
    skins: [0xbf805a, 0xad6f4b],
    scaleY: 1.0,
  },
  tourist: {
    tops: [0x2a9d8f, 0xe76f51, 0x457b9d, 0xe9c46a, 0x52b788],
    bottoms: [0x3b4856, 0x6c584c, 0x2b2d42],
    skins: [0xd9a27c, 0xc78d67, 0xe6b89c, 0xb27753],
    scaleY: 1.01,
  },
  family: {
    tops: [0xb5446e, 0x2c6e91, 0xe08e36, 0x4f8a5b],
    bottoms: [0x2e3440, 0x40352c],
    skins: [0xc78964, 0xb47651],
    scaleY: 0.86, // Shorter youth/family silhouette variety
  },
};

const DENSITY_MULTIPLIER: Record<CrowdDensityPreset, number> = {
  low: 0.5,
  medium: 1.0,
  high: 1.45,
};

// Hotspot anchors for location-based crowd density
const HOTSPOTS = [
  { label: 'Paltan Bazaar & Ghanta Ghar', pt: latLonToWorld(30.3224, 78.0402), radius: 420, baseMax: 26, tourist: false },
  { label: 'Rajpur Road Commercial', pt: latLonToWorld(30.331, 78.047), radius: 480, baseMax: 20, tourist: false },
  { label: 'Mall of Dehradun Plaza', pt: latLonToWorld(30.2669, 78.0822), radius: 240, baseMax: 22, tourist: false },
  { label: 'Bhaniyawala Market', pt: latLonToWorld(30.1865, 78.1515), radius: 360, baseMax: 16, tourist: false },
  { label: 'Doiwala Town', pt: latLonToWorld(30.1755, 78.1205), radius: 360, baseMax: 14, tourist: false },
  { label: 'Rishikesh Ghats & Bridges', pt: latLonToWorld(30.119, 78.311), radius: 900, baseMax: 24, tourist: true },
  { label: 'Mussoorie Mall Road', pt: latLonToWorld(30.456, 78.078), radius: 850, baseMax: 24, tourist: true },
];

const LAKSHMAN_JHULA_PT = latLonToWorld(30.1264, 78.33);

/**
 * Step 9: Human Crowd & Pedestrian AI Manager.
 * Streams diverse Indian NPC models along real mapped OSM streets/sidewalks around the player,
 * scales density by location & time-of-day, avoids buildings/closed bridges/vehicles, and stays mobile-friendly.
 */
export class CrowdManager {
  private readonly scene: THREE.Scene;
  private readonly osmWorld: OsmWorldManager;
  private readonly root = new THREE.Group();

  private readonly legGeo = new THREE.CapsuleGeometry(0.068, 0.48, 4, 8);
  private readonly shoeGeo = new THREE.BoxGeometry(0.125, 0.08, 0.22);
  private readonly torsoGeo = new THREE.CylinderGeometry(0.18, 0.155, 0.48, 10);
  private readonly shoulderGeo = new THREE.CapsuleGeometry(0.12, 0.16, 4, 8);
  private readonly kurtaGeo = new THREE.CylinderGeometry(0.162, 0.21, 0.34, 10);
  private readonly neckGeo = new THREE.CylinderGeometry(0.048, 0.056, 0.08, 8);
  private readonly headGeo = new THREE.SphereGeometry(0.118, 10, 10);
  private readonly hairGeo = new THREE.SphereGeometry(0.124, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  private readonly turbanGeo = new THREE.TorusGeometry(0.092, 0.045, 6, 12);
  private readonly armGeo = new THREE.CapsuleGeometry(0.048, 0.34, 4, 8);
  private readonly handGeo = new THREE.SphereGeometry(0.044, 6, 6);
  private readonly packGeo = new THREE.CapsuleGeometry(0.13, 0.16, 4, 8);
  private readonly bagGeo = new THREE.BoxGeometry(0.14, 0.26, 0.22);
  private readonly shadowGeo = new THREE.CircleGeometry(0.36, 14);
  private readonly shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  private readonly shoeMat = new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.72 });

  private readonly npcs: CrowdNpc[] = [];
  private nextId = 1;
  private density: CrowdDensityPreset = 'medium';
  private spawnTimer = 0;
  private currentZoneLabel = 'Dehradun Streets';

  constructor(scene: THREE.Scene, osmWorld: OsmWorldManager) {
    this.scene = scene;
    this.osmWorld = osmWorld;
    this.scene.add(this.root);
    this.legGeo.translate(0, -0.32, 0);
    this.armGeo.translate(0, -0.22, 0);
    this.torsoGeo.scale(1.08, 1, 0.66);
    this.kurtaGeo.scale(1.06, 1, 0.72);
    this.shoulderGeo.rotateZ(Math.PI / 2);
    this.shoulderGeo.scale(1, 1, 0.72);
    this.headGeo.scale(0.92, 1.06, 0.96);
    this.hairGeo.scale(0.96, 1.04, 1.02);
    this.turbanGeo.rotateX(Math.PI / 2);
    this.shadowGeo.rotateX(-Math.PI / 2);
  }

  public setDensity(preset: CrowdDensityPreset) {
    this.density = preset;
  }

  public getDensity(): CrowdDensityPreset {
    return this.density;
  }

  public getStats(): CrowdStats {
    return {
      activeNpcs: this.npcs.length,
      densityPreset: this.density,
      zoneLabel: this.currentZoneLabel,
    };
  }

  public getActivePositions(): Array<{ x: number; z: number }> {
    return this.npcs.map((n) => ({ x: n.x, z: n.z }));
  }

  private computeTargetPopulation(px: number, pz: number, gameHour: number): { target: number; isTourist: boolean } {
    let base = 10;
    let isTourist = false;
    this.currentZoneLabel = 'Residential / Valley Roads';

    for (const h of HOTSPOTS) {
      if (Math.hypot(px - h.pt.x, pz - h.pt.z) <= h.radius) {
        base = h.baseMax;
        isTourist = h.tourist;
        this.currentZoneLabel = h.label;
        break;
      }
    }

    // Time-of-day crowd schedule: bustling 08:30–20:30, quiet midnight–05:00
    let timeFactor = 1.0;
    if (gameHour >= 22.5 || gameHour < 5.5) timeFactor = 0.25;
    else if (gameHour >= 5.5 && gameHour < 8.0) timeFactor = 0.65;
    else if (gameHour >= 16.5 && gameHour <= 20.5) timeFactor = 1.15;

    const target = Math.max(3, Math.min(34, Math.round(base * timeFactor * DENSITY_MULTIPLIER[this.density])));
    return { target, isTourist };
  }

  private buildNpcMesh(archetype: NpcArchetype, seed: number): {
    group: THREE.Group;
    leftLeg: THREE.Object3D;
    rightLeg: THREE.Object3D;
    leftArm: THREE.Object3D;
    rightArm: THREE.Object3D;
  } {
    const pal = ARCHETYPE_PALETTES[archetype];
    const topHex = pal.tops[Math.floor(seed * 97) % pal.tops.length];
    const botHex = pal.bottoms[Math.floor(seed * 53) % pal.bottoms.length];
    const skinHex = pal.skins[Math.floor(seed * 31) % pal.skins.length];

    const topMat = new THREE.MeshStandardMaterial({ color: topHex, roughness: 0.8 });
    const botMat = new THREE.MeshStandardMaterial({ color: botHex, roughness: 0.86 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({
      color: archetype === 'elder' ? 0xd4d4d8 : 0x1c1714,
      roughness: 0.86,
    });

    const group = new THREE.Group();
    group.scale.set(1, pal.scaleY, 1);

    // Subtle ground contact shadow disc
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.y = 0.02;
    group.add(shadow);

    // Articulated rounded legs + footwear
    const buildLeg = (ox: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(ox, 0.76, 0);
      const limb = new THREE.Mesh(this.legGeo, botMat);
      pivot.add(limb);
      const shoe = new THREE.Mesh(this.shoeGeo, this.shoeMat);
      shoe.position.set(0, -0.71, 0.035);
      pivot.add(shoe);
      group.add(pivot);
      return pivot;
    };

    const leftLeg = buildLeg(-0.105);
    const rightLeg = buildLeg(0.105);

    // Tapered human torso & rounded shoulders
    const torso = new THREE.Mesh(this.torsoGeo, topMat);
    torso.position.y = 1.03;
    torso.castShadow = true;
    group.add(torso);

    const shoulders = new THREE.Mesh(this.shoulderGeo, topMat);
    shoulders.position.y = 1.22;
    group.add(shoulders);

    // Traditional Indian kurta / sari tunic skirt drape on ~45% of residents/shoppers/elders
    if (
      (archetype === 'shopper' || archetype === 'elder' || archetype === 'resident' || archetype === 'family') &&
      seed > 0.52
    ) {
      const kurta = new THREE.Mesh(this.kurtaGeo, topMat);
      kurta.position.y = 0.78;
      group.add(kurta);
    }

    // Neck + sculpted rounded head + hair / turban / Uttarakhand topi variety
    const neck = new THREE.Mesh(this.neckGeo, skinMat);
    neck.position.y = 1.33;
    group.add(neck);

    const head = new THREE.Mesh(this.headGeo, skinMat);
    head.position.y = 1.47;
    head.castShadow = true;
    group.add(head);

    if ((archetype === 'elder' || archetype === 'vendor') && seed > 0.65) {
      const turbanMat = new THREE.MeshStandardMaterial({
        color: archetype === 'elder' ? 0xe7d8bc : 0xc95a2b,
        roughness: 0.82,
      });
      const turban = new THREE.Mesh(this.turbanGeo, turbanMat);
      turban.position.set(0, 1.56, -0.005);
      group.add(turban);
    } else {
      const hair = new THREE.Mesh(this.hairGeo, hairMat);
      hair.position.set(0, 1.49, -0.008);
      group.add(hair);
    }

    // Rounded arms + hands
    const buildArm = (ox: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(ox, 1.24, 0);
      const arm = new THREE.Mesh(this.armGeo, topMat);
      pivot.add(arm);
      const hand = new THREE.Mesh(this.handGeo, skinMat);
      hand.position.y = -0.45;
      pivot.add(hand);
      group.add(pivot);
      return pivot;
    };

    const leftArm = buildArm(-0.235);
    const rightArm = buildArm(0.235);

    // Archetype accessories (delivery thermal box, tourist daypack, shopper carry bag)
    if (archetype === 'delivery' || archetype === 'tourist') {
      const packMat = new THREE.MeshStandardMaterial({
        color: archetype === 'delivery' ? 0xe65100 : 0x2f6f73,
        roughness: 0.68,
      });
      const pack = new THREE.Mesh(this.packGeo, packMat);
      pack.scale.set(1.05, 1.0, 0.65);
      pack.position.set(0, 1.05, -0.17);
      group.add(pack);
    } else if (archetype === 'shopper') {
      const bagMat = new THREE.MeshStandardMaterial({ color: 0xe5b869, roughness: 0.78 });
      const bag = new THREE.Mesh(this.bagGeo, bagMat);
      bag.position.set(0.05, -0.46, 0.05);
      rightArm.add(bag);
    }

    return { group, leftLeg, rightLeg, leftArm, rightArm };
  }

  private trySpawnNpc(
    px: number,
    pz: number,
    camDirX: number,
    camDirZ: number,
    isTouristZone: boolean
  ) {
    const roads = this.osmWorld.getNearbyRoads(px, pz, 115);
    let waypoints: Array<{ x: number; z: number }> = [];
    let sx = 0;
    let sz = 0;

    // Prefer spawning along real mapped OSM sidewalks/road verges
    if (roads.length > 0) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const r = roads[Math.floor(Math.random() * roads.length)];
        if (r.points.length < 2) continue;
        const side = Math.random() < 0.5 ? 1 : -1;
        const offset = Math.max(1.8, r.width * 0.48 + 0.7);
        const path: Array<{ x: number; z: number }> = [];

        for (let i = 0; i < r.points.length; i++) {
          const p = r.points[i];
          const pNext = r.points[Math.min(r.points.length - 1, i + 1)];
          const pPrev = r.points[Math.max(0, i - 1)];
          const dx = pNext.x - pPrev.x;
          const dz = pNext.z - pPrev.z;
          const len = Math.hypot(dx, dz) || 1;
          path.push({
            x: p.x + (-dz / len) * offset * side,
            z: p.z + (dx / len) * offset * side,
          });
        }

        const startIdx = Math.floor(Math.random() * path.length);
        const cand = path[startIdx];
        const distPlayer = Math.hypot(cand.x - px, cand.z - pz);
        if (distPlayer < 22 || distPlayer > 110) continue;

        // Avoid spawning visibly right in front of the player's camera cone when close
        const toNpcX = (cand.x - px) / distPlayer;
        const toNpcZ = (cand.z - pz) / distPlayer;
        const dot = toNpcX * camDirX + toNpcZ * camDirZ;
        if (dot > 0.65 && distPlayer < 52) continue;

        // Never spawn on closed Lakshman Jhula deck
        if (Math.hypot(cand.x - LAKSHMAN_JHULA_PT.x, cand.z - (LAKSHMAN_JHULA_PT.z - 12)) < 46) {
          continue;
        }

        sx = cand.x;
        sz = cand.z;
        waypoints = path;
        break;
      }
    }

    // Fallback: safe perimeter ring around player (away from camera forward cone)
    if (waypoints.length < 2) {
      const baseAngle = Math.atan2(-camDirX, -camDirZ) + (Math.random() - 0.5) * 2.4;
      const dist = 36 + Math.random() * 52;
      sx = px + Math.sin(baseAngle) * dist;
      sz = pz + Math.cos(baseAngle) * dist;
      if (this.osmWorld.isPointObstructedByRoadOrBuilding(sx, sz, 2.0)) return;
      waypoints = [
        { x: sx, z: sz },
        { x: sx + (Math.random() - 0.5) * 44, z: sz + (Math.random() - 0.5) * 44 },
      ];
    }

    const pool: NpcArchetype[] = isTouristZone
      ? ['tourist', 'tourist', 'shopper', 'vendor', 'resident', 'family', 'elder']
      : ['resident', 'shopper', 'worker', 'vendor', 'elder', 'delivery', 'family', 'tourist'];
    const archetype = pool[Math.floor(Math.random() * pool.length)];
    const seed = Math.random();
    const rig = this.buildNpcMesh(archetype, seed);

    const gy = getTerrainHeight(sx, sz);
    rig.group.position.set(sx, gy, sz);
    this.root.add(rig.group);

    const initialBehavior: NpcBehavior =
      archetype === 'vendor'
        ? Math.random() < 0.65
          ? 'stand'
          : 'talk'
        : Math.random() < 0.72
          ? 'walk'
          : Math.random() < 0.5
            ? 'browse'
            : 'talk';

    this.npcs.push({
      id: this.nextId++,
      archetype,
      group: rig.group,
      leftLeg: rig.leftLeg,
      rightLeg: rig.rightLeg,
      leftArm: rig.leftArm,
      rightArm: rig.rightArm,
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      heading: Math.random() * Math.PI * 2,
      speed: archetype === 'elder' ? 0.95 : archetype === 'delivery' ? 1.85 : 1.2 + Math.random() * 0.45,
      behavior: initialBehavior,
      stateTimer: 3 + Math.random() * 8,
      phase: Math.random() * Math.PI * 2,
      waypoints,
      wpIndex: 0,
      wpDir: Math.random() < 0.5 ? 1 : -1,
    });
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    camDirX: number,
    camDirZ: number,
    gameHour: number,
    hazardPos?: { x: number; z: number; speed: number } | null
  ) {
    const { target, isTourist } = this.computeTargetPopulation(playerX, playerZ, gameHour);

    // Despawn distant NPCs cleanly
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const npc = this.npcs[i];
      const d = Math.hypot(npc.x - playerX, npc.z - playerZ);
      if (d > 135 || this.npcs.length > target + 4) {
        this.disposeNpc(npc);
        this.npcs.splice(i, 1);
      }
    }

    // Stream in new NPCs gradually (never stutter)
    this.spawnTimer -= dt;
    if (this.npcs.length < target && this.spawnTimer <= 0) {
      this.trySpawnNpc(playerX, playerZ, camDirX, camDirZ, isTourist);
      this.spawnTimer = 0.22;
    }

    // Update each NPC's behavior, safe sidewalk navigation, obstacle avoidance & LOD limb animation
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const distPlayer = Math.hypot(npc.x - playerX, npc.z - playerZ);
      npc.stateTimer -= dt;

      if (npc.stateTimer <= 0) {
        if (npc.archetype === 'vendor') {
          npc.behavior = Math.random() < 0.7 ? 'stand' : 'talk';
          npc.stateTimer = 5 + Math.random() * 7;
        } else if (npc.behavior === 'walk') {
          const r = Math.random();
          npc.behavior = r < 0.65 ? 'walk' : r < 0.8 ? 'browse' : r < 0.92 ? 'talk' : 'cross-wait';
          npc.stateTimer = npc.behavior === 'walk' ? 6 + Math.random() * 8 : 2.5 + Math.random() * 4.5;
        } else {
          npc.behavior = 'walk';
          npc.stateTimer = 7 + Math.random() * 10;
        }
      }

      let moveSpeed = 0;
      if (npc.behavior === 'walk' && npc.waypoints.length >= 2) {
        const targetWp = npc.waypoints[npc.wpIndex];
        const dx = targetWp.x - npc.x;
        const dz = targetWp.z - npc.z;
        const distWp = Math.hypot(dx, dz);

        if (distWp < 1.8) {
          npc.wpIndex += npc.wpDir;
          if (npc.wpIndex >= npc.waypoints.length) {
            npc.wpIndex = npc.waypoints.length - 2;
            npc.wpDir = -1;
          } else if (npc.wpIndex < 0) {
            npc.wpIndex = 1;
            npc.wpDir = 1;
          }
        } else {
          let dirX = dx / distWp;
          let dirZ = dz / distWp;

          // Sidestep politely away from player if very close
          if (distPlayer < 2.6 && distPlayer > 0.05) {
            dirX += ((npc.x - playerX) / distPlayer) * 1.4;
            dirZ += ((npc.z - playerZ) / distPlayer) * 1.4;
          }

          // Safe reaction to approaching vehicles (step clear off road)
          if (hazardPos && hazardPos.speed > 2.5) {
            const hdx = npc.x - hazardPos.x;
            const hdz = npc.z - hazardPos.z;
            const hDist = Math.hypot(hdx, hdz);
            if (hDist < 7.5 && hDist > 0.1) {
              dirX += (hdx / hDist) * 2.5;
              dirZ += (hdz / hDist) * 2.5;
            }
          }

          const dLen = Math.hypot(dirX, dirZ) || 1;
          dirX /= dLen;
          dirZ /= dLen;

          const nx = npc.x + dirX * npc.speed * dt;
          const nz = npc.z + dirZ * npc.speed * dt;

          // Keep pedestrians out of closed Lakshman Jhula deck
          const nearClosed =
            Math.hypot(nx - LAKSHMAN_JHULA_PT.x, nz - (LAKSHMAN_JHULA_PT.z - 12)) < 43;
          if (!nearClosed) {
            npc.x = nx;
            npc.z = nz;
            npc.heading = Math.atan2(dirX, dirZ);
            moveSpeed = npc.speed;
          } else {
            npc.wpDir = (npc.wpDir * -1) as 1 | -1;
          }
        }
      }

      const gy = getTerrainHeight(npc.x, npc.z);
      npc.group.position.set(npc.x, gy, npc.z);
      npc.group.rotation.y = npc.heading;

      // Mobile-friendly LOD animation: animate limbs smoothly within 72m
      if (distPlayer < 72) {
        if (moveSpeed > 0.15) {
          npc.phase += dt * 7.0;
          const s = Math.sin(npc.phase);
          npc.leftLeg.rotation.x = s * 0.48;
          npc.rightLeg.rotation.x = -s * 0.48;
          npc.leftArm.rotation.x = -s * 0.36;
          npc.rightArm.rotation.x = s * 0.36;
        } else {
          npc.phase += dt * 2.4;
          npc.leftLeg.rotation.x *= 0.85;
          npc.rightLeg.rotation.x *= 0.85;
          if (npc.behavior === 'talk') {
            npc.rightArm.rotation.x = -0.35 + Math.sin(npc.phase * 2.2) * 0.22;
            npc.leftArm.rotation.x *= 0.85;
          } else {
            npc.leftArm.rotation.x *= 0.85;
            npc.rightArm.rotation.x *= 0.85;
          }
        }
      }
    }
  }

  private disposeNpc(npc: CrowdNpc) {
    this.root.remove(npc.group);
    npc.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (
          m.geometry !== this.legGeo &&
          m.geometry !== this.torsoGeo &&
          m.geometry !== this.headGeo &&
          m.geometry !== this.armGeo &&
          m.geometry !== this.packGeo &&
          m.geometry !== this.bagGeo
        ) {
          m.geometry?.dispose();
        }
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
  }

  public dispose() {
    for (const npc of this.npcs) this.disposeNpc(npc);
    this.npcs.length = 0;
    this.scene.remove(this.root);
    this.legGeo.dispose();
    this.torsoGeo.dispose();
    this.headGeo.dispose();
    this.armGeo.dispose();
    this.packGeo.dispose();
    this.bagGeo.dispose();
  }
}
