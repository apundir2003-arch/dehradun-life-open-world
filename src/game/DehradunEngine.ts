import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createProceduralTextures, ProceduralTextures } from './textures';
import { buildDehradunWorld, updateWorldBackdrop, WorldBackdropRefs, WorldLightingRefs } from './world';
import {
  ColliderBox,
  ColliderCircle,
  ColliderPolygon,
  MovementConfig,
  PlayerMovementSnapshot,
  SurfaceSample,
  ThirdPersonPlayer,
  TravelMode,
  WorldColliders,
} from './player';
import { SoundEngine } from './audio';
import { DayNightController, formatDigitalClock, getPhaseLabel, WeatherMode } from './dayNight';
import { LandmarkDef, LandmarkManager } from './landmarks';
import {
  BuildingCategory,
  MinimapSnapshot,
  OsmWorldManager,
  OsmWorldStats,
  RoofShape,
} from './osmWorldManager';
import { loadAllCachedOsmDatasets } from '../osm/client';
import {
  getElevationASL,
  getNearestRegionInfo,
  getTerrainHeight,
  getTerrainNormal,
  getTerrainSlopeDeg,
  worldToLatLon,
} from '../osm/geoProjection';
import { TerrainManager, TerrainStats } from './terrainManager';
import { BridgeManager, VerifiedBridgeDef } from './bridges';
import { VillageManager, VillageStats } from './villageManager';
import { CrowdDensityPreset, CrowdManager, CrowdStats } from './crowdManager';
import { WildlifeDensityPreset, WildlifeManager, WildlifeStats } from './wildlifeManager';
import { LitterDensityPreset, SanitationManager, SanitationStats } from './sanitationManager';
import {
  EconomyManager,
  EconomySaveState,
  InteractiveBusiness,
} from './economyManager';
import { MallInteriorManager } from './mallInteriorManager';
import { DrivableVehicle, VehicleManager, VehicleTelemetry } from './vehicleManager';
import { TrafficDensityPreset, TrafficManager, TrafficStats } from './trafficManager';
import { FictionalPropertyDef, HousingManager } from './housingManager';
import { PoliceManager, PoliceTelemetry } from './policeManager';
import { MissionDef, MissionManager, MissionTelemetry } from './missionManager';
import {
  AudioSettingsSave,
  GraphicsQualityPreset,
  loadMasterSave,
  resetMasterSave,
  saveMasterState,
} from './saveSystem';

export type GameMode = 'title' | 'playing' | 'paused';

export interface NearbyBuildingInfo {
  id: string;
  name: string;
  category: BuildingCategory;
  roofShape: RoofShape;
  heightMeters: number;
  heightSource: 'osm-verified' | 'osm-levels' | 'estimated';
  areaSqM: number;
  distanceMeters: number;
}

export interface WorldTelemetry {
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  elevationMeters: number;
  headingRad: number;
  regionName: string;
  regionId: string;
  travelMode: TravelMode;
  movement: PlayerMovementSnapshot;
  nearbyLandmark: { landmark: LandmarkDef; distance: number } | null;
  nearbyBuilding: NearbyBuildingInfo | null;
  osmLoading: boolean;
  osmError: string | null;
  osmStats: OsmWorldStats | null;
  activeLandmarksCount: number;
  // Steps 6–22 live telemetry
  activeBridgeName: string | null;
  mallZoneName: string | null;
  nearMallElevator: boolean;
  interiorPropertyName: string | null;
  weather: WeatherMode;
  graphicsPreset: GraphicsQualityPreset;
  cameraSensitivity: number;
  audio: AudioSettingsSave;
  terrainStats: TerrainStats;
  villageStats: VillageStats;
  crowdStats: CrowdStats;
  wildlifeStats: WildlifeStats;
  trafficStats: TrafficStats;
  sanitation: SanitationStats;
  economy: EconomySaveState;
  nearbyBusiness: { business: InteractiveBusiness; distance: number; isOpen: boolean } | null;
  nearbyProperty: { property: FictionalPropertyDef; distance: number } | null;
  vehicle: VehicleTelemetry;
  police: PoliceTelemetry;
  mission: MissionTelemetry;
  lastSavedAt: string | null;
  fpsEstimate: number;
}

export interface EngineCallbacks {
  onModeChange?: (mode: GameMode) => void;
  onPointerLockChange?: (locked: boolean) => void;
  onTimeUpdate?: (hour: number, clockText: string, phase: string) => void;
  onWorldTelemetry?: (telemetry: WorldTelemetry) => void;
  onToggleAtlas?: () => void;
  onInspectNearby?: () => void;
  onGameToast?: (message: string) => void;
  onOpenBusinessPanel?: (business: InteractiveBusiness) => void;
  onOpenPropertyPanel?: (property: FictionalPropertyDef) => void;
}

const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _camLookDir = new THREE.Vector3();
const _camSkyTarget = new THREE.Vector3();
const _focusOrigin = new THREE.Vector3(0, 0, 0);

export class DehradunEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly clock = new THREE.Clock();
  private readonly textures: ProceduralTextures;
  private readonly baseColliders: WorldColliders;
  private readonly frameColliders: WorldColliders;
  private readonly lightingRefs: WorldLightingRefs;
  private readonly backdropRefs: WorldBackdropRefs;
  private readonly osmWorld: OsmWorldManager;
  private readonly landmarks: LandmarkManager;
  private readonly terrain: TerrainManager;
  private readonly bridges: BridgeManager;
  private readonly villages: VillageManager;
  private readonly crowd: CrowdManager;
  private readonly wildlife: WildlifeManager;
  private readonly sanitation: SanitationManager;
  private readonly economy: EconomyManager;
  private readonly mall: MallInteriorManager;
  private readonly vehicles: VehicleManager;
  private readonly traffic: TrafficManager;
  private readonly housing: HousingManager;
  private readonly police: PoliceManager;
  private readonly missions: MissionManager;
  private readonly player: ThirdPersonPlayer;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly dayNight: DayNightController;
  private readonly sound = new SoundEngine();

  private readonly isSoftwareGl: boolean;
  private envMap: THREE.Texture | null = null;
  private mode: GameMode = 'title';
  private travelMode: TravelMode = 'foot';
  private weather: WeatherMode = 'clear';
  private graphicsPreset: GraphicsQualityPreset = 'medium';
  private cameraSensitivity = 1.0;
  private frameId = 0;
  private disposed = false;

  // OSM loading state
  private osmLoading = true;
  private osmError: string | null = null;

  // 24-hour real-time clock state (starts at 08:30:00 AM, default 1x real-time speed)
  private timeSeconds = 8.5 * 3600;
  private timeSpeed = 1;
  private timePaused = false;
  private isScrubbingTime = false;
  private lastClockTickMs = performance.now();
  private lastEmittedClock = '';
  private lastTelemetryMs = 0;
  private autosaveTimer = 0;
  private lastSavedAt: string | null = null;
  private fpsSamples = 0;
  private fpsAccumMs = 0;
  private fpsEstimate = 60;
  private activeBridgeName: string | null = null;
  private activeMallZoneName: string | null = null;
  private nearMallElevator = false;
  private wasInsideMall = false;

  // Input state (PC keyboard/mouse + mobile touch joystick/driving)
  private readonly keys: Record<string, boolean> = {};
  private mobileInputX = 0;
  private mobileInputY = 0;
  private mobileSprint = false;
  private mobileVehThrottle = 0;
  private mobileVehSteer = 0;
  private mobileVehHandbrake = false;

  private cameraYaw = 0.4;
  private cameraPitch = 0.26;
  private cameraDistance = 7.5;
  private currentCameraDistance = 7.5;
  private readonly cameraColliderBoxes: ColliderBox[] = [];
  private isDragging = false;
  private uiModalOpen = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeTouchId: number | null = null;
  private lastPinchDist = 0;
  private titleOrbitAngle = 0.45;
  private lastVehicleToggleMs = 0;
  private readonly _playerWorldPos = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    // Software WebGL guard per Three.js directives
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Scene & Dehradun morning sky + horizon fog
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x9fc9e8);
    this.scene.background = skyColor;
    const fog = new THREE.FogExp2(0x9fc9e8, 0.0018);
    this.scene.fog = fog;

    // Studio/outdoor PMREM reflection map
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;
    pmrem.dispose();

    // Extended camera far plane (2600m) for Copernicus DEM Himalayan ridges & foothills
    const aspect =
      (container.clientWidth || window.innerWidth) /
      (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.1, 2600);

    // Sunlight, Moonlight & Hemisphere sky fill
    const hemi = new THREE.HemisphereLight(0xcbe6ff, 0x5c5342, 0.72);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.position.set(38, 56, 28);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    const d = 82;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight(0x8eb4f2, 0);
    this.moonLight.position.set(-38, 48, -28);
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // Build textures & Dehradun Ghanta Ghar + sky + Himalayan backdrop
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    const { colliders, lightingRefs, backdropRefs } = buildDehradunWorld(
      this.scene,
      this.textures
    );
    this.baseColliders = colliders;
    this.lightingRefs = lightingRefs;
    this.backdropRefs = backdropRefs;

    // Pre-allocated dynamic per-frame collider container (zero GC in loop)
    this.frameColliders = {
      boxes: [],
      circles: [],
      polygons: [],
      boundsMinX: colliders.boundsMinX,
      boundsMaxX: colliders.boundsMaxX,
      boundsMinZ: colliders.boundsMinZ,
      boundsMaxZ: colliders.boundsMaxZ,
    };

    // Initialize Open-World Subsystems (Steps 1–22)
    this.economy = new EconomyManager();
    this.osmWorld = new OsmWorldManager(this.scene, this.textures);
    this.landmarks = new LandmarkManager(this.scene, this.textures);
    this.terrain = new TerrainManager(this.scene, this.textures, this.osmWorld);
    this.bridges = new BridgeManager(this.scene, this.textures);
    this.villages = new VillageManager(this.scene, this.textures, this.osmWorld);
    this.crowd = new CrowdManager(this.scene, this.osmWorld);
    this.wildlife = new WildlifeManager(
      this.scene,
      this.osmWorld,
      this.terrain,
      this.villages.getVillageZonePoints()
    );
    this.sanitation = new SanitationManager(
      this.scene,
      this.economy.getState().completedCleanMissions,
      this.textures
    );
    this.mall = new MallInteriorManager(this.scene, this.textures);
    this.vehicles = new VehicleManager(this.scene, this.economy.getState().vehicleFuelById);
    this.traffic = new TrafficManager(this.scene, this.osmWorld);
    this.housing = new HousingManager(this.scene, this.economy);
    this.police = new PoliceManager(this.scene, this.economy);
    this.missions = new MissionManager(this.scene, this.economy);

    // Register all OSM & Landmark architectural materials with DayNightController for night glow
    this.lightingRefs.buildingMaterials.push(
      ...this.osmWorld.getBuildingEmissiveMaterials(),
      ...this.landmarks.getEmissiveMaterials()
    );

    this.dayNight = new DayNightController(
      this.lightingRefs,
      this.scene,
      this.sunLight,
      this.moonLight,
      hemi,
      fog,
      this.renderer
    );

    // Spawn player at Clock Tower Plaza (or restore safely from versioned MasterSave v3)
    this.player = new ThirdPersonPlayer(undefined, this.textures);
    const { data: saved, recoveredFromCorrupt } = loadMasterSave();
    if (saved) {
      const startX = saved.player.x;
      const startZ = saved.player.z;
      const safeY = getTerrainHeight(startX, startZ);
      this.player.group.position.set(startX, safeY, startZ);
      this.player.group.rotation.y = saved.player.yaw;
      this.timeSeconds = saved.clock.timeSeconds;
      this.timeSpeed = saved.clock.timeSpeed;
      this.timePaused = saved.clock.timePaused;
      this.cameraSensitivity = saved.controls.cameraSensitivity;
      if (saved.controls.movement) {
        this.player.updateConfig(saved.controls.movement);
      }
      this.sound.setMuted(saved.audio.muted);
      this.sound.setVolumes({
        master: saved.audio.masterVolume,
        sfx: saved.audio.sfxVolume,
        ambient: saved.audio.ambientVolume,
      });
      this.crowd.setDensity(saved.worldDensity.crowd);
      this.wildlife.setDensity(saved.worldDensity.wildlife);
      this.traffic.setDensity(saved.worldDensity.traffic);
      this.sanitation.setLitterDensity(saved.worldDensity.litter);
      this.police.setPeacefulMode(saved.worldDensity.peacefulPolice);
      this.missions.restoreSnapshot(saved.missions, this.economy.getState().cleanedLitterCount);
      this.applyGraphicsPreset(saved.environment.graphicsPreset, false);
      this.applyWeatherMode(saved.environment.weather, false);
      this.lastSavedAt = saved.savedAtIso;
    } else {
      this.player.group.position.set(0, getTerrainHeight(0, 16), 16);
      this.player.group.rotation.y = Math.PI;
      // Default mobile-friendly medium preset on small viewports
      const isNarrow = (container.clientWidth || window.innerWidth) < 768;
      this.applyGraphicsPreset(isNarrow || this.isSoftwareGl ? 'low' : 'medium', false);
      if (recoveredFromCorrupt) {
        this.callbacks.onGameToast?.('Recovered safely from an incompatible save slot.');
      }
    }
    this.scene.add(this.player.group);

    // Validate parked vehicle spawns against landmarks/base colliders before restoring any mounted state
    this.vehicles.validateSpawns(this.isPointBlockedByStaticWorld);

    // If player saved while seated on a motorcycle, scooter, or car, restore vehicle & mount cleanly
    if (saved?.activeVehicle) {
      const hour = this.getTimeOfDayHours();
      const isNight = hour >= 18.5 || hour < 6.0;
      const restoredVeh = this.vehicles.restoreActiveVehicle(
        saved.activeVehicle,
        isNight,
        this.isPointBlockedByStaticWorld
      );
      if (restoredVeh) {
        this.mountPlayerOnVehicle(restoredVeh);
      } else {
        this.player.clearSeatedPose();
      }
    }

    const initPos = this.getPlayerWorldPos();
    const initX = initPos.x;
    const initZ = initPos.z;
    this.terrain.update(initX, initZ, true);
    this.bridges.update(initX, initZ, true);
    this.villages.update(initX, initZ, true);
    this.landmarks.update(initX, initZ);
    updateWorldBackdrop(this.backdropRefs, initX, initPos.y, initZ);
    this.dayNight.update(
      this.getTimeOfDayHours(),
      initPos,
      getElevationASL(initX, initZ)
    );
    this.emitTimeUpdate(true);

    // Load all 6 cached real OpenStreetMap datasets asynchronously
    void this.reloadOsmWorld();

    // Pre-warm shaders on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.tick();
  }

  private getPlayerWorldPos(): THREE.Vector3 {
    const activeVeh = this.vehicles?.getActiveVehicle();
    if (activeVeh) {
      this._playerWorldPos.set(activeVeh.x, activeVeh.y, activeVeh.z);
    } else if (this.player) {
      this._playerWorldPos.copy(this.player.group.position);
    } else {
      this._playerWorldPos.set(0, 0, 16);
    }
    return this._playerWorldPos;
  }

  private isPointBlockedByStaticWorld = (x: number, z: number, pad: number): boolean => {
    // 1. OSM exact 2D building footprints
    if (this.osmWorld.isPointInsideBuilding(x, z, pad)) return true;
    // 2. Ghanta Ghar base colliders
    for (const c of this.baseColliders.circles) {
      const d = c.radius + pad;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < d * d) return true;
    }
    for (const b of this.baseColliders.boxes) {
      if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
        return true;
      }
    }
    // 3. Active landmarks & Mall walls around coordinate
    const tmpBoxes: ColliderBox[] = [];
    const tmpCircles: ColliderCircle[] = [];
    this.landmarks.appendActiveColliders(x, z, tmpBoxes, tmpCircles);
    this.mall.appendActiveColliders(x, z, getTerrainHeight(x, z), tmpBoxes, true);
    for (const c of tmpCircles) {
      const d = c.radius + pad;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < d * d) return true;
    }
    for (const b of tmpBoxes) {
      if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
        return true;
      }
    }
    return false;
  };

  private mountPlayerOnVehicle(veh: DrivableVehicle) {
    const poseMode: 'motorcycle' | 'scooter' | 'car' =
      veh.spec.kind === 'motorcycle'
        ? 'motorcycle'
        : veh.spec.kind === 'scooter'
          ? 'scooter'
          : 'car';
    // Attach player directly to the vehicle's seatAnchor (moves cleanly with chassis pitch & cornering lean)
    veh.seatAnchor.add(this.player.group);
    this.player.group.position.set(0, 0, 0);
    this.player.group.rotation.set(0, 0, 0);
    this.player.group.scale.set(1, 1, 1);
    this.player.group.visible = true;
    this.player.setSeatedPose(poseMode, veh.steerAngle, 1.0);
    this.travelMode = 'foot';
  }

  private dismountPlayerFromVehicle(notify = true): boolean {
    const active = this.vehicles.getActiveVehicle();
    if (!active) return false;

    // Ensure colliders around the vehicle are completely fresh before picking safe dismount spot
    this.rebuildFrameColliders(active.x, active.z, active.y);
    const res = this.vehicles.exitVehicle(this.frameColliders, (sx, sz, curY) => {
      const s = this.sampleWorldSurface(sx, sz, curY);
      return { y: s.y, slopeDeg: s.slopeDeg ?? 0, onDeck: Boolean(s.onDeck) };
    });
    if (!res) return false;

    // Detach cleanly from vehicle seatAnchor back to root world scene & restore standing pose
    this.scene.add(this.player.group);
    this.player.group.position.set(res.exitX, res.exitY, res.exitZ);
    this.player.group.rotation.set(0, res.heading, 0);
    this.player.clearSeatedPose();
    this.player.resolveCollisionsPublic(this.frameColliders);
    // Ground player cleanly on surface after any collision push-out
    const surf = this.sampleWorldSurface(
      this.player.group.position.x,
      this.player.group.position.z,
      res.exitY
    );
    this.player.group.position.y = surf.y;

    this.economy.setVehicleFuel(active.id, Math.round(active.fuel));
    this.sound.playDoorSlide();
    if (notify) {
      this.callbacks.onGameToast?.(`Exited ${active.spec.displayName}.`);
      this.emitWorldTelemetry(true);
    }
    return true;
  }

  public async reloadOsmWorld(): Promise<void> {
    this.osmLoading = true;
    this.osmError = null;
    this.emitWorldTelemetry(true);

    try {
      const datasets = await loadAllCachedOsmDatasets();
      if (this.disposed) return;
      this.osmWorld.loadDatasets(datasets);
      const pos = this.getPlayerWorldPos();
      const px = pos.x;
      const pz = pos.z;
      this.osmWorld.update(px, pz);
      this.terrain.update(px, pz, true);
      this.villages.update(px, pz, true);
      // Re-validate all parked vehicles against real loaded OSM building footprints
      this.vehicles.validateSpawns(this.isPointBlockedByStaticWorld);
      // Sync verified named OSM POIs into interactive shops/businesses
      this.economy.syncVerifiedOsmBusinesses(this.osmWorld.getAllVerifiedPois());
      this.osmLoading = false;
      this.osmError =
        datasets.length === 0
          ? 'No OSM regions cached yet. Open OSM Data Importer to fetch Uttarakhand maps.'
          : null;
      this.emitWorldTelemetry(true);
    } catch (err) {
      if (this.disposed) return;
      this.osmLoading = false;
      this.osmError = err instanceof Error ? err.message : 'Failed to load cached OSM map data';
      this.emitWorldTelemetry(true);
    }
  }

  private getTimeOfDayHours(): number {
    return this.timeSeconds / 3600;
  }

  private getClockString(): string {
    return formatDigitalClock(this.getTimeOfDayHours());
  }

  public startGame() {
    this.mode = 'playing';
    this.lastClockTickMs = performance.now();
    this.sound.playStartChime();
    this.callbacks.onModeChange?.('playing');
    this.emitWorldTelemetry(true);
  }

  public pauseGame() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.clearInputs();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.callbacks.onModeChange?.('paused');
  }

  public resumeGame() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.lastClockTickMs = performance.now();
    this.callbacks.onModeChange?.('playing');
  }

  // ==================== GRAPHICS, WEATHER, AUDIO & DENSITY SETTINGS ====================

  public setWeather(mode: WeatherMode) {
    this.applyWeatherMode(mode, true);
  }

  private applyWeatherMode(mode: WeatherMode, notify: boolean) {
    this.weather = mode;
    this.dayNight.setWeather(mode);
    const isRain = mode === 'rain';
    this.sanitation.setRainEnabled(isRain);
    this.osmWorld.setWetRoads(isRain);
    this.backdropRefs.roundaboutRoadMat.roughness = isRain ? 0.24 : 0.92;
    this.backdropRefs.roundaboutRoadMat.metalness = isRain ? 0.26 : 0.03;
    this.backdropRefs.roundaboutRoadMat.needsUpdate = true;
    if (notify) {
      const labels: Record<WeatherMode, string> = {
        clear: 'Clear Himalayan Sky',
        cloudy: 'Overcast Valley Clouds',
        rain: 'Monsoon Rain & Wet Roads',
        fog: 'Doon Valley Morning Fog',
        'hill-mist': 'Mussoorie Hill Mist',
      };
      this.callbacks.onGameToast?.(`Weather: ${labels[mode]}`);
      this.emitWorldTelemetry(true);
    }
  }

  public setGraphicsPreset(preset: GraphicsQualityPreset) {
    this.applyGraphicsPreset(preset, true);
  }

  private applyGraphicsPreset(preset: GraphicsQualityPreset, notify: boolean) {
    this.graphicsPreset = preset;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    let targetShadowSize = 1024;
    let shadowFrustum = 72;

    if (preset === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      targetShadowSize = 512;
      shadowFrustum = 56;
      this.textures.setAnisotropy(1);
      this.dayNight.setQualityFogScale(1.18);
      this.crowd.setDensity('low');
      this.wildlife.setDensity('low');
      this.traffic.setDensity('low');
    } else if (preset === 'medium') {
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.castShadow = !this.isSoftwareGl;
      targetShadowSize = 1024;
      shadowFrustum = 72;
      this.textures.setAnisotropy(Math.min(4, maxAniso));
      this.dayNight.setQualityFogScale(1.0);
      this.crowd.setDensity('medium');
      this.wildlife.setDensity('medium');
      this.traffic.setDensity('medium');
    } else {
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.castShadow = !this.isSoftwareGl;
      targetShadowSize = 2048;
      shadowFrustum = 92;
      this.textures.setAnisotropy(Math.min(8, maxAniso));
      this.dayNight.setQualityFogScale(0.88);
      this.crowd.setDensity('high');
      this.wildlife.setDensity('high');
      this.traffic.setDensity('high');
    }

    // Live shadow map resolution & frustum resize without restarting the renderer
    if (this.sunLight.shadow.mapSize.width !== targetShadowSize) {
      this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.sunLight.shadow.camera.left = -shadowFrustum;
    this.sunLight.shadow.camera.right = shadowFrustum;
    this.sunLight.shadow.camera.top = shadowFrustum;
    this.sunLight.shadow.camera.bottom = -shadowFrustum;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.shadow.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;

    // Live LOD scaling for terrain foliage, OSM chunk radius/props, and rain streaks
    const pos = this.getPlayerWorldPos();
    this.terrain.setGraphicsPreset(preset, pos.x, pos.z);
    this.osmWorld.setGraphicsPreset(preset, pos.x, pos.z);
    this.sanitation.setGraphicsPreset(preset);

    if (notify) {
      this.callbacks.onGameToast?.(`Graphics preset set to ${preset.toUpperCase()}`);
      this.emitWorldTelemetry(true);
    }
  }

  public setMuted(muted: boolean) {
    this.sound.setMuted(muted);
    this.emitWorldTelemetry(true);
  }

  public setAudioVolumes(partial: { master?: number; sfx?: number; ambient?: number }) {
    this.sound.setVolumes(partial);
    this.emitWorldTelemetry(true);
  }

  public setCameraSensitivity(sens: number) {
    this.cameraSensitivity = THREE.MathUtils.clamp(sens, 0.4, 2.2);
    this.emitWorldTelemetry(true);
  }

  public setCrowdDensity(preset: CrowdDensityPreset) {
    this.crowd.setDensity(preset);
    this.emitWorldTelemetry(true);
  }

  public setWildlifeDensity(preset: WildlifeDensityPreset) {
    this.wildlife.setDensity(preset);
    this.emitWorldTelemetry(true);
  }

  public setTrafficDensity(preset: TrafficDensityPreset) {
    this.traffic.setDensity(preset);
    this.emitWorldTelemetry(true);
  }

  public setLitterDensity(preset: LitterDensityPreset) {
    this.sanitation.setLitterDensity(preset);
    this.emitWorldTelemetry(true);
  }

  public setPeacefulMode(enabled: boolean) {
    this.police.setPeacefulMode(enabled);
    this.callbacks.onGameToast?.(
      enabled ? 'Peaceful Mode ON: Police wanted triggers disabled.' : 'Standard Law Enforcement Mode active.'
    );
    this.emitWorldTelemetry(true);
  }

  // ==================== SAVE / LOAD (STEP 22) ====================

  public saveGameNow(silent = false): { ok: boolean; savedAt: string } {
    // Save active vehicle fuel states into EconomyManager first
    for (const v of this.vehicles.getAllVehicles()) {
      this.economy.setVehicleFuel(v.id, Math.round(v.fuel));
    }
    this.economy.save();

    const insideHome = this.housing.getActiveInteriorProperty();
    const activeVeh = this.vehicles.getActiveVehicle();
    const worldPos = this.getPlayerWorldPos();
    const savePos = insideHome
      ? { x: insideHome.worldX, y: getTerrainHeight(insideHome.worldX, insideHome.worldZ), z: insideHome.worldZ + 4 }
      : {
          x: worldPos.x,
          y: worldPos.y,
          z: worldPos.z,
        };

    const res = saveMasterState({
      schemaVersion: 3,
      savedAtIso: new Date().toISOString(),
      player: {
        ...savePos,
        yaw: activeVeh ? activeVeh.heading : this.player.group.rotation.y,
      },
      clock: {
        timeSeconds: this.timeSeconds,
        timeSpeed: this.timeSpeed,
        timePaused: this.timePaused,
      },
      environment: {
        weather: this.weather,
        graphicsPreset: this.graphicsPreset,
      },
      audio: this.sound.getVolumes(),
      controls: {
        cameraSensitivity: this.cameraSensitivity,
        movement: this.player.config,
      },
      worldDensity: {
        crowd: this.crowd.getDensity(),
        wildlife: this.wildlife.getDensity(),
        traffic: this.traffic.getDensity(),
        litter: this.sanitation.getStats(savePos.x, savePos.z).litterDensity,
        peacefulPolice: this.police.isPeacefulMode(),
      },
      missions: this.missions.getSaveSnapshot(),
      activeVehicle: activeVeh
        ? {
            id: activeVeh.id,
            x: activeVeh.x,
            z: activeVeh.z,
            heading: activeVeh.heading,
            fuel: activeVeh.fuel,
            health: activeVeh.health,
          }
        : null,
    });
    if (res.ok) {
      this.lastSavedAt = res.savedAt;
      if (!silent) {
        this.callbacks.onGameToast?.('Game saved (position, wallet, inventory, properties, vehicles & missions).');
      }
      this.emitWorldTelemetry(true);
    }
    return res;
  }

  public resetAllSavedProgress() {
    resetMasterSave();
    this.callbacks.onGameToast?.('Saved session cleared. Reloading fresh defaults on next session.');
  }

  // ==================== TRAVEL, VEHICLES & CONTEXT INTERACTION ====================

  public setTravelMode(mode: TravelMode) {
    this.travelMode = mode;
    this.emitWorldTelemetry(true);
  }

  public cycleTravelMode(): TravelMode {
    if (this.vehicles.getActiveVehicle()) {
      this.callbacks.onGameToast?.('Exit vehicle [F] to switch on-foot travel modes.');
      return this.travelMode;
    }
    const order: TravelMode[] = ['foot', 'cruise', 'glide'];
    const idx = order.indexOf(this.travelMode);
    this.travelMode = order[(idx + 1) % order.length];
    this.emitWorldTelemetry(true);
    return this.travelMode;
  }

  public setMobileInput(right: number, forward: number) {
    this.mobileInputX = THREE.MathUtils.clamp(right, -1, 1);
    this.mobileInputY = THREE.MathUtils.clamp(forward, -1, 1);
  }

  public setMobileSprint(active: boolean) {
    this.mobileSprint = active;
  }

  public setMobileVehicleInput(throttle: number, steer: number, handbrake: boolean) {
    this.mobileVehThrottle = THREE.MathUtils.clamp(throttle, -1, 1);
    this.mobileVehSteer = THREE.MathUtils.clamp(steer, -1, 1);
    this.mobileVehHandbrake = handbrake;
  }

  public setMovementConfig(partial: Partial<MovementConfig>) {
    this.player.updateConfig(partial);
    this.emitWorldTelemetry(true);
  }

  public getMovementConfig(): MovementConfig {
    return { ...this.player.config };
  }

  public triggerJump() {
    if (this.mode === 'playing' && !this.vehicles.getActiveVehicle()) {
      this.player.triggerJump();
    }
  }

  public toggleVehicle(): boolean {
    if (this.mode !== 'playing') return false;
    const now = performance.now();
    if (now - this.lastVehicleToggleMs < 280) {
      return false; // Prevent rapid F-key spam from corrupting mount/dismount state
    }
    if (this.housing.getActiveInteriorProperty()) {
      this.callbacks.onGameToast?.('Exit your indoor property first before entering a vehicle.');
      return false;
    }

    const active = this.vehicles.getActiveVehicle();
    if (active) {
      this.lastVehicleToggleMs = now;
      return this.dismountPlayerFromVehicle(true);
    }

    const pos = this.getPlayerWorldPos();
    const hour = this.getTimeOfDayHours();
    const isNight = hour >= 18.5 || hour < 6.0;
    const entered = this.vehicles.enterNearestVehicle(pos.x, pos.z, isNight);
    if (entered) {
      this.lastVehicleToggleMs = now;
      this.mountPlayerOnVehicle(entered);
      this.sound.playDoorSlide();
      this.callbacks.onGameToast?.(
        `Driving ${entered.spec.displayName} · W/S Drive · A/D Steer · Space Handbrake · H Horn · L Lights · F Exit`
      );
      this.emitWorldTelemetry(true);
      return true;
    }

    this.callbacks.onGameToast?.('Move closer to a parked vehicle (within 6.5m) to drive.');
    return false;
  }

  public honkHorn() {
    const active = this.vehicles.getActiveVehicle();
    if (!active) return;
    this.sound.playVehicleHorn(active.spec.isTwoWheeler);
  }

  public toggleHeadlights() {
    const on = this.vehicles.toggleHeadlights();
    this.callbacks.onGameToast?.(`Vehicle headlights: ${on ? 'ON' : 'OFF'}`);
    this.emitWorldTelemetry(true);
  }

  public toggleEngine() {
    const on = this.vehicles.toggleEngine();
    this.callbacks.onGameToast?.(`Vehicle engine: ${on ? 'RUNNING' : 'OFF'}`);
    this.emitWorldTelemetry(true);
  }

  /**
   * Unified context-sensitive [E] interact handler:
   * Priority:
   * 1. Inside Housing interior -> Rest / Exit notice
   * 2. Inside Mall near Glass Elevator -> Ride elevator between Ground Floor & Level 1
   * 3. Sanitation litter pickup / bin disposal
   * 4. Nearby Interactive Business (Shop / Food Court / Fuel Pump / Garage / Mall Tenant)
   * 5. Nearby Fictional Real Estate Property
   * 6. Fallback landmark / OSM building inspection
   */
  public triggerContextInteract() {
    if (this.mode !== 'playing') return;
    const pos = this.getPlayerWorldPos();
    const px = pos.x;
    const py = pos.y;
    const pz = pos.z;
    const clockText = this.getClockString();

    if (!this.vehicles.getActiveVehicle()) {
      this.player.triggerInteractAnim();
    }

    // 1. Inside Housing interior: exit back to street
    if (this.housing.getActiveInteriorProperty()) {
      const out = this.housing.exitProperty();
      if (out) {
        this.player.group.position.set(out.x, out.y, out.z);
        this.sound.playDoorSlide();
        this.callbacks.onGameToast?.('Stepped back outside onto the street.');
        this.emitWorldTelemetry(true);
      }
      return;
    }

    // 2. Mall of Dehradun Glass Elevator
    if (this.nearMallElevator && !this.vehicles.getActiveVehicle()) {
      const elev = this.mall.toggleElevator();
      this.player.group.position.y = elev.targetY;
      this.player.velocity.y = 0;
      this.sound.playDoorSlide();
      this.callbacks.onGameToast?.(
        elev.movedToFloor === 1
          ? 'Glass Elevator arrived at Level 1 (Food Court & Multiplex Cinema Lobby).'
          : 'Glass Elevator arrived at Ground Floor (Main Atrium & Retail).'
      );
      this.emitWorldTelemetry(true);
      return;
    }

    // 3. Sanitation (litter pickup / waste bin disposal)
    if (!this.vehicles.getActiveVehicle()) {
      const san = this.sanitation.tryInteract(px, pz);
      if (san.action !== 'none') {
        this.sound.playPickupChime();
        if (san.rewardInr && san.rewardInr > 0) {
          this.economy.recordCleanlinessReward(
            san.completedMissionId ?? null,
            san.rewardInr,
            san.completedMissionId ? 'Cleanliness Mission Bonus' : 'Proper Waste Disposal Reward',
            clockText
          );
        }
        if (san.message) {
          this.callbacks.onGameToast?.(san.message);
        }
        this.emitWorldTelemetry(true);
        return;
      }
    }

    // 4. Nearby Shop / Food Outlet / Fuel Station / Garage / Mall Counter
    const nearBiz = this.economy.getNearbyBusiness(px, pz, this.vehicles.getActiveVehicle() ? 16 : 9);
    if (nearBiz) {
      this.callbacks.onOpenBusinessPanel?.(nearBiz.business);
      return;
    }

    // 5. Nearby Fictional Property
    const nearProp = this.housing.getNearbyProperty(px, pz, 11);
    if (nearProp) {
      this.callbacks.onOpenPropertyPanel?.(nearProp.property);
      return;
    }

    // 6. Fallback landmark / OSM building inspection
    this.callbacks.onInspectNearby?.();
  }

  // ==================== ECONOMY, HOUSING, POLICE & MISSIONS API FOR UI ====================

  public getAllBusinesses(): InteractiveBusiness[] {
    return this.economy.getAllBusinesses();
  }

  public isBusinessOpenNow(biz: InteractiveBusiness): boolean {
    return this.economy.isBusinessOpen(biz, this.getTimeOfDayHours());
  }

  public formatBusinessHours(biz: InteractiveBusiness): string {
    return this.economy.formatHours(biz);
  }

  public purchaseShopItem(businessId: string, itemId: string): { ok: boolean; message: string } {
    const biz = this.economy.getAllBusinesses().find((b) => b.id === businessId);
    if (!biz) return { ok: false, message: 'Shop not found.' };
    const item = biz.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, message: 'Item not available.' };

    const res = this.economy.purchaseItem(
      biz,
      item,
      this.getTimeOfDayHours(),
      this.getClockString()
    );
    if (!res.ok) {
      this.callbacks.onGameToast?.(res.message);
      return res;
    }

    const pos = this.getPlayerWorldPos();
    const px = pos.x;
    const pz = pos.z;
    if (item.fuelLiters) {
      const refuel = this.vehicles.refuelActiveOrNearby(px, pz, item.fuelLiters);
      if (refuel.ok && refuel.vehicleId && refuel.fuelPct !== undefined) {
        this.economy.setVehicleFuel(refuel.vehicleId, refuel.fuelPct);
      }
    }
    if (item.repairAmount) {
      this.vehicles.repairActiveOrNearby(px, pz, item.repairAmount);
    }
    if (item.staminaRestore && !item.consumable) {
      this.player.stamina = Math.min(
        this.player.config.staminaMax,
        this.player.stamina + item.staminaRestore
      );
    }

    this.sound.playPurchaseChime();
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public useInventoryItem(itemId: string): { ok: boolean; message: string } {
    const res = this.economy.useInventoryItem(itemId);
    if (res.ok) {
      if (res.staminaRestore) {
        this.player.stamina = Math.min(
          this.player.config.staminaMax,
          this.player.stamina + res.staminaRestore
        );
        this.player.isExhausted = false;
      }
      this.sound.playPickupChime();
    }
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public getAllProperties(): FictionalPropertyDef[] {
    return this.housing.getAllProperties();
  }

  public acquireProperty(propertyId: string, mode: 'buy' | 'rent'): { ok: boolean; message: string } {
    const mappedMode = mode === 'buy' ? 'owned' : 'rented';
    const res = this.housing.acquireProperty(propertyId, mappedMode, this.getClockString());
    if (res.ok) {
      this.sound.playPurchaseChime();
      this.saveGameNow(true);
    }
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public togglePropertyFurniture(
    propertyId: string,
    furnitureId: string
  ): { ok: boolean; message: string } {
    const res = this.housing.toggleFurniture(propertyId, furnitureId, this.getClockString());
    if (res.ok) {
      this.sound.playPurchaseChime();
    }
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public enterPropertyInterior(propertyId: string): { ok: boolean; message: string } {
    if (this.vehicles.getActiveVehicle()) {
      this.dismountPlayerFromVehicle(false);
    }
    const px = this.player.group.position.x;
    const py = this.player.group.position.y;
    const pz = this.player.group.position.z;
    const res = this.housing.enterProperty(propertyId, { x: px, y: py, z: pz });
    if (res.ok && res.spawnPos) {
      this.player.group.position.set(res.spawnPos.x, res.spawnPos.y, res.spawnPos.z);
      this.player.velocity.set(0, 0, 0);
      this.player.isGrounded = true;
      this.sound.playDoorSlide();
    }
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public exitPropertyInterior(): void {
    const out = this.housing.exitProperty();
    if (out) {
      this.player.group.position.set(out.x, out.y, out.z);
      this.player.velocity.set(0, 0, 0);
      this.sound.playDoorSlide();
      this.callbacks.onGameToast?.('Exited property back to Uttarakhand outdoors.');
      this.emitWorldTelemetry(true);
    }
  }

  public restInProperty(): void {
    this.economy.setEnergy(100);
    this.player.stamina = this.player.config.staminaMax;
    this.player.isExhausted = false;
    this.sound.playPickupChime();
    this.saveGameNow(true);
    this.callbacks.onGameToast?.('Rested indoors! Energy & Stamina restored to 100% and progress saved.');
    this.emitWorldTelemetry(true);
  }

  public getAllMissions(): MissionDef[] {
    return this.missions.getAllMissions();
  }

  public startMission(missionId: string): { ok: boolean; message: string } {
    const cleaned = this.economy.getState().cleanedLitterCount;
    const res = this.missions.startMission(missionId, cleaned);
    if (res.ok) {
      this.sound.playStartChime();
    }
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public abandonMission(): { ok: boolean; message: string } {
    const res = this.missions.abandonMission();
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public payPoliceFine(): { ok: boolean; message: string } {
    const res = this.police.payFine(this.getClockString());
    if (res.ok) this.sound.playPurchaseChime();
    this.callbacks.onGameToast?.(res.message);
    this.emitWorldTelemetry(true);
    return res;
  }

  public getAllBridges(): VerifiedBridgeDef[] {
    return this.bridges.getAllBridges();
  }

  public navigateToBridge(bridgeId: string) {
    const br = this.bridges.getBridgeById(bridgeId);
    if (!br) return;
    const dirX = Math.sin(br.bearingRad);
    const dirZ = Math.cos(br.bearingRad);
    const approachDist = br.mainSpan * 0.5 + br.rampLength + 10;
    const tx = br.worldX - dirX * approachDist;
    const tz = br.worldZ - dirZ * approachDist;
    this.navigateToWorldCoords(tx, tz);
    this.player.group.rotation.y = Math.atan2(dirX, dirZ);
    this.cameraYaw = Math.atan2(-dirX, -dirZ);
    this.callbacks.onGameToast?.(`Arrived at ${br.name} approach (${br.regionName}).`);
  }

  public setUiModalOpen(open: boolean) {
    this.uiModalOpen = open;
    this.clearInputs();
    if (open && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  public navigateToWorldCoords(targetX: number, targetZ: number) {
    if (this.housing.getActiveInteriorProperty()) {
      this.housing.exitProperty();
    }
    if (this.vehicles.getActiveVehicle()) {
      this.dismountPlayerFromVehicle(false);
    }
    const targetY = getTerrainHeight(targetX, targetZ);
    this.clearInputs();
    this.player.group.position.set(targetX, targetY, targetZ);
    this.player.velocity.set(0, 0, 0);
    this.player.isGrounded = true;

    this.osmWorld.update(targetX, targetZ);
    this.terrain.update(targetX, targetZ, true);
    this.bridges.update(targetX, targetZ, true);
    this.villages.update(targetX, targetZ, true);
    this.landmarks.update(targetX, targetZ);
    updateWorldBackdrop(this.backdropRefs, targetX, targetY, targetZ);
    this.dayNight.update(
      this.getTimeOfDayHours(),
      this.player.group.position,
      getElevationASL(targetX, targetZ)
    );

    if (this.mode !== 'playing') {
      this.mode = 'playing';
      this.callbacks.onModeChange?.('playing');
    }
    this.emitWorldTelemetry(true);
  }

  public navigateToLandmark(landmarkId: string) {
    const def = this.landmarks.getLandmarkById(landmarkId);
    if (!def) return;

    const targetX = def.worldX + def.visitOffset[0];
    const targetZ = def.worldZ + def.visitOffset[1];
    this.navigateToWorldCoords(targetX, targetZ);

    const faceAngle = Math.atan2(def.worldX - targetX, def.worldZ - targetZ);
    this.player.group.rotation.y = faceAngle;
    this.cameraYaw = Math.atan2(-(def.worldX - targetX), -(def.worldZ - targetZ));
    this.cameraPitch = 0.22;
  }

  public getAllLandmarks(): LandmarkDef[] {
    return this.landmarks.getAllLandmarks();
  }

  public getMinimapSnapshot(radiusMeters: number): MinimapSnapshot {
    const pos = this.getPlayerWorldPos();
    return this.osmWorld.getMinimapSnapshot(pos.x, pos.z, radiusMeters);
  }

  public getMapSnapshotAt(centerX: number, centerZ: number, radiusMeters: number): MinimapSnapshot {
    return this.osmWorld.getMinimapSnapshot(centerX, centerZ, radiusMeters);
  }

  public setTimeOfDay(hour: number) {
    const hNorm = ((hour % 24) + 24) % 24;
    this.timeSeconds = hNorm * 3600;
    this.lastClockTickMs = performance.now();
    const focus = this.mode === 'title' ? _focusOrigin : this.getPlayerWorldPos();
    this.dayNight.update(hNorm, focus, getElevationASL(focus.x, focus.z));
    this.emitTimeUpdate(true);
  }

  public setTimeScrubbing(scrubbing: boolean) {
    this.isScrubbingTime = scrubbing;
    this.lastClockTickMs = performance.now();
  }

  public setTimeSpeed(speed: number) {
    this.timeSpeed = speed;
    this.lastClockTickMs = performance.now();
  }

  public setTimePaused(paused: boolean) {
    this.timePaused = paused;
    this.lastClockTickMs = performance.now();
  }

  private emitTimeUpdate(force = false) {
    const hours = this.getTimeOfDayHours();
    const clockText = formatDigitalClock(hours);
    if (!force && clockText === this.lastEmittedClock) return;
    this.lastEmittedClock = clockText;
    this.callbacks.onTimeUpdate?.(hours, clockText, getPhaseLabel(hours));
  }

  private emitWorldTelemetry(force = false) {
    const now = performance.now();
    const activeMovement =
      this.player.isMoving ||
      Boolean(this.vehicles.getActiveVehicle()) ||
      this.player.stamina < this.player.config.staminaMax - 0.5 ||
      !this.player.isGrounded;
    const interval = activeMovement ? 90 : 220;
    if (!force && now - this.lastTelemetryMs < interval) return;
    this.lastTelemetryMs = now;

    const pos = this.getPlayerWorldPos();
    const px = pos.x;
    const pz = pos.z;
    const insideProp = this.housing.getActiveInteriorProperty();
    const mapX = insideProp ? insideProp.worldX : px;
    const mapZ = insideProp ? insideProp.worldZ : pz;

    const { lat, lon } = worldToLatLon(mapX, mapZ);
    const region = getNearestRegionInfo(mapX, mapZ);
    const nearbyLm = insideProp ? null : this.landmarks.getNearbyLandmark(px, pz, 85);
    const nearbyB = insideProp ? null : this.osmWorld.getNearbyBuilding(px, pz, 22);
    const nearBiz = insideProp
      ? null
      : this.economy.getNearbyBusiness(px, pz, this.vehicles.getActiveVehicle() ? 16 : 9);
    const nearProp = insideProp ? null : this.housing.getNearbyProperty(px, pz, 11);

    const econState = this.economy.getState();

    this.callbacks.onWorldTelemetry?.({
      lat,
      lon,
      worldX: mapX,
      worldZ: mapZ,
      elevationMeters: Math.round(getElevationASL(mapX, mapZ)),
      headingRad: this.cameraYaw,
      regionName: region.name,
      regionId: region.id,
      travelMode: this.travelMode,
      movement: this.player.getMovementSnapshot(),
      nearbyLandmark: nearbyLm,
      nearbyBuilding: nearbyB
        ? {
            id: nearbyB.building.id,
            name: nearbyB.building.name,
            category: nearbyB.building.category,
            roofShape: nearbyB.building.roofShape,
            heightMeters: Number(nearbyB.building.height.toFixed(1)),
            heightSource: nearbyB.building.heightSource,
            areaSqM: nearbyB.building.areaSqM,
            distanceMeters: nearbyB.distance,
          }
        : null,
      osmLoading: this.osmLoading,
      osmError: this.osmError,
      osmStats: this.osmWorld.getStats(),
      activeLandmarksCount: this.landmarks.getActiveCount(),
      activeBridgeName: this.activeBridgeName,
      mallZoneName: this.activeMallZoneName,
      nearMallElevator: this.nearMallElevator,
      interiorPropertyName: insideProp?.name ?? null,
      weather: this.weather,
      graphicsPreset: this.graphicsPreset,
      cameraSensitivity: this.cameraSensitivity,
      audio: this.sound.getVolumes(),
      terrainStats: this.terrain.getStats(),
      villageStats: this.villages.getStats(),
      crowdStats: this.crowd.getStats(),
      wildlifeStats: this.wildlife.getStats(),
      trafficStats: this.traffic.getStats(),
      sanitation: this.sanitation.getStats(px, pz),
      economy: econState,
      nearbyBusiness: nearBiz
        ? {
            business: nearBiz.business,
            distance: nearBiz.distance,
            isOpen: this.economy.isBusinessOpen(nearBiz.business, this.getTimeOfDayHours()),
          }
        : null,
      nearbyProperty: nearProp,
      vehicle: this.vehicles.getTelemetry(px, pz),
      police: this.police.getTelemetry(),
      mission: this.missions.getTelemetry(mapX, mapZ, econState.cleanedLitterCount),
      lastSavedAt: this.lastSavedAt,
      fpsEstimate: this.fpsEstimate,
    });
  }

  private clearInputs() {
    for (const k of Object.keys(this.keys)) {
      this.keys[k] = false;
    }
    this.mobileInputX = 0;
    this.mobileInputY = 0;
    this.mobileSprint = false;
    this.mobileVehThrottle = 0;
    this.mobileVehSteer = 0;
    this.mobileVehHandbrake = false;
    this.isDragging = false;
    this.activeTouchId = null;
    this.lastPinchDist = 0;
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('touchstart', this.onTouchStart, { passive: false });
    dom.addEventListener('touchmove', this.onTouchMove, { passive: false });
    dom.addEventListener('touchend', this.onTouchEnd);
    dom.addEventListener('touchcancel', this.onTouchEnd);
  }

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.applyGraphicsPreset(this.graphicsPreset, false);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (this.mode === 'title' && !this.uiModalOpen && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }
    if (e.code === 'Escape') {
      if (this.uiModalOpen) return;
      if (this.mode === 'playing') {
        this.pauseGame();
      } else if (this.mode === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (this.mode !== 'playing') return;

    if (e.code === 'KeyM' && !e.repeat) {
      this.callbacks.onToggleAtlas?.();
      return;
    }
    if (this.uiModalOpen) return;

    if (e.code === 'KeyV' && !e.repeat) {
      this.cycleTravelMode();
      return;
    }
    if (e.code === 'KeyE' && !e.repeat) {
      this.triggerContextInteract();
      return;
    }
    if (e.code === 'KeyF' && !e.repeat) {
      this.toggleVehicle();
      return;
    }
    if (e.code === 'KeyH' && !e.repeat && this.vehicles.getActiveVehicle()) {
      this.honkHorn();
      return;
    }
    if (e.code === 'KeyL' && !e.repeat && this.vehicles.getActiveVehicle()) {
      this.toggleHeadlights();
      return;
    }
    if (e.code === 'KeyI' && !e.repeat && this.vehicles.getActiveVehicle()) {
      this.toggleEngine();
      return;
    }

    this.keys[e.code] = true;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!this.vehicles.getActiveVehicle()) {
        this.player.triggerJump();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private onWindowBlur = () => {
    this.clearInputs();
  };

  private onPointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange?.(locked);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.mode !== 'playing') return;
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (
      e.button === 0 &&
      document.pointerLockElement !== this.renderer.domElement &&
      this.renderer.domElement.requestPointerLock
    ) {
      try {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void>;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Fallback to drag-look seamlessly
      }
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.mode !== 'playing') return;

    const sensitivity = 0.0042 * this.cameraSensitivity;
    const maxPitch = 1.48;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.cameraYaw -= e.movementX * sensitivity;
      this.cameraPitch = THREE.MathUtils.clamp(
        this.cameraPitch + e.movementY * sensitivity,
        -maxPitch,
        maxPitch
      );
    } else if (this.isDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.cameraYaw -= dx * sensitivity * 1.3;
      this.cameraPitch = THREE.MathUtils.clamp(
        this.cameraPitch + dy * sensitivity * 1.3,
        -maxPitch,
        maxPitch
      );
    }
  };

  private onMouseUp = () => {
    this.isDragging = false;
  };

  private onTouchStart = (e: TouchEvent) => {
    if (this.mode !== 'playing') return;
    e.preventDefault();

    if (e.touches.length === 1) {
      const t = e.touches[0];
      this.activeTouchId = t.identifier;
      this.lastPointerX = t.clientX;
      this.lastPointerY = t.clientY;
      this.lastPinchDist = 0;
    } else if (e.touches.length === 2) {
      this.activeTouchId = null;
      this.lastPinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  };

  private onTouchMove = (e: TouchEvent) => {
    if (this.mode !== 'playing') return;
    e.preventDefault();

    const maxPitch = 1.48;
    if (e.touches.length === 1) {
      const t =
        Array.from(e.touches).find((item) => item.identifier === this.activeTouchId) ||
        e.touches[0];
      const dx = t.clientX - this.lastPointerX;
      const dy = t.clientY - this.lastPointerY;
      this.lastPointerX = t.clientX;
      this.lastPointerY = t.clientY;

      const touchSens = 0.0055 * this.cameraSensitivity;
      this.cameraYaw -= dx * touchSens;
      this.cameraPitch = THREE.MathUtils.clamp(
        this.cameraPitch + dy * touchSens,
        -maxPitch,
        maxPitch
      );
    } else if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (this.lastPinchDist > 0) {
        const delta = this.lastPinchDist - dist;
        this.cameraDistance = THREE.MathUtils.clamp(
          this.cameraDistance + delta * 0.025,
          4.0,
          18.0
        );
      }
      this.lastPinchDist = dist;
    }
  };

  private onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length === 0) {
      this.activeTouchId = null;
      this.lastPinchDist = 0;
    } else if (e.touches.length === 1) {
      this.activeTouchId = e.touches[0].identifier;
      this.lastPointerX = e.touches[0].clientX;
      this.lastPointerY = e.touches[0].clientY;
      this.lastPinchDist = 0;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'playing') return;
    this.cameraDistance = THREE.MathUtils.clamp(
      this.cameraDistance + e.deltaY * 0.005,
      4.0,
      18.0
    );
  };

  /**
   * Unified Multi-Level Surface Sampler (Priority: Housing Interior -> Mall Interior -> Bridges -> DEM Terrain).
   */
  private sampleWorldSurface = (x: number, z: number, currentY = 0): SurfaceSample => {
    if (this.housing.getActiveInteriorProperty()) {
      return { y: this.housing.getInteriorGroundY(), slopeDeg: 0, onDeck: true };
    }

    const mallSurf = this.mall.sampleFloor(x, z, currentY);
    if (mallSurf.insideMall) {
      return {
        y: mallSurf.floorY,
        slopeDeg: mallSurf.onEscalator ? 20 : 0,
        onDeck: true,
      };
    }

    const bridgeSurf = this.bridges.sampleDeck(x, z, currentY);
    if (bridgeSurf.onDeck) {
      return {
        y: bridgeSurf.deckY,
        slopeDeg: bridgeSurf.slopeDeg,
        onDeck: true,
      };
    }

    const n = getTerrainNormal(x, z);
    return {
      y: getTerrainHeight(x, z),
      slopeDeg: getTerrainSlopeDeg(x, z),
      normalX: n.x,
      normalZ: n.z,
      onDeck: false,
    };
  };

  private rebuildFrameColliders(px: number, pz: number, py: number) {
    const boxes: ColliderBox[] = this.frameColliders.boxes;
    const circles: ColliderCircle[] = this.frameColliders.circles;
    const polygons: ColliderPolygon[] = this.frameColliders.polygons;
    boxes.length = 0;
    circles.length = 0;
    polygons.length = 0;

    if (this.housing.getActiveInteriorProperty()) {
      this.housing.appendInteriorColliders(boxes);
      return;
    }

    for (const b of this.baseColliders.boxes) boxes.push(b);
    for (const c of this.baseColliders.circles) circles.push(c);

    const isVehicle = Boolean(this.vehicles.getActiveVehicle());
    // Exact 2D polygon colliders for ALL indexed OSM buildings with speed-safe broadphase margin
    this.osmWorld.appendActivePolygonColliders(px, pz, polygons, isVehicle ? 14 : 4);
    // Bespoke landmarks + verified bridges/piers + village compounds + enterable Mall interior
    this.landmarks.appendActiveColliders(px, pz, boxes, circles);
    this.bridges.appendActiveColliders(px, pz, py, boxes, circles);
    this.villages.appendActiveColliders(px, pz, boxes);
    this.mall.appendActiveColliders(px, pz, py, boxes, isVehicle);
  }

  private computeSafeCameraDistance(
    originX: number,
    originZ: number,
    rayDirX: number,
    rayDirZ: number,
    maxDist: number
  ): number {
    const pad = 0.42;
    let bestDist = maxDist;

    const boxes = this.cameraColliderBoxes;
    boxes.length = 0;
    for (const b of this.frameColliders.boxes) boxes.push(b);
    if (!this.housing.getActiveInteriorProperty()) {
      this.osmWorld.appendActiveColliders(originX, originZ, boxes, maxDist + 2);
    }

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const minX = b.minX - pad;
      const maxX = b.maxX + pad;
      const minZ = b.minZ - pad;
      const maxZ = b.maxZ + pad;

      let tMin = 0;
      let tMax = bestDist;

      if (Math.abs(rayDirX) < 1e-6) {
        if (originX < minX || originX > maxX) continue;
      } else {
        const invX = 1 / rayDirX;
        let tx1 = (minX - originX) * invX;
        let tx2 = (maxX - originX) * invX;
        if (tx1 > tx2) {
          const tmp = tx1;
          tx1 = tx2;
          tx2 = tmp;
        }
        tMin = Math.max(tMin, tx1);
        tMax = Math.min(tMax, tx2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(rayDirZ) < 1e-6) {
        if (originZ < minZ || originZ > maxZ) continue;
      } else {
        const invZ = 1 / rayDirZ;
        let tz1 = (minZ - originZ) * invZ;
        let tz2 = (maxZ - originZ) * invZ;
        if (tz1 > tz2) {
          const tmp = tz1;
          tz1 = tz2;
          tz2 = tmp;
        }
        tMin = Math.max(tMin, tz1);
        tMax = Math.min(tMax, tz2);
        if (tMin > tMax) continue;
      }

      if (tMin > 0.25 && tMin < bestDist) {
        bestDist = tMin;
      }
    }

    const dirLenSq = rayDirX * rayDirX + rayDirZ * rayDirZ;
    if (dirLenSq > 1e-5) {
      for (const c of this.frameColliders.circles) {
        if (c.radius < 1.2) continue;
        const fx = originX - c.x;
        const fz = originZ - c.z;
        const r = c.radius + pad;
        const bCoef = 2 * (fx * rayDirX + fz * rayDirZ);
        const cCoef = fx * fx + fz * fz - r * r;
        const disc = bCoef * bCoef - 4 * dirLenSq * cCoef;
        if (disc >= 0) {
          const t = (-bCoef - Math.sqrt(disc)) / (2 * dirLenSq);
          if (t > 0.25 && t < bestDist) {
            bestDist = t;
          }
        }
      }
    }

    return Math.max(1.6, bestDist);
  }

  private updatePlaying(dt: number) {
    const startPos = this.getPlayerWorldPos();
    const px = startPos.x;
    const py = startPos.y;
    const pz = startPos.z;
    const gameHour = this.getTimeOfDayHours();
    const clockText = this.getClockString();

    this.rebuildFrameColliders(px, pz, py);

    const activeVeh = this.vehicles.getActiveVehicle();
    let playerSpeedMs = 0;

    if (activeVeh) {
      // ==================== DRIVING MODE (STEP 14) ====================
      const kbThrottle =
        (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
        (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
      const kbSteer =
        (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
        (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0);
      const throttle = THREE.MathUtils.clamp(kbThrottle + this.mobileVehThrottle, -1, 1);
      const steer = THREE.MathUtils.clamp(kbSteer + this.mobileVehSteer, -1, 1);
      const handbrake = Boolean(this.keys['Space'] || this.mobileVehHandbrake);

      const vehRes = this.vehicles.updateActiveVehicle(
        dt,
        { throttle, steer, handbrake },
        this.frameColliders,
        (sx, sz, curY) => {
          const s = this.sampleWorldSurface(sx, sz, curY);
          return { y: s.y, slopeDeg: s.slopeDeg ?? 0, onDeck: Boolean(s.onDeck) };
        },
        (pos, r) => this.bridges.constrainToBridgeGuardrails(pos, r)
      );

      // Keep rider visibly seated & animated on the vehicle's seatAnchor (steering leans arms & head)
      const poseMode: 'motorcycle' | 'scooter' | 'car' =
        activeVeh.spec.kind === 'motorcycle'
          ? 'motorcycle'
          : activeVeh.spec.kind === 'scooter'
            ? 'scooter'
            : 'car';
      if (this.player.group.parent !== activeVeh.seatAnchor) {
        this.mountPlayerOnVehicle(activeVeh);
      } else {
        this.player.setSeatedPose(poseMode, activeVeh.steerAngle, dt);
      }
      playerSpeedMs = Math.abs(activeVeh.speed);

      if (vehRes.crashedHard) {
        const viol = this.police.reportViolation('High-speed reckless vehicle collision', 1);
        if (viol.escalated) {
          this.callbacks.onGameToast?.(`Wanted ${viol.wantedStars}★: ${viol.reason}`);
        }
      }

      // Gently align chase camera behind moving vehicle unless user is manually dragging
      if (!this.isDragging && Math.abs(activeVeh.speed) > 1.8) {
        const desiredYaw = Math.PI - activeVeh.heading;
        let diff = desiredYaw - this.cameraYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.cameraYaw += diff * (1 - Math.exp(-2.8 * dt));
      }
    } else {
      // ==================== ON-FOOT MODE (STEPS 1–13) ====================
      const kbForward =
        (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
        (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
      const kbRight =
        (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
        (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0);

      const forward = THREE.MathUtils.clamp(kbForward + this.mobileInputY, -1, 1);
      const right = THREE.MathUtils.clamp(kbRight + this.mobileInputX, -1, 1);
      const run = Boolean(
        this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.mobileSprint
      );

      this.player.update(
        dt,
        { forward, right, run },
        this.cameraYaw,
        this.frameColliders,
        this.sampleWorldSurface,
        this.travelMode,
        () => {
          this.sound.playJump();
        }
      );

      // Prevent accidentally walking off elevated bridge/flyover edges
      if (!this.housing.getActiveInteriorProperty()) {
        this.bridges.constrainToBridgeGuardrails(this.player.group.position, 0.48);
      }

      playerSpeedMs = Math.hypot(this.player.velocity.x, this.player.velocity.z);
      if (this.player.isRunning && this.player.isMoving) {
        this.economy.drainEnergy(dt * 0.45);
      }
    }

    const endPos = this.getPlayerWorldPos();
    const nx = endPos.x;
    const ny = endPos.y;
    const nz = endPos.z;
    const insideProp = this.housing.getActiveInteriorProperty();

    // Surface zone diagnostics (Bridges + Mall of Dehradun)
    if (!insideProp) {
      const bridgeSnap = this.bridges.sampleDeck(nx, nz, ny);
      this.activeBridgeName = bridgeSnap.onDeck ? bridgeSnap.bridgeName : null;

      const mallSnap = this.mall.sampleFloor(nx, nz, ny);
      this.activeMallZoneName = mallSnap.insideMall ? mallSnap.zoneName : null;
      this.nearMallElevator = mallSnap.insideMall && mallSnap.nearElevator;
      if (mallSnap.insideMall !== this.wasInsideMall) {
        this.wasInsideMall = mallSnap.insideMall;
        this.sound.playDoorSlide();
      }

      // Stream all spatial open-world layers dynamically around the player
      const groundY = getTerrainHeight(nx, nz);
      this.osmWorld.update(nx, nz);
      this.terrain.update(nx, nz);
      this.bridges.update(nx, nz);
      this.villages.update(nx, nz);
      this.landmarks.update(nx, nz);
      this.mall.update(dt, nx, ny, nz);
      updateWorldBackdrop(this.backdropRefs, nx, groundY, nz);

      const hazard = activeVeh
        ? { x: activeVeh.x, z: activeVeh.z, speed: Math.abs(activeVeh.speed) }
        : null;

      const camDirX = -Math.sin(this.cameraYaw);
      const camDirZ = -Math.cos(this.cameraYaw);
      this.crowd.update(dt, nx, nz, camDirX, camDirZ, gameHour, hazard);

      const region = getNearestRegionInfo(nx, nz);
      const nearWildlife = this.wildlife.update(dt, nx, nz, region.id, gameHour, hazard);

      this.sanitation.update(dt, nx, ny, nz);

      const trafficRes = this.traffic.update(
        dt,
        nx,
        nz,
        playerSpeedMs,
        gameHour,
        this.crowd.getActivePositions(),
        this.wildlife.getGroundAnimalPositions(),
        (isTwoWheeler) => this.sound.playVehicleHorn(isTwoWheeler)
      );
      if (trafficRes.ranRedLight && activeVeh) {
        const viol = this.police.reportViolation('Ran red traffic signal at junction', 1);
        if (viol.escalated) {
          this.callbacks.onGameToast?.(`Wanted ${viol.wantedStars}★: ${viol.reason}`);
        }
      }

      const policeRes = this.police.update(
        dt,
        nx,
        nz,
        playerSpeedMs,
        Boolean(activeVeh),
        clockText,
        () => this.sound.playPoliceSirenPulse()
      );
      if (policeRes.arrestedMessage) {
        this.callbacks.onGameToast?.(policeRes.arrestedMessage);
      } else if (policeRes.clearedMessage) {
        this.callbacks.onGameToast?.(policeRes.clearedMessage);
      }

      // Procedural Location & Nature Audio (Step 21)
      const isNight = gameHour >= 19.2 || gameHour < 5.5;
      this.sound.tickAmbientNature(dt, isNight, nearWildlife && !mallSnap.insideMall);
      this.sound.tickLocationAmbient(
        dt,
        region.id,
        getElevationASL(nx, nz),
        this.weather === 'rain',
        mallSnap.insideMall
      );
    } else {
      this.activeBridgeName = null;
      this.activeMallZoneName = null;
      this.nearMallElevator = false;
    }

    // Mission progression (works outdoors & inside Mall Level 1)
    const mapX = insideProp ? insideProp.worldX : nx;
    const mapZ = insideProp ? insideProp.worldZ : nz;
    const missionRes = this.missions.update(
      dt,
      mapX,
      ny,
      mapZ,
      this.economy.getState().cleanedLitterCount,
      clockText
    );
    if (missionRes.eventMessage) {
      if (missionRes.completed) {
        this.sound.playPurchaseChime();
        this.saveGameNow(true);
      }
      this.callbacks.onGameToast?.(missionRes.eventMessage);
    }

    // Periodic safe autosave every 35 seconds during active play
    this.autosaveTimer += dt;
    if (this.autosaveTimer >= 35) {
      this.autosaveTimer = 0;
      this.saveGameNow(true);
    }

    this.sound.tickFootstep(
      dt,
      !activeVeh && this.player.isMoving && this.travelMode === 'foot',
      this.player.isGrounded,
      this.player.isRunning
    );

    // Dynamic FOV widening during sprint or high-speed driving
    const targetFov = activeVeh
      ? THREE.MathUtils.clamp(58 + Math.abs(activeVeh.speed) * 0.35, 58, 70)
      : this.player.isRunning && this.player.isMoving
        ? 63
        : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-7 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Smooth third-person orbit / vehicle chase camera with anti-clipping (keeps seated bike rider clearly framed)
    const camTargetY = activeVeh
      ? activeVeh.spec.isTwoWheeler
        ? 1.52
        : 1.82
      : 1.55;
    _camTarget.set(nx, ny + camTargetY, nz);

    const cosPitch = Math.cos(this.cameraPitch);
    const sinPitch = Math.sin(this.cameraPitch);

    _camLookDir.set(
      -Math.sin(this.cameraYaw) * cosPitch,
      -sinPitch,
      -Math.cos(this.cameraYaw) * cosPitch
    );

    const desiredDist = activeVeh
      ? activeVeh.spec.isTwoWheeler
        ? Math.max(this.cameraDistance, 5.8)
        : Math.max(this.cameraDistance, 8.6)
      : insideProp
        ? Math.min(this.cameraDistance, 4.8)
        : this.travelMode === 'glide'
          ? Math.max(this.cameraDistance, 14)
          : this.cameraDistance;

    const minSafeCamDist = activeVeh ? (activeVeh.spec.isTwoWheeler ? 3.1 : 4.4) : 1.6;
    const safeDist = Math.max(
      minSafeCamDist,
      this.computeSafeCameraDistance(
        _camTarget.x,
        _camTarget.z,
        -_camLookDir.x,
        -_camLookDir.z,
        desiredDist
      )
    );

    const distRate = safeDist < this.currentCameraDistance ? 20 : 8;
    this.currentCameraDistance = THREE.MathUtils.lerp(
      this.currentCameraDistance,
      safeDist,
      1 - Math.exp(-distRate * dt)
    );

    const desiredX = _camTarget.x - _camLookDir.x * this.currentCameraDistance;
    const desiredZ = _camTarget.z - _camLookDir.z * this.currentCameraDistance;

    let terrainFloor = insideProp
      ? this.housing.getInteriorGroundY() + 0.45
      : getTerrainHeight(desiredX, desiredZ) + 0.48;
    if (!insideProp) {
      for (let s = 0.4; s <= 0.85; s += 0.22) {
        const sx = _camTarget.x - _camLookDir.x * this.currentCameraDistance * s;
        const sz = _camTarget.z - _camLookDir.z * this.currentCameraDistance * s;
        terrainFloor = Math.max(terrainFloor, getTerrainHeight(sx, sz) + 0.42);
      }
    }
    const rawY = _camTarget.y - _camLookDir.y * this.currentCameraDistance;
    const ceilingY = insideProp ? this.housing.getInteriorGroundY() + 3.2 : Infinity;

    _desiredCamPos.set(desiredX, Math.min(ceilingY, Math.max(terrainFloor, rawY)), desiredZ);

    const camDamp = 1 - Math.exp(-16 * dt);
    this.camera.position.lerp(_desiredCamPos, camDamp);

    const skyBlend = THREE.MathUtils.clamp((terrainFloor - rawY) / 1.2, 0, 1);
    _camSkyTarget.copy(this.camera.position).addScaledVector(_camLookDir, this.currentCameraDistance);
    _camTarget.lerp(_camSkyTarget, skyBlend);

    this.camera.lookAt(_camTarget);

    this.emitWorldTelemetry(false);
  }

  private updateTitleCamera(dt: number) {
    this.titleOrbitAngle += dt * 0.14;
    const radius = 32;
    this.camera.position.set(
      Math.sin(this.titleOrbitAngle) * radius,
      14.5,
      Math.cos(this.titleOrbitAngle) * radius
    );
    this.camera.lookAt(0, 9.5, 0);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const nowMs = performance.now();
    const wallDt = Math.min((nowMs - this.lastClockTickMs) / 1000, 0.25);
    this.lastClockTickMs = nowMs;

    // Lightweight rolling FPS estimator
    this.fpsSamples++;
    this.fpsAccumMs += wallDt * 1000;
    if (this.fpsAccumMs >= 800) {
      this.fpsEstimate = Math.max(1, Math.round((this.fpsSamples * 1000) / this.fpsAccumMs));
      this.fpsSamples = 0;
      this.fpsAccumMs = 0;
    }

    if (this.mode === 'title') {
      this.updateTitleCamera(dt);
    } else if (this.mode === 'playing') {
      this.updatePlaying(dt);
    }

    // Real-time synchronized 24-hour clock progression (1x = 1 real second per game second)
    if (!this.timePaused && !this.isScrubbingTime) {
      this.timeSeconds = (this.timeSeconds + wallDt * this.timeSpeed) % 86400;
      this.emitTimeUpdate(false);
    }

    // Animate PBR river & water surface ripples
    this.osmWorld.updateWater(dt);

    const focus = this.mode === 'title' ? _focusOrigin : this.getPlayerWorldPos();
    this.dayNight.update(
      this.getTimeOfDayHours(),
      focus,
      getElevationASL(focus.x, focus.z),
      dt
    );

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('touchstart', this.onTouchStart);
    this.renderer.domElement.removeEventListener('touchmove', this.onTouchMove);
    this.renderer.domElement.removeEventListener('touchend', this.onTouchEnd);
    this.renderer.domElement.removeEventListener('touchcancel', this.onTouchEnd);

    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }

    this.osmWorld.dispose();
    this.landmarks.dispose();
    this.terrain.dispose();
    this.bridges.dispose();
    this.villages.dispose();
    this.crowd.dispose();
    this.wildlife.dispose();
    this.sanitation.dispose();
    this.mall.dispose();
    this.vehicles.dispose();
    this.traffic.dispose();
    this.housing.dispose();
    this.police.dispose();
    this.missions.dispose();
    this.sound.dispose();
    this.textures.dispose();
    this.envMap?.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
