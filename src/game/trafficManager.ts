import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { IndexedRoad, OsmWorldManager } from './osmWorldManager';

export type TrafficDensityPreset = 'low' | 'medium' | 'high';
export type TrafficVehicleType = 'car' | 'bus' | 'auto' | 'bike' | 'scooter' | 'delivery-van';

interface TrafficAgent {
  id: number;
  type: TrafficVehicleType;
  group: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  road: IndexedRoad;
  segIdx: number;
  segT: number;
  dir: 1 | -1;
  x: number;
  z: number;
  heading: number;
  speed: number;
  maxSpeed: number;
  stuckTimer: number;
  honkCooldown: number;
}

interface TrafficSignalJunction {
  id: string;
  name: string;
  x: number;
  z: number;
  group: THREE.Group;
  redMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  phaseOffset: number;
  isRedNS: boolean;
}

export interface TrafficStats {
  activeVehicles: number;
  densityPreset: TrafficDensityPreset;
  redLightViolation: boolean;
}

const MAX_TRAFFIC_BY_PRESET: Record<TrafficDensityPreset, number> = {
  low: 8,
  medium: 15,
  high: 22,
};

/**
 * Step 15: Indian Road Traffic Simulation.
 * - Spawns pooled generic Indian road traffic (cars, city buses, yellow-green auto-rickshaws,
 *   motorcycles, scooters, delivery vans) strictly along mapped OSM drivable roads (width >= 5.2m).
 * - Uses left-hand Indian keep-left lane offset on two-way roads without fabricating one-way directions.
 * - Includes animated traffic signals at major Dehradun/Bhaniyawala junctions, safe yielding to
 *   pedestrians, animals & player, sparse honking, and anti-gridlock recovery.
 */
export class TrafficManager {
  private readonly scene: THREE.Scene;
  private readonly osmWorld: OsmWorldManager;
  private readonly root = new THREE.Group();

  private readonly agents: TrafficAgent[] = [];
  private readonly signals: TrafficSignalJunction[] = [];
  private nextId = 1;
  private density: TrafficDensityPreset = 'medium';
  private spawnTimer = 0;
  private signalClock = 0;

  constructor(scene: THREE.Scene, osmWorld: OsmWorldManager) {
    this.scene = scene;
    this.osmWorld = osmWorld;
    this.scene.add(this.root);

    // Build visible traffic signals at 4 major Uttarakhand junctions
    const signalSpecs = [
      { id: 'sig-ghanta', name: 'Ghanta Ghar Chowk', lat: 30.3247, lon: 78.0422, phase: 0 },
      { id: 'sig-rajpur', name: 'Rajpur Road Crossing', lat: 30.3285, lon: 78.0455, phase: 8 },
      { id: 'sig-isbt', name: 'ISBT Crossing', lat: 30.2892, lon: 77.999, phase: 4 },
      { id: 'sig-bhaniyawala', name: 'Bhaniyawala Chowk', lat: 30.1865, lon: 78.1515, phase: 12 },
    ];
    for (const s of signalSpecs) {
      const pt = latLonToWorld(s.lat, s.lon);
      this.signals.push(this.buildTrafficSignal(s.id, s.name, pt.x + 11, pt.z - 10, s.phase));
    }
  }

  private buildTrafficSignal(
    id: string,
    name: string,
    x: number,
    z: number,
    phaseOffset: number
  ): TrafficSignalJunction {
    const group = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x262c33, roughness: 0.5, metalness: 0.6 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.1 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.6 });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 8), poleMat);
    pole.position.y = 2.6;
    group.add(pole);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 0.35), poleMat);
    housing.position.y = 5.1;
    group.add(housing);

    const redLamp = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10), redMat);
    redLamp.position.set(0, 5.36, 0.19);
    group.add(redLamp);

    const greenLamp = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10), greenMat);
    greenLamp.position.set(0, 4.86, 0.19);
    group.add(greenLamp);

    group.position.set(x, getTerrainHeight(x, z), z);
    this.root.add(group);

    return { id, name, x, z, group, redMat, greenMat, phaseOffset, isRedNS: false };
  }

  public setDensity(preset: TrafficDensityPreset) {
    this.density = preset;
  }

  public getDensity(): TrafficDensityPreset {
    return this.density;
  }

  public getStats(): TrafficStats {
    return {
      activeVehicles: this.agents.length,
      densityPreset: this.density,
      redLightViolation: false,
    };
  }

  private buildTrafficVehicleMesh(type: TrafficVehicleType): {
    group: THREE.Group;
    headlightMat: THREE.MeshStandardMaterial;
  } {
    const group = new THREE.Group();
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd2da, roughness: 0.3, metalness: 0.8 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.78 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a2836,
      roughness: 0.1,
      metalness: 0.38,
      clearcoat: 0.95,
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffeeb0,
      emissiveIntensity: 0.25,
    });
    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0xef4444,
      emissiveIntensity: 0.35,
    });

    const addWheel = (wx: number, wy: number, wz: number, width = 0.2) => {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wy, wy, width, 12), wheelMat);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(wx, wy, wz);
      group.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(wy * 0.56, wy * 0.56, width + 0.014, 10), rimMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(wx, wy, wz);
      group.add(rim);
    };

    if (type === 'auto') {
      // Authentic 3-wheel Indian green-and-yellow auto-rickshaw
      const greenMat = new THREE.MeshPhysicalMaterial({
        color: 0x13723a,
        roughness: 0.34,
        metalness: 0.2,
        clearcoat: 0.65,
      });
      const yellowCanvasMat = new THREE.MeshStandardMaterial({ color: 0xf0be1b, roughness: 0.72 });

      // Floorpan & rear passenger tub
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.58, 2.25), greenMat);
      lower.position.set(0, 0.56, -0.05);
      lower.castShadow = true;
      group.add(lower);

      // Sloped front nose cowl
      const nose = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.74, 0.52), greenMat);
      nose.position.set(0, 0.74, 0.96);
      nose.rotation.x = -0.14;
      group.add(nose);

      // Windshield frame & glass
      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.52, 0.06), glassMat);
      ws.position.set(0, 1.32, 0.88);
      ws.rotation.x = -0.22;
      group.add(ws);

      // Curved yellow canvas roof canopy & corner pillars
      const roofArch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.68, 2.1, 10, 1, false, -Math.PI / 2, Math.PI),
        yellowCanvasMat
      );
      roofArch.rotation.x = Math.PI / 2;
      roofArch.scale.set(1.0, 1.0, 0.45);
      roofArch.position.set(0, 1.56, -0.08);
      roofArch.castShadow = true;
      group.add(roofArch);

      const rearCanvas = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.86, 0.14), yellowCanvasMat);
      rearCanvas.position.set(0, 1.24, -1.12);
      group.add(rearCanvas);

      for (const sx of [-0.58, 0.58]) {
        const postF = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.82, 6), darkTrim);
        postF.position.set(sx, 1.22, 0.82);
        group.add(postF);
        const postM = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.82, 6), darkTrim);
        postM.position.set(sx, 1.22, -0.15);
        group.add(postM);
      }

      // Single central round headlamp + rear brake lamps
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(0, 0.72, 1.23);
      group.add(hl);
      for (const sx of [-0.46, 0.46]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), taillightMat);
        tl.position.set(sx, 0.66, -1.2);
        group.add(tl);
      }

      // True 3 wheels: 1 front + 2 rear
      addWheel(0, 0.24, 1.08, 0.14);
      addWheel(-0.62, 0.25, -0.82, 0.16);
      addWheel(0.62, 0.25, -0.82, 0.16);
    } else if (type === 'bus') {
      const busMat = new THREE.MeshPhysicalMaterial({
        color: 0x1b5891,
        roughness: 0.34,
        metalness: 0.25,
        clearcoat: 0.72,
      });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.52, 7.6), busMat);
      body.position.y = 1.66;
      body.castShadow = true;
      group.add(body);

      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 7.2), busMat);
      roofCap.position.y = 2.98;
      group.add(roofCap);

      const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 2.1), rimMat);
      acPod.position.set(0, 3.12, -0.4);
      group.add(acPod);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.41, 0.32, 7.64), stripeMat);
      stripe.position.y = 1.26;
      group.add(stripe);

      const win = new THREE.Mesh(new THREE.BoxGeometry(2.41, 0.88, 6.9), glassMat);
      win.position.y = 2.22;
      group.add(win);

      const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.96, 0.08), glassMat);
      frontGlass.position.set(0, 2.2, 3.8);
      group.add(frontGlass);

      const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.28, 0.2), darkTrim);
      bumper.position.set(0, 0.56, 3.82);
      group.add(bumper);

      for (const sx of [-0.84, 0.84]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.08), headlightMat);
        hl.position.set(sx, 0.94, 3.82);
        group.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), taillightMat);
        tl.position.set(sx, 1.0, -3.82);
        group.add(tl);
      }

      addWheel(-1.12, 0.46, 2.35, 0.28);
      addWheel(1.12, 0.46, 2.35, 0.28);
      addWheel(-1.12, 0.46, -2.35, 0.28);
      addWheel(1.12, 0.46, -2.35, 0.28);
    } else if (type === 'delivery-van') {
      const whiteMat = new THREE.MeshPhysicalMaterial({
        color: 0xedf1f6,
        roughness: 0.36,
        metalness: 0.18,
        clearcoat: 0.6,
      });
      const boxMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.62 });
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.48, 1.56), whiteMat);
      cab.position.set(0, 1.08, 1.38);
      cab.castShadow = true;
      group.add(cab);

      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.64, 0.08), glassMat);
      ws.position.set(0, 1.44, 2.15);
      ws.rotation.x = -0.18;
      group.add(ws);

      const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.82, 2.75), boxMat);
      cargo.position.set(0, 1.24, -0.78);
      cargo.castShadow = true;
      group.add(cargo);

      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.22, 0.16), darkTrim);
      bumper.position.set(0, 0.46, 2.18);
      group.add(bumper);

      for (const sx of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), headlightMat);
        hl.position.set(sx, 0.78, 2.18);
        group.add(hl);
      }

      addWheel(-0.88, 0.34, 1.28, 0.22);
      addWheel(0.88, 0.34, 1.28, 0.22);
      addWheel(-0.88, 0.34, -1.25, 0.22);
      addWheel(0.88, 0.34, -1.25, 0.22);
    } else if (type === 'bike' || type === 'scooter') {
      const c = type === 'bike' ? 0x262d38 : 0x2a76b8;
      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.3,
        metalness: 0.35,
        clearcoat: 0.8,
      });
      const jacketMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });

      const frame = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 1.15, 5, 10), bodyMat);
      frame.rotation.x = Math.PI / 2;
      frame.position.set(0, 0.56, 0);
      group.add(frame);

      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.66, 6), rimMat);
      fork.position.set(0, 0.62, 0.56);
      fork.rotation.x = -0.26;
      group.add(fork);

      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), headlightMat);
      hl.position.set(0, 0.86, 0.68);
      group.add(hl);

      // Rounded rider with helmet + dark visor
      const riderTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.36, 5, 10), jacketMat);
      riderTorso.position.set(0, 1.16, -0.14);
      riderTorso.rotation.x = 0.22;
      group.add(riderTorso);

      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 10), bodyMat);
      helmet.position.set(0, 1.56, -0.04);
      group.add(helmet);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.12), glassMat);
      visor.position.set(0, 1.55, 0.08);
      group.add(visor);

      addWheel(0, 0.28, 0.68, 0.12);
      addWheel(0, 0.28, -0.68, 0.12);
    } else {
      const carColors = [0xf1f5f9, 0x94a3b8, 0x334155, 0xb91c1c, 0x1e40af, 0xca8a04, 0x15803d];
      const paint = new THREE.MeshPhysicalMaterial({
        color: carColors[Math.floor(Math.random() * carColors.length)],
        roughness: 0.24,
        metalness: 0.44,
        clearcoat: 0.88,
        clearcoatRoughness: 0.14,
      });

      // Lower chassis + sculpted tapered cabin
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.54, 4.08), paint);
      base.position.y = 0.58;
      base.castShadow = true;
      group.add(base);

      const hoodSlope = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.14, 1.05), paint);
      hoodSlope.position.set(0, 0.86, 1.32);
      hoodSlope.rotation.x = 0.08;
      group.add(hoodSlope);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.52, 2.02), paint);
      cabin.position.set(0, 1.1, -0.16);
      cabin.castShadow = true;
      group.add(cabin);

      const glassBand = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 1.88), glassMat);
      glassBand.position.set(0, 1.11, -0.16);
      group.add(glassBand);

      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 0.06), glassMat);
      ws.position.set(0, 1.1, 0.92);
      ws.rotation.x = -0.58;
      group.add(ws);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.06), darkTrim);
      grille.position.set(0, 0.58, 2.05);
      group.add(grille);

      for (const sx of [-0.64, 0.64]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.08), headlightMat);
        hl.position.set(sx, 0.66, 2.04);
        group.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 0.08), taillightMat);
        tl.position.set(sx, 0.68, -2.04);
        group.add(tl);
      }

      addWheel(-0.84, 0.32, 1.2, 0.22);
      addWheel(0.84, 0.32, 1.2, 0.22);
      addWheel(-0.84, 0.32, -1.2, 0.22);
      addWheel(0.84, 0.32, -1.2, 0.22);
    }

    return { group, headlightMat };
  }

  private trySpawnTraffic(px: number, pz: number) {
    const roads = this.osmWorld
      .getNearbyRoads(px, pz, 175)
      .filter((r) => r.width >= 5.2 && r.points.length >= 2);
    if (roads.length === 0) return;

    const road = roads[Math.floor(Math.random() * roads.length)];
    const segIdx = Math.floor(Math.random() * (road.points.length - 1));
    const pA = road.points[segIdx];
    const pB = road.points[segIdx + 1];
    const dx = pB.x - pA.x;
    const dz = pB.z - pA.z;
    const len = Math.hypot(dx, dz);
    if (len < 6) return;

    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    const sx = (pA.x + pB.x) * 0.5;
    const sz = (pA.z + pB.z) * 0.5;
    const distP = Math.hypot(sx - px, sz - pz);
    if (distP < 30 || distP > 170) return;

    // Avoid spawning on top of another traffic vehicle
    for (const other of this.agents) {
      if (Math.hypot(other.x - sx, other.z - sz) < 11) return;
    }

    const narrowRoad = road.width < 6.8;
    const pool: TrafficVehicleType[] = narrowRoad
      ? ['auto', 'bike', 'scooter', 'car']
      : ['car', 'car', 'auto', 'bike', 'scooter', 'delivery-van', 'bus'];
    const type = pool[Math.floor(Math.random() * pool.length)];

    const { group, headlightMat } = this.buildTrafficVehicleMesh(type);
    const maxSpeed =
      type === 'bus'
        ? 8.5
        : type === 'auto'
          ? 9.2
          : type === 'delivery-van'
            ? 9.8
            : type === 'scooter'
              ? 10.5
              : 12.2;

    const heading = Math.atan2(dx * dir, dz * dir);
    group.position.set(sx, getTerrainHeight(sx, sz) + 0.08, sz);
    group.rotation.y = heading;
    this.root.add(group);

    this.agents.push({
      id: this.nextId++,
      type,
      group,
      headlightMat,
      road,
      segIdx,
      segT: 0.5,
      dir,
      x: sx,
      z: sz,
      heading,
      speed: maxSpeed * 0.65,
      maxSpeed,
      stuckTimer: 0,
      honkCooldown: 6 + Math.random() * 10,
    });
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeedMs: number,
    gameHour: number,
    pedestrians: Array<{ x: number; z: number }>,
    animals: Array<{ x: number; z: number }>,
    onSparseHonk?: (isTwoWheeler: boolean) => void
  ): { ranRedLight: boolean } {
    // 1. Cycle Traffic Signals smoothly every 16 seconds
    this.signalClock += dt;
    let ranRedLight = false;
    for (const sig of this.signals) {
      const cycle = (this.signalClock + sig.phaseOffset) % 16;
      sig.isRedNS = cycle < 8;
      sig.redMat.emissiveIntensity = sig.isRedNS ? 2.4 : 0.08;
      sig.greenMat.emissiveIntensity = sig.isRedNS ? 0.08 : 2.4;

      // Detect player speeding through a red signal junction in a vehicle
      if (sig.isRedNS && playerSpeedMs > 12 && Math.hypot(playerX - sig.x, playerZ - sig.z) < 10) {
        ranRedLight = true;
      }
    }

    // 2. Time-of-day traffic scaling (peak 08:30–20:00, low late night)
    const isNight = gameHour >= 20 || gameHour < 6;
    const timeScale = gameHour >= 22.5 || gameHour < 5.5 ? 0.35 : 1.0;
    const maxCount = Math.max(3, Math.round(MAX_TRAFFIC_BY_PRESET[this.density] * timeScale));

    // Despawn out-of-range traffic
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (Math.hypot(a.x - playerX, a.z - playerZ) > 195 || this.agents.length > maxCount + 3) {
        this.disposeAgent(a);
        this.agents.splice(i, 1);
      }
    }

    this.spawnTimer -= dt;
    if (this.agents.length < maxCount && this.spawnTimer <= 0) {
      this.trySpawnTraffic(playerX, playerZ);
      this.spawnTimer = 0.42;
    }

    // 3. Advance traffic vehicles along OSM road polylines with Indian keep-left lane offset & yielding
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      a.headlightMat.emissiveIntensity = isNight ? 2.4 : 0.2;
      a.honkCooldown = Math.max(0, a.honkCooldown - dt);

      const p0 = a.road.points[a.segIdx];
      const p1 = a.road.points[a.segIdx + 1];
      if (!p0 || !p1) continue;

      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const segLen = Math.hypot(dx, dz) || 1;
      const fwdX = (dx / segLen) * a.dir;
      const fwdZ = (dz / segLen) * a.dir;

      // Check safe clearance ahead: player, pedestrians, animals, other traffic, and red signals
      let mustYield = false;
      const checkAhead = (ox: number, oz: number, minDist: number) => {
        const vx = ox - a.x;
        const vz = oz - a.z;
        const dist = Math.hypot(vx, vz);
        if (dist < minDist && dist > 0.1) {
          const dot = (vx * fwdX + vz * fwdZ) / dist;
          if (dot > 0.45) return true;
        }
        return false;
      };

      if (checkAhead(playerX, playerZ, 9.5)) {
        mustYield = true;
        if (a.honkCooldown <= 0 && Math.hypot(playerX - a.x, playerZ - a.z) < 12) {
          onSparseHonk?.(a.type === 'bike' || a.type === 'scooter');
          a.honkCooldown = 14 + Math.random() * 14;
        }
      }

      if (!mustYield) {
        for (let p = 0; p < pedestrians.length; p++) {
          if (checkAhead(pedestrians[p].x, pedestrians[p].z, 7.2)) {
            mustYield = true;
            break;
          }
        }
      }
      if (!mustYield) {
        for (let an = 0; an < animals.length; an++) {
          if (checkAhead(animals[an].x, animals[an].z, 7.5)) {
            mustYield = true;
            break;
          }
        }
      }
      if (!mustYield) {
        for (let o = 0; o < this.agents.length; o++) {
          if (o === i) continue;
          if (checkAhead(this.agents[o].x, this.agents[o].z, 10.5)) {
            mustYield = true;
            break;
          }
        }
      }
      if (!mustYield) {
        for (const sig of this.signals) {
          if (sig.isRedNS && checkAhead(sig.x, sig.z, 12.0)) {
            mustYield = true;
            break;
          }
        }
      }

      if (mustYield) {
        a.speed = Math.max(0, a.speed - 14 * dt);
        a.stuckTimer += dt;
        // Anti-gridlock recovery: smoothly reverse direction if blocked > 8 seconds
        if (a.stuckTimer > 8.0) {
          a.dir = (a.dir * -1) as 1 | -1;
          a.stuckTimer = 0;
        }
      } else {
        a.stuckTimer = 0;
        a.speed = Math.min(a.maxSpeed, a.speed + 5.5 * dt);
      }

      const stepT = (a.speed * dt) / segLen;
      a.segT += stepT * a.dir;

      if (a.segT > 1) {
        if (a.segIdx < a.road.points.length - 2) {
          a.segIdx++;
          a.segT = 0;
        } else {
          a.dir = -1;
          a.segT = 1;
        }
      } else if (a.segT < 0) {
        if (a.segIdx > 0) {
          a.segIdx--;
          a.segT = 1;
        } else {
          a.dir = 1;
          a.segT = 0;
        }
      }

      const np0 = a.road.points[a.segIdx];
      const np1 = a.road.points[a.segIdx + 1] || np0;
      const ndx = np1.x - np0.x;
      const ndz = np1.z - np0.z;
      const nLen = Math.hypot(ndx, ndz) || 1;
      const nFwdX = (ndx / nLen) * a.dir;
      const nFwdZ = (ndz / nLen) * a.dir;

      // Indian keep-left lateral lane offset on wider roads (left of travel direction)
      const leftX = nFwdZ;
      const leftZ = -nFwdX;
      const laneOffset = a.road.width >= 7.5 ? Math.min(2.1, a.road.width * 0.22) : 0.65;

      a.x = np0.x + ndx * a.segT + leftX * laneOffset;
      a.z = np0.z + ndz * a.segT + leftZ * laneOffset;
      a.heading = Math.atan2(nFwdX, nFwdZ);

      const gy = getTerrainHeight(a.x, a.z);
      a.group.position.set(a.x, gy + 0.08, a.z);
      a.group.rotation.y = a.heading;
    }

    return { ranRedLight };
  }

  private disposeAgent(a: TrafficAgent) {
    this.root.remove(a.group);
    a.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
  }

  public dispose() {
    for (const a of this.agents) this.disposeAgent(a);
    this.agents.length = 0;
    this.scene.remove(this.root);
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
  }
}
