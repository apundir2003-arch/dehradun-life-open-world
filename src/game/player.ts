import * as THREE from 'three';
import { ProceduralTextures } from './textures';

export type TravelMode = 'foot' | 'cruise' | 'glide';

export type CharacterAnimState = 'idle' | 'walk' | 'run' | 'jump' | 'land' | 'interact';

export interface SurfaceSample {
  y: number;
  slopeDeg?: number;
  normalX?: number;
  normalZ?: number;
  onDeck?: boolean;
}

export interface MovementConfig {
  walkSpeed: number;
  sprintSpeed: number;
  walkAccel: number;
  sprintAccel: number;
  decel: number;
  turnSpeed: number;
  jumpVelocity: number;
  gravity: number;
  staminaEnabled: boolean;
  staminaMax: number;
  staminaDrainPerSec: number;
  staminaWalkRegenPerSec: number;
  staminaIdleRegenPerSec: number;
  staminaResumeThreshold: number;
}

export const DEFAULT_MOVEMENT_CONFIG: MovementConfig = {
  walkSpeed: 4.5,
  sprintSpeed: 8.0,
  walkAccel: 11.0,
  sprintAccel: 7.2,
  decel: 9.5,
  turnSpeed: 11.5,
  jumpVelocity: 8.4,
  gravity: 22.0,
  staminaEnabled: true,
  staminaMax: 100,
  staminaDrainPerSec: 24,
  staminaWalkRegenPerSec: 16,
  staminaIdleRegenPerSec: 26,
  staminaResumeThreshold: 15,
};

export interface PlayerMovementSnapshot {
  animState: CharacterAnimState;
  horizontalSpeed: number;
  isMoving: boolean;
  isSprinting: boolean;
  isGrounded: boolean;
  stamina: number;
  staminaMax: number;
  staminaEnabled: boolean;
  isExhausted: boolean;
  walkSpeed: number;
  sprintSpeed: number;
  lastBlockedReason: string | null;
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export interface ColliderCircle {
  x: number;
  z: number;
  radius: number;
  label?: string;
}

export interface ColliderPolygon {
  polygon: Array<{ x: number; z: number }>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export interface WorldColliders {
  boxes: ColliderBox[];
  circles: ColliderCircle[];
  polygons: ColliderPolygon[];
  boundsMinX: number;
  boundsMaxX: number;
  boundsMinZ: number;
  boundsMaxZ: number;
}

const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

function pointInPolygon2D(px: number, pz: number, poly: Array<{ x: number; z: number }>): boolean {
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

export class ThirdPersonPlayer {
  public readonly group = new THREE.Group();
  public readonly velocity = new THREE.Vector3();
  public isGrounded = true;
  public isMoving = false;
  public isRunning = false;
  public animState: CharacterAnimState = 'idle';

  public config: MovementConfig = { ...DEFAULT_MOVEMENT_CONFIG };
  public stamina: number = DEFAULT_MOVEMENT_CONFIG.staminaMax;
  public isExhausted = false;
  public lastBlockedReason: string | null = null;
  public lastBlockedPoint: { x: number; z: number } | null = null;

  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftElbowPivot = new THREE.Group();
  private readonly rightElbowPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly leftKneePivot = new THREE.Group();
  private readonly rightKneePivot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private contactShadow!: THREE.Mesh;

  public seatMode: 'none' | 'motorcycle' | 'scooter' | 'car' = 'none';

  private walkPhase = 0;
  private currentSpeedCap = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private landingTimer = 0;
  private landingImpact = 0;
  private peakFallSpeed = 0;
  private interactTimer = 0;
  private readonly playerRadius = 0.44;

  constructor(config?: Partial<MovementConfig>, textures?: ProceduralTextures) {
    if (config) {
      this.config = { ...DEFAULT_MOVEMENT_CONFIG, ...config };
      this.stamina = this.config.staminaMax;
    }
    this.buildCharacterMesh(textures);
  }

  public updateConfig(partial: Partial<MovementConfig>) {
    this.config = { ...this.config, ...partial };
    if (!this.config.staminaEnabled) {
      this.stamina = this.config.staminaMax;
      this.isExhausted = false;
    } else {
      this.stamina = THREE.MathUtils.clamp(this.stamina, 0, this.config.staminaMax);
    }
  }

  public getMovementSnapshot(): PlayerMovementSnapshot {
    return {
      animState: this.animState,
      horizontalSpeed: Math.hypot(this.velocity.x, this.velocity.z),
      isMoving: this.isMoving,
      isSprinting: this.isRunning,
      isGrounded: this.isGrounded,
      stamina: this.stamina,
      staminaMax: this.config.staminaMax,
      staminaEnabled: this.config.staminaEnabled,
      isExhausted: this.isExhausted,
      walkSpeed: this.config.walkSpeed,
      sprintSpeed: this.config.sprintSpeed,
      lastBlockedReason: this.lastBlockedReason,
    };
  }

  private buildCharacterMesh(textures?: ProceduralTextures) {
    const fabricNormal = textures?.fabricNormal ?? null;

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc88a64,
      roughness: 0.68,
      metalness: 0.02,
    });
    const lipMat = new THREE.MeshStandardMaterial({ color: 0x9b5a4a, roughness: 0.62 });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.2 });
    const eyeIrisMat = new THREE.MeshStandardMaterial({ color: 0x1b1512, roughness: 0.12, metalness: 0.1 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.84 });

    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x224b73,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.76,
      metalness: 0.04,
    });
    const jacketTrimMat = new THREE.MeshStandardMaterial({
      color: 0x193756,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.72,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: 0xf0ebe0,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.86,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x2a303b,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.85,
    });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x3b2619, roughness: 0.55 });
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0xc8b27a, roughness: 0.28, metalness: 0.85 });
    const shoeUpperMat = new THREE.MeshStandardMaterial({ color: 0x1e232a, roughness: 0.58 });
    const shoeSoleMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.78 });
    const packMat = new THREE.MeshStandardMaterial({
      color: 0x9b4528,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.78,
    });
    const packAccentMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.7 });

    // Soft ground contact shadow
    const shadowGeo = new THREE.CircleGeometry(0.44, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.y = 0.02;
    this.contactShadow = contactShadow;
    this.group.add(contactShadow);

    // Two-jointed articulated legs (hip -> thigh -> knee -> shin -> cushioned sneaker)
    const buildLeg = (hipPivot: THREE.Group, kneePivot: THREE.Group, offsetX: number) => {
      hipPivot.position.set(offsetX, 0.88, 0);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 6, 12), pantsMat);
      thigh.position.y = -0.2;
      thigh.castShadow = true;
      hipPivot.add(thigh);

      kneePivot.position.set(0, -0.41, 0);
      hipPivot.add(kneePivot);

      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), pantsMat);
      kneePivot.add(kneeCap);

      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.27, 6, 12), pantsMat);
      shin.position.y = -0.19;
      shin.castShadow = true;
      kneePivot.add(shin);

      const ankleCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.065, 0.06, 10), pantsMat);
      ankleCuff.position.y = -0.35;
      kneePivot.add(ankleCuff);

      // Sculpted sneaker (sole + contoured upper + toe cap)
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.43, 0.045);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.045, 0.27), shoeSoleMat);
      sole.position.y = -0.02;
      sole.castShadow = true;
      shoeGroup.add(sole);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.13, 5, 10), shoeUpperMat);
      upper.rotation.x = Math.PI / 2;
      upper.position.set(0, 0.03, 0.01);
      upper.scale.set(1.05, 1.0, 0.82);
      upper.castShadow = true;
      shoeGroup.add(upper);

      kneePivot.add(shoeGroup);
      this.group.add(hipPivot);
    };

    buildLeg(this.leftLegPivot, this.leftKneePivot, -0.115);
    buildLeg(this.rightLegPivot, this.rightKneePivot, 0.115);

    // Sculpted Pelvis & Torso
    this.torsoGroup.position.y = 0.88;
    this.group.add(this.torsoGroup);

    const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.12, 6, 12), pantsMat);
    pelvis.rotation.z = Math.PI / 2;
    pelvis.scale.set(0.95, 1.0, 0.78);
    pelvis.position.y = 0.02;
    pelvis.castShadow = true;
    this.torsoGroup.add(pelvis);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.186, 0.055, 14), beltMat);
    belt.scale.set(1.08, 1, 0.68);
    belt.position.y = 0.075;
    this.torsoGroup.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), buckleMat);
    buckle.position.set(0, 0.075, 0.128);
    this.torsoGroup.add(buckle);

    // Tapered athletic torso / jacket
    const lowerTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.175, 0.34, 14), jacketMat);
    lowerTorso.scale.set(1.08, 1, 0.66);
    lowerTorso.position.y = 0.26;
    lowerTorso.castShadow = true;
    lowerTorso.receiveShadow = true;
    this.torsoGroup.add(lowerTorso);

    const upperChest = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.19, 6, 14), jacketMat);
    upperChest.rotation.z = Math.PI / 2;
    upperChest.scale.set(1.0, 1.0, 0.74);
    upperChest.position.y = 0.45;
    upperChest.castShadow = true;
    upperChest.receiveShadow = true;
    this.torsoGroup.add(upperChest);

    // Inner crew-neck shirt & open jacket lapels
    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.04), shirtMat);
    shirtFront.position.set(0, 0.34, 0.118);
    this.torsoGroup.add(shirtFront);

    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.36, 0.03), jacketTrimMat);
      lapel.position.set(side * 0.075, 0.35, 0.125);
      lapel.rotation.z = -side * 0.12;
      this.torsoGroup.add(lapel);
    }

    const jacketCollar = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.028, 8, 14), jacketTrimMat);
    jacketCollar.rotation.x = Math.PI / 2;
    jacketCollar.position.set(0, 0.56, -0.01);
    this.torsoGroup.add(jacketCollar);

    // Contoured city/Himalayan daypack with flap & shoulder straps
    const packBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.18, 6, 12), packMat);
    packBody.scale.set(1.1, 1.0, 0.56);
    packBody.position.set(0, 0.34, -0.165);
    packBody.castShadow = true;
    this.torsoGroup.add(packBody);

    const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.06), packAccentMat);
    packPocket.position.set(0, 0.25, -0.235);
    this.torsoGroup.add(packPocket);

    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.38, 0.025), packAccentMat);
      strap.position.set(side * 0.135, 0.38, 0.11);
      this.torsoGroup.add(strap);
    }

    // Sculpted Head, Neck, Facial Details & Hair
    this.headGroup.position.y = 0.58;
    this.torsoGroup.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.11, 12), skinMat);
    neck.position.y = 0.035;
    neck.castShadow = true;
    this.headGroup.add(neck);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 14), skinMat);
    cranium.scale.set(0.92, 1.08, 0.98);
    cranium.position.set(0, 0.2, 0.005);
    cranium.castShadow = true;
    this.headGroup.add(cranium);

    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), skinMat);
    jaw.scale.set(0.92, 0.85, 0.9);
    jaw.position.set(0, 0.125, 0.028);
    this.headGroup.add(jaw);

    // Nose & ears
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.05, 6), skinMat);
    nose.rotation.x = Math.PI * 0.42;
    nose.position.set(0, 0.185, 0.132);
    this.headGroup.add(nose);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), skinMat);
      ear.scale.set(0.45, 1.15, 0.78);
      ear.position.set(side * 0.122, 0.19, -0.005);
      this.headGroup.add(ear);

      // Eyes (sclera + dark iris + eyebrow)
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), eyeWhiteMat);
      sclera.position.set(side * 0.044, 0.212, 0.116);
      this.headGroup.add(sclera);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), eyeIrisMat);
      iris.position.set(side * 0.044, 0.212, 0.129);
      this.headGroup.add(iris);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.011, 0.012), hairMat);
      brow.position.set(side * 0.044, 0.238, 0.122);
      brow.rotation.z = -side * 0.08;
      this.headGroup.add(brow);
    }

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.01, 0.01), lipMat);
    mouth.position.set(0, 0.145, 0.116);
    this.headGroup.add(mouth);

    // Layered sculpted hair
    const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.138, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hairCrown.scale.set(0.95, 1.06, 1.02);
    hairCrown.position.set(0, 0.218, -0.006);
    hairCrown.castShadow = true;
    this.headGroup.add(hairCrown);

    const hairFringe = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.12, 5, 8), hairMat);
    hairFringe.rotation.z = Math.PI * 0.44;
    hairFringe.position.set(0.012, 0.305, 0.072);
    this.headGroup.add(hairFringe);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), hairMat);
    hairBack.scale.set(0.96, 1.05, 0.72);
    hairBack.position.set(0, 0.195, -0.068);
    this.headGroup.add(hairBack);

    // Two-jointed articulated arms (shoulder -> upper arm -> elbow -> forearm -> sculpted hand)
    const buildArm = (shoulderPivot: THREE.Group, elbowPivot: THREE.Group, offsetX: number) => {
      shoulderPivot.position.set(offsetX, 0.5, 0);

      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.074, 10, 8), jacketMat);
      deltoid.castShadow = true;
      shoulderPivot.add(deltoid);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.19, 6, 10), jacketMat);
      upperArm.position.y = -0.14;
      upperArm.castShadow = true;
      shoulderPivot.add(upperArm);

      elbowPivot.position.set(0, -0.27, 0);
      shoulderPivot.add(elbowPivot);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 6, 10), jacketMat);
      forearm.position.y = -0.12;
      forearm.castShadow = true;
      elbowPivot.add(forearm);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.04, 10), jacketTrimMat);
      cuff.position.y = -0.22;
      elbowPivot.add(cuff);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
      hand.scale.set(0.85, 1.18, 0.7);
      hand.position.y = -0.285;
      hand.castShadow = true;
      elbowPivot.add(hand);

      this.torsoGroup.add(shoulderPivot);
    };

    buildArm(this.leftArmPivot, this.leftElbowPivot, -0.265);
    buildArm(this.rightArmPivot, this.rightElbowPivot, 0.265);
  }

  public triggerJump() {
    this.jumpBufferTimer = 0.15;
  }

  public triggerInteractAnim() {
    this.interactTimer = 0.42;
  }

  /**
   * Applies an anatomically proportioned seated pose when mounted on a motorcycle, scooter, or car.
   * Keeps the entire player character visible, unstretched, and cleanly anchored to the vehicle seat.
   */
  public setSeatedPose(mode: 'motorcycle' | 'scooter' | 'car', steerAngle = 0, dt = 0.016) {
    this.seatMode = mode;
    this.group.visible = true;
    this.group.scale.set(1, 1, 1);
    if (this.contactShadow) this.contactShadow.visible = false;
    this.velocity.set(0, 0, 0);
    this.isGrounded = true;
    this.isMoving = false;
    this.isRunning = false;
    this.animState = 'idle';

    const blend = dt >= 0.4 ? 1 : 1 - Math.exp(-16 * dt);
    const steer = THREE.MathUtils.clamp(steerAngle, -0.55, 0.55);

    if (mode === 'motorcycle') {
      // Straddling bike saddle with knees gripping tank and hands on handlebars
      this.leftLegPivot.position.set(-0.155, 0.05, 0.02);
      this.rightLegPivot.position.set(0.155, 0.05, 0.02);
      this.torsoGroup.position.set(0, 0.04, 0);

      this.leftLegPivot.rotation.set(
        THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, -0.82, blend),
        0,
        THREE.MathUtils.lerp(this.leftLegPivot.rotation.z, -0.22, blend)
      );
      this.rightLegPivot.rotation.set(
        THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, -0.82, blend),
        0,
        THREE.MathUtils.lerp(this.rightLegPivot.rotation.z, 0.22, blend)
      );
      this.leftKneePivot.rotation.x = THREE.MathUtils.lerp(this.leftKneePivot.rotation.x, 1.38, blend);
      this.rightKneePivot.rotation.x = THREE.MathUtils.lerp(this.rightKneePivot.rotation.x, 1.38, blend);

      this.torsoGroup.rotation.set(
        THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0.24, blend),
        THREE.MathUtils.lerp(this.torsoGroup.rotation.y, steer * 0.14, blend),
        0
      );
      this.leftArmPivot.rotation.set(
        THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, -1.14 - steer * 0.18, blend),
        0,
        THREE.MathUtils.lerp(this.leftArmPivot.rotation.z, -0.14, blend)
      );
      this.rightArmPivot.rotation.set(
        THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, -1.14 + steer * 0.18, blend),
        0,
        THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, 0.14, blend)
      );
      this.leftElbowPivot.rotation.x = THREE.MathUtils.lerp(this.leftElbowPivot.rotation.x, -0.36, blend);
      this.rightElbowPivot.rotation.x = THREE.MathUtils.lerp(this.rightElbowPivot.rotation.x, -0.36, blend);
      this.headGroup.rotation.set(
        THREE.MathUtils.lerp(this.headGroup.rotation.x, -0.18, blend),
        THREE.MathUtils.lerp(this.headGroup.rotation.y, steer * 0.35, blend),
        0
      );
    } else if (mode === 'scooter') {
      // Upright step-through scooter pose with feet resting cleanly on floorboard
      this.leftLegPivot.position.set(-0.115, 0.05, 0.04);
      this.rightLegPivot.position.set(0.115, 0.05, 0.04);
      this.torsoGroup.position.set(0, 0.04, 0);

      this.leftLegPivot.rotation.set(
        THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, -1.24, blend),
        0,
        THREE.MathUtils.lerp(this.leftLegPivot.rotation.z, -0.04, blend)
      );
      this.rightLegPivot.rotation.set(
        THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, -1.24, blend),
        0,
        THREE.MathUtils.lerp(this.rightLegPivot.rotation.z, 0.04, blend)
      );
      this.leftKneePivot.rotation.x = THREE.MathUtils.lerp(this.leftKneePivot.rotation.x, 1.32, blend);
      this.rightKneePivot.rotation.x = THREE.MathUtils.lerp(this.rightKneePivot.rotation.x, 1.32, blend);

      this.torsoGroup.rotation.set(
        THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0.08, blend),
        THREE.MathUtils.lerp(this.torsoGroup.rotation.y, steer * 0.12, blend),
        0
      );
      this.leftArmPivot.rotation.set(
        THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, -0.98 - steer * 0.16, blend),
        0,
        THREE.MathUtils.lerp(this.leftArmPivot.rotation.z, -0.12, blend)
      );
      this.rightArmPivot.rotation.set(
        THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, -0.98 + steer * 0.16, blend),
        0,
        THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, 0.12, blend)
      );
      this.leftElbowPivot.rotation.x = THREE.MathUtils.lerp(this.leftElbowPivot.rotation.x, -0.44, blend);
      this.rightElbowPivot.rotation.x = THREE.MathUtils.lerp(this.rightElbowPivot.rotation.x, -0.44, blend);
      this.headGroup.rotation.set(
        THREE.MathUtils.lerp(this.headGroup.rotation.x, -0.05, blend),
        THREE.MathUtils.lerp(this.headGroup.rotation.y, steer * 0.35, blend),
        0
      );
    } else {
      // Seated car driver pose with hands gripping steering wheel
      this.leftLegPivot.position.set(-0.115, 0.04, 0.04);
      this.rightLegPivot.position.set(0.115, 0.04, 0.04);
      this.torsoGroup.position.set(0, 0.03, 0);

      this.leftLegPivot.rotation.set(
        THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, -1.42, blend),
        0,
        THREE.MathUtils.lerp(this.leftLegPivot.rotation.z, -0.05, blend)
      );
      this.rightLegPivot.rotation.set(
        THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, -1.42, blend),
        0,
        THREE.MathUtils.lerp(this.rightLegPivot.rotation.z, 0.05, blend)
      );
      this.leftKneePivot.rotation.x = THREE.MathUtils.lerp(this.leftKneePivot.rotation.x, 1.44, blend);
      this.rightKneePivot.rotation.x = THREE.MathUtils.lerp(this.rightKneePivot.rotation.x, 1.44, blend);

      this.torsoGroup.rotation.set(
        THREE.MathUtils.lerp(this.torsoGroup.rotation.x, -0.06, blend),
        0,
        0
      );
      this.leftArmPivot.rotation.set(
        THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, -1.06 - steer * 0.25, blend),
        0,
        THREE.MathUtils.lerp(this.leftArmPivot.rotation.z, -0.08, blend)
      );
      this.rightArmPivot.rotation.set(
        THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, -1.06 + steer * 0.25, blend),
        0,
        THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, 0.08, blend)
      );
      this.leftElbowPivot.rotation.x = THREE.MathUtils.lerp(this.leftElbowPivot.rotation.x, -0.58, blend);
      this.rightElbowPivot.rotation.x = THREE.MathUtils.lerp(this.rightElbowPivot.rotation.x, -0.58, blend);
      this.headGroup.rotation.set(
        THREE.MathUtils.lerp(this.headGroup.rotation.x, 0.04, blend),
        THREE.MathUtils.lerp(this.headGroup.rotation.y, steer * 0.3, blend),
        0
      );
    }
  }

  /**
   * Restores standing neutral proportions, contact shadow, and idle animation on dismount.
   */
  public clearSeatedPose() {
    this.seatMode = 'none';
    this.group.visible = true;
    this.group.scale.set(1, 1, 1);
    if (this.contactShadow) this.contactShadow.visible = true;

    this.leftLegPivot.position.set(-0.115, 0.88, 0);
    this.rightLegPivot.position.set(0.115, 0.88, 0);
    this.torsoGroup.position.set(0, 0.88, 0);

    this.leftLegPivot.rotation.set(0, 0, 0);
    this.rightLegPivot.rotation.set(0, 0, 0);
    this.leftKneePivot.rotation.set(0.06, 0, 0);
    this.rightKneePivot.rotation.set(0.06, 0, 0);
    this.leftArmPivot.rotation.set(0, 0, -0.04);
    this.rightArmPivot.rotation.set(0, 0, 0.04);
    this.leftElbowPivot.rotation.set(-0.15, 0, 0);
    this.rightElbowPivot.rotation.set(-0.15, 0, 0);
    this.torsoGroup.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);

    this.velocity.set(0, 0, 0);
    this.currentSpeedCap = 0;
    this.isGrounded = true;
    this.isMoving = false;
    this.isRunning = false;
    this.landingTimer = 0;
    this.interactTimer = 0;
    this.animState = 'idle';
  }

  public resolveCollisionsPublic(colliders: WorldColliders) {
    this.resolveCollisions(colliders);
  }

  public update(
    dt: number,
    input: { forward: number; right: number; run: boolean },
    cameraYaw: number,
    colliders: WorldColliders,
    getGroundSurface: (x: number, z: number, currentY?: number) => number | SurfaceSample,
    travelMode: TravelMode = 'foot',
    onJump?: () => void,
    onLand?: (impact: number) => void
  ) {
    _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    _right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));

    _moveVec.set(0, 0, 0);
    _moveVec.addScaledVector(_forward, input.forward);
    _moveVec.addScaledVector(_right, input.right);

    const inputMag = Math.min(1, _moveVec.length());
    const hasInput = inputMag > 0.04;
    this.isMoving = hasInput;

    // Stamina gate & regeneration
    let canSprint = input.run && hasInput;
    if (travelMode === 'foot' && this.config.staminaEnabled) {
      if (this.isExhausted) {
        canSprint = false;
        if (this.stamina >= this.config.staminaResumeThreshold) {
          this.isExhausted = false;
        }
      }
      if (canSprint) {
        this.stamina = Math.max(0, this.stamina - this.config.staminaDrainPerSec * dt);
        if (this.stamina <= 0.01) {
          this.stamina = 0;
          this.isExhausted = true;
          canSprint = false;
        }
      } else {
        const regen = hasInput
          ? this.config.staminaWalkRegenPerSec
          : this.config.staminaIdleRegenPerSec;
        this.stamina = Math.min(this.config.staminaMax, this.stamina + regen * dt);
      }
    } else if (!this.config.staminaEnabled) {
      this.stamina = this.config.staminaMax;
      this.isExhausted = false;
    }

    this.isRunning = canSprint || (hasInput && travelMode !== 'foot');

    let desiredSpeed = 0;
    if (travelMode === 'foot') {
      const baseCap = canSprint ? this.config.sprintSpeed : this.config.walkSpeed;
      desiredSpeed = hasInput ? baseCap * inputMag : 0;
    } else if (travelMode === 'cruise') {
      desiredSpeed = hasInput ? (input.run ? 54 : 32) * inputMag : 0;
    } else {
      desiredSpeed = hasInput ? (input.run ? 240 : 140) * inputMag : 0;
    }

    const speedRate = !hasInput
      ? this.config.decel
      : desiredSpeed > this.currentSpeedCap
        ? canSprint
          ? this.config.sprintAccel
          : this.config.walkAccel
        : this.config.decel;
    this.currentSpeedCap = THREE.MathUtils.lerp(
      this.currentSpeedCap,
      desiredSpeed,
      1 - Math.exp(-speedRate * dt)
    );

    if (hasInput) {
      _moveVec.normalize();
      const targetAngle = Math.atan2(_moveVec.x, _moveVec.z);
      let diff = targetAngle - this.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turnRate = this.isRunning ? this.config.turnSpeed * 0.85 : this.config.turnSpeed;
      this.group.rotation.y += diff * (1 - Math.exp(-turnRate * dt));
    }

    const velRate = hasInput
      ? canSprint
        ? this.config.sprintAccel
        : this.config.walkAccel
      : this.config.decel;
    const accelFactor = 1 - Math.exp(-velRate * dt);
    const targetVx = hasInput ? _moveVec.x * this.currentSpeedCap : 0;
    const targetVz = hasInput ? _moveVec.z * this.currentSpeedCap : 0;
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, accelFactor);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, accelFactor);

    if (!hasInput && this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z < 0.0025) {
      this.velocity.x = 0;
      this.velocity.z = 0;
    }

    const wasGrounded = this.isGrounded;
    if (this.isGrounded) {
      this.coyoteTimer = 0.12;
      this.peakFallSpeed = 0;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      if (this.velocity.y < 0) {
        this.peakFallSpeed = Math.max(this.peakFallSpeed, -this.velocity.y);
      }
    }
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.velocity.y = travelMode === 'glide' ? 16.0 : this.config.jumpVelocity;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.landingTimer = 0;
      onJump?.();
    }

    this.velocity.y -= this.config.gravity * dt;

    // Sub-step horizontal movement at high cruise/glide speeds to prevent tunneling
    const stepDist = Math.hypot(this.velocity.x * dt, this.velocity.z * dt);
    const subSteps = stepDist > 1.2 ? Math.min(6, Math.ceil(stepDist / 0.9)) : 1;
    const subDt = dt / subSteps;

    this.lastBlockedReason = null;
    this.lastBlockedPoint = null;

    for (let s = 0; s < subSteps; s++) {
      this.group.position.x += this.velocity.x * subDt;
      this.group.position.z += this.velocity.z * subDt;
      this.resolveCollisions(colliders);
    }

    this.group.position.y += this.velocity.y * dt;

    // Multi-level slope-aware surface detection (housing interiors, mall escalators, bridges, DEM terrain)
    const rawSurf = getGroundSurface(
      this.group.position.x,
      this.group.position.z,
      this.group.position.y
    );
    const groundY = typeof rawSurf === 'number' ? rawSurf : rawSurf.y;
    const slopeDeg = typeof rawSurf === 'number' ? 0 : rawSurf.slopeDeg ?? 0;
    const onDeck = typeof rawSurf === 'number' ? false : Boolean(rawSurf.onDeck);

    // Uphill speed scaling & realistic steep cliff walkability limit (> 42° off-deck terrain slides smoothly)
    if (travelMode === 'foot' && !onDeck && slopeDeg > 42 && this.isGrounded) {
      const nx = typeof rawSurf === 'number' ? 0 : rawSurf.normalX ?? 0;
      const nz = typeof rawSurf === 'number' ? 0 : rawSurf.normalZ ?? 0;
      const hLen = Math.hypot(nx, nz);
      if (hLen > 0.05) {
        const slideSpeed = Math.min(4.8, (slopeDeg - 40) * 0.18);
        this.group.position.x += (nx / hLen) * slideSpeed * dt;
        this.group.position.z += (nz / hLen) * slideSpeed * dt;
        this.lastBlockedReason = 'Steep Hillside Slope';
      }
    } else if (travelMode === 'foot' && !onDeck && slopeDeg > 14 && this.isGrounded) {
      const slowFactor = THREE.MathUtils.clamp(1 - (slopeDeg - 14) * 0.011, 0.72, 1.0);
      this.velocity.x *= slowFactor;
      this.velocity.z *= slowFactor;
    }

    if (this.group.position.y <= groundY) {
      this.group.position.y = groundY;
      if (!wasGrounded && this.peakFallSpeed > 2.2) {
        this.landingTimer = 0.22;
        this.landingImpact = THREE.MathUtils.clamp((this.peakFallSpeed - 2.0) / 10.0, 0.25, 1.0);
        onLand?.(this.landingImpact);
      }
      this.velocity.y = 0;
      this.isGrounded = true;
    } else if (wasGrounded && this.velocity.y <= 0 && this.group.position.y - groundY <= 0.65) {
      // Stick smoothly to downhill slopes, bridge ramps & mall escalators without jitter
      this.group.position.y = groundY;
      this.velocity.y = 0;
      this.isGrounded = true;
    } else if (this.group.position.y > groundY + 0.65 && this.velocity.y <= 0) {
      this.isGrounded = false;
    }

    if (this.landingTimer > 0) {
      this.landingTimer = Math.max(0, this.landingTimer - dt);
    }
    if (this.interactTimer > 0) {
      this.interactTimer = Math.max(0, this.interactTimer - dt);
    }

    this.animateLimbs(dt);
  }

  private resolveCollisions(colliders: WorldColliders) {
    const r = this.playerRadius;
    const rSq = r * r;

    const clampedX = THREE.MathUtils.clamp(
      this.group.position.x,
      colliders.boundsMinX + r,
      colliders.boundsMaxX - r
    );
    const clampedZ = THREE.MathUtils.clamp(
      this.group.position.z,
      colliders.boundsMinZ + r,
      colliders.boundsMaxZ - r
    );
    if (clampedX !== this.group.position.x || clampedZ !== this.group.position.z) {
      this.group.position.x = clampedX;
      this.group.position.z = clampedZ;
      this.lastBlockedReason = 'World Boundary';
      this.lastBlockedPoint = { x: clampedX, z: clampedZ };
    }

    // 1. Circle colliders (Ghanta Ghar island curb, landmark roundabouts)
    for (let i = 0; i < colliders.circles.length; i++) {
      const c = colliders.circles[i];
      const dx = this.group.position.x - c.x;
      const dz = this.group.position.z - c.z;
      const minDist = c.radius + r;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 0.001;
        const push = minDist - dist;
        this.group.position.x += (dx / dist) * push;
        this.group.position.z += (dz / dist) * push;
        this.lastBlockedReason = c.label || 'Circular Landmark Boundary';
        this.lastBlockedPoint = { x: this.group.position.x, z: this.group.position.z };
      }
    }

    // 2. Axis-aligned box colliders (bespoke landmark walls & Lakshman Jhula barricades)
    for (let i = 0; i < colliders.boxes.length; i++) {
      const b = colliders.boxes[i];
      if (
        this.group.position.x < b.minX - r ||
        this.group.position.x > b.maxX + r ||
        this.group.position.z < b.minZ - r ||
        this.group.position.z > b.maxZ + r
      ) {
        continue;
      }
      const closestX = THREE.MathUtils.clamp(this.group.position.x, b.minX, b.maxX);
      const closestZ = THREE.MathUtils.clamp(this.group.position.z, b.minZ, b.maxZ);
      const dx = this.group.position.x - closestX;
      const dz = this.group.position.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < rSq) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = r - dist;
          this.group.position.x += (dx / dist) * push;
          this.group.position.z += (dz / dist) * push;
        } else {
          const leftPen = Math.abs(this.group.position.x - b.minX);
          const rightPen = Math.abs(b.maxX - this.group.position.x);
          const topPen = Math.abs(this.group.position.z - b.minZ);
          const botPen = Math.abs(b.maxZ - this.group.position.z);
          const minPen = Math.min(leftPen, rightPen, topPen, botPen);
          if (minPen === leftPen) this.group.position.x = b.minX - r;
          else if (minPen === rightPen) this.group.position.x = b.maxX + r;
          else if (minPen === topPen) this.group.position.z = b.minZ - r;
          else this.group.position.z = b.maxZ + r;
        }
        this.lastBlockedReason = b.label || 'Landmark Wall';
        this.lastBlockedPoint = { x: this.group.position.x, z: this.group.position.z };
      }
    }

    // 3. Exact 2D Polygon Colliders (OSM buildings — ZERO invisible AABB corners spilling onto roads!)
    for (let i = 0; i < colliders.polygons.length; i++) {
      const p = colliders.polygons[i];
      const px = this.group.position.x;
      const pz = this.group.position.z;

      // Fast broadphase AABB rejection
      if (px < p.minX - r || px > p.maxX + r || pz < p.minZ - r || pz > p.maxZ + r) {
        continue;
      }

      const poly = p.polygon;
      const n = poly.length;
      let bestDistSq = Infinity;
      let bestClosestX = px;
      let bestClosestZ = pz;

      for (let e = 0; e < n; e++) {
        const a = poly[e];
        const b = poly[(e + 1) % n];
        const ex = b.x - a.x;
        const ez = b.z - a.z;
        const lenSq = ex * ex + ez * ez;
        let t = 0;
        if (lenSq > 1e-6) {
          t = THREE.MathUtils.clamp(((px - a.x) * ex + (pz - a.z) * ez) / lenSq, 0, 1);
        }
        const cx = a.x + ex * t;
        const cz = a.z + ez * t;
        const dx = px - cx;
        const dz = pz - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestClosestX = cx;
          bestClosestZ = cz;
        }
      }

      const inside = pointInPolygon2D(px, pz, poly);
      if (inside) {
        // Push player cleanly back outside the nearest polygon edge
        const dist = Math.sqrt(bestDistSq);
        if (dist > 0.0001) {
          const nx = (bestClosestX - px) / dist;
          const nz = (bestClosestZ - pz) / dist;
          this.group.position.x = bestClosestX + nx * r;
          this.group.position.z = bestClosestZ + nz * r;
        } else {
          this.group.position.x = bestClosestX + r;
        }
        this.lastBlockedReason = p.label || 'Building Footprint';
        this.lastBlockedPoint = { x: this.group.position.x, z: this.group.position.z };
      } else if (bestDistSq < rSq) {
        const dist = Math.sqrt(bestDistSq) || 0.0001;
        const push = r - dist;
        this.group.position.x += ((px - bestClosestX) / dist) * push;
        this.group.position.z += ((pz - bestClosestZ) / dist) * push;
        this.lastBlockedReason = p.label || 'Building Wall';
        this.lastBlockedPoint = { x: this.group.position.x, z: this.group.position.z };
      }
    }
  }

  private animateLimbs(dt: number) {
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const blend = 1 - Math.exp(-14 * dt);

    if (!this.isGrounded) {
      this.animState = 'jump';
    } else if (this.landingTimer > 0.02) {
      this.animState = 'land';
    } else if (this.interactTimer > 0.02 && horizSpeed < 1.2) {
      this.animState = 'interact';
    } else if (horizSpeed > this.config.walkSpeed * 1.18) {
      this.animState = 'run';
    } else if (horizSpeed > 0.25) {
      this.animState = 'walk';
    } else {
      this.animState = 'idle';
    }

    let targetLeftLeg = 0;
    let targetRightLeg = 0;
    let targetLeftKnee = 0.06;
    let targetRightKnee = 0.06;
    let targetLeftArm = 0;
    let targetRightArm = 0;
    let targetLeftElbow = -0.16;
    let targetRightElbow = -0.16;
    let targetLeftArmZ = 0;
    let targetRightArmZ = 0;
    let targetTorsoY = 0.88;
    let targetTorsoPitch = 0;
    let targetTorsoYaw = 0;
    let targetHeadPitch = 0;

    if (this.animState === 'jump') {
      const rising = this.velocity.y > 0.4;
      targetLeftLeg = rising ? -0.52 : -0.22;
      targetRightLeg = rising ? 0.36 : 0.16;
      targetLeftKnee = rising ? 0.82 : 0.48;
      targetRightKnee = rising ? 0.42 : 0.35;
      targetLeftArm = rising ? -0.9 : -0.42;
      targetRightArm = rising ? -0.64 : -0.32;
      targetLeftElbow = -0.65;
      targetRightElbow = -0.58;
      targetLeftArmZ = -0.18;
      targetRightArmZ = 0.18;
      targetTorsoY = 0.92;
      targetTorsoPitch = rising ? -0.05 : 0.09;
      targetHeadPitch = rising ? -0.08 : 0.06;
    } else if (this.animState === 'land') {
      const landT = Math.sin((this.landingTimer / 0.22) * Math.PI);
      const crouch = landT * 0.14 * this.landingImpact;
      targetTorsoY = 0.88 - crouch;
      targetTorsoPitch = 0.18 * landT * this.landingImpact;
      targetLeftLeg = -0.34 * landT;
      targetRightLeg = -0.26 * landT;
      targetLeftKnee = 0.72 * landT;
      targetRightKnee = 0.64 * landT;
      targetLeftArm = 0.28 * landT;
      targetRightArm = 0.28 * landT;
      targetLeftElbow = -0.45 * landT;
      targetRightElbow = -0.45 * landT;
      targetLeftArmZ = -0.22 * landT;
      targetRightArmZ = 0.22 * landT;
      targetHeadPitch = -0.1 * landT;
    } else if (this.animState === 'walk' || this.animState === 'run') {
      const runBlend = THREE.MathUtils.clamp(
        (horizSpeed - this.config.walkSpeed * 0.9) /
          Math.max(0.5, this.config.sprintSpeed - this.config.walkSpeed * 0.9),
        0,
        1
      );
      const freq = THREE.MathUtils.lerp(7.6, 12.8, runBlend);
      const legAmp = THREE.MathUtils.lerp(0.46, 0.84, runBlend);
      const armAmp = THREE.MathUtils.lerp(0.36, 0.88, runBlend);
      const bounceAmp = THREE.MathUtils.lerp(0.028, 0.064, runBlend);

      this.walkPhase += dt * freq;
      const swing = Math.sin(this.walkPhase);
      const liftL = Math.max(0, Math.sin(this.walkPhase + 0.65));
      const liftR = Math.max(0, Math.sin(this.walkPhase + Math.PI + 0.65));

      targetLeftLeg = swing * legAmp;
      targetRightLeg = -swing * legAmp;
      targetLeftKnee = liftL * THREE.MathUtils.lerp(0.55, 1.12, runBlend) + 0.06;
      targetRightKnee = liftR * THREE.MathUtils.lerp(0.55, 1.12, runBlend) + 0.06;
      targetLeftArm = -swing * armAmp;
      targetRightArm = swing * armAmp;
      targetLeftElbow = -THREE.MathUtils.lerp(0.24, 1.05, runBlend) - Math.max(0, -swing) * 0.28;
      targetRightElbow = -THREE.MathUtils.lerp(0.24, 1.05, runBlend) - Math.max(0, swing) * 0.28;
      targetLeftArmZ = -0.05 - runBlend * 0.07;
      targetRightArmZ = 0.05 + runBlend * 0.07;
      targetTorsoY = 0.88 + Math.abs(Math.cos(this.walkPhase)) * bounceAmp;
      targetTorsoPitch = THREE.MathUtils.lerp(0.04, 0.21, runBlend);
      targetTorsoYaw = swing * THREE.MathUtils.lerp(0.05, 0.13, runBlend);
      targetHeadPitch = -targetTorsoPitch * 0.65;
    } else if (this.animState === 'interact') {
      const reachT = Math.sin((this.interactTimer / 0.42) * Math.PI);
      targetRightArm = -1.08 * reachT;
      targetRightElbow = -0.52 * reachT;
      targetLeftArm = -0.3 * reachT;
      targetLeftElbow = -0.25;
      targetTorsoPitch = 0.14 * reachT;
      targetHeadPitch = 0.12 * reachT;
    } else {
      this.walkPhase += dt * 2.0;
      targetTorsoY = 0.88 + Math.sin(this.walkPhase) * 0.012;
      targetLeftArmZ = -0.04;
      targetRightArmZ = 0.04;
      targetLeftElbow = -0.15;
      targetRightElbow = -0.15;
    }

    this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(
      this.leftLegPivot.rotation.x,
      targetLeftLeg,
      blend
    );
    this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(
      this.rightLegPivot.rotation.x,
      targetRightLeg,
      blend
    );
    this.leftKneePivot.rotation.x = THREE.MathUtils.lerp(
      this.leftKneePivot.rotation.x,
      targetLeftKnee,
      blend
    );
    this.rightKneePivot.rotation.x = THREE.MathUtils.lerp(
      this.rightKneePivot.rotation.x,
      targetRightKnee,
      blend
    );
    this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(
      this.leftArmPivot.rotation.x,
      targetLeftArm,
      blend
    );
    this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(
      this.rightArmPivot.rotation.x,
      targetRightArm,
      blend
    );
    this.leftElbowPivot.rotation.x = THREE.MathUtils.lerp(
      this.leftElbowPivot.rotation.x,
      targetLeftElbow,
      blend
    );
    this.rightElbowPivot.rotation.x = THREE.MathUtils.lerp(
      this.rightElbowPivot.rotation.x,
      targetRightElbow,
      blend
    );
    this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(
      this.leftArmPivot.rotation.z,
      targetLeftArmZ,
      blend
    );
    this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(
      this.rightArmPivot.rotation.z,
      targetRightArmZ,
      blend
    );
    this.torsoGroup.position.y = THREE.MathUtils.lerp(
      this.torsoGroup.position.y,
      targetTorsoY,
      blend
    );
    this.torsoGroup.rotation.x = THREE.MathUtils.lerp(
      this.torsoGroup.rotation.x,
      targetTorsoPitch,
      blend
    );
    this.torsoGroup.rotation.y = THREE.MathUtils.lerp(
      this.torsoGroup.rotation.y,
      targetTorsoYaw,
      blend
    );
    this.headGroup.rotation.x = THREE.MathUtils.lerp(
      this.headGroup.rotation.x,
      targetHeadPitch,
      blend
    );
  }
}
