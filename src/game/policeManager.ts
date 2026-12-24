import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { EconomyManager } from './economyManager';

export type PoliceAiState = 'patrol' | 'pursuit' | 'search' | 'cooldown';

export interface PoliceTelemetry {
  wantedStars: number; // 0..3
  aiState: PoliceAiState;
  lastReason: string | null;
  cooldownRemainingSec: number;
  activeUnits: number;
  peacefulMode: boolean;
  fineAmountInr: number;
}

interface PatrolUnit {
  id: string;
  kind: 'suv' | 'officer';
  group: THREE.Group;
  redLightMat?: THREE.MeshStandardMaterial;
  blueLightMat?: THREE.MeshStandardMaterial;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  heading: number;
  patrolAngle: number;
  patrolRadius: number;
  walkPhase: number;
}

/**
 * Step 18: Police, Law & Wanted System.
 * - Uses strictly generic fictional patrol SUVs and uniformed patrol officers (no real individuals or official logos).
 * - Clear rule violations (reckless market speeding, running red signal, high-speed collisions) escalate 0..3 stars
 *   and always communicate the exact violation reason to the player.
 * - Finite AI states (patrol -> pursuit -> search -> cooldown) prevent endless pursuit loops or impossible navigation.
 * - Safe arrest/fine handling deducts a balanced fictional fine (or issues a warning if low on funds) without soft-locking.
 * - Optional Peaceful Mode accessibility setting cleanly disables wanted escalation for relaxed exploration.
 */
export class PoliceManager {
  private readonly scene: THREE.Scene;
  private readonly economy: EconomyManager;
  private readonly root = new THREE.Group();
  private readonly units: PatrolUnit[] = [];

  private wantedStars = 0;
  private aiState: PoliceAiState = 'patrol';
  private lastReason: string | null = null;
  private evadeTimer = 0;
  private violationCooldown = 0;
  private sirenFlashTimer = 0;
  private sirenCueCooldown = 0;
  private peacefulMode = false;

  constructor(scene: THREE.Scene, economy: EconomyManager) {
    this.scene = scene;
    this.economy = economy;
    this.scene.add(this.root);

    // Restore saved wanted stars (clamped 0..3)
    const savedStars = this.economy.getState().wantedStars;
    this.wantedStars = Math.max(0, Math.min(3, Math.floor(savedStars || 0)));
    if (this.wantedStars > 0) {
      this.aiState = 'search';
      this.evadeTimer = 14;
      this.lastReason = 'Previous unresolved traffic citation';
    }

    this.spawnInitialPatrols();
  }

  private spawnInitialPatrols() {
    const hubs = [
      { id: 'pol-ghanta-suv', kind: 'suv' as const, lat: 30.3249, lon: 78.0425, radius: 55 },
      { id: 'pol-ghanta-off', kind: 'officer' as const, lat: 30.3241, lon: 78.0414, radius: 22 },
      { id: 'pol-mall-suv', kind: 'suv' as const, lat: 30.2673, lon: 78.0815, radius: 48 },
      { id: 'pol-isbt-suv', kind: 'suv' as const, lat: 30.2899, lon: 77.9999, radius: 52 },
      { id: 'pol-bhaniyawala-suv', kind: 'suv' as const, lat: 30.1869, lon: 78.1522, radius: 42 },
      { id: 'pol-rishikesh-off', kind: 'officer' as const, lat: 30.1232, lon: 78.3136, radius: 26 },
      { id: 'pol-mussoorie-off', kind: 'officer' as const, lat: 30.4566, lon: 78.0802, radius: 24 },
    ];

    for (let i = 0; i < hubs.length; i++) {
      const h = hubs[i];
      const pt = latLonToWorld(h.lat, h.lon);
      if (h.kind === 'suv') {
        this.units.push(this.createPoliceSuv(h.id, pt.x, pt.z, h.radius, i * 1.1));
      } else {
        this.units.push(this.createOfficerNpc(h.id, pt.x, pt.z, h.radius, i * 1.3));
      }
    }
  }

  private createPoliceSuv(
    id: string,
    x: number,
    z: number,
    patrolRadius: number,
    angle: number
  ): PatrolUnit {
    const group = new THREE.Group();
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f6f9,
      roughness: 0.24,
      metalness: 0.32,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });
    const navyMat = new THREE.MeshStandardMaterial({ color: 0x182f52, roughness: 0.42, metalness: 0.35 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x162433,
      roughness: 0.08,
      metalness: 0.45,
      clearcoat: 1.0,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.9 });
    const alloyMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.26, metalness: 0.85 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.55, metalness: 0.55 });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfff2be,
      emissiveIntensity: 0.7,
    });
    const redLightMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.25,
    });
    const blueLightMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.25,
    });

    // Lower hull & navy patrol stripe (strictly generic fictional cruiser)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.72, 4.44), whiteMat);
    hull.position.y = 0.72;
    hull.castShadow = true;
    group.add(hull);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 4.46), navyMat);
    stripe.position.y = 0.76;
    group.add(stripe);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.7, 2.52), whiteMat);
    cabin.position.set(0, 1.42, -0.22);
    cabin.castShadow = true;
    group.add(cabin);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.48, 2.26), glassMat);
    windows.position.set(0, 1.44, -0.22);
    group.add(windows);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.68, 0.06), glassMat);
    windshield.position.set(0, 1.42, 1.12);
    windshield.rotation.x = -0.45;
    group.add(windshield);

    // Front steel bullbar & headlamps
    const bullbar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.36, 0.14), darkMetal);
    bullbar.position.set(0, 0.62, 2.28);
    group.add(bullbar);

    for (const sx of [-0.68, 0.68]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headMat);
      hl.position.set(sx, 0.82, 2.23);
      group.add(hl);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.14), darkMetal);
      mirror.position.set(sx * 1.44, 1.24, 0.94);
      group.add(mirror);
    }

    // Aerodynamic roof lightbar (generic red-blue beacon)
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.26), navyMat);
    barBase.position.set(0, 1.81, 0.14);
    group.add(barBase);

    const redLamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.22), redLightMat);
    redLamp.position.set(-0.28, 1.89, 0.14);
    group.add(redLamp);

    const blueLamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.22), blueLightMat);
    blueLamp.position.set(0.28, 1.89, 0.14);
    group.add(blueLamp);

    // 4 alloy-rimmed tires
    const wheelGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.26, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.275, 10);
    rimGeo.rotateZ(Math.PI / 2);
    const wheelOffsets: Array<[number, number]> = [
      [-0.93, 1.34],
      [0.93, 1.34],
      [-0.93, -1.34],
      [0.93, -1.34],
    ];
    for (const [wx, wz] of wheelOffsets) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.39, wz);
      group.add(w);
      const r = new THREE.Mesh(rimGeo, alloyMat);
      r.position.set(wx, 0.39, wz);
      group.add(r);
    }

    group.position.set(x, getTerrainHeight(x, z), z);
    this.root.add(group);

    return {
      id,
      kind: 'suv',
      group,
      redLightMat,
      blueLightMat,
      homeX: x,
      homeZ: z,
      x,
      z,
      heading: angle,
      patrolAngle: angle,
      patrolRadius,
      walkPhase: 0,
    };
  }

  private createOfficerNpc(
    id: string,
    x: number,
    z: number,
    patrolRadius: number,
    angle: number
  ): PatrolUnit {
    const group = new THREE.Group();
    const khakiMat = new THREE.MeshStandardMaterial({ color: 0xa6895a, roughness: 0.8 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x2c2017, roughness: 0.6 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4b260, roughness: 0.3, metalness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc2855e, roughness: 0.72 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x203552, roughness: 0.62 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x18191d, roughness: 0.55 });

    const buildLeg = (ox: number) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(ox, 0.84, 0);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.58, 5, 10), khakiMat);
      leg.position.y = -0.36;
      leg.castShadow = true;
      legPivot.add(leg);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.24), bootMat);
      boot.position.set(0, -0.78, 0.04);
      legPivot.add(boot);
      group.add(legPivot);
      return legPivot;
    };

    const leftLeg = buildLeg(-0.11);
    const rightLeg = buildLeg(0.11);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.168, 0.52, 12), khakiMat);
    torso.scale.set(1.1, 1, 0.66);
    torso.position.y = 1.12;
    torso.castShadow = true;
    group.add(torso);

    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.2, 5, 10), khakiMat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.scale.set(1, 1, 0.72);
    shoulders.position.y = 1.32;
    group.add(shoulders);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), beltMat);
    belt.scale.set(1.1, 1, 0.68);
    belt.position.y = 0.88;
    group.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.025), brassMat);
    buckle.position.set(0, 0.88, 0.13);
    group.add(buckle);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.42, 5, 8), khakiMat);
      arm.position.set(side * 0.24, 1.1, 0);
      arm.rotation.z = side * 0.08;
      group.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skinMat);
      hand.position.set(side * 0.26, 0.84, 0);
      group.add(hand);
    }

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.09, 10), skinMat);
    neck.position.y = 1.44;
    group.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skinMat);
    head.scale.set(0.92, 1.06, 0.96);
    head.position.y = 1.59;
    head.castShadow = true;
    group.add(head);

    // Peaked patrol cap + visor
    const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.125, 0.09, 12), capMat);
    capCrown.position.set(0, 1.72, -0.01);
    group.add(capCrown);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.12), bootMat);
    visor.position.set(0, 1.68, 0.11);
    visor.rotation.x = 0.16;
    group.add(visor);

    group.position.set(x, getTerrainHeight(x, z), z);
    this.root.add(group);

    return {
      id,
      kind: 'officer',
      group,
      leftLeg,
      rightLeg,
      homeX: x,
      homeZ: z,
      x,
      z,
      heading: angle,
      patrolAngle: angle,
      patrolRadius,
      walkPhase: 0,
    };
  }

  public setPeacefulMode(enabled: boolean) {
    this.peacefulMode = enabled;
    if (enabled && this.wantedStars > 0) {
      this.clearWantedStatus('Peaceful exploration mode enabled');
    }
  }

  public isPeacefulMode(): boolean {
    return this.peacefulMode;
  }

  public getFineAmount(): number {
    return this.wantedStars * 250;
  }

  public reportViolation(
    reason: string,
    severity: 1 | 2 = 1
  ): { escalated: boolean; wantedStars: number; reason: string } {
    if (this.peacefulMode) {
      return { escalated: false, wantedStars: 0, reason: 'Peaceful mode active' };
    }
    if (this.violationCooldown > 0) {
      return { escalated: false, wantedStars: this.wantedStars, reason: this.lastReason ?? reason };
    }
    this.violationCooldown = 6.5;
    this.wantedStars = Math.min(3, this.wantedStars + severity);
    this.lastReason = reason;
    this.aiState = 'pursuit';
    this.evadeTimer = 16 + this.wantedStars * 4;
    this.economy.setWantedStars(this.wantedStars);
    return { escalated: true, wantedStars: this.wantedStars, reason };
  }

  public clearWantedStatus(note?: string | null) {
    this.wantedStars = 0;
    this.aiState = 'patrol';
    this.evadeTimer = 0;
    this.lastReason = note ?? null;
    this.economy.setWantedStars(0);
  }

  public payFine(clockText: string): { ok: boolean; message: string } {
    if (this.wantedStars <= 0) {
      return { ok: false, message: 'No active wanted status or fine to pay.' };
    }
    const fine = this.getFineAmount();
    const res = this.economy.debit(fine, `Traffic Citation Fine (${this.wantedStars}★)`, clockText);
    if (!res.ok) {
      return {
        ok: false,
        message: `Need ₹${fine} to settle citation (current wallet: ₹${this.economy.getState().balanceInr}). Evade patrols to clear.`,
      };
    }
    this.clearWantedStatus(null);
    return { ok: true, message: `Paid ₹${fine} citation fine. Wanted level cleared.` };
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeedMs: number,
    isDriving: boolean,
    clockText: string,
    onSirenPulse?: () => void
  ): { arrestedMessage: string | null; clearedMessage: string | null } {
    this.violationCooldown = Math.max(0, this.violationCooldown - dt);
    this.sirenFlashTimer += dt;
    this.sirenCueCooldown = Math.max(0, this.sirenCueCooldown - dt);

    let arrestedMessage: string | null = null;
    let clearedMessage: string | null = null;

    // 1. Check reckless speeding in busy Ghanta Ghar / Rajpur central market zone (> 78 km/h = 21.7 m/s)
    if (isDriving && !this.peacefulMode && playerSpeedMs > 21.7) {
      const distCenter = Math.hypot(playerX, playerZ);
      if (distCenter < 260) {
        this.reportViolation('Reckless speeding (>78 km/h) in Ghanta Ghar market zone', 1);
      }
    }

    // 2. Update Patrol & Pursuit units (stream visibility within 380m for performance)
    let closestUnitDist = Infinity;
    const isFlashRed = Math.floor(this.sirenFlashTimer * 6) % 2 === 0;

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      const distPlayer = Math.hypot(playerX - u.x, playerZ - u.z);
      const distHome = Math.hypot(playerX - u.homeX, playerZ - u.homeZ);

      // Keep nearby units visible; hide distant regional units cleanly
      const activeVis = distHome < 420 || distPlayer < 360;
      u.group.visible = activeVis;
      if (!activeVis) continue;

      if (distPlayer < closestUnitDist) {
        closestUnitDist = distPlayer;
      }

      // Flash lightbars during active pursuit/search
      if (u.redLightMat && u.blueLightMat) {
        if (this.wantedStars > 0 && distPlayer < 220) {
          u.redLightMat.emissiveIntensity = isFlashRed ? 2.4 : 0.15;
          u.blueLightMat.emissiveIntensity = isFlashRed ? 0.15 : 2.4;
        } else {
          u.redLightMat.emissiveIntensity = 0.25;
          u.blueLightMat.emissiveIntensity = 0.25;
        }
      }

      if (this.wantedStars > 0 && distPlayer < 140) {
        // Controlled pursuit towards player (bounded within 240m of home beat so AI never gets trapped across rivers/cliffs)
        const toPx = playerX - u.x;
        const toPz = playerZ - u.z;
        const d = Math.hypot(toPx, toPz) || 1;
        const maxSpeed = u.kind === 'suv' ? 11.5 + this.wantedStars * 2.2 : 4.4;
        const fromHome = Math.hypot(u.x - u.homeX, u.z - u.homeZ);
        if (d > 4.2 && fromHome < 240) {
          const step = Math.min(d - 3.8, maxSpeed * dt);
          u.x += (toPx / d) * step;
          u.z += (toPz / d) * step;
          u.heading = Math.atan2(toPx, toPz);
          u.walkPhase += dt * (u.kind === 'officer' ? 9 : 4);
        }
      } else {
        // Calm circular beat patrol around home hub
        const angSpeed = u.kind === 'suv' ? 0.18 : 0.14;
        u.patrolAngle += angSpeed * dt;
        const targetX = u.homeX + Math.cos(u.patrolAngle) * u.patrolRadius;
        const targetZ = u.homeZ + Math.sin(u.patrolAngle) * u.patrolRadius;
        const dx = targetX - u.x;
        const dz = targetZ - u.z;
        const dist = Math.hypot(dx, dz);
        const speed = u.kind === 'suv' ? 7.5 : 1.7;
        if (dist > 0.3) {
          const move = Math.min(dist, speed * dt);
          u.x += (dx / dist) * move;
          u.z += (dz / dist) * move;
          u.heading = Math.atan2(dx, dz);
          u.walkPhase += dt * (u.kind === 'officer' ? 5.5 : 2);
        }
      }

      const gy = getTerrainHeight(u.x, u.z);
      u.group.position.set(u.x, gy, u.z);
      u.group.rotation.y = u.heading;

      if (u.leftLeg && u.rightLeg) {
        const swing = Math.sin(u.walkPhase) * 0.42;
        u.leftLeg.rotation.x = swing;
        u.rightLeg.rotation.x = -swing;
      }
    }

    // 3. Wanted State Machine (Pursuit -> Search -> Cooldown -> Cleared, OR safe fine/arrest)
    if (this.wantedStars > 0) {
      if (closestUnitDist < 6.2 && playerSpeedMs < 4.5) {
        // Safe arrest / traffic stop resolution (never traps or soft-locks player)
        const fine = this.getFineAmount();
        const bal = this.economy.getState().balanceInr;
        const deducted = Math.min(bal, fine);
        if (deducted > 0) {
          this.economy.debit(deducted, `Police Citation Stop (${this.wantedStars}★)`, clockText);
          arrestedMessage = `Stopped by Police Patrol: ₹${deducted} fine collected (${this.lastReason ?? 'traffic violation'}). Wanted status cleared.`;
        } else {
          arrestedMessage = `Stopped by Police Patrol: Formal warning issued (${this.lastReason ?? 'traffic violation'}). Drive safely!`;
        }
        this.clearWantedStatus(null);
      } else if (closestUnitDist < 75) {
        this.aiState = 'pursuit';
        this.evadeTimer = Math.min(24, this.evadeTimer + dt * 0.35);
        if (this.sirenCueCooldown <= 0) {
          this.sirenCueCooldown = 5.5;
          onSirenPulse?.();
        }
      } else if (closestUnitDist < 120) {
        this.aiState = 'search';
        this.evadeTimer -= dt * 0.65;
      } else {
        this.aiState = 'cooldown';
        this.evadeTimer -= dt;
      }

      if (this.wantedStars > 0 && this.evadeTimer <= 0) {
        this.clearWantedStatus(null);
        clearedMessage = 'Evaded police patrol — Wanted level cleared.';
      }
    } else {
      this.aiState = 'patrol';
    }

    return { arrestedMessage, clearedMessage };
  }

  public getTelemetry(): PoliceTelemetry {
    let activeUnits = 0;
    for (const u of this.units) {
      if (u.group.visible) activeUnits++;
    }
    return {
      wantedStars: this.wantedStars,
      aiState: this.aiState,
      lastReason: this.lastReason,
      cooldownRemainingSec: Math.max(0, Math.ceil(this.evadeTimer)),
      activeUnits,
      peacefulMode: this.peacefulMode,
      fineAmountInr: this.getFineAmount(),
    };
  }

  public dispose() {
    this.scene.remove(this.root);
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
