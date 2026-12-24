import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { ColliderBox } from './player';
import { ProceduralTextures } from './textures';
import { buildSignboardMesh, disposeOwnedSignboardResources } from './signboards';

export interface MallSurfaceSample {
  insideMall: boolean;
  floorY: number;
  floorLevel: 0 | 1;
  onEscalator: boolean;
  nearElevator: boolean;
  zoneName: string;
}

interface MallNpc {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  role: 'shopper' | 'security' | 'cleaner';
  floor: 0 | 1;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  phase: number;
}

const MALL_ORIGIN = latLonToWorld(30.26688, 78.08219);

/**
 * Step 13: Enterable Mall of Dehradun Experience (Verified coordinates 30.26688°N, 78.08219°E).
 * - Distance-streamed exterior + 2-level navigable interior (< 260m) with automatic sliding glass doors
 *   so players walk smoothly inside/outside without teleport glitches.
 * - Includes parking lot & crosswalks, Ground Floor atrium & clearly fictional retail shops,
 *   working sloped escalators + interactive glass elevator, Level 1 Food Court & Valley Multiplex Cinema lobby,
 *   indoor lighting, wall colliders, and mall NPCs (shoppers, security staff, cleaning staff).
 */
export class MallInteriorManager {
  private readonly scene: THREE.Scene;
  private readonly textures: ProceduralTextures;
  private readonly root = new THREE.Group();

  public readonly centerX = MALL_ORIGIN.x;
  public readonly centerZ = MALL_ORIGIN.z;
  public readonly baseY: number;
  private readonly level1Height = 5.4;

  private built = false;
  private readonly collidersL0: ColliderBox[] = [];
  private readonly collidersL1: ColliderBox[] = [];
  private leftDoorMesh: THREE.Mesh | null = null;
  private rightDoorMesh: THREE.Mesh | null = null;
  private doorOpenAmount = 0;

  private elevatorCar: THREE.Group | null = null;
  private elevatorTargetFloor: 0 | 1 = 0;
  private elevatorCurrentY = 0;

  private readonly mallNpcs: MallNpc[] = [];

  constructor(scene: THREE.Scene, textures: ProceduralTextures) {
    this.scene = scene;
    this.textures = textures;
    this.baseY = getTerrainHeight(this.centerX, this.centerZ);
    this.root.position.set(this.centerX, this.baseY, this.centerZ);
    this.scene.add(this.root);
  }

  public isPlayerInside(px: number, pz: number): boolean {
    const lx = px - this.centerX;
    const lz = pz - this.centerZ;
    return lx >= -28 && lx <= 28 && lz >= -20 && lz <= 12;
  }

  public toggleElevator(): { movedToFloor: 0 | 1; targetY: number } {
    this.elevatorTargetFloor = this.elevatorTargetFloor === 0 ? 1 : 0;
    return {
      movedToFloor: this.elevatorTargetFloor,
      targetY: this.baseY + (this.elevatorTargetFloor === 1 ? this.level1Height : 0.12),
    };
  }

  /**
   * Computes exact multi-level floor height inside Mall of Dehradun:
   * - Ground floor (0.12m) across full footprint
   * - Sloped Escalators at x in [-7..-4] (up) and [4..7] (down), z in [-10..4] smoothly ramping 0 -> +5.4m
   * - Upper Floor mezzanine corridors around central atrium opening
   * - Interactive glass elevator shaft at x in [-2..2], z in [-18..-14]
   */
  public sampleFloor(px: number, pz: number, currentY: number): MallSurfaceSample {
    const lx = px - this.centerX;
    const lz = pz - this.centerZ;

    if (lx < -29 || lx > 29 || lz < -21 || lz > 13) {
      return {
        insideMall: false,
        floorY: getTerrainHeight(px, pz),
        floorLevel: 0,
        onEscalator: false,
        nearElevator: false,
        zoneName: '',
      };
    }

    const relY = currentY - this.baseY;
    const nearElevator = Math.abs(lx) <= 3.2 && lz >= -19 && lz <= -13.2;

    // Working Sloped Escalators (Left = x in [-7.6, -4.4], Right = x in [4.4, 7.6], z in [-10, 4])
    const onLeftEsc = lx >= -7.6 && lx <= -4.4 && lz >= -10.5 && lz <= 4.5;
    const onRightEsc = lx >= 4.4 && lx <= 7.6 && lz >= -10.5 && lz <= 4.5;
    if (onLeftEsc || onRightEsc) {
      const t = THREE.MathUtils.clamp((4.0 - lz) / 14.0, 0, 1);
      const escY = this.baseY + 0.12 + t * (this.level1Height - 0.12);
      if (Math.abs(currentY - escY) < 2.2) {
        return {
          insideMall: true,
          floorY: escY,
          floorLevel: t > 0.55 ? 1 : 0,
          onEscalator: true,
          nearElevator: false,
          zoneName: 'Mall Escalator',
        };
      }
    }

    // Level 1 Upper Floor (Mezzanine ring around open central atrium x in [-9..9], z in [-8..4])
    const inAtriumVoid = Math.abs(lx) < 8.5 && lz > -9.5 && lz < 4.5;
    if (relY >= this.level1Height - 1.5 && !inAtriumVoid) {
      let zoneName = 'Mall of Dehradun · Level 1';
      if (lz < -10) zoneName = 'Doon Spice Food Court (Fictional)';
      else if (lx < -10) zoneName = 'Level 1 Retail Gallery';
      else if (lx > 10) zoneName = 'Valley Multiplex Cinema Lobby';
      return {
        insideMall: true,
        floorY: this.baseY + this.level1Height,
        floorLevel: 1,
        onEscalator: false,
        nearElevator,
        zoneName,
      };
    }

    // Ground Floor
    let zoneName = 'Mall of Dehradun · Main Atrium';
    if (lx < -12) zoneName = 'Ground Retail Wing (Fictional Tenants)';
    else if (lx > 12) zoneName = 'Electronics & Cafe Wing (Fictional Tenants)';
    else if (nearElevator) zoneName = 'Atrium Glass Elevator [Press E]';

    return {
      insideMall: true,
      floorY: this.baseY + 0.12,
      floorLevel: 0,
      onEscalator: false,
      nearElevator,
      zoneName,
    };
  }

  public appendActiveColliders(
    px: number,
    pz: number,
    playerY: number,
    outBoxes: ColliderBox[],
    isVehicle = false
  ) {
    if (Math.abs(px - this.centerX) > 54 || Math.abs(pz - this.centerZ) > 50) return;
    if (!this.built) {
      this.buildMall();
      this.built = true;
    }
    const isUpper = playerY - this.baseY >= this.level1Height - 1.4;
    const list = isUpper ? this.collidersL1 : this.collidersL0;
    for (const b of list) outBoxes.push(b);
    // Keep pedestrian glass sliding doors walkable on foot, but block vehicles from driving inside the indoor mall lobby
    if (isVehicle && !isUpper) {
      outBoxes.push({
        minX: this.centerX - 4.0,
        maxX: this.centerX + 4.0,
        minZ: this.centerZ + 11.7,
        maxZ: this.centerZ + 12.7,
        label: 'Mall of Dehradun Pedestrian Entrance',
      });
    }
  }

  public update(dt: number, playerX: number, playerY: number, playerZ: number) {
    const dist = Math.hypot(playerX - this.centerX, playerZ - this.centerZ);

    if (dist <= 260 && !this.built) {
      this.buildMall();
      this.built = true;
    } else if (dist > 340 && this.built) {
      this.clearMall();
      this.built = false;
    }

    if (!this.built) return;

    // 1. Automatic sliding glass entrance doors (smooth open when player approaches z ~ +12)
    const lx = playerX - this.centerX;
    const lz = playerZ - this.centerZ;
    const nearEntrance = Math.abs(lx) < 6.5 && Math.abs(lz - 12) < 6.0;
    const targetOpen = nearEntrance ? 1 : 0;
    this.doorOpenAmount = THREE.MathUtils.lerp(this.doorOpenAmount, targetOpen, 1 - Math.exp(-8 * dt));
    if (this.leftDoorMesh && this.rightDoorMesh) {
      this.leftDoorMesh.position.x = -1.6 - this.doorOpenAmount * 2.4;
      this.rightDoorMesh.position.x = 1.6 + this.doorOpenAmount * 2.4;
    }

    // 2. Smooth glass elevator motion
    const targetElevY = this.elevatorTargetFloor === 1 ? this.level1Height : 0.12;
    this.elevatorCurrentY = THREE.MathUtils.lerp(
      this.elevatorCurrentY,
      targetElevY,
      1 - Math.exp(-3.5 * dt)
    );
    if (this.elevatorCar) {
      this.elevatorCar.position.y = this.elevatorCurrentY;
    }

    // 3. Animate indoor Mall NPCs (shoppers, security guards, cleaning staff)
    if (dist < 130) {
      for (const npc of this.mallNpcs) {
        const dx = npc.targetX - npc.x;
        const dz = npc.targetZ - npc.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.8) {
          if (npc.role === 'security') {
            npc.targetX = npc.x > 0 ? 5.5 : -5.5;
            npc.targetZ = 9.2;
          } else {
            npc.targetX = (Math.random() - 0.5) * 28;
            npc.targetZ = npc.floor === 1 ? -15 + Math.random() * 5 : -8 + Math.random() * 14;
          }
        } else if (npc.role !== 'security') {
          const spd = npc.role === 'cleaner' ? 0.9 : 1.25;
          npc.x += (dx / d) * spd * dt;
          npc.z += (dz / d) * spd * dt;
          npc.group.rotation.y = Math.atan2(dx, dz);
          npc.phase += dt * 6.5;
          npc.leftLeg.rotation.x = Math.sin(npc.phase) * 0.42;
          npc.rightLeg.rotation.x = -Math.sin(npc.phase) * 0.42;
        }
        const floorY = npc.floor === 1 ? this.level1Height : 0.12;
        npc.group.position.set(npc.x, floorY, npc.z);
      }
    }
  }

  private buildMall() {
    this.collidersL0.length = 0;
    this.collidersL1.length = 0;

    const addWorldCollider = (
      list: ColliderBox[],
      cx: number,
      cz: number,
      w: number,
      d: number,
      label: string
    ) => {
      list.push({
        minX: this.centerX + cx - w * 0.5,
        maxX: this.centerX + cx + w * 0.5,
        minZ: this.centerZ + cz - d * 0.5,
        maxZ: this.centerZ + cz + d * 0.5,
        label,
      });
    };

    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xeee9df, roughness: 0.32, metalness: 0.08 });
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.plaster, color: 0xf4efe6, roughness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xa6d8f0,
      roughness: 0.15,
      metalness: 0.25,
      transparent: true,
      opacity: 0.48,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x7b8794, roughness: 0.38, metalness: 0.65 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a63a, roughness: 0.3, metalness: 0.78 });
    const asphaltMat = new THREE.MeshStandardMaterial({ map: this.textures.asphalt, roughness: 0.88 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    const foodCourtMat = new THREE.MeshStandardMaterial({ color: 0xd97724, roughness: 0.65 });
    const cinemaMat = new THREE.MeshStandardMaterial({ color: 0x7c2d2d, roughness: 0.6 });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.8 });

    const addBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      cast = true
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      this.root.add(m);
      return m;
    };

    // 1. Exterior Marked Parking Lot & Pedestrian Crosswalks (South Forecourt z in [13..42])
    addBox(74, 0.12, 34, 0, 0.06, 28, asphaltMat, false);
    for (let px = -26; px <= 26; px += 6.5) {
      addBox(0.24, 0.14, 6.2, px, 0.08, 32, stripeMat, false);
    }
    // Pedestrian zebra crossing directly in front of main entrance doors
    for (let zx = -4.5; zx <= 4.5; zx += 1.5) {
      addBox(0.7, 0.15, 3.6, zx, 0.08, 17, stripeMat, false);
    }

    // 2. Ground Floor Marble Slab & Exterior Cantilever Canopy
    addBox(58, 0.24, 34, 0, 0.0, -4, marbleMat, false);
    addBox(24, 0.9, 8.5, 0, 5.4, 15.5, steelMat);
    const mallTitle = buildSignboardMesh({
      title: 'MALL OF DEHRADUN',
      subtitle: 'ENTERABLE ATRIUM · FICTIONAL TENANTS',
      style: 'hotel',
      width: 11.5,
      height: 1.8,
      withPosts: false,
    });
    mallTitle.position.set(0, 11.8, 13.4);
    this.root.add(mallTitle);

    // 3. Outer Perimeter Walls (leaving open 7m entrance portal at front center z = +12)
    // Back wall (North z = -20.5)
    addBox(58, 12.2, 0.8, 0, 6.1, -20.5, wallMat);
    addWorldCollider(this.collidersL0, 0, -20.5, 58, 1.0, 'Mall North Wall');
    addWorldCollider(this.collidersL1, 0, -20.5, 58, 1.0, 'Mall North Wall');

    // West & East Side Walls
    addBox(0.8, 12.2, 33, -28.6, 6.1, -4, wallMat);
    addBox(0.8, 12.2, 33, 28.6, 6.1, -4, wallMat);
    addWorldCollider(this.collidersL0, -28.6, -4, 1.0, 33, 'Mall West Wall');
    addWorldCollider(this.collidersL0, 28.6, -4, 1.0, 33, 'Mall East Wall');
    addWorldCollider(this.collidersL1, -28.6, -4, 1.0, 33, 'Mall West Wall');
    addWorldCollider(this.collidersL1, 28.6, -4, 1.0, 33, 'Mall East Wall');

    // Front Glass Curtain Facade (Left & Right wings flanking the 7m automatic sliding door opening)
    addBox(25, 12.2, 0.6, -16.2, 6.1, 12.2, glassMat, false);
    addBox(25, 12.2, 0.6, 16.2, 6.1, 12.2, glassMat, false);
    addBox(8.2, 7.6, 0.6, 0, 8.4, 12.2, glassMat, false);
    addWorldCollider(this.collidersL0, -16.2, 12.2, 25, 1.0, 'Mall Front Facade');
    addWorldCollider(this.collidersL0, 16.2, 12.2, 25, 1.0, 'Mall Front Facade');
    addWorldCollider(this.collidersL1, 0, 12.2, 58, 1.0, 'Mall Upper Front Glass');

    // Automatic Sliding Glass Doors
    this.leftDoorMesh = addBox(3.2, 4.4, 0.16, -1.6, 2.3, 12.1, glassMat, false);
    this.rightDoorMesh = addBox(3.2, 4.4, 0.16, 1.6, 2.3, 12.1, glassMat, false);

    // Roof Skylight Framing
    addBox(58.5, 0.5, 10, 0, 12.3, -16, steelMat, false);
    addBox(58.5, 0.5, 8, 0, 12.3, 9, steelMat, false);
    addBox(16, 0.5, 16, -21, 12.3, -3, steelMat, false);
    addBox(16, 0.5, 16, 21, 12.3, -3, steelMat, false);
    addBox(26, 0.16, 18, 0, 12.35, -3, glassMat, false); // Translucent atrium skylight

    // 4. Level 1 Upper Mezzanine Slabs (leaving open central atrium x in [-8.5..8.5], z in [-9.5..4.5])
    addBox(57, 0.35, 10.5, 0, this.level1Height - 0.18, -15, marbleMat, false); // North Food Court Deck
    addBox(57, 0.35, 7.5, 0, this.level1Height - 0.18, 8.2, marbleMat, false); // South Overlook Deck
    addBox(19.5, 0.35, 15, -18.5, this.level1Height - 0.18, -2.5, marbleMat, false); // West Gallery
    addBox(19.5, 0.35, 15, 18.5, this.level1Height - 0.18, -2.5, marbleMat, false); // East Gallery

    // Glass Atrium Balustrades on Level 1
    addBox(18, 1.1, 0.16, 0, this.level1Height + 0.55, -9.6, glassMat, false);
    addBox(18, 1.1, 0.16, 0, this.level1Height + 0.55, 4.4, glassMat, false);
    addBox(0.16, 1.1, 14, -8.6, this.level1Height + 0.55, -2.6, glassMat, false);
    addBox(0.16, 1.1, 14, 8.6, this.level1Height + 0.55, -2.6, glassMat, false);

    // 5. Working Sloped Escalators (Left x=-6, Right x=+6, z from +4 up to -10)
    for (const ex of [-6, 6]) {
      const escLen = Math.hypot(14, this.level1Height);
      const escPitch = Math.atan2(this.level1Height, 14);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.32, escLen), steelMat);
      ramp.position.set(ex, this.level1Height * 0.5, -3);
      ramp.rotation.x = escPitch;
      ramp.receiveShadow = true;
      this.root.add(ramp);

      for (const s of [-1.25, 1.25]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, escLen), glassMat);
        rail.position.set(ex + s, this.level1Height * 0.5 + 0.55, -3);
        rail.rotation.x = escPitch;
        this.root.add(rail);
      }
    }

    // 6. Interactive Panoramic Glass Elevator at North Atrium (x=0, z=-16)
    for (const px of [-2.0, 2.0]) {
      addBox(0.24, 11.8, 0.24, px, 6.0, -14.2, steelMat, false);
      addBox(0.24, 11.8, 0.24, px, 6.0, -17.8, steelMat, false);
    }
    this.elevatorCar = new THREE.Group();
    this.elevatorCar.position.set(0, 0.12, -16);
    const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 3.2), goldMat);
    cabFloor.position.y = 0.1;
    this.elevatorCar.add(cabFloor);
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.8, 3.1), glassMat);
    cabGlass.position.y = 1.5;
    this.elevatorCar.add(cabGlass);
    this.root.add(this.elevatorCar);

    // 7. Clearly Fictional Placeholder Tenant Storefronts & Counters (Ground & Level 1)
    const buildCounter = (
      title: string,
      sub: string,
      x: number,
      y: number,
      z: number,
      rotY: number,
      mat: THREE.Material,
      colList: ColliderBox[]
    ) => {
      addBox(8.5, 4.4, 5.0, x, y + 2.2, z, mat);
      const sign = buildSignboardMesh({
        title,
        subtitle: sub,
        style: 'shop',
        width: 5.2,
        height: 0.9,
        withPosts: false,
      });
      sign.position.set(x + Math.sin(rotY) * 2.65, y + 3.7, z + Math.cos(rotY) * 2.65);
      sign.rotation.y = rotY;
      this.root.add(sign);
      addWorldCollider(colList, x, z, 8.6, 5.2, title);
    };

    // Ground floor retail counters (left & right wings)
    buildCounter('Garhwal Fashion House', 'FICTIONAL TENANT · [E] SHOP', -22, 0.12, -8, Math.PI / 2, wallMat, this.collidersL0);
    buildCounter('Doon Hyper Mart', 'FICTIONAL TENANT · [E] SHOP', -22, 0.12, 2, Math.PI / 2, wallMat, this.collidersL0);
    buildCounter('Summit Electronics', 'FICTIONAL TENANT · [E] SHOP', 22, 0.12, -8, -Math.PI / 2, wallMat, this.collidersL0);
    buildCounter('Himalayan Brew Cafe', 'FICTIONAL TENANT · [E] CAFE', 22, 0.12, 2, -Math.PI / 2, foodCourtMat, this.collidersL0);

    // Level 1 Food Court & Valley Multiplex Cinema
    buildCounter('Doon Spice Food Court', 'FICTIONAL FOOD COURT · [E]', 0, this.level1Height, -18, 0, foodCourtMat, this.collidersL1);
    buildCounter('Valley Multiplex Cinema', 'FICTIONAL CINEMA · [E] TICKETS', 22, this.level1Height, -2, -Math.PI / 2, cinemaMat, this.collidersL1);

    // Atrium benches & warm indoor ceiling lights
    for (const bx of [-11, 11]) {
      addBox(2.4, 0.55, 0.8, bx, 0.4, 2, benchMat);
      addBox(2.4, 0.55, 0.8, bx, 0.4, -7, benchMat);
    }

    const indoorLightA = new THREE.PointLight(0xfff4df, 18, 48, 1.3);
    indoorLightA.position.set(0, 9.8, -2);
    this.root.add(indoorLightA);

    const indoorLightB = new THREE.PointLight(0xffe7c2, 12, 36, 1.4);
    indoorLightB.position.set(-16, 4.4, -3);
    this.root.add(indoorLightB);

    const indoorLightC = new THREE.PointLight(0xffe7c2, 12, 36, 1.4);
    indoorLightC.position.set(16, 4.4, -3);
    this.root.add(indoorLightC);

    // 8. Spawn Indoor Mall Staff & Shoppers (shoppers, security guards, cleaning staff)
    this.mallNpcs.length = 0;
    const npcSpecs: Array<{ role: MallNpc['role']; floor: 0 | 1; x: number; z: number; color: number }> = [
      { role: 'security', floor: 0, x: -5.5, z: 9.2, color: 0x1e3a5f },
      { role: 'security', floor: 0, x: 5.5, z: 9.2, color: 0x1e3a5f },
      { role: 'cleaner', floor: 0, x: -11, z: -2, color: 0xf59e0b },
      { role: 'shopper', floor: 0, x: -14, z: 3, color: 0xc93b5b },
      { role: 'shopper', floor: 0, x: 13, z: -5, color: 0x2a9d8f },
      { role: 'shopper', floor: 1, x: -6, z: -13, color: 0x6b4a7a },
      { role: 'shopper', floor: 1, x: 9, z: -12, color: 0xd97724 },
    ];
    for (const s of npcSpecs) {
      const g = new THREE.Group();
      const topMat = new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.72 });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.85 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xc28661, roughness: 0.72 });

      const legGeo = new THREE.BoxGeometry(0.15, 0.72, 0.16);
      legGeo.translate(0, -0.36, 0);
      const lLeg = new THREE.Mesh(legGeo, legMat);
      lLeg.position.set(-0.11, 0.74, 0);
      const rLeg = new THREE.Mesh(legGeo, legMat);
      rLeg.position.set(0.11, 0.74, 0);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.24), topMat);
      torso.position.y = 1.04;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.24), skinMat);
      head.position.y = 1.48;
      g.add(lLeg, rLeg, torso, head);
      g.position.set(s.x, s.floor === 1 ? this.level1Height : 0.12, s.z);
      this.root.add(g);

      this.mallNpcs.push({
        group: g,
        leftLeg: lLeg,
        rightLeg: rLeg,
        role: s.role,
        floor: s.floor,
        x: s.x,
        z: s.z,
        targetX: s.x,
        targetZ: s.z,
        phase: Math.random() * 6,
      });
    }
  }

  private clearMall() {
    disposeOwnedSignboardResources(this.root);
    while (this.root.children.length > 0) {
      const child = this.root.children[0];
      this.root.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
    }
    this.leftDoorMesh = null;
    this.rightDoorMesh = null;
    this.elevatorCar = null;
    this.mallNpcs.length = 0;
  }

  public dispose() {
    this.clearMall();
    this.scene.remove(this.root);
  }
}
