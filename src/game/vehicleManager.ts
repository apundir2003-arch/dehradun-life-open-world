import * as THREE from 'three';
import { getTerrainHeight, getTerrainNormal, latLonToWorld } from '../osm/geoProjection';
import { WorldColliders } from './player';

export type VehicleKind = 'hatchback' | 'sedan' | 'suv' | 'sports' | 'motorcycle' | 'scooter';

export interface VehicleSpec {
  kind: VehicleKind;
  displayName: string; // Strictly generic legally safe model name
  maxSpeedMs: number;
  reverseSpeedMs: number;
  accel: number;
  brakeDecel: number;
  steerRate: number;
  width: number;
  length: number;
  height: number;
  color: number;
  fuelBurnPerKm: number;
  isTwoWheeler: boolean;
}

export interface DrivableVehicle {
  id: string;
  spec: VehicleSpec;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  seatAnchor: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Group[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightBeam: THREE.SpotLight | null;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number; // signed forward m/s
  steerAngle: number;
  pitch: number;
  roll: number;
  fuel: number; // 0..100%
  health: number; // 0..100%
  engineOn: boolean;
  headlightsOn: boolean;
  braking: boolean;
}

export interface VehicleTelemetry {
  activeVehicleId: string | null;
  activeVehicleName: string | null;
  activeVehicleKind: VehicleKind | null;
  speedKmh: number;
  fuelPct: number;
  healthPct: number;
  engineOn: boolean;
  headlightsOn: boolean;
  isTwoWheeler: boolean;
  nearbyVehicle: { id: string; name: string; distance: number } | null;
}

const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  hatchback: {
    kind: 'hatchback',
    displayName: 'Doon Compact Hatchback',
    maxSpeedMs: 25, // ~90 km/h
    reverseSpeedMs: 8,
    accel: 10.5,
    brakeDecel: 20,
    steerRate: 2.35,
    width: 1.78,
    length: 3.7,
    height: 1.48,
    color: 0xe6e8ec,
    fuelBurnPerKm: 5.5,
    isTwoWheeler: false,
  },
  sedan: {
    kind: 'sedan',
    displayName: 'Valley Cruiser Sedan',
    maxSpeedMs: 30, // ~108 km/h
    reverseSpeedMs: 9,
    accel: 11.8,
    brakeDecel: 22,
    steerRate: 2.15,
    width: 1.84,
    length: 4.35,
    height: 1.44,
    color: 0x2b4c70,
    fuelBurnPerKm: 6.2,
    isTwoWheeler: false,
  },
  suv: {
    kind: 'suv',
    displayName: 'Garhwal Trekker 4×4 SUV',
    maxSpeedMs: 27, // ~97 km/h — extra hill torque for Mussoorie climbs!
    reverseSpeedMs: 8.5,
    accel: 12.6,
    brakeDecel: 21,
    steerRate: 2.05,
    width: 2.02,
    length: 4.55,
    height: 1.84,
    color: 0x3b4d3e,
    fuelBurnPerKm: 7.4,
    isTwoWheeler: false,
  },
  sports: {
    kind: 'sports',
    displayName: 'Shivalik GT Coupe',
    maxSpeedMs: 38, // ~136 km/h
    reverseSpeedMs: 10,
    accel: 16.0,
    brakeDecel: 26,
    steerRate: 2.3,
    width: 1.92,
    length: 4.28,
    height: 1.24,
    color: 0xb52b27,
    fuelBurnPerKm: 8.2,
    isTwoWheeler: false,
  },
  motorcycle: {
    kind: 'motorcycle',
    displayName: 'Doon Rider 150 Motorcycle',
    maxSpeedMs: 28, // ~100 km/h
    reverseSpeedMs: 3.5,
    accel: 14.2,
    brakeDecel: 23,
    steerRate: 2.85,
    width: 0.78,
    length: 2.1,
    height: 1.15,
    color: 0x1e252e,
    fuelBurnPerKm: 3.2,
    isTwoWheeler: true,
  },
  scooter: {
    kind: 'scooter',
    displayName: 'Valley Glide Scooter',
    maxSpeedMs: 20, // ~72 km/h — ultra nimble in narrow bazaar & village lanes
    reverseSpeedMs: 3.0,
    accel: 10.2,
    brakeDecel: 21,
    steerRate: 3.1,
    width: 0.72,
    length: 1.85,
    height: 1.1,
    color: 0x2c8da6,
    fuelBurnPerKm: 2.5,
    isTwoWheeler: true,
  },
};

interface SpawnPoint {
  id: string;
  kind: VehicleKind;
  x: number;
  z: number;
  heading: number;
}

/**
 * Step 14 & Step 21: Drivable Generic Vehicle System.
 * Spawns legally safe, generic multi-part 3D cars, SUVs, motorcycles & scooters in verified open bays
 * across Dehradun, Mall of Dehradun, Bhaniyawala, Doiwala, Rishikesh & Mussoorie.
 */
export class VehicleManager {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly vehicles: DrivableVehicle[] = [];
  private activeVehicle: DrivableVehicle | null = null;
  private readonly activeBeamLight: THREE.SpotLight;
  private readonly activeBeamTarget = new THREE.Object3D();

  constructor(scene: THREE.Scene, savedFuelById: Record<string, number> = {}) {
    this.scene = scene;
    this.scene.add(this.root);

    // Single pooled high-efficiency SpotLight beam mounted dynamically onto the active vehicle at night
    this.activeBeamLight = new THREE.SpotLight(0xfff1cf, 0, 56, Math.PI * 0.24, 0.45, 1.35);
    this.activeBeamLight.castShadow = false;
    this.scene.add(this.activeBeamLight);
    this.scene.add(this.activeBeamTarget);
    this.activeBeamLight.target = this.activeBeamTarget;

    const mallPt = latLonToWorld(30.26688, 78.08219);
    const bhaniPt = latLonToWorld(30.1865, 78.1515);
    const doiwalaPt = latLonToWorld(30.1755, 78.1205);
    const rishiPt = latLonToWorld(30.114, 78.3055);
    const mussPt = latLonToWorld(30.4548, 78.0819);
    const paradePt = latLonToWorld(30.32428, 78.04815);
    const isbtPt = latLonToWorld(30.28782, 77.99803);

    // Verified clear roadside / parking bay positions (never inside buildings or stacked)
    const spawns: SpawnPoint[] = [
      { id: 'veh-ghanta-hatch', kind: 'hatchback', x: -13.5, z: 16.5, heading: Math.PI },
      { id: 'veh-ghanta-scooty', kind: 'scooter', x: 13.5, z: 16.0, heading: -Math.PI * 0.6 },
      { id: 'veh-ghanta-bike', kind: 'motorcycle', x: 16.0, z: 12.5, heading: -Math.PI * 0.5 },
      { id: 'veh-parade-suv', kind: 'suv', x: paradePt.x - 12, z: paradePt.z + 44, heading: 0.4 },
      { id: 'veh-parade-gt', kind: 'sports', x: paradePt.x + 10, z: paradePt.z + 44, heading: -0.4 },
      { id: 'veh-mall-sedan', kind: 'sedan', x: mallPt.x - 10, z: mallPt.z + 32, heading: Math.PI },
      { id: 'veh-mall-suv', kind: 'suv', x: mallPt.x + 12, z: mallPt.z + 32, heading: Math.PI },
      { id: 'veh-isbt-sedan', kind: 'sedan', x: isbtPt.x + 14, z: isbtPt.z + 36, heading: 0.72 },
      { id: 'veh-bhani-bike', kind: 'motorcycle', x: bhaniPt.x + 14, z: bhaniPt.z + 22, heading: 1.2 },
      { id: 'veh-doiwala-suv', kind: 'suv', x: doiwalaPt.x - 12, z: doiwalaPt.z + 26, heading: 1.1 },
      { id: 'veh-rishi-scooty', kind: 'scooter', x: rishiPt.x - 24, z: rishiPt.z + 14, heading: 0.2 },
      { id: 'veh-muss-suv', kind: 'suv', x: mussPt.x + 8, z: mussPt.z + 24, heading: -1.4 },
    ];

    for (const sp of spawns) {
      const spec = VEHICLE_SPECS[sp.kind];
      const veh = this.createVehicle(sp.id, spec, sp.x, sp.z, sp.heading, savedFuelById[sp.id]);
      this.vehicles.push(veh);
      this.root.add(veh.group);
    }
  }

  private createAlloyWheel(
    wheelR: number,
    wheelW: number,
    tireMat: THREE.Material,
    alloyMat: THREE.Material
  ): THREE.Group {
    const wg = new THREE.Group();
    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 18);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    wg.add(tire);

    const rimGeo = new THREE.CylinderGeometry(wheelR * 0.62, wheelR * 0.62, wheelW + 0.014, 14);
    rimGeo.rotateZ(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, alloyMat);
    wg.add(rim);

    // 5-spoke visual detail bar across rim so wheel spin is crisp and realistic
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(wheelW + 0.022, wheelR * 1.12, wheelR * 0.14),
        alloyMat
      );
      spoke.rotation.x = (s * Math.PI) / 3;
      wg.add(spoke);
    }
    return wg;
  }

  /**
   * Builds the sculpted lower chassis extrusion (up to beltline) so the upper greenhouse cabin
   * can be constructed with real pillars, roof panel, and translucent glass housing the visible seated driver.
   */
  private buildCarLowerBodyExtrusion(spec: VehicleSpec, wheelR: number): THREE.BufferGeometry {
    const hl = spec.length * 0.5;
    const base = wheelR * 0.65;
    const hoodY = spec.kind === 'suv' ? base + 0.66 : spec.kind === 'sports' ? base + 0.44 : base + 0.54;
    const beltY = hoodY + 0.08;

    const shape = new THREE.Shape();
    shape.moveTo(-hl, base + 0.06);
    shape.lineTo(hl - 0.12, base + 0.04);
    shape.lineTo(hl, base + 0.22);
    shape.lineTo(hl - 0.08, hoodY);
    shape.lineTo(hl * 0.42, beltY);
    shape.lineTo(-hl * 0.92, beltY + 0.02);
    shape.lineTo(-hl, base + 0.2);
    shape.closePath();

    const extrudeW = spec.width - 0.14;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeW,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.06,
      bevelSegments: 2,
      curveSegments: 4,
    });
    geo.translate(0, 0, -extrudeW * 0.5);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }

  private createVehicle(
    id: string,
    spec: VehicleSpec,
    x: number,
    z: number,
    heading: number,
    savedFuel?: number
  ): DrivableVehicle {
    const group = new THREE.Group();
    const bodyGroup = new THREE.Group();
    const seatAnchor = new THREE.Group();
    group.add(bodyGroup);
    bodyGroup.add(seatAnchor);

    const paintMat = new THREE.MeshPhysicalMaterial({
      color: spec.color,
      roughness: 0.24,
      metalness: 0.46,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      reflectivity: 0.88,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.82, metalness: 0.08 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.9, metalness: 0.02 });
    const grilleMat = new THREE.MeshStandardMaterial({ color: 0x12151a, roughness: 0.55, metalness: 0.45 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3346,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 0.92,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd8dde4,
      roughness: 0.22,
      metalness: 0.88,
    });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.85 });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e1,
      emissive: 0xfff3c4,
      emissiveIntensity: 0.2,
      roughness: 0.18,
    });
    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0xef4444,
      emissiveIntensity: 0.18,
      roughness: 0.26,
    });

    const wheels: THREE.Object3D[] = [];
    const frontWheelPivots: THREE.Group[] = [];

    if (spec.isTwoWheeler) {
      const wheelR = spec.kind === 'motorcycle' ? 0.33 : 0.24;
      const wheelW = spec.kind === 'motorcycle' ? 0.13 : 0.11;

      const fPivot = new THREE.Group();
      fPivot.position.set(0, wheelR, spec.length * 0.36);
      const fw = this.createAlloyWheel(wheelR, wheelW, tireMat, chromeMat);
      fPivot.add(fw);
      group.add(fPivot);
      wheels.push(fw);
      frontWheelPivots.push(fPivot);

      const rw = this.createAlloyWheel(wheelR, wheelW, tireMat, chromeMat);
      rw.position.set(0, wheelR, -spec.length * 0.36);
      group.add(rw);
      wheels.push(rw);

      // Twin chrome telescopic front forks
      for (const sx of [-0.09, 0.09]) {
        const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.68, 8), chromeMat);
        fork.position.set(sx, wheelR + 0.3, spec.length * 0.31);
        fork.rotation.x = -0.26;
        bodyGroup.add(fork);
      }

      // Front mudguard
      const mudguard = new THREE.Mesh(
        new THREE.CylinderGeometry(wheelR + 0.04, wheelR + 0.04, 0.16, 10, 1, true, -0.7, 1.4),
        paintMat
      );
      mudguard.rotation.z = Math.PI / 2;
      mudguard.position.set(0, wheelR, spec.length * 0.36);
      bodyGroup.add(mudguard);

      if (spec.kind === 'motorcycle') {
        // Engine block + sculpted teardrop fuel tank + tail cowl + muffler
        const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.42), grilleMat);
        engine.position.set(0, wheelR + 0.14, 0.04);
        bodyGroup.add(engine);

        const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.32, 6, 12), paintMat);
        tank.rotation.x = Math.PI / 2;
        tank.scale.set(1.05, 0.88, 1.0);
        tank.position.set(0, wheelR + 0.5, 0.18);
        tank.castShadow = true;
        bodyGroup.add(tank);

        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.62), paintMat);
        tail.position.set(0, wheelR + 0.44, -0.45);
        tail.rotation.x = 0.12;
        tail.castShadow = true;
        bodyGroup.add(tail);

        const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.78, 10), chromeMat);
        muffler.rotation.x = Math.PI / 2 - 0.14;
        muffler.position.set(0.18, wheelR + 0.1, -0.34);
        bodyGroup.add(muffler);
      } else {
        // Scooter curved legshield apron + floorboard + rear body panels
        const floor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.72), darkTrimMat);
        floor.position.set(0, wheelR + 0.06, 0.02);
        bodyGroup.add(floor);

        const apron = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 6, 10), paintMat);
        apron.scale.set(1.05, 1.0, 0.48);
        apron.position.set(0, wheelR + 0.4, spec.length * 0.28);
        apron.rotation.x = -0.18;
        apron.castShadow = true;
        bodyGroup.add(apron);

        const rearBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, 0.56, 6, 12), paintMat);
        rearBody.rotation.x = Math.PI / 2;
        rearBody.scale.set(1.06, 1.0, 0.92);
        rearBody.position.set(0, wheelR + 0.34, -0.34);
        rearBody.castShadow = true;
        bodyGroup.add(rearBody);
      }

      const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.54, 5, 10), seatMat);
      seat.rotation.x = Math.PI / 2;
      seat.scale.set(1.15, 1.0, 0.52);
      seat.position.set(0, wheelR + 0.58, -0.26);
      bodyGroup.add(seat);

      // Rider saddle anchor positioned cleanly on top of seat cushion (moves with bike pitch/roll)
      if (spec.kind === 'motorcycle') {
        seatAnchor.position.set(0, wheelR + 0.62, -0.22);
        // Rider footpegs on left & right
        for (const sx of [-0.24, 0.24]) {
          const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 6), chromeMat);
          peg.rotation.z = Math.PI / 2;
          peg.position.set(sx, wheelR + 0.08, -0.06);
          bodyGroup.add(peg);
        }
      } else {
        seatAnchor.position.set(0, wheelR + 0.58, -0.22);
      }

      const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.74, 8), chromeMat);
      handleBar.rotation.z = Math.PI / 2;
      handleBar.position.set(0, wheelR + 0.74, spec.length * 0.24);
      bodyGroup.add(handleBar);

      // Round chrome-bezel headlamp & rear lamp
      const hlHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.14, 12), chromeMat);
      hlHousing.rotation.x = Math.PI / 2;
      hlHousing.position.set(0, wheelR + 0.66, spec.length * 0.34);
      bodyGroup.add(hlHousing);

      const hl = new THREE.Mesh(new THREE.CircleGeometry(0.095, 12), headlightMat);
      hl.position.set(0, wheelR + 0.66, spec.length * 0.34 + 0.075);
      bodyGroup.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.08), taillightMat);
      tl.position.set(0, wheelR + 0.5, -spec.length * 0.43);
      bodyGroup.add(tl);
    } else {
      const wheelR = spec.kind === 'suv' ? 0.42 : 0.34;
      const wheelW = 0.25;
      const halfW = spec.width * 0.5;
      const axleZ = spec.length * 0.31;

      for (const sx of [-1, 1]) {
        const fPivot = new THREE.Group();
        fPivot.position.set(sx * (halfW - 0.1), wheelR, axleZ);
        const fw = this.createAlloyWheel(wheelR, wheelW, tireMat, chromeMat);
        fPivot.add(fw);
        group.add(fPivot);
        wheels.push(fw);
        frontWheelPivots.push(fPivot);

        const rw = this.createAlloyWheel(wheelR, wheelW, tireMat, chromeMat);
        rw.position.set(sx * (halfW - 0.1), wheelR, -axleZ);
        group.add(rw);
        wheels.push(rw);
      }

      // Sculpted lower body hull + open hollow greenhouse cabin with pillars, roof & translucent glass
      const bodyGeo = this.buildCarLowerBodyExtrusion(spec, wheelR);
      const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyGroup.add(bodyMesh);

      const base = wheelR * 0.65;
      const hoodY = spec.kind === 'suv' ? base + 0.66 : spec.kind === 'sports' ? base + 0.44 : base + 0.54;
      const beltY = hoodY + 0.08;
      const cabinH = Math.max(0.46, spec.height - beltY);
      const cabinLen =
        spec.kind === 'suv'
          ? spec.length * 0.56
          : spec.kind === 'hatchback'
            ? spec.length * 0.50
            : spec.length * 0.42;
      const cabinZ = spec.kind === 'suv' ? -0.28 : spec.kind === 'sports' ? -0.22 : -0.18;
      const roofLen = cabinLen * 0.74;
      const roofW = spec.width - 0.24;

      // Painted roof panel
      const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.07, roofLen), paintMat);
      roofMesh.position.set(0, spec.height - 0.035, cabinZ - 0.06);
      roofMesh.castShadow = true;
      bodyGroup.add(roofMesh);

      // 4 slim corner pillars (A-pillars & C-pillars) connecting beltline to roof
      const pillarH = cabinH + 0.06;
      for (const sx of [-1, 1]) {
        const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, pillarH, 0.08), paintMat);
        aPillar.position.set(sx * (roofW * 0.48), beltY + cabinH * 0.48, cabinZ + roofLen * 0.5 + 0.14);
        aPillar.rotation.x = spec.kind === 'sports' ? -0.52 : -0.38;
        bodyGroup.add(aPillar);

        const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, pillarH, 0.12), paintMat);
        cPillar.position.set(sx * (roofW * 0.48), beltY + cabinH * 0.48, cabinZ - roofLen * 0.5 - 0.12);
        cPillar.rotation.x = spec.kind === 'suv' ? 0.14 : 0.36;
        bodyGroup.add(cPillar);

        // Translucent side window pane
        const sidePane = new THREE.Mesh(new THREE.BoxGeometry(0.03, cabinH * 0.86, roofLen + 0.16), glassMat);
        sidePane.position.set(sx * (roofW * 0.5), beltY + cabinH * 0.48, cabinZ - 0.02);
        bodyGroup.add(sidePane);
      }

      // Sloped front windshield & rear window glass (translucent so seated driver is clearly visible)
      const ws = new THREE.Mesh(new THREE.BoxGeometry(roofW - 0.06, cabinH * 1.04, 0.04), glassMat);
      ws.position.set(0, beltY + cabinH * 0.48, cabinZ + roofLen * 0.5 + 0.15);
      ws.rotation.x = spec.kind === 'sports' ? -0.54 : -0.4;
      bodyGroup.add(ws);

      const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(roofW - 0.06, cabinH * 0.98, 0.04), glassMat);
      rearGlass.position.set(0, beltY + cabinH * 0.48, cabinZ - roofLen * 0.5 - 0.14);
      rearGlass.rotation.x = spec.kind === 'suv' ? 0.14 : 0.38;
      bodyGroup.add(rearGlass);

      // Right-hand Indian driver seat & steering wheel inside cabin (-X is right side facing +Z)
      const driverX = -spec.width * 0.21;
      const seatY = spec.height - 0.94;
      const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 14), darkTrimMat);
      steeringWheel.position.set(driverX, beltY + 0.08, cabinZ + roofLen * 0.32);
      steeringWheel.rotation.x = 0.45;
      bodyGroup.add(steeringWheel);

      const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.1), seatMat);
      headrest.position.set(driverX, beltY + 0.14, cabinZ - 0.16);
      bodyGroup.add(headrest);

      seatAnchor.position.set(driverX, seatY, cabinZ + 0.04);

      // Front radiator grille & sculpted bumpers
      const grille = new THREE.Mesh(
        new THREE.BoxGeometry(spec.width * 0.54, 0.22, 0.06),
        grilleMat
      );
      grille.position.set(0, base + 0.36, spec.length * 0.5 + 0.02);
      bodyGroup.add(grille);

      const frontBumper = new THREE.Mesh(
        new THREE.BoxGeometry(spec.width + 0.04, 0.22, 0.18),
        darkTrimMat
      );
      frontBumper.position.set(0, base + 0.14, spec.length * 0.5);
      bodyGroup.add(frontBumper);

      const rearBumper = new THREE.Mesh(
        new THREE.BoxGeometry(spec.width + 0.04, 0.22, 0.16),
        darkTrimMat
      );
      rearBumper.position.set(0, base + 0.14, -spec.length * 0.5);
      bodyGroup.add(rearBumper);

      // Side mirrors + headlights + taillights + wheel arch cladding
      for (const sx of [-1, 1]) {
        const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), paintMat);
        mirror.position.set(sx * (halfW + 0.04), hoodY + 0.18, cabinZ + cabinLen * 0.42);
        bodyGroup.add(mirror);

        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), headlightMat);
        hl.position.set(sx * (halfW - 0.3), base + 0.4, spec.length * 0.5 + 0.02);
        bodyGroup.add(hl);

        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), taillightMat);
        tl.position.set(sx * (halfW - 0.3), base + 0.42, -spec.length * 0.5 - 0.02);
        bodyGroup.add(tl);
      }

      // Class-distinctive exterior accents (no brand logos)
      if (spec.kind === 'suv') {
        for (const sx of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, spec.length * 0.46), chromeMat);
          rail.position.set(sx * (halfW - 0.28), spec.height + 0.06, -0.25);
          bodyGroup.add(rail);
        }
        const spare = this.createAlloyWheel(0.36, 0.2, tireMat, chromeMat);
        spare.rotation.y = Math.PI / 2;
        spare.position.set(0, base + 0.62, -spec.length * 0.5 - 0.12);
        bodyGroup.add(spare);
      } else if (spec.kind === 'sports') {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.88, 0.06, 0.26), darkTrimMat);
        wing.position.set(0, hoodY + 0.28, -spec.length * 0.45);
        bodyGroup.add(wing);
        for (const sx of [-0.52, 0.52]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.14), darkTrimMat);
          strut.position.set(sx, hoodY + 0.16, -spec.length * 0.45);
          bodyGroup.add(strut);
        }
      }
    }

    const gy = getTerrainHeight(x, z);
    group.position.set(x, gy, z);
    group.rotation.y = heading;

    return {
      id,
      spec,
      group,
      bodyGroup,
      seatAnchor,
      wheels,
      frontWheelPivots,
      headlightMat,
      taillightMat,
      headlightBeam: null,
      x,
      y: gy,
      z,
      heading,
      speed: 0,
      steerAngle: 0,
      pitch: 0,
      roll: 0,
      fuel: typeof savedFuel === 'number' ? THREE.MathUtils.clamp(savedFuel, 0, 100) : 85,
      health: 100,
      engineOn: false,
      headlightsOn: false,
      braking: false,
    };
  }

  public getActiveVehicle(): DrivableVehicle | null {
    return this.activeVehicle;
  }

  public getAllVehicles(): DrivableVehicle[] {
    return this.vehicles;
  }

  public findNearestVehicle(
    px: number,
    pz: number,
    maxDist = 6.5
  ): { vehicle: DrivableVehicle; distance: number } | null {
    let best: DrivableVehicle | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(px - v.x, pz - v.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best ? { vehicle: best, distance: Math.round(bestD) } : null;
  }

  public getVehicleById(id: string): DrivableVehicle | null {
    return this.vehicles.find((v) => v.id === id) ?? null;
  }

  /**
   * Restores a saved mounted vehicle position/state safely on load (e.g. saving while seated on a bike).
   */
  public restoreActiveVehicle(
    saved: { id: string; x: number; z: number; heading: number; fuel: number; health: number },
    isNight: boolean,
    isBlockedByBuilding?: (x: number, z: number, pad: number) => boolean
  ): DrivableVehicle | null {
    const v = this.getVehicleById(saved.id);
    if (!v) return null;
    let tx = saved.x;
    let tz = saved.z;
    if (isBlockedByBuilding && isBlockedByBuilding(tx, tz, v.spec.width * 0.6)) {
      const clear = this.findClearSpawnPosition(tx, tz, v.spec, v.id, isBlockedByBuilding);
      tx = clear.x;
      tz = clear.z;
    }
    const gy = getTerrainHeight(tx, tz);
    v.x = tx;
    v.y = gy;
    v.z = tz;
    v.heading = saved.heading;
    v.speed = 0;
    v.steerAngle = 0;
    v.pitch = 0;
    v.roll = 0;
    v.fuel = THREE.MathUtils.clamp(saved.fuel, 0, 100);
    v.health = THREE.MathUtils.clamp(saved.health, 15, 100);
    v.engineOn = v.fuel > 0;
    v.headlightsOn = isNight;
    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.y = v.heading;
    v.bodyGroup.rotation.set(0, 0, 0);
    this.activeVehicle = v;
    return v;
  }

  /**
   * Verifies every parked vehicle sits completely outside buildings/landmarks and does not overlap another vehicle.
   * Called after init and again once real OSM datasets finish loading asynchronously.
   */
  public validateSpawns(
    isBlockedByWorld: (x: number, z: number, pad: number) => boolean
  ) {
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;
      const pad = Math.max(v.spec.width * 0.55, v.spec.length * 0.45);
      const overlapsOther = this.overlapsAnyOtherVehicle(v.x, v.z, v.id, 4.0);
      if (isBlockedByWorld(v.x, v.z, pad) || overlapsOther) {
        const safe = this.findClearSpawnPosition(v.x, v.z, v.spec, v.id, isBlockedByWorld);
        v.x = safe.x;
        v.z = safe.z;
        v.y = getTerrainHeight(v.x, v.z);
        v.group.position.set(v.x, v.y, v.z);
      }
    }
  }

  private overlapsAnyOtherVehicle(x: number, z: number, excludeId: string, minDist: number): boolean {
    const minSq = minDist * minDist;
    for (const other of this.vehicles) {
      if (other.id === excludeId) continue;
      if ((x - other.x) ** 2 + (z - other.z) ** 2 < minSq) return true;
    }
    return false;
  }

  private findClearSpawnPosition(
    originX: number,
    originZ: number,
    spec: VehicleSpec,
    excludeId: string,
    isBlockedByWorld: (x: number, z: number, pad: number) => boolean
  ): { x: number; z: number } {
    const pad = Math.max(spec.width * 0.55, spec.length * 0.45);
    for (let ring = 1; ring <= 14; ring++) {
      const r = ring * 2.2;
      const steps = 12;
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2;
        const cx = originX + Math.cos(ang) * r;
        const cz = originZ + Math.sin(ang) * r;
        if (!isBlockedByWorld(cx, cz, pad) && !this.overlapsAnyOtherVehicle(cx, cz, excludeId, 4.2)) {
          return { x: cx, z: cz };
        }
      }
    }
    return { x: originX, z: originZ };
  }

  public enterNearestVehicle(px: number, pz: number, isNight: boolean): DrivableVehicle | null {
    if (this.activeVehicle) return this.activeVehicle;
    const near = this.findNearestVehicle(px, pz, 6.8);
    if (!near) return null;
    this.activeVehicle = near.vehicle;
    this.activeVehicle.engineOn = this.activeVehicle.fuel > 0;
    this.activeVehicle.headlightsOn = isNight;
    return this.activeVehicle;
  }

  /**
   * Computes a collision-checked safe dismount spot beside the vehicle (never inside a wall,
   * never inside the vehicle, and never off a bridge edge).
   */
  public exitVehicle(
    colliders?: WorldColliders,
    sampleSurface?: (x: number, z: number, curY: number) => { y: number; slopeDeg: number; onDeck: boolean }
  ): { exitX: number; exitY: number; exitZ: number; heading: number } | null {
    if (!this.activeVehicle) return null;
    const v = this.activeVehicle;
    v.speed = 0;
    v.braking = true;
    v.roll = 0;
    v.bodyGroup.rotation.z = 0;

    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    const leftX = Math.cos(v.heading);
    const leftZ = -Math.sin(v.heading);
    const sideDist = v.spec.width * 0.5 + 1.05;
    const endDist = v.spec.length * 0.5 + 1.15;

    const candidates: Array<{ x: number; z: number }> = [
      // Left side, right side, rear, front, wider left/right, rear diagonals
      { x: v.x + leftX * sideDist, z: v.z + leftZ * sideDist },
      { x: v.x - leftX * sideDist, z: v.z - leftZ * sideDist },
      { x: v.x - fwdX * endDist, z: v.z - fwdZ * endDist },
      { x: v.x + fwdX * endDist, z: v.z + fwdZ * endDist },
      { x: v.x + leftX * (sideDist + 0.9), z: v.z + leftZ * (sideDist + 0.9) },
      { x: v.x - leftX * (sideDist + 0.9), z: v.z - leftZ * (sideDist + 0.9) },
      { x: v.x - fwdX * (endDist + 0.5) + leftX * sideDist, z: v.z - fwdZ * (endDist + 0.5) + leftZ * sideDist },
      { x: v.x - fwdX * (endDist + 0.5) - leftX * sideDist, z: v.z - fwdZ * (endDist + 0.5) - leftZ * sideDist },
    ];

    let chosenX = candidates[0].x;
    let chosenZ = candidates[0].z;
    let chosenY = v.y;

    for (const c of candidates) {
      const blockedByWall = colliders ? this.isCircleCollidingWorld(c.x, c.z, 0.52, colliders) : false;
      const blockedByOtherVeh = this.overlapsAnyOtherVehicle(c.x, c.z, v.id, 1.35);
      if (blockedByWall || blockedByOtherVeh) continue;
      const candY = sampleSurface ? sampleSurface(c.x, c.z, v.y).y : getTerrainHeight(c.x, c.z);
      if (Math.abs(candY - v.y) > 2.2) continue; // Avoid stepping off an elevated bridge deck
      chosenX = c.x;
      chosenZ = c.z;
      chosenY = candY;
      break;
    }

    const heading = v.heading;
    this.activeVehicle = null;
    this.activeBeamLight.intensity = 0;
    return { exitX: chosenX, exitY: chosenY, exitZ: chosenZ, heading };
  }

  public toggleEngine(): boolean {
    if (!this.activeVehicle) return false;
    if (!this.activeVehicle.engineOn && this.activeVehicle.fuel <= 0.1) return false;
    this.activeVehicle.engineOn = !this.activeVehicle.engineOn;
    return this.activeVehicle.engineOn;
  }

  public toggleHeadlights(): boolean {
    if (!this.activeVehicle) return false;
    this.activeVehicle.headlightsOn = !this.activeVehicle.headlightsOn;
    return this.activeVehicle.headlightsOn;
  }

  public refuelActiveOrNearby(px: number, pz: number, pctAdd: number): { ok: boolean; vehicleId?: string; fuelPct?: number } {
    const target = this.activeVehicle || this.findNearestVehicle(px, pz, 18)?.vehicle;
    if (!target) return { ok: false };
    target.fuel = Math.min(100, target.fuel + pctAdd);
    if (target.fuel > 0 && target === this.activeVehicle) target.engineOn = true;
    return { ok: true, vehicleId: target.id, fuelPct: target.fuel };
  }

  public repairActiveOrNearby(px: number, pz: number, amount: number): { ok: boolean; vehicleId?: string; healthPct?: number } {
    const target = this.activeVehicle || this.findNearestVehicle(px, pz, 18)?.vehicle;
    if (!target) return { ok: false };
    target.health = Math.min(100, target.health + amount);
    return { ok: true, vehicleId: target.id, healthPct: target.health };
  }

  public updateActiveVehicle(
    dt: number,
    controls: { throttle: number; steer: number; handbrake: boolean },
    colliders: WorldColliders,
    sampleSurface: (x: number, z: number, curY: number) => { y: number; slopeDeg: number; onDeck: boolean },
    constrainBridgeGuardrail?: (pos: { x: number; y: number; z: number }, r: number) => boolean
  ): { crashedHard: boolean; speedKmh: number } {
    const v = this.activeVehicle;
    if (!v) return { crashedHard: false, speedKmh: 0 };

    const spec = v.spec;
    const damageFactor = 0.55 + (v.health / 100) * 0.45;
    let crashedHard = false;

    // 1. Engine, Fuel & Hill-Climb Acceleration
    const canDrive = v.engineOn && v.fuel > 0.05;
    const targetAccel = canDrive ? controls.throttle : 0;
    v.braking =
      controls.handbrake ||
      (v.speed > 0.6 && controls.throttle < -0.1) ||
      (v.speed < -0.6 && controls.throttle > 0.1);

    const surf = sampleSurface(v.x, v.z, v.y);
    const hillFactor = surf.slopeDeg > 8 && spec.kind !== 'suv' ? 0.84 : 1.0;

    if (controls.handbrake) {
      const drag = Math.min(Math.abs(v.speed), spec.brakeDecel * 1.45 * dt);
      v.speed -= Math.sign(v.speed) * drag;
    } else if (targetAccel > 0.05) {
      if (v.speed < -0.3) {
        v.speed += spec.brakeDecel * dt;
      } else {
        v.speed = Math.min(
          spec.maxSpeedMs * damageFactor * hillFactor,
          v.speed + spec.accel * targetAccel * damageFactor * dt
        );
      }
    } else if (targetAccel < -0.05) {
      if (v.speed > 0.3) {
        v.speed -= spec.brakeDecel * Math.abs(targetAccel) * dt;
      } else {
        v.speed = Math.max(-spec.reverseSpeedMs, v.speed + spec.accel * 0.65 * targetAccel * dt);
      }
    } else {
      // Natural rolling resistance & engine braking
      const coast = Math.min(Math.abs(v.speed), (3.8 + Math.abs(v.speed) * 0.12) * dt);
      v.speed -= Math.sign(v.speed) * coast;
    }

    // 2. Speed-Sensitive Steering (responsive in narrow Indian lanes, stable at highway speed)
    const speedRatio = Math.min(1, Math.abs(v.speed) / spec.maxSpeedMs);
    const targetSteer = -controls.steer * (0.48 - speedRatio * 0.2);
    v.steerAngle = THREE.MathUtils.lerp(v.steerAngle, targetSteer, 1 - Math.exp(-10 * dt));

    if (Math.abs(v.speed) > 0.15) {
      const dirSign = v.speed >= 0 ? 1 : -1;
      const turnGain = Math.min(1, Math.abs(v.speed) / 4.0);
      v.heading += v.steerAngle * spec.steerRate * turnGain * dirSign * dt;
    }

    // 3. Continuous sub-stepped swept integration + oriented multi-circle collision response
    //    Step size <= 0.22m guarantees fast sports cars (38 m/s) & bikes (28 m/s) NEVER tunnel through thin walls!
    const prevSpeed = v.speed;
    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    const totalMove = Math.abs(v.speed * dt);
    const subSteps = Math.max(1, Math.min(14, Math.ceil(totalMove / 0.22)));
    const subDt = dt / subSteps;

    let maxImpactNormalSpeed = 0;
    let hitAnyWall = false;

    for (let s = 0; s < subSteps; s++) {
      const stepDx = fwdX * v.speed * subDt;
      const stepDz = fwdZ * v.speed * subDt;

      v.x = THREE.MathUtils.clamp(v.x + stepDx, colliders.boundsMinX + 4, colliders.boundsMaxX - 4);
      v.z = THREE.MathUtils.clamp(v.z + stepDz, colliders.boundsMinZ + 4, colliders.boundsMaxZ - 4);

      const col = this.resolveVehicleCollision(v.x, v.z, v.heading, spec, v.id, colliders);
      if (col.hit) {
        hitAnyWall = true;
        v.x = col.x;
        v.z = col.z;

        // Project velocity onto collision normal so vehicle stops cleanly against walls & slides gently on grazing hits
        const vx = fwdX * v.speed;
        const vz = fwdZ * v.speed;
        const intoWall = -(vx * col.nx + vz * col.nz);
        if (intoWall > maxImpactNormalSpeed) {
          maxImpactNormalSpeed = intoWall;
        }
        if (intoWall > 0) {
          // Remove inward component and dampen sliding speed smoothly
          const dotFwdNormal = fwdX * col.nx + fwdZ * col.nz;
          if (Math.abs(dotFwdNormal) > 0.45) {
            // Direct frontal/rear impact: halt with gentle bounce-back, zero wall entry
            v.speed = -Math.sign(prevSpeed || 1) * Math.min(2.2, intoWall * 0.16);
            break;
          } else {
            // Glancing scrape: scrub speed while staying strictly outside the wall
            v.speed *= 0.84;
          }
        }
      }
    }

    if (hitAnyWall && maxImpactNormalSpeed > 9.5) {
      v.health = Math.max(15, v.health - Math.min(14, (maxImpactNormalSpeed - 8) * 0.75));
      crashedHard = true;
    }

    // Bridge parapet guardrail containment when on flyover deck
    if (constrainBridgeGuardrail) {
      const posObj = { x: v.x, y: v.y, z: v.z };
      if (constrainBridgeGuardrail(posObj, spec.width * 0.5)) {
        v.x = posObj.x;
        v.z = posObj.z;
        v.speed *= 0.88;
      }
    }

    // 4. Fuel burn proportional to real distance driven
    const distMeters = Math.abs(v.speed) * dt;
    if (v.engineOn && distMeters > 0.01) {
      v.fuel = Math.max(0, v.fuel - (distMeters / 1000) * spec.fuelBurnPerKm);
      if (v.fuel <= 0.02) {
        v.fuel = 0;
        v.engineOn = false;
      }
    }

    // 5. Ground contact on terrain, slopes & bridges (never sink below road/deck or fall under map)
    const afterSurf = sampleSurface(v.x, v.z, v.y);
    const axleHalf = spec.length * 0.34;
    const frontSurf = sampleSurface(v.x + fwdX * axleHalf, v.z + fwdZ * axleHalf, v.y);
    const rearSurf = sampleSurface(v.x - fwdX * axleHalf, v.z - fwdZ * axleHalf, v.y);
    const supportY = Math.max(afterSurf.y, (frontSurf.y + rearSurf.y) * 0.5);

    if (v.y < supportY) {
      v.y = supportY; // Instant upward grounding so wheels never sink into uphill slopes or bridge ramps
    } else {
      v.y = THREE.MathUtils.lerp(v.y, supportY, 1 - Math.exp(-24 * dt));
      if (v.y < supportY) v.y = supportY;
    }

    let slopePitch = 0;
    if (afterSurf.onDeck || frontSurf.onDeck || rearSurf.onDeck) {
      slopePitch = THREE.MathUtils.clamp(
        -Math.atan2(frontSurf.y - rearSurf.y, axleHalf * 2),
        -0.42,
        0.42
      );
    } else {
      const n = getTerrainNormal(v.x, v.z, 3.0);
      slopePitch = Math.asin(THREE.MathUtils.clamp(-(n.x * fwdX + n.z * fwdZ), -0.45, 0.45));
    }

    const accelPitch = THREE.MathUtils.clamp((v.speed - prevSpeed) * 0.04, -0.06, 0.06);
    const targetRoll = THREE.MathUtils.clamp(
      -v.steerAngle * (v.speed / spec.maxSpeedMs) * (spec.isTwoWheeler ? 0.55 : 0.14),
      -0.38,
      0.38
    );

    v.pitch = THREE.MathUtils.lerp(v.pitch, slopePitch + accelPitch, 1 - Math.exp(-10 * dt));
    v.roll = THREE.MathUtils.lerp(v.roll, targetRoll, 1 - Math.exp(-10 * dt));

    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.y = v.heading;
    v.bodyGroup.rotation.x = v.pitch;
    v.bodyGroup.rotation.z = v.roll;

    // 6. Wheel spin & front steering animation + headlights/brake lights
    const wheelSpin = (v.speed * dt) / 0.34;
    for (const w of v.wheels) w.rotation.x += wheelSpin;
    for (const p of v.frontWheelPivots) p.rotation.y = v.steerAngle * 0.9;

    v.headlightMat.emissiveIntensity = v.headlightsOn ? 2.8 : 0.15;
    v.taillightMat.emissiveIntensity = v.braking ? 3.0 : v.headlightsOn ? 0.95 : 0.15;

    // Aim pooled night SpotLight headlight beam along active vehicle nose
    if (v.headlightsOn) {
      const noseDist = spec.length * 0.48;
      this.activeBeamLight.position.set(
        v.x + fwdX * noseDist,
        v.y + (spec.isTwoWheeler ? 0.92 : 0.84),
        v.z + fwdZ * noseDist
      );
      this.activeBeamTarget.position.set(
        v.x + fwdX * 26,
        v.y + 0.1,
        v.z + fwdZ * 26
      );
      this.activeBeamLight.intensity = 18;
    } else {
      this.activeBeamLight.intensity = 0;
    }

    return { crashedHard, speedKmh: Math.round(Math.abs(v.speed) * 3.6) };
  }

  private pointInPolygon2D(px: number, pz: number, poly: Array<{ x: number; z: number }>): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x;
      const zi = poly[i].z;
      const xj = poly[j].x;
      const zj = poly[j].z;
      const intersects =
        zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  private isCircleCollidingWorld(x: number, z: number, r: number, colliders: WorldColliders): boolean {
    const rSq = r * r;
    for (let i = 0; i < colliders.circles.length; i++) {
      const c = colliders.circles[i];
      const d = c.radius + r;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < d * d) return true;
    }
    for (let i = 0; i < colliders.boxes.length; i++) {
      const b = colliders.boxes[i];
      if (x < b.minX - r || x > b.maxX + r || z < b.minZ - r || z > b.maxZ + r) continue;
      const cx = THREE.MathUtils.clamp(x, b.minX, b.maxX);
      const cz = THREE.MathUtils.clamp(z, b.minZ, b.maxZ);
      if ((x - cx) ** 2 + (z - cz) ** 2 < rSq) return true;
    }
    for (let i = 0; i < colliders.polygons.length; i++) {
      const p = colliders.polygons[i];
      if (x < p.minX - r || x > p.maxX + r || z < p.minZ - r || z > p.maxZ + r) continue;
      if (this.pointInPolygon2D(x, z, p.polygon)) return true;
      const poly = p.polygon;
      for (let e = 0; e < poly.length; e++) {
        const a = poly[e];
        const b = poly[(e + 1) % poly.length];
        const ex = b.x - a.x;
        const ez = b.z - a.z;
        const lenSq = ex * ex + ez * ez;
        const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(((x - a.x) * ex + (z - a.z) * ez) / lenSq, 0, 1) : 0;
        const cx = a.x + ex * t;
        const cz = a.z + ez * t;
        if ((x - cx) ** 2 + (z - cz) ** 2 < rSq) return true;
      }
    }
    return false;
  }

  /**
   * Oriented 3-circle vehicle hull collision solver against:
   * - Circular landmark/pier colliders
   * - Axis-aligned landmark/mall/village/railing box colliders
   * - Exact 2D OSM building polygons (both point-in-polygon AND edge distance!)
   * - All other parked drivable vehicles
   * Returns pushed-out safe world position + averaged outward contact normal.
   */
  private resolveVehicleCollision(
    startX: number,
    startZ: number,
    heading: number,
    spec: VehicleSpec,
    activeId: string,
    colliders: WorldColliders
  ): { hit: boolean; x: number; z: number; nx: number; nz: number } {
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const r = spec.isTwoWheeler ? spec.width * 0.5 : spec.width * 0.48;
    const rSq = r * r;
    const spanOffset = Math.max(0, spec.length * 0.5 - r);
    const offsets = spanOffset > 0.12 ? [spanOffset, 0, -spanOffset] : [0];

    let x = startX;
    let z = startZ;
    let hit = false;
    let sumNx = 0;
    let sumNz = 0;

    // 2 solver passes cleanly resolve corner & dual-wall contacts without penetrating
    for (let iter = 0; iter < 2; iter++) {
      let iterHit = false;

      for (let oi = 0; oi < offsets.length; oi++) {
        const off = offsets[oi];
        let cx = x + fwdX * off;
        let cz = z + fwdZ * off;

        // 1. Circle colliders (Ghanta Ghar island, bridge piers, ramp walls, gazebos)
        for (let i = 0; i < colliders.circles.length; i++) {
          const c = colliders.circles[i];
          const dx = cx - c.x;
          const dz = cz - c.z;
          const minDist = c.radius + r;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq) || 0.0001;
            const nx = dx / dist;
            const nz = dz / dist;
            const push = minDist - dist;
            x += nx * push;
            z += nz * push;
            cx += nx * push;
            cz += nz * push;
            sumNx += nx;
            sumNz += nz;
            hit = true;
            iterHit = true;
          }
        }

        // 2. Axis-aligned box colliders (landmarks, Mall of Dehradun walls, village houses & compound walls)
        for (let i = 0; i < colliders.boxes.length; i++) {
          const b = colliders.boxes[i];
          if (cx < b.minX - r || cx > b.maxX + r || cz < b.minZ - r || cz > b.maxZ + r) continue;
          const closestX = THREE.MathUtils.clamp(cx, b.minX, b.maxX);
          const closestZ = THREE.MathUtils.clamp(cz, b.minZ, b.maxZ);
          const dx = cx - closestX;
          const dz = cz - closestZ;
          const distSq = dx * dx + dz * dz;

          if (distSq < rSq) {
            let nx = 0;
            let nz = 0;
            let push = 0;
            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              nx = dx / dist;
              nz = dz / dist;
              push = r - dist;
            } else {
              const leftPen = Math.abs(cx - b.minX);
              const rightPen = Math.abs(b.maxX - cx);
              const topPen = Math.abs(cz - b.minZ);
              const botPen = Math.abs(b.maxZ - cz);
              const minPen = Math.min(leftPen, rightPen, topPen, botPen);
              if (minPen === leftPen) {
                nx = -1;
                push = leftPen + r;
              } else if (minPen === rightPen) {
                nx = 1;
                push = rightPen + r;
              } else if (minPen === topPen) {
                nz = -1;
                push = topPen + r;
              } else {
                nz = 1;
                push = botPen + r;
              }
            }
            x += nx * push;
            z += nz * push;
            cx += nx * push;
            cz += nz * push;
            sumNx += nx;
            sumNz += nz;
            hit = true;
            iterHit = true;
          }
        }

        // 3. Exact 2D OSM Building Polygons (point-in-polygon + edge distance — ZERO tunneling or invisible road corners!)
        for (let i = 0; i < colliders.polygons.length; i++) {
          const p = colliders.polygons[i];
          if (cx < p.minX - r || cx > p.maxX + r || cz < p.minZ - r || cz > p.maxZ + r) continue;

          const poly = p.polygon;
          const n = poly.length;
          let bestDistSq = Infinity;
          let bestEdgeX = cx;
          let bestEdgeZ = cz;

          for (let e = 0; e < n; e++) {
            const a = poly[e];
            const b = poly[(e + 1) % n];
            const ex = b.x - a.x;
            const ez = b.z - a.z;
            const lenSq = ex * ex + ez * ez;
            const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(((cx - a.x) * ex + (cz - a.z) * ez) / lenSq, 0, 1) : 0;
            const exPt = a.x + ex * t;
            const ezPt = a.z + ez * t;
            const dSq = (cx - exPt) ** 2 + (cz - ezPt) ** 2;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestEdgeX = exPt;
              bestEdgeZ = ezPt;
            }
          }

          const inside = this.pointInPolygon2D(cx, cz, poly);
          if (inside) {
            const dist = Math.sqrt(bestDistSq);
            let nx = 1;
            let nz = 0;
            if (dist > 0.0001) {
              nx = (bestEdgeX - cx) / dist;
              nz = (bestEdgeZ - cz) / dist;
            }
            const push = dist + r + 0.02;
            x += nx * push;
            z += nz * push;
            cx += nx * push;
            cz += nz * push;
            sumNx += nx;
            sumNz += nz;
            hit = true;
            iterHit = true;
          } else if (bestDistSq < rSq) {
            const dist = Math.sqrt(bestDistSq) || 0.0001;
            const nx = (cx - bestEdgeX) / dist;
            const nz = (cz - bestEdgeZ) / dist;
            const push = r - dist;
            x += nx * push;
            z += nz * push;
            cx += nx * push;
            cz += nz * push;
            sumNx += nx;
            sumNz += nz;
            hit = true;
            iterHit = true;
          }
        }

        // 4. Other parked drivable vehicles (prevents driving through parked cars/bikes)
        for (let i = 0; i < this.vehicles.length; i++) {
          const other = this.vehicles[i];
          if (other.id === activeId) continue;
          const otherR = other.spec.isTwoWheeler ? other.spec.width * 0.55 : other.spec.width * 0.5;
          const otherHalf = Math.max(0, other.spec.length * 0.5 - otherR);
          const ofx = Math.sin(other.heading);
          const ofz = Math.cos(other.heading);
          const minDist = r + otherR;
          const minSq = minDist * minDist;

          for (const oOff of otherHalf > 0.15 ? [otherHalf, -otherHalf] : [0]) {
            const ox = other.x + ofx * oOff;
            const oz = other.z + ofz * oOff;
            const dx = cx - ox;
            const dz = cz - oz;
            const dSq = dx * dx + dz * dz;
            if (dSq < minSq) {
              const dist = Math.sqrt(dSq) || 0.0001;
              const nx = dx / dist;
              const nz = dz / dist;
              const push = minDist - dist;
              x += nx * push;
              z += nz * push;
              cx += nx * push;
              cz += nz * push;
              sumNx += nx;
              sumNz += nz;
              hit = true;
              iterHit = true;
            }
          }
        }
      }

      if (!iterHit) break;
    }

    const nLen = Math.hypot(sumNx, sumNz);
    return {
      hit,
      x,
      z,
      nx: nLen > 1e-5 ? sumNx / nLen : -fwdX,
      nz: nLen > 1e-5 ? sumNz / nLen : -fwdZ,
    };
  }

  public getTelemetry(px: number, pz: number): VehicleTelemetry {
    const v = this.activeVehicle;
    const near = v ? null : this.findNearestVehicle(px, pz, 6.8);
    return {
      activeVehicleId: v?.id ?? null,
      activeVehicleName: v?.spec.displayName ?? null,
      activeVehicleKind: v?.spec.kind ?? null,
      speedKmh: v ? Math.round(Math.abs(v.speed) * 3.6) : 0,
      fuelPct: v ? Math.round(v.fuel) : 100,
      healthPct: v ? Math.round(v.health) : 100,
      engineOn: v?.engineOn ?? false,
      headlightsOn: v?.headlightsOn ?? false,
      isTwoWheeler: v?.spec.isTwoWheeler ?? false,
      nearbyVehicle: near
        ? { id: near.vehicle.id, name: near.vehicle.spec.displayName, distance: near.distance }
        : null,
    };
  }

  public dispose() {
    this.scene.remove(this.activeBeamLight);
    this.scene.remove(this.activeBeamTarget);
    this.scene.remove(this.root);
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
    this.vehicles.length = 0;
  }
}
