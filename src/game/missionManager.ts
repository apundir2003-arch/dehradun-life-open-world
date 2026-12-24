import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { EconomyManager } from './economyManager';

export type MissionCategory = 'story' | 'delivery' | 'taxi' | 'shop-job' | 'cleanliness' | 'exploration';

export interface MissionCheckpoint {
  id: string;
  label: string;
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  radiusMeters: number;
}

export interface MissionDef {
  id: string;
  title: string;
  category: MissionCategory;
  regionName: string;
  description: string;
  rewardInr: number; // Fictional gameplay reward
  repeatable: boolean;
  timeLimitSec?: number;
  /** Optional cleanliness litter disposal target instead of pure waypoints */
  cleanlinessTargetCount?: number;
  checkpoints: MissionCheckpoint[];
}

export interface MissionTelemetry {
  activeMissionId: string | null;
  activeMissionTitle: string | null;
  activeCategory: MissionCategory | null;
  objectiveText: string | null;
  checkpointIndex: number;
  totalCheckpoints: number;
  distanceToTargetMeters: number | null;
  targetX: number | null;
  targetZ: number | null;
  timeRemainingSec: number | null;
  completedIds: string[];
  totalCompletions: number;
}

export interface MissionSaveSnapshot {
  completedIds: string[];
  totalCompletions: number;
  activeMissionId: string | null;
  checkpointIndex: number;
}

function makeCp(
  id: string,
  label: string,
  lat: number,
  lon: number,
  radiusMeters = 26
): MissionCheckpoint {
  const pt = latLonToWorld(lat, lon);
  return { id, label, lat, lon, worldX: pt.x, worldZ: pt.z, radiusMeters };
}

/**
 * Step 19: Modular Open-World Missions & Optional Jobs anchored to verified Uttarakhand map coordinates.
 * Strictly fictional gameplay assignments; implies zero real-world organizational endorsement.
 */
export const OPEN_WORLD_MISSIONS: MissionDef[] = [
  {
    id: 'story-doon-heritage',
    title: 'Doon Valley Heritage Circuit',
    category: 'story',
    regionName: 'Dehradun',
    description:
      'Explore central Dehradun by visiting Ghanta Ghar, Parade Ground, and the Forest Research Institute campus.',
    rewardInr: 450,
    repeatable: false,
    checkpoints: [
      makeCp('cp-gg', 'Start at Ghanta Ghar Clock Tower', 30.32433, 78.04187, 30),
      makeCp('cp-pg', 'Walk or drive to Parade Ground', 30.3249, 78.0482, 34),
      makeCp('cp-fri', 'Arrive at Forest Research Institute (FRI)', 30.34377, 77.99966, 48),
    ],
  },
  {
    id: 'story-mussoorie-climb',
    title: 'Queen of Hills: Mussoorie Ridge Ascent',
    category: 'exploration',
    regionName: 'Mussoorie',
    description:
      'Head up Rajpur Road from Dehradun and reach Mussoorie Mall Road & Gun Hill viewpoint.',
    rewardInr: 650,
    repeatable: false,
    checkpoints: [
      makeCp('cp-rajpur', 'Pass Rajpur Road Promenade', 30.3285, 78.0455, 34),
      makeCp('cp-muss-mall', 'Reach Mussoorie Mall Road', 30.4569, 78.0815, 42),
      makeCp('cp-gun-hill', 'Visit Gun Hill Viewpoint', 30.4596, 78.081, 40),
    ],
  },
  {
    id: 'story-ganga-bridges',
    title: 'Sacred Ganga Crossing Walk',
    category: 'exploration',
    regionName: 'Rishikesh',
    description:
      'Tour Triveni Ghat, walk across Ram Jhula, and visit Janki Setu in Rishikesh (respecting closed Lakshman Jhula).',
    rewardInr: 550,
    repeatable: false,
    checkpoints: [
      makeCp('cp-triveni', 'Visit Triveni Ghat Riverside', 30.1033, 78.2948, 38),
      makeCp('cp-ram-jhula', 'Walk to Ram Jhula Bridge', 30.1234, 78.3144, 38),
      makeCp('cp-janki-setu', 'Cross to Janki Setu Pedestrian Deck', 30.1194, 78.3112, 38),
    ],
  },
  {
    id: 'job-parcel-delivery',
    title: 'Job: Doon Express Parcel Delivery',
    category: 'delivery',
    regionName: 'Dehradun',
    description:
      'Pick up a fictional parcel near Ghanta Ghar and deliver it promptly to Mall of Dehradun on Haridwar Road.',
    rewardInr: 320,
    repeatable: true,
    timeLimitSec: 360,
    checkpoints: [
      makeCp('cp-del-pick', 'Collect parcel at Clock Tower Plaza', 30.32433, 78.04187, 28),
      makeCp('cp-del-drop', 'Deliver parcel at Mall of Dehradun entrance', 30.26688, 78.08219, 46),
    ],
  },
  {
    id: 'job-valley-taxi',
    title: 'Job: Valley Airport Taxi Run',
    category: 'taxi',
    regionName: 'Jolly Grant',
    description:
      'Pick up a commuter near Dehradun Railway Station / ISBT corridor and drive safely to Jolly Grant Airport terminal.',
    rewardInr: 480,
    repeatable: true,
    timeLimitSec: 480,
    checkpoints: [
      makeCp('cp-taxi-pick', 'Pick up commuter near Dehradun Railway Station', 30.3145, 78.0342, 40),
      makeCp('cp-taxi-drop', 'Drop off commuter at Jolly Grant Airport', 30.1945, 78.1805, 60),
    ],
  },
  {
    id: 'job-village-supply',
    title: 'Job: Bhaniyawala & Doiwala Farm Supply',
    category: 'delivery',
    regionName: 'Bhaniyawala',
    description:
      'Carry fresh fictional produce crates between Doiwala Town and Bhaniyawala Chowk market.',
    rewardInr: 280,
    repeatable: true,
    timeLimitSec: 300,
    checkpoints: [
      makeCp('cp-farm-1', 'Load crates at Doiwala Town Market', 30.1763, 78.1202, 38),
      makeCp('cp-farm-2', 'Deliver crates to Bhaniyawala Chowk', 30.1865, 78.1515, 38),
    ],
  },
  {
    id: 'job-mall-assistant',
    title: 'Job: Mall of Dehradun Floor Shift',
    category: 'shop-job',
    regionName: 'Dehradun',
    description:
      'Step inside Mall of Dehradun, inspect the Ground Floor Atrium, and ride the escalator or elevator to the Level 1 Food Court.',
    rewardInr: 260,
    repeatable: true,
    checkpoints: [
      makeCp('cp-mall-in', 'Enter Mall of Dehradun Atrium', 30.26688, 78.08219, 24),
      makeCp('cp-mall-l1', 'Reach Level 1 Food Court & Cinema Lobby', 30.26698, 78.08219, 20),
    ],
  },
  {
    id: 'job-clean-dehradun',
    title: 'Clean Dehradun Community Shift',
    category: 'cleanliness',
    regionName: 'Dehradun',
    description:
      'Pick up and properly bin 4 pieces of street litter anywhere in Dehradun, Bhaniyawala, or Rishikesh using [E].',
    rewardInr: 300,
    repeatable: true,
    cleanlinessTargetCount: 4,
    checkpoints: [],
  },
];

/**
 * Step 19: Modular Mission & Job Manager with 3D glowing checkpoint beacon, timed objectives,
 * anti-duplication reward crediting via EconomyManager, and save/restore support.
 */
export class MissionManager {
  private readonly scene: THREE.Scene;
  private readonly economy: EconomyManager;
  private readonly beaconGroup = new THREE.Group();
  private readonly beaconRing: THREE.Mesh;
  private readonly beaconBeam: THREE.Mesh;

  private activeMission: MissionDef | null = null;
  private checkpointIndex = 0;
  private timeRemainingSec: number | null = null;
  private cleanBaselineCount = 0;
  private completedIds = new Set<string>();
  private totalCompletions = 0;
  private rewardedKeys = new Set<string>();
  private pulsePhase = 0;

  constructor(scene: THREE.Scene, economy: EconomyManager) {
    this.scene = scene;
    this.economy = economy;

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const ringGeo = new THREE.RingGeometry(2.6, 3.4, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.beaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.beaconRing.position.y = 0.28;
    this.beaconGroup.add(this.beaconRing);

    this.beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.8, 36, 16, 1, true), beamMat);
    this.beaconBeam.position.y = 18;
    this.beaconGroup.add(this.beaconBeam);

    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);
  }

  public getAllMissions(): MissionDef[] {
    return OPEN_WORLD_MISSIONS;
  }

  public getSaveSnapshot(): MissionSaveSnapshot {
    return {
      completedIds: Array.from(this.completedIds),
      totalCompletions: this.totalCompletions,
      activeMissionId: this.activeMission?.id ?? null,
      checkpointIndex: this.checkpointIndex,
    };
  }

  public restoreSnapshot(snap: Partial<MissionSaveSnapshot> | undefined, currentCleanedCount = 0) {
    if (!snap) return;
    this.completedIds = new Set(Array.isArray(snap.completedIds) ? snap.completedIds : []);
    this.totalCompletions = Math.max(0, Number(snap.totalCompletions) || 0);
    if (snap.activeMissionId) {
      const found = OPEN_WORLD_MISSIONS.find((m) => m.id === snap.activeMissionId);
      if (found) {
        this.activeMission = found;
        this.checkpointIndex = Math.max(
          0,
          Math.min(Math.max(0, found.checkpoints.length - 1), Number(snap.checkpointIndex) || 0)
        );
        this.timeRemainingSec = found.timeLimitSec ?? null;
        this.cleanBaselineCount = currentCleanedCount;
        this.updateBeaconPosition();
      }
    }
  }

  public startMission(
    missionId: string,
    currentCleanedCount = 0
  ): { ok: boolean; message: string; firstCheckpoint?: MissionCheckpoint } {
    const def = OPEN_WORLD_MISSIONS.find((m) => m.id === missionId);
    if (!def) return { ok: false, message: 'Mission not found.' };
    if (!def.repeatable && this.completedIds.has(def.id)) {
      return { ok: false, message: `"${def.title}" is already completed.` };
    }
    this.activeMission = def;
    this.checkpointIndex = 0;
    this.timeRemainingSec = def.timeLimitSec ?? null;
    this.cleanBaselineCount = currentCleanedCount;
    this.updateBeaconPosition();

    return {
      ok: true,
      message: `Started: ${def.title} (Reward: ₹${def.rewardInr})`,
      firstCheckpoint: def.checkpoints[0],
    };
  }

  public abandonMission(): { ok: boolean; message: string } {
    if (!this.activeMission) return { ok: false, message: 'No active mission to cancel.' };
    const name = this.activeMission.title;
    this.activeMission = null;
    this.checkpointIndex = 0;
    this.timeRemainingSec = null;
    this.beaconGroup.visible = false;
    return { ok: true, message: `Cancelled mission: ${name}` };
  }

  private updateBeaconPosition() {
    if (!this.activeMission || this.activeMission.checkpoints.length === 0) {
      this.beaconGroup.visible = false;
      return;
    }
    const cp = this.activeMission.checkpoints[this.checkpointIndex];
    if (!cp) {
      this.beaconGroup.visible = false;
      return;
    }
    const gy = getTerrainHeight(cp.worldX, cp.worldZ);
    this.beaconGroup.position.set(cp.worldX, gy, cp.worldZ);
    this.beaconGroup.visible = true;
  }

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    totalCleanedCount: number,
    clockText: string
  ): { eventMessage: string | null; completed: boolean; failed: boolean } {
    if (!this.activeMission) {
      this.beaconGroup.visible = false;
      return { eventMessage: null, completed: false, failed: false };
    }

    this.pulsePhase += dt * 3.2;
    if (this.beaconGroup.visible) {
      const s = 1 + Math.sin(this.pulsePhase) * 0.14;
      this.beaconRing.scale.set(s, s, 1);
      this.beaconBeam.rotation.y += dt * 0.7;
    }

    // Check timed limit
    if (this.timeRemainingSec !== null) {
      this.timeRemainingSec -= dt;
      if (this.timeRemainingSec <= 0) {
        const failedName = this.activeMission.title;
        this.activeMission = null;
        this.timeRemainingSec = null;
        this.beaconGroup.visible = false;
        return {
          eventMessage: `Time expired for "${failedName}". You can retry anytime from the Missions menu.`,
          completed: false,
          failed: true,
        };
      }
    }

    // Case A: Cleanliness shift mission
    if (this.activeMission.cleanlinessTargetCount) {
      const done = totalCleanedCount - this.cleanBaselineCount;
      if (done >= this.activeMission.cleanlinessTargetCount) {
        const msg = this.finishActiveMission(clockText);
        return { eventMessage: msg, completed: true, failed: false };
      }
      return { eventMessage: null, completed: false, failed: false };
    }

    // Case B: Checkpoint-based mission
    const cp = this.activeMission.checkpoints[this.checkpointIndex];
    if (!cp) return { eventMessage: null, completed: false, failed: false };

    const dist = Math.hypot(playerX - cp.worldX, playerZ - cp.worldZ);
    // Special Level 1 height check for Mall Assistant second checkpoint
    const requiresUpperMall = cp.id === 'cp-mall-l1';
    const baseMallY = getTerrainHeight(cp.worldX, cp.worldZ);
    const heightOk = !requiresUpperMall || playerY >= baseMallY + 3.5;

    if (dist <= cp.radiusMeters && heightOk) {
      this.checkpointIndex++;
      if (this.checkpointIndex >= this.activeMission.checkpoints.length) {
        const msg = this.finishActiveMission(clockText);
        return { eventMessage: msg, completed: true, failed: false };
      } else {
        this.updateBeaconPosition();
        const nextCp = this.activeMission.checkpoints[this.checkpointIndex];
        return {
          eventMessage: `Checkpoint reached! Next: ${nextCp.label}`,
          completed: false,
          failed: false,
        };
      }
    }

    return { eventMessage: null, completed: false, failed: false };
  }

  private finishActiveMission(clockText: string): string {
    const def = this.activeMission!;
    const rewardKey = def.repeatable
      ? `${def.id}#${this.totalCompletions + 1}`
      : def.id;

    let rewardNote = '';
    if (!this.rewardedKeys.has(rewardKey)) {
      this.rewardedKeys.add(rewardKey);
      this.economy.credit(def.rewardInr, `Mission Reward: ${def.title}`, clockText);
      rewardNote = ` +₹${def.rewardInr} credited to Wallet!`;
    }

    this.completedIds.add(def.id);
    this.totalCompletions++;
    this.activeMission = null;
    this.checkpointIndex = 0;
    this.timeRemainingSec = null;
    this.beaconGroup.visible = false;

    return `Mission Complete: ${def.title}!${rewardNote}`;
  }

  public getTelemetry(playerX: number, playerZ: number, totalCleanedCount: number): MissionTelemetry {
    if (!this.activeMission) {
      return {
        activeMissionId: null,
        activeMissionTitle: null,
        activeCategory: null,
        objectiveText: null,
        checkpointIndex: 0,
        totalCheckpoints: 0,
        distanceToTargetMeters: null,
        targetX: null,
        targetZ: null,
        timeRemainingSec: null,
        completedIds: Array.from(this.completedIds),
        totalCompletions: this.totalCompletions,
      };
    }

    if (this.activeMission.cleanlinessTargetCount) {
      const done = Math.max(0, totalCleanedCount - this.cleanBaselineCount);
      return {
        activeMissionId: this.activeMission.id,
        activeMissionTitle: this.activeMission.title,
        activeCategory: this.activeMission.category,
        objectiveText: `Pick up & bin litter (${done}/${this.activeMission.cleanlinessTargetCount}) using [E]`,
        checkpointIndex: done,
        totalCheckpoints: this.activeMission.cleanlinessTargetCount,
        distanceToTargetMeters: null,
        targetX: null,
        targetZ: null,
        timeRemainingSec: this.timeRemainingSec !== null ? Math.ceil(this.timeRemainingSec) : null,
        completedIds: Array.from(this.completedIds),
        totalCompletions: this.totalCompletions,
      };
    }

    const cp = this.activeMission.checkpoints[this.checkpointIndex];
    const dist = cp ? Math.round(Math.hypot(playerX - cp.worldX, playerZ - cp.worldZ)) : null;
    return {
      activeMissionId: this.activeMission.id,
      activeMissionTitle: this.activeMission.title,
      activeCategory: this.activeMission.category,
      objectiveText: cp ? cp.label : this.activeMission.description,
      checkpointIndex: this.checkpointIndex + 1,
      totalCheckpoints: this.activeMission.checkpoints.length,
      distanceToTargetMeters: dist,
      targetX: cp?.worldX ?? null,
      targetZ: cp?.worldZ ?? null,
      timeRemainingSec: this.timeRemainingSec !== null ? Math.ceil(this.timeRemainingSec) : null,
      completedIds: Array.from(this.completedIds),
      totalCompletions: this.totalCompletions,
    };
  }

  public dispose() {
    this.scene.remove(this.beaconGroup);
    this.beaconGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
  }
}
