import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { ColliderBox, ColliderCircle } from './player';
import { ProceduralTextures } from './textures';
import { buildSignboardMesh, disposeOwnedSignboardResources } from './signboards';

export type BridgeStructureKind = 'flyover' | 'river-bridge' | 'rob' | 'suspension';

export interface VerifiedBridgeDef {
  id: string;
  name: string;
  regionName: string;
  kind: BridgeStructureKind;
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  /** Direction vector angle in radians (0 = +Z South, PI/2 = +X East) */
  bearingRad: number;
  /** Length of main elevated span in meters */
  mainSpan: number;
  /** Length of each sloped approach ramp in meters */
  rampLength: number;
  /** Total deck width including pedestrian walkways (meters) */
  deckWidth: number;
  /** Vertical clearance above terrain / lower road (meters) */
  clearanceHeight: number;
  pedestrianWalkway: boolean;
  drivableVehicles: boolean;
  /** Status verified for present-day completed world */
  status: 'verified-completed';
  completedYear: string;
  dataSource: string;
  description: string;
}

export interface ExcludedInfrastructureItem {
  id: string;
  name: string;
  status: 'proposed' | 'under-construction' | 'unverified';
  reason: string;
}

/**
 * Infrastructure explicitly EXCLUDED from the present-day drivable/walkable road network
 * because it is proposed, under-construction, or unverified as completed.
 */
export const EXCLUDED_INFRASTRUCTURE: ExcludedInfrastructureItem[] = [
  {
    id: 'rispana-bindal-elevated',
    name: 'Rispana & Bindal Elevated Expressway Corridors',
    status: 'proposed',
    reason: 'Proposed / pre-completion elevated projects; omitted from drivable network.',
  },
  {
    id: 'dehradun-mussoorie-ropeway-elevated',
    name: 'Dehradun–Mussoorie Ropeway / Elevated Link',
    status: 'under-construction',
    reason: 'Under construction; excluded from completed present-day infrastructure.',
  },
  {
    id: 'lakshman-jhula-historic',
    name: 'Historic Lakshman Jhula (1929)',
    status: 'unverified',
    reason: 'Permanently closed & barricaded for safety; viewable only (use adjacent Bajrang Setu).',
  },
];

function makeBridge(
  raw: Omit<VerifiedBridgeDef, 'worldX' | 'worldZ'>
): VerifiedBridgeDef {
  const pt = latLonToWorld(raw.lat, raw.lon);
  return {
    ...raw,
    worldX: pt.x,
    worldZ: pt.z,
  };
}

/**
 * Present-day verified, completed & operational bridges, flyovers and railway overbridges
 * across Dehradun, Doiwala and Rishikesh.
 */
export const VERIFIED_BRIDGES: VerifiedBridgeDef[] = [
  makeBridge({
    id: 'isbt-flyover',
    name: 'ISBT Flyover',
    regionName: 'Dehradun',
    kind: 'flyover',
    lat: 30.2896,
    lon: 77.9994,
    bearingRad: 0.72, // SW-NE Saharanpur Rd / Haridwar Bypass axis
    mainSpan: 130,
    rampLength: 62,
    deckWidth: 13.5,
    clearanceHeight: 6.4,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: '2017',
    dataSource: 'Verified completed Dehradun arterial flyover (approx. 3D deck geometry)',
    description: 'Four-lane grade-separated flyover over ISBT Saharanpur Road & Shimla Bypass junction.',
  }),
  makeBridge({
    id: 'ballupur-flyover',
    name: 'Ballupur Flyover',
    regionName: 'Dehradun',
    kind: 'flyover',
    lat: 30.3338,
    lon: 78.0117,
    bearingRad: -1.12, // Chakrata Rd axis toward FRI
    mainSpan: 118,
    rampLength: 56,
    deckWidth: 12.6,
    clearanceHeight: 6.2,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: '2016',
    dataSource: 'Verified completed Dehradun flyover at Ballupur Chowk (approx. 3D deck geometry)',
    description: 'Grade-separated flyover carrying Chakrata Road over GMS Road junction toward FRI.',
  }),
  makeBridge({
    id: 'balliwala-flyover',
    name: 'Balliwala Flyover',
    regionName: 'Dehradun',
    kind: 'flyover',
    lat: 30.3173,
    lon: 78.0091,
    bearingRad: 0.14, // North-South GMS Road axis
    mainSpan: 112,
    rampLength: 54,
    deckWidth: 12.0,
    clearanceHeight: 6.1,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: '2016',
    dataSource: 'Verified completed GMS Road flyover at Balliwala Chowk (approx. 3D geometry)',
    description: 'Elevated two-way flyover carrying GMS Road traffic cleanly above Balliwala intersection.',
  }),
  makeBridge({
    id: 'rispana-bridge',
    name: 'Rispana Bridge',
    regionName: 'Dehradun',
    kind: 'river-bridge',
    lat: 30.296,
    lon: 78.056,
    bearingRad: 2.38, // Haridwar Rd crossing Rispana Rao
    mainSpan: 68,
    rampLength: 32,
    deckWidth: 13.8,
    clearanceHeight: 4.8,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: 'Existing',
    dataSource: 'Verified Haridwar Road crossing over Rispana Rao',
    description: 'Multi-lane reinforced concrete river bridge carrying Haridwar Road across Rispana River.',
  }),
  makeBridge({
    id: 'bindal-bridge',
    name: 'Bindal Pul (Bindal Bridge)',
    regionName: 'Dehradun',
    kind: 'river-bridge',
    lat: 30.3278,
    lon: 78.0278,
    bearingRad: -1.16, // Chakrata Rd over Bindal Rao
    mainSpan: 58,
    rampLength: 28,
    deckWidth: 12.2,
    clearanceHeight: 4.5,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: 'Existing',
    dataSource: 'Verified Chakrata Road crossing over Bindal Rao',
    description: 'Concrete girder bridge carrying Chakrata Road across Bindal River west of Clock Tower.',
  }),
  makeBridge({
    id: 'mohkampur-rob',
    name: 'Mohkampur Flyover / ROB',
    regionName: 'Dehradun',
    kind: 'rob',
    lat: 30.2815,
    lon: 78.0695,
    bearingRad: 2.35, // Haridwar Rd / NH-7 over railway line
    mainSpan: 126,
    rampLength: 60,
    deckWidth: 13.6,
    clearanceHeight: 6.8,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: '2018',
    dataSource: 'Verified completed NH-7 Railway Overbridge at Mohkampur',
    description: 'Four-lane railway overbridge on Haridwar Road connecting Rispana to Mall of Dehradun.',
  }),
  makeBridge({
    id: 'prince-chowk-rob',
    name: 'Haridwar Bypass / Railway Overbridge',
    regionName: 'Dehradun',
    kind: 'rob',
    lat: 30.3125,
    lon: 78.0362,
    bearingRad: 1.48,
    mainSpan: 92,
    rampLength: 48,
    deckWidth: 11.4,
    clearanceHeight: 6.5,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: 'Existing',
    dataSource: 'Verified Dehradun Railway Yard Overbridge corridor',
    description: 'Grade-separated railway overbridge near Dehradun Railway Station & Prince Chowk.',
  }),
  makeBridge({
    id: 'song-river-bridge',
    name: 'Song River Bridge (Doiwala)',
    regionName: 'Doiwala',
    kind: 'river-bridge',
    lat: 30.1765,
    lon: 78.128,
    bearingRad: 1.25,
    mainSpan: 110,
    rampLength: 40,
    deckWidth: 12.8,
    clearanceHeight: 5.4,
    pedestrianWalkway: true,
    drivableVehicles: true,
    status: 'verified-completed',
    completedYear: 'Existing',
    dataSource: 'Verified NH-7 Song River Bridge near Doiwala / Lachhiwala',
    description: 'Multi-span highway girder bridge crossing the Song River between Doiwala and Bhaniyawala.',
  }),
  makeBridge({
    id: 'janki-setu',
    name: 'Janki Setu',
    regionName: 'Rishikesh',
    kind: 'suspension',
    lat: 30.1182,
    lon: 78.3088,
    bearingRad: 1.42, // Spanning Ganga East-West between Kailash Gate & Swargashram
    mainSpan: 92,
    rampLength: 22,
    deckWidth: 6.4,
    clearanceHeight: 5.0,
    pedestrianWalkway: true,
    drivableVehicles: false, // Pedestrian & two-wheeler suspension bridge
    status: 'verified-completed',
    completedYear: '2020',
    dataSource: 'Verified completed 3-lane suspension bridge over the Ganga (opened Nov 2020)',
    description: 'Modern three-lane pedestrian and two-wheeler suspension bridge across the Ganga in Rishikesh.',
  }),
];

/**
 * Extra walkable deck descriptors for already-built landmark suspension bridges (Ram Jhula & Bajrang Setu)
 * so players and two-wheelers walk/ride cleanly across their elevated decks with zero sinking.
 */
interface ExtraWalkableBridgeSpan {
  id: string;
  name: string;
  centerX: number;
  centerZ: number;
  baseY: number;
  halfSpan: number;
  rampLen: number;
  halfWidth: number;
  deckHeight: number;
  /** Axis is along +X (bearing = PI/2) for landmarks.ts suspension bridges */
}

export interface DeckSampleResult {
  onDeck: boolean;
  deckY: number;
  bridgeId: string | null;
  bridgeName: string | null;
  underDeckCeiling: number | null;
  slopeDeg: number;
}

interface ActiveBridgeInstance {
  def: VerifiedBridgeDef;
  group: THREE.Group;
  pierCircles: ColliderCircle[];
  railingBoxes: ColliderBox[];
}

export class BridgeManager {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly deckMat: THREE.MeshStandardMaterial;
  private readonly concreteMat: THREE.MeshStandardMaterial;
  private readonly sidewalkMat: THREE.MeshStandardMaterial;
  private readonly railMat: THREE.MeshStandardMaterial;
  private readonly cableMat: THREE.MeshStandardMaterial;
  private readonly saffronMat: THREE.MeshStandardMaterial;
  private readonly railTrackMat: THREE.MeshStandardMaterial;

  private readonly active = new Map<string, ActiveBridgeInstance>();
  private readonly extraSpans: ExtraWalkableBridgeSpan[] = [];
  private readonly streamRadius = 680;
  private lastCheckX = Number.NaN;
  private lastCheckZ = Number.NaN;

  constructor(scene: THREE.Scene, textures: ProceduralTextures) {
    this.scene = scene;
    this.scene.add(this.root);

    this.deckMat = new THREE.MeshStandardMaterial({
      map: textures.asphalt,
      roughness: 0.86,
      metalness: 0.04,
    });
    this.concreteMat = new THREE.MeshStandardMaterial({
      color: 0xb9b4ab,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0x9aa0a6,
      roughness: 0.85,
    });
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0xdce2e8,
      roughness: 0.45,
      metalness: 0.55,
    });
    this.cableMat = new THREE.MeshStandardMaterial({
      color: 0xc2ccd6,
      roughness: 0.35,
      metalness: 0.72,
    });
    this.saffronMat = new THREE.MeshStandardMaterial({
      color: 0xd96b27,
      roughness: 0.68,
    });
    this.railTrackMat = new THREE.MeshStandardMaterial({
      color: 0x4b5159,
      roughness: 0.55,
      metalness: 0.6,
    });

    // Register walkable decks for Ram Jhula & Bajrang Setu (built in landmarks.ts)
    const ramPt = latLonToWorld(30.1233, 78.3145);
    this.extraSpans.push({
      id: 'ram-jhula',
      name: 'Ram Jhula',
      centerX: ramPt.x,
      centerZ: ramPt.z,
      baseY: getTerrainHeight(ramPt.x, ramPt.z),
      halfSpan: 42,
      rampLen: 10,
      halfWidth: 2.6,
      deckHeight: 3.65,
    });

    const bsPt = latLonToWorld(30.1264, 78.33);
    this.extraSpans.push({
      id: 'bajrang-setu',
      name: 'Bajrang Setu',
      centerX: bsPt.x,
      centerZ: bsPt.z + 16, // Matches z = +16 offset in landmarks.ts
      baseY: getTerrainHeight(bsPt.x, bsPt.z),
      halfSpan: 43,
      rampLen: 10,
      halfWidth: 3.6,
      deckHeight: 4.05,
    });
  }

  public getAllBridges(): VerifiedBridgeDef[] {
    return VERIFIED_BRIDGES;
  }

  public getBridgeById(id: string): VerifiedBridgeDef | undefined {
    return VERIFIED_BRIDGES.find((b) => b.id === id);
  }

  /**
   * Computes exact elevation of a verified bridge/flyover deck at local longitudinal coordinate `u`
   * (where u = 0 is center of main span, |u| <= halfSpan is main span, and halfSpan..halfTotal is ramp).
   */
  public computeBridgeDeckY(def: VerifiedBridgeDef, u: number): number {
    const dirX = Math.sin(def.bearingRad);
    const dirZ = Math.cos(def.bearingRad);
    const halfSpan = def.mainSpan * 0.5;
    const halfTotal = halfSpan + def.rampLength;

    const startX = def.worldX - dirX * halfTotal;
    const startZ = def.worldZ - dirZ * halfTotal;
    const endX = def.worldX + dirX * halfTotal;
    const endZ = def.worldZ + dirZ * halfTotal;

    const yStart = getTerrainHeight(startX, startZ);
    const yEnd = getTerrainHeight(endX, endZ);
    const yCenterGround = getTerrainHeight(def.worldX, def.worldZ);
    const deckPeakY = Math.max(yCenterGround, (yStart + yEnd) * 0.5) + def.clearanceHeight;

    if (Math.abs(u) <= halfSpan) {
      // Gentle arch crown (+0.35m at center) for realistic drainage & structural profile
      const crown = (1 - (u / halfSpan) ** 2) * 0.35;
      return deckPeakY + crown;
    }

    if (u < -halfSpan) {
      const t = THREE.MathUtils.clamp((u + halfTotal) / def.rampLength, 0, 1);
      // Smooth hermite transition at ends so vehicles/players never hit a sharp lip
      const s = t * t * (3 - 2 * t);
      return yStart + (deckPeakY - yStart) * s;
    }

    const t = THREE.MathUtils.clamp((halfTotal - u) / def.rampLength, 0, 1);
    const s = t * t * (3 - 2 * t);
    return yEnd + (deckPeakY - yEnd) * s;
  }

  /**
   * Multi-level grade-separated surface sampler:
   * - If the player/vehicle approaches via ramp or is already near/above the bridge deck,
   *   returns `onDeck: true` with exact `deckY` (so they travel cleanly OVER the flyover/bridge).
   * - If the player/vehicle is underneath the elevated main span on the lower road,
   *   returns `onDeck: false` with `underDeckCeiling` so they pass cleanly UNDER the flyover!
   */
  public sampleDeck(x: number, z: number, currentY: number): DeckSampleResult {
    // 1. Check verified flyovers, ROBs, river bridges & Janki Setu
    for (let i = 0; i < VERIFIED_BRIDGES.length; i++) {
      const def = VERIFIED_BRIDGES[i];
      const halfSpan = def.mainSpan * 0.5;
      const halfTotal = halfSpan + def.rampLength;
      const dx = x - def.worldX;
      const dz = z - def.worldZ;
      if (Math.abs(dx) > halfTotal + 14 || Math.abs(dz) > halfTotal + 14) continue;

      const dirX = Math.sin(def.bearingRad);
      const dirZ = Math.cos(def.bearingRad);
      const rightX = Math.cos(def.bearingRad);
      const rightZ = -Math.sin(def.bearingRad);

      const u = dx * dirX + dz * dirZ;
      const v = dx * rightX + dz * rightZ;

      const halfW = def.deckWidth * 0.5;
      if (Math.abs(u) <= halfTotal + 0.6 && Math.abs(v) <= halfW + 0.25) {
        const deckY = this.computeBridgeDeckY(def, u);
        const groundY = getTerrainHeight(x, z);
        const clearance = deckY - groundY;

        // Near ramp entry/exit (clearance < 2.0m) OR already up on deck (currentY >= deckY - 1.65m) -> snap to deck!
        if (clearance < 2.0 || currentY >= deckY - 1.65) {
          const dAhead = this.computeBridgeDeckY(def, Math.min(halfTotal, u + 1.5));
          const dBehind = this.computeBridgeDeckY(def, Math.max(-halfTotal, u - 1.5));
          const slopeRad = Math.atan2(Math.abs(dAhead - dBehind), 3.0);
          return {
            onDeck: true,
            deckY: deckY + 0.04,
            bridgeId: def.id,
            bridgeName: def.name,
            underDeckCeiling: null,
            slopeDeg: (slopeRad * 180) / Math.PI,
          };
        } else {
          // Passing cleanly UNDERNEATH the elevated flyover/bridge span
          return {
            onDeck: false,
            deckY: groundY,
            bridgeId: def.id,
            bridgeName: def.name,
            underDeckCeiling: deckY - 0.85,
            slopeDeg: 0,
          };
        }
      }
    }

    // 2. Check Ram Jhula & Bajrang Setu landmark suspension decks
    for (let i = 0; i < this.extraSpans.length; i++) {
      const sp = this.extraSpans[i];
      const dx = x - sp.centerX;
      const dz = z - sp.centerZ;
      const halfTotal = sp.halfSpan + sp.rampLen;
      if (Math.abs(dx) <= halfTotal + 0.8 && Math.abs(dz) <= sp.halfWidth + 0.3) {
        let deckY = sp.baseY + sp.deckHeight;
        if (Math.abs(dx) > sp.halfSpan) {
          const t = THREE.MathUtils.clamp((halfTotal - Math.abs(dx)) / sp.rampLen, 0, 1);
          deckY = sp.baseY + sp.deckHeight * t;
        }
        if (currentY >= deckY - 1.8 || deckY - sp.baseY < 1.8) {
          return {
            onDeck: true,
            deckY,
            bridgeId: sp.id,
            bridgeName: sp.name,
            underDeckCeiling: null,
            slopeDeg: Math.abs(dx) > sp.halfSpan ? 18 : 0,
          };
        }
      }
    }

    return {
      onDeck: false,
      deckY: getTerrainHeight(x, z),
      bridgeId: null,
      bridgeName: null,
      underDeckCeiling: null,
      slopeDeg: 0,
    };
  }

  /**
   * Prevents players/vehicles currently ON a flyover deck from walking/driving sideways off the parapet,
   * while allowing unrestricted movement under the flyover on the lower road (only colliding with concrete piers).
   */
  public constrainToBridgeGuardrails(
    pos: { x: number; y: number; z: number },
    radius = 0.5
  ): boolean {
    for (let i = 0; i < VERIFIED_BRIDGES.length; i++) {
      const def = VERIFIED_BRIDGES[i];
      const halfSpan = def.mainSpan * 0.5;
      const halfTotal = halfSpan + def.rampLength;
      const dx = pos.x - def.worldX;
      const dz = pos.z - def.worldZ;
      if (Math.abs(dx) > halfTotal + 4 || Math.abs(dz) > halfTotal + 4) continue;

      const dirX = Math.sin(def.bearingRad);
      const dirZ = Math.cos(def.bearingRad);
      const rightX = Math.cos(def.bearingRad);
      const rightZ = -Math.sin(def.bearingRad);

      const u = dx * dirX + dz * dirZ;
      const v = dx * rightX + dz * rightZ;
      if (Math.abs(u) > halfTotal - 1.0) continue;

      const deckY = this.computeBridgeDeckY(def, u);
      const groundY = getTerrainHeight(pos.x, pos.z);
      if (deckY - groundY < 1.35 || pos.y < deckY - 1.4) continue;

      const maxV = def.deckWidth * 0.5 - 0.55 - radius;
      if (Math.abs(v) > maxV && Math.abs(v) < def.deckWidth * 0.5 + 1.5) {
        const clampedV = Math.sign(v) * maxV;
        pos.x = def.worldX + dirX * u + rightX * clampedV;
        pos.z = def.worldZ + dirZ * u + rightZ * clampedV;
        return true;
      }
    }
    return false;
  }

  public appendActiveColliders(
    px: number,
    pz: number,
    playerY: number,
    outBoxes: ColliderBox[],
    outCircles: ColliderCircle[]
  ) {
    for (const inst of this.active.values()) {
      const def = inst.def;
      const halfTotal = def.mainSpan * 0.5 + def.rampLength + 12;
      if (Math.abs(px - def.worldX) > halfTotal || Math.abs(pz - def.worldZ) > halfTotal) {
        continue;
      }
      // Only enforce under-bridge concrete pier & embankment colliders when player/vehicle is strictly BELOW the deck at their current span position
      const dx = px - def.worldX;
      const dz = pz - def.worldZ;
      const dirX = Math.sin(def.bearingRad);
      const dirZ = Math.cos(def.bearingRad);
      const rightX = Math.cos(def.bearingRad);
      const rightZ = -Math.sin(def.bearingRad);
      const uLocal = dx * dirX + dz * dirZ;
      const vLocal = dx * rightX + dz * rightZ;
      const halfSpanTotal = def.mainSpan * 0.5 + def.rampLength;
      const deckHere = this.computeBridgeDeckY(def, THREE.MathUtils.clamp(uLocal, -halfSpanTotal, halfSpanTotal));
      const onDeckOrRamp =
        Math.abs(uLocal) <= halfSpanTotal + 2 &&
        Math.abs(vLocal) <= def.deckWidth * 0.5 + 0.6 &&
        playerY >= deckHere - 0.9;
      if (!onDeckOrRamp && playerY < deckHere - 0.85) {
        for (const c of inst.pierCircles) {
          outCircles.push(c);
        }
      }
      for (const b of inst.railingBoxes) {
        outBoxes.push(b);
      }
    }
  }

  public update(playerX: number, playerZ: number, force = false) {
    if (!force && Math.hypot(playerX - this.lastCheckX, playerZ - this.lastCheckZ) < 60) {
      return;
    }
    this.lastCheckX = playerX;
    this.lastCheckZ = playerZ;

    for (const def of VERIFIED_BRIDGES) {
      const dist = Math.hypot(playerX - def.worldX, playerZ - def.worldZ);
      const isActive = this.active.has(def.id);

      if (dist <= this.streamRadius && !isActive) {
        const built = this.buildBridgeStructure(def);
        this.root.add(built.group);
        this.active.set(def.id, built);
      } else if (dist > this.streamRadius + 180 && isActive) {
        const inst = this.active.get(def.id)!;
        this.disposeInstance(inst);
        this.active.delete(def.id);
      }
    }
  }

  private buildBridgeStructure(def: VerifiedBridgeDef): ActiveBridgeInstance {
    const group = new THREE.Group();
    const pierCircles: ColliderCircle[] = [];
    const railingBoxes: ColliderBox[] = [];

    const dirX = Math.sin(def.bearingRad);
    const dirZ = Math.cos(def.bearingRad);
    const rightX = Math.cos(def.bearingRad);
    const rightZ = -Math.sin(def.bearingRad);

    const halfSpan = def.mainSpan * 0.5;
    const halfTotal = halfSpan + def.rampLength;
    const totalLen = halfTotal * 2;
    const segCount = Math.max(24, Math.ceil(totalLen / 6.5));
    const segStep = totalLen / segCount;

    // 1. Continuous segmented deck + concrete box-girder underside + pedestrian sidewalks + guardrails
    for (let i = 0; i < segCount; i++) {
      const u0 = -halfTotal + i * segStep;
      const u1 = u0 + segStep;
      const uMid = (u0 + u1) * 0.5;

      const y0 = this.computeBridgeDeckY(def, u0);
      const y1 = this.computeBridgeDeckY(def, u1);
      const yMid = (y0 + y1) * 0.5;

      const actualLen = Math.hypot(segStep, y1 - y0) + 0.14;
      const pitch = Math.atan2(y1 - y0, segStep);

      const wx = def.worldX + dirX * uMid;
      const wz = def.worldZ + dirZ * uMid;

      const segGroup = new THREE.Group();
      segGroup.position.set(wx, yMid, wz);
      segGroup.rotation.y = def.bearingRad;
      segGroup.rotation.x = -pitch;

      // Roadway asphalt surface
      const roadW = def.pedestrianWalkway ? def.deckWidth - 2.4 : def.deckWidth - 0.8;
      const deckMesh = new THREE.Mesh(
        new THREE.BoxGeometry(roadW, 0.36, actualLen),
        this.deckMat
      );
      deckMesh.position.y = -0.18;
      deckMesh.receiveShadow = true;
      deckMesh.castShadow = true;
      segGroup.add(deckMesh);

      // Concrete structural box girder / soffit
      const girderH = def.kind === 'suspension' ? 0.45 : 0.95;
      const girder = new THREE.Mesh(
        new THREE.BoxGeometry(def.deckWidth - 0.6, girderH, actualLen),
        this.concreteMat
      );
      girder.position.y = -0.36 - girderH * 0.5;
      girder.castShadow = true;
      girder.receiveShadow = true;
      segGroup.add(girder);

      // Raised pedestrian sidewalks on both edges
      if (def.pedestrianWalkway) {
        const swOffset = def.deckWidth * 0.5 - 0.65;
        for (const side of [-1, 1]) {
          const sw = new THREE.Mesh(
            new THREE.BoxGeometry(1.15, 0.24, actualLen),
            this.sidewalkMat
          );
          sw.position.set(side * swOffset, 0.04, 0);
          sw.receiveShadow = true;
          segGroup.add(sw);
        }
      }

      // Concrete crash barrier + tubular steel railing on both sides
      const railX = def.deckWidth * 0.5 - 0.18;
      for (const side of [-1, 1]) {
        const parapet = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.82, actualLen),
          this.concreteMat
        );
        parapet.position.set(side * railX, 0.41, 0);
        parapet.castShadow = true;
        segGroup.add(parapet);

        const topBar = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.14, actualLen),
          this.railMat
        );
        topBar.position.set(side * railX, 1.08, 0);
        segGroup.add(topBar);
      }

      // Solid earth/concrete embankment fill under lower approach ramps (when clearance < 4.2m)
      const groundMid = getTerrainHeight(wx, wz);
      const clearMid = yMid - groundMid;
      if (Math.abs(uMid) > halfSpan + 6 && clearMid > 0.25 && clearMid < 4.2) {
        const embH = clearMid + 1.2;
        const emb = new THREE.Mesh(
          new THREE.BoxGeometry(def.deckWidth - 0.3, embH, actualLen),
          this.concreteMat
        );
        emb.position.y = -0.36 - embH * 0.5;
        emb.receiveShadow = true;
        segGroup.add(emb);
        // Add solid embankment side collision circles when ground-level vehicles approach ramp sideways
        if (clearMid > 0.85) {
          const embOff = def.deckWidth * 0.5 - 1.2;
          for (const side of [-1, 1]) {
            pierCircles.push({
              x: wx + rightX * side * embOff,
              z: wz + rightZ * side * embOff,
              radius: 1.15,
              label: `${def.name} Ramp Wall`,
            });
          }
        }
      }

      group.add(segGroup);
    }

    // 2. Reinforced Concrete T-Piers / Columns supporting main elevated span (leaving center road clear!)
    const pierSpacing = def.kind === 'suspension' ? 42 : 24;
    for (let u = -halfSpan; u <= halfSpan + 0.1; u += pierSpacing) {
      // Leave central intersection bay wide open for crossing lower road traffic (no pier at u = 0 for flyovers)
      if (def.kind === 'flyover' && Math.abs(u) < 10) continue;

      const px = def.worldX + dirX * u;
      const pz = def.worldZ + dirZ * u;
      const deckY = this.computeBridgeDeckY(def, u);
      const gY = getTerrainHeight(px, pz);
      const colH = Math.max(1.5, deckY - gY - 0.9);

      // Pier cap beam (transverse hammerhead)
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(def.deckWidth - 1.2, 1.0, 2.2),
        this.concreteMat
      );
      cap.position.set(px, deckY - 1.45, pz);
      cap.rotation.y = def.bearingRad;
      cap.castShadow = true;
      group.add(cap);

      // Twin columns for wide bridges or central cylindrical pier for flyovers
      if (def.kind === 'flyover') {
        const col = new THREE.Mesh(
          new THREE.CylinderGeometry(1.05, 1.2, colH + 1.4, 12),
          this.concreteMat
        );
        col.position.set(px, gY + colH * 0.5 - 0.7, pz);
        col.castShadow = true;
        col.receiveShadow = true;
        group.add(col);
        pierCircles.push({
          x: px,
          z: pz,
          radius: 1.3,
          label: `${def.name} Support Pier`,
        });
      } else {
        const colOffset = def.deckWidth * 0.32;
        for (const side of [-1, 1]) {
          const cx = px + rightX * side * colOffset;
          const cz = pz + rightZ * side * colOffset;
          const col = new THREE.Mesh(
            new THREE.CylinderGeometry(0.68, 0.82, colH + 1.8, 10),
            this.concreteMat
          );
          col.position.set(cx, gY + colH * 0.5 - 0.9, cz);
          col.castShadow = true;
          group.add(col);
          pierCircles.push({
            x: cx,
            z: cz,
            radius: 0.9,
            label: `${def.name} Pier`,
          });
        }
      }
    }

    // 3. Suspension Towers & Catenary Cables for Janki Setu (Rishikesh)
    if (def.kind === 'suspension') {
      const towerH = 21;
      for (const dir of [-1, 1]) {
        const tu = dir * (halfSpan - 4);
        const tx = def.worldX + dirX * tu;
        const tz = def.worldZ + dirZ * tu;
        const gy = getTerrainHeight(tx, tz);
        const towerG = new THREE.Group();
        towerG.position.set(tx, gy, tz);
        towerG.rotation.y = def.bearingRad;

        for (const side of [-1, 1]) {
          const sx = side * (def.deckWidth * 0.5 + 0.5);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1.3, towerH, 1.3), this.saffronMat);
          leg.position.set(sx, towerH * 0.5, 0);
          leg.castShadow = true;
          towerG.add(leg);
          const wxLeg = tx + rightX * sx;
          const wzLeg = tz + rightZ * sx;
          pierCircles.push({
            x: wxLeg,
            z: wzLeg,
            radius: 0.95,
            label: `${def.name} Suspension Tower`,
          });
        }
        const topBeam = new THREE.Mesh(
          new THREE.BoxGeometry(def.deckWidth + 2.4, 1.3, 1.5),
          this.concreteMat
        );
        topBeam.position.set(0, towerH - 1.1, 0);
        towerG.add(topBeam);
        group.add(towerG);
      }

      // Main catenary cables
      const cableSegs = 12;
      const spanCable = (halfSpan - 4) * 2;
      for (const side of [-1, 1]) {
        const latOff = side * (def.deckWidth * 0.5 + 0.45);
        for (let i = 0; i < cableSegs; i++) {
          const t0 = i / cableSegs;
          const t1 = (i + 1) / cableSegs;
          const u0 = -(halfSpan - 4) + t0 * spanCable;
          const u1 = -(halfSpan - 4) + t1 * spanCable;
          const deck0 = this.computeBridgeDeckY(def, u0);
          const deck1 = this.computeBridgeDeckY(def, u1);
          const sag = (t: number) => {
            const norm = (t - 0.5) * 2;
            return 2.2 + 12.5 * norm * norm;
          };
          const p0 = new THREE.Vector3(
            def.worldX + dirX * u0 + rightX * latOff,
            deck0 + sag(t0),
            def.worldZ + dirZ * u0 + rightZ * latOff
          );
          const p1 = new THREE.Vector3(
            def.worldX + dirX * u1 + rightX * latOff,
            deck1 + sag(t1),
            def.worldZ + dirZ * u1 + rightZ * latOff
          );
          const len = p0.distanceTo(p1);
          const cab = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.11, len, 6),
            this.cableMat
          );
          cab.position.copy(p0).add(p1).multiplyScalar(0.5);
          cab.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            p1.clone().sub(p0).normalize()
          );
          group.add(cab);
        }
      }
    }

    // 4. Railway tracks running perpendicular underneath Railway Overbridges (ROBs)
    if (def.kind === 'rob') {
      const gy = getTerrainHeight(def.worldX, def.worldZ);
      const trackG = new THREE.Group();
      trackG.position.set(def.worldX, gy + 0.12, def.worldZ);
      trackG.rotation.y = def.bearingRad + Math.PI * 0.5;
      for (const rz of [-1.2, 1.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 86), this.railTrackMat);
        rail.position.set(rz, 0.08, 0);
        trackG.add(rail);
      }
      group.add(trackG);
    }

    // 5. Verified Bridge / Flyover Entrance Nameplates at both approach ramps
    for (const endDir of [-1, 1]) {
      const su = endDir * (halfTotal - 2);
      const sx = def.worldX + dirX * su + rightX * (def.deckWidth * 0.5 + 1.6);
      const sz = def.worldZ + dirZ * su + rightZ * (def.deckWidth * 0.5 + 1.6);
      const sy = getTerrainHeight(sx, sz);

      const sign = buildSignboardMesh({
        title: def.name,
        subtitle:
          def.kind === 'flyover'
            ? `FLYOVER · CLEARANCE ${def.clearanceHeight.toFixed(1)}M`
            : def.kind === 'rob'
              ? `RAILWAY OVERBRIDGE · ${def.completedYear}`
              : def.kind === 'suspension'
                ? 'SUSPENSION BRIDGE · OPEN'
                : 'RIVER BRIDGE',
        style: 'road',
        width: 3.4,
        height: 0.88,
        withPosts: true,
        postHeight: 2.6,
      });
      sign.position.set(sx, sy + 2.75, sz);
      sign.rotation.y = def.bearingRad + (endDir > 0 ? 0 : Math.PI);
      group.add(sign);
    }

    return { def, group, pierCircles, railingBoxes };
  }

  private disposeInstance(inst: ActiveBridgeInstance) {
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
      this.disposeInstance(inst);
    }
    this.active.clear();
    this.scene.remove(this.root);
    this.deckMat.dispose();
    this.concreteMat.dispose();
    this.sidewalkMat.dispose();
    this.railMat.dispose();
    this.cableMat.dispose();
    this.saffronMat.dispose();
    this.railTrackMat.dispose();
  }
}
