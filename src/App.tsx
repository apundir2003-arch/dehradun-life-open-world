import { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Play,
  Pause,
  Settings,
  Sun,
  Moon,
  Map as MapIcon,
  Compass,
  Footprints,
  Car,
  Wind,
  DoorOpen,
  Lock,
  Building2,
  Zap,
  X,
  Wallet,
  Target,
  CloudRain,
  Save,
  ShieldAlert,
  Fuel,
  Gauge,
} from 'lucide-react';
import { DehradunEngine, GameMode, WorldTelemetry } from './game/DehradunEngine';
import { DEFAULT_MOVEMENT_CONFIG, TravelMode } from './game/player';
import { UTTARAKHAND_LANDMARKS } from './game/landmarks';
import { WeatherMode } from './game/dayNight';
import { GraphicsQualityPreset } from './game/saveSystem';
import { InteractiveBusiness } from './game/economyManager';
import { FictionalPropertyDef } from './game/housingManager';
import { TimeDial } from './components/TimeDial';
import { OsmImporterModal } from './components/OsmImporterModal';
import { Minimap } from './components/Minimap';
import { WorldAtlasModal } from './components/WorldAtlasModal';
import { MobileControls } from './components/MobileControls';
import { GamePanelsModal, GamePanelTab } from './components/GamePanelsModal';
import { OSM_ATTRIBUTION } from './osm/parser';

const TIME_SPEEDS = [0.5, 1, 2, 5, 10] as const;

const WEATHER_OPTIONS: Array<{ id: WeatherMode; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'cloudy', label: 'Cloudy' },
  { id: 'rain', label: 'Rain' },
  { id: 'fog', label: 'Fog' },
  { id: 'hill-mist', label: 'Hill Mist' },
];

const GRAPHICS_OPTIONS: Array<{ id: GraphicsQualityPreset; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const TRAVEL_MODE_LABELS: Record<TravelMode, { label: string; speedHint: string }> = {
  foot: { label: 'On Foot', speedHint: 'Walk / Run' },
  cruise: { label: 'City Cruise', speedHint: '32–54 m/s' },
  glide: { label: 'Highway Glide', speedHint: '140–240 m/s' },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DehradunEngine | null>(null);

  const [mode, setMode] = useState<GameMode>('title');
  const [muted, setMuted] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [timeHour, setTimeHour] = useState(8.5);
  const [clockText, setClockText] = useState('08:30:00');
  const [phaseLabel, setPhaseLabel] = useState('Morning');
  const [timeSpeed, setTimeSpeed] = useState<number>(1);
  const [timePaused, setTimePaused] = useState(false);
  const [osmModalOpen, setOsmModalOpen] = useState(false);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<GamePanelTab>('missions');
  const [panelBiz, setPanelBiz] = useState<InteractiveBusiness | null>(null);
  const [panelProp, setPanelProp] = useState<FictionalPropertyDef | null>(null);

  const [telemetry, setTelemetry] = useState<WorldTelemetry | null>(null);
  const [inspectNotice, setInspectNotice] = useState<string | null>(null);
  const [dismissedLandmarkId, setDismissedLandmarkId] = useState<string | null>('ghanta-ghar');
  const lastAnnouncedLandmarkRef = useRef<string | null>('ghanta-ghar');
  const toastTimerRef = useRef<number | null>(null);

  const [staminaEnabled, setStaminaEnabled] = useState<boolean>(
    DEFAULT_MOVEMENT_CONFIG.staminaEnabled
  );
  const [walkSpeed, setWalkSpeed] = useState<number>(DEFAULT_MOVEMENT_CONFIG.walkSpeed);
  const [sprintSpeed, setSprintSpeed] = useState<number>(DEFAULT_MOVEMENT_CONFIG.sprintSpeed);
  const [forceTouchControls, setForceTouchControls] = useState<boolean>(false);

  const showToast = (msg: string) => {
    setInspectNotice(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setInspectNotice(null), 5000);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new DehradunEngine(container, {
      onModeChange: (nextMode) => setMode(nextMode),
      onPointerLockChange: (locked) => setPointerLocked(locked),
      onTimeUpdate: (hour, text, phase) => {
        setTimeHour(hour);
        setClockText(text);
        setPhaseLabel(phase);
      },
      onWorldTelemetry: (nextTelemetry) => {
        setTelemetry(nextTelemetry);
        setMuted(nextTelemetry.audio.muted);
      },
      onToggleAtlas: () => {
        setAtlasOpen((prev) => {
          const next = !prev;
          if (next && document.pointerLockElement) {
            document.exitPointerLock?.();
          }
          return next;
        });
      },
      onInspectNearby: () => {
        setInspectNotice('INTERACT_TRIGGER');
      },
      onGameToast: (msg) => showToast(msg),
      onOpenBusinessPanel: (biz) => {
        setPanelBiz(biz);
        setPanelTab('shop');
        setPanelOpen(true);
      },
      onOpenPropertyPanel: (prop) => {
        setPanelProp(prop);
        setPanelTab('housing');
        setPanelOpen(true);
      },
    });
    engineRef.current = engine;

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync modal open state with DehradunEngine so opening/closing any modal never leaves keys stuck
  useEffect(() => {
    engineRef.current?.setUiModalOpen(atlasOpen || osmModalOpen || panelOpen);
  }, [atlasOpen, osmModalOpen, panelOpen]);

  // Auto-dismiss landmark arrival banner after 5 seconds
  const activeLandmarkId = telemetry?.nearbyLandmark?.landmark.id ?? null;
  useEffect(() => {
    if (!activeLandmarkId) {
      lastAnnouncedLandmarkRef.current = null;
      return;
    }
    if (activeLandmarkId === lastAnnouncedLandmarkRef.current) return;
    lastAnnouncedLandmarkRef.current = activeLandmarkId;
    setDismissedLandmarkId(null);

    const timer = window.setTimeout(() => {
      setDismissedLandmarkId(activeLandmarkId);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [activeLandmarkId]);

  // Resolve fallback E-key architectural inspection notice
  useEffect(() => {
    if (inspectNotice !== 'INTERACT_TRIGGER') return;
    const lm = telemetry?.nearbyLandmark?.landmark;
    const b = telemetry?.nearbyBuilding;

    if (lm) {
      showToast(`${lm.name} (${lm.regionName}): ${lm.entranceNote}`);
    } else if (b) {
      const hTag = b.heightSource === 'estimated' ? 'approx. height' : 'OSM height';
      const roofTag = b.roofShape !== 'flat' ? ` · ${b.roofShape} roof` : '';
      showToast(
        `${b.name || `OSM ${b.category}`} (${b.id}) · ${b.heightMeters}m (${hTag})${roofTag} · ${b.areaSqM} m²`
      );
    } else {
      setInspectNotice(null);
    }
  }, [inspectNotice, telemetry]);

  const openPanel = (tab: GamePanelTab) => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setPanelTab(tab);
    setPanelOpen(true);
  };

  const handleStart = () => engineRef.current?.startGame();
  const handlePause = () => engineRef.current?.pauseGame();
  const handleResume = () => engineRef.current?.resumeGame();

  const handleOpenOsmModal = () => {
    if (mode === 'playing') engineRef.current?.pauseGame();
    setOsmModalOpen(true);
  };

  const handleCloseOsmModal = () => {
    setOsmModalOpen(false);
    void engineRef.current?.reloadOsmWorld();
  };

  const handleOpenAtlas = () => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setAtlasOpen(true);
  };

  const handleNavigateLandmark = (landmarkId: string) => {
    engineRef.current?.navigateToLandmark(landmarkId);
  };

  const handleCycleTravelMode = () => {
    engineRef.current?.cycleTravelMode();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  const handleDialChange = (hour: number) => {
    setTimeHour(hour);
    engineRef.current?.setTimeOfDay(hour);
  };

  const handleScrubStart = () => engineRef.current?.setTimeScrubbing(true);

  const handleScrubEnd = () => {
    engineRef.current?.setTimeScrubbing(false);
    setTimePaused(false);
    engineRef.current?.setTimePaused(false);
  };

  const handlePresetClick = (hour: number) => {
    setTimeHour(hour);
    engineRef.current?.setTimeOfDay(hour);
    setTimePaused(false);
    engineRef.current?.setTimePaused(false);
  };

  const handleSpeedSelect = (speed: number) => {
    setTimeSpeed(speed);
    engineRef.current?.setTimeSpeed(speed);
  };

  const toggleTimePaused = () => {
    const next = !timePaused;
    setTimePaused(next);
    engineRef.current?.setTimePaused(next);
  };

  const handleToggleStamina = () => {
    const next = !staminaEnabled;
    setStaminaEnabled(next);
    engineRef.current?.setMovementConfig({ staminaEnabled: next });
  };

  const handleWalkSpeedChange = (val: number) => {
    setWalkSpeed(val);
    engineRef.current?.setMovementConfig({ walkSpeed: val });
  };

  const handleSprintSpeedChange = (val: number) => {
    setSprintSpeed(val);
    engineRef.current?.setMovementConfig({ sprintSpeed: val });
  };

  const isNight = phaseLabel === 'Night';
  const currentTravelMode: TravelMode = telemetry?.travelMode ?? 'foot';
  const nearbyLandmark = telemetry?.nearbyLandmark ?? null;
  const nearbyBuilding = telemetry?.nearbyBuilding ?? null;
  const movement = telemetry?.movement ?? null;
  const vehicle = telemetry?.vehicle ?? null;
  const isDriving = Boolean(vehicle?.activeVehicleId);
  const staminaPct = movement
    ? Math.round((movement.stamina / Math.max(1, movement.staminaMax)) * 100)
    : 100;

  // Dynamic context prompt for [E] or [F]
  let contextPrompt: string | null = null;
  if (telemetry?.interiorPropertyName) {
    contextPrompt = 'Press [E] to exit to street · Open Housing tab to Rest or Customize';
  } else if (telemetry?.nearMallElevator) {
    contextPrompt = 'Press [E] to ride Mall Glass Elevator (Ground ↔ Level 1)';
  } else if (!isDriving && telemetry?.sanitation?.nearbyBin && telemetry.sanitation.carryingLitterCount > 0) {
    contextPrompt = `Press [E] to dispose ${telemetry.sanitation.carryingLitterCount} litter item(s) in ${telemetry.sanitation.nearbyBin.label}`;
  } else if (!isDriving && telemetry?.sanitation?.nearbyLitter) {
    contextPrompt = `Press [E] to pick up ${telemetry.sanitation.nearbyLitter.kind} litter`;
  } else if (telemetry?.nearbyBusiness) {
    contextPrompt = `Press [E] to open ${telemetry.nearbyBusiness.business.name} (${
      telemetry.nearbyBusiness.isOpen ? 'Open' : 'Closed'
    })`;
  } else if (telemetry?.nearbyProperty) {
    contextPrompt = `Press [E] to inspect ${telemetry.nearbyProperty.property.name}`;
  } else if (!isDriving && vehicle?.nearbyVehicle) {
    contextPrompt = `Press [F] to drive ${vehicle.nearbyVehicle.name}`;
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#101824] select-none">
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Title Screen */}
      {mode === 'title' && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-between bg-[linear-gradient(180deg,rgba(15,24,33,0.48)_0%,rgba(15,24,33,0.18)_48%,rgba(15,24,33,0.72)_100%)] px-6 py-10">
          <div className="text-xs font-semibold tracking-[0.28em] text-[#f5e7cc] uppercase">
            Dehradun · Doiwala · Bhaniyawala · Jolly Grant · Rishikesh · Mussoorie
          </div>

          <div className="flex flex-col items-center text-center">
            <svg
              viewBox="0 0 640 150"
              className="mb-6 w-[min(90vw,560px)] drop-shadow-[0_4px_18px_rgba(0,0,0,0.45)]"
              role="img"
              aria-label="Dehradun Life: Open World"
            >
              <g fill="none" stroke="#e5b869" strokeWidth="2">
                <line x1="80" y1="22" x2="230" y2="22" />
                <line x1="410" y1="22" x2="560" y2="22" />
                <polygon points="320,10 330,22 320,34 310,22" fill="#e5b869" />
              </g>
              <text
                x="320"
                y="84"
                textAnchor="middle"
                fill="#fffaf0"
                fontFamily="Georgia, serif"
                fontWeight="700"
                fontSize="56"
                letterSpacing="6"
              >
                DEHRADUN LIFE
              </text>
              <text
                x="320"
                y="124"
                textAnchor="middle"
                fill="#e5b869"
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="700"
                fontSize="18"
                letterSpacing="7"
              >
                OPEN WORLD · REAL OSM &amp; DEM UTTARAKHAND
              </text>
            </svg>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStart}
                className="cursor-pointer rounded-md border border-[#f2cf8d] bg-[#9e3b2b] px-9 py-3.5 text-base font-bold tracking-[0.18em] text-[#fffaf0] uppercase shadow-lg transition-transform duration-150 hover:scale-[1.03] hover:bg-[#b54533] active:scale-[0.98]"
              >
                START GAME
              </button>
              <button
                type="button"
                onClick={handleOpenAtlas}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-[rgba(229,184,105,0.45)] bg-[rgba(18,24,31,0.86)] px-5 py-3.5 text-xs font-bold tracking-[0.14em] text-[#f5e7cc] uppercase shadow-lg transition-colors hover:border-[#e5b869] hover:bg-[rgba(28,38,50,0.95)]"
              >
                <Compass className="h-4 w-4 text-[#e5b869]" />
                World Atlas ({UTTARAKHAND_LANDMARKS.length})
              </button>
              <button
                type="button"
                onClick={handleOpenOsmModal}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-[rgba(255,255,255,0.25)] bg-[rgba(18,24,31,0.84)] px-5 py-3.5 text-xs font-bold tracking-[0.14em] text-[#e2e8f0] uppercase shadow-lg transition-colors hover:border-[#e5b869]"
              >
                <MapIcon className="h-4 w-4 text-[#e5b869]" />
                OSM Data
              </button>
            </div>

            {telemetry?.osmStats && (
              <div className="mt-4 rounded bg-[rgba(15,22,29,0.78)] px-3.5 py-1.5 text-[11px] text-[#e8dfd1]">
                {telemetry.osmStats.loadedRegions} Real OSM Regions · Copernicus DEM Terrain ·{' '}
                {telemetry.osmStats.totalBuildingsRendered.toLocaleString()} Buildings · Enterable Mall · Vehicles · Missions
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-1.5 text-center">
            <div className="rounded bg-[rgba(15,22,29,0.72)] px-4 py-2 text-xs font-medium tracking-[0.08em] text-[#e8dfd1]">
              WASD Move/Drive · Shift Run · F Enter/Exit Vehicle · E Shop/Clean/Interact · M Atlas · Esc Settings
            </div>
            <div className="text-[11px] text-[#cbd5e1]">{OSM_ATTRIBUTION}</div>
          </div>
        </div>
      )}

      {/* Active Gameplay HUD */}
      {mode === 'playing' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-4">
          {/* Top Bar */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {/* Dynamic Region & Elevation Badge */}
              <div className="rounded border border-[rgba(229,184,105,0.38)] bg-[rgba(18,24,31,0.86)] px-3 py-1.5 text-[#f8f2e3]">
                <div className="text-[10px] font-bold tracking-[0.2em] text-[#e5b869] uppercase">
                  {telemetry?.regionName ?? 'Dehradun'} · {telemetry?.elevationMeters ?? 676}m ASL
                  {telemetry?.weather && telemetry.weather !== 'clear'
                    ? ` · ${telemetry.weather}`
                    : ''}
                </div>
                <div className="text-xs font-semibold tracking-wide sm:text-sm">
                  {telemetry?.interiorPropertyName
                    ? telemetry.interiorPropertyName
                    : telemetry?.mallZoneName
                      ? telemetry.mallZoneName
                      : telemetry?.activeBridgeName
                        ? `${telemetry.activeBridgeName} (Deck)`
                        : nearbyLandmark
                          ? nearbyLandmark.landmark.name
                          : 'Uttarakhand Open World'}
                </div>
              </div>

              {/* Digital In-Game Clock (HH:MM:SS) */}
              <div className="flex items-center gap-2 rounded border border-[rgba(229,184,105,0.38)] bg-[rgba(18,24,31,0.86)] px-3 py-1.5 text-[#f8f2e3]">
                {isNight ? (
                  <Moon className="h-4 w-4 text-[#9cc2ff]" />
                ) : (
                  <Sun className="h-4 w-4 text-[#f5b95b]" />
                )}
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-bold tracking-[0.16em] text-[#c7c0b4] uppercase">
                    <span>{phaseLabel}</span>
                    {timePaused ? (
                      <span className="text-[#e07b6b]">· Paused</span>
                    ) : (
                      <span className="text-[#e5b869]">· {timeSpeed}x</span>
                    )}
                  </div>
                  <div className="font-mono text-xs font-bold tracking-wider tabular-nums sm:text-sm">
                    {clockText}
                  </div>
                </div>
              </div>

              {/* Wallet & Open-World Systems Button */}
              {telemetry?.economy && (
                <button
                  type="button"
                  onClick={() => openPanel('wallet')}
                  className="pointer-events-auto flex cursor-pointer items-center gap-1.5 rounded border border-[rgba(74,222,128,0.4)] bg-[rgba(18,24,31,0.86)] px-2.5 py-2 text-left text-[#f8f2e3] transition-colors hover:border-[#4ade80]"
                >
                  <Wallet className="h-4 w-4 text-[#4ade80]" />
                  <div className="leading-tight">
                    <div className="font-mono text-xs font-bold text-[#86efac]">
                      ₹{telemetry.economy.balanceInr.toLocaleString()}
                    </div>
                    <div className="text-[9px] tracking-wider text-[#cbd5e1] uppercase">
                      Energy {Math.round(telemetry.economy.energy)}%
                    </div>
                  </div>
                </button>
              )}

              {/* Travel Mode Toggle (when on foot) */}
              {!isDriving && (
                <button
                  type="button"
                  onClick={handleCycleTravelMode}
                  title="Cycle Exploration Speed Mode (Key V)"
                  className="pointer-events-auto hidden cursor-pointer items-center gap-1.5 rounded border border-[rgba(255,255,255,0.18)] bg-[rgba(18,24,31,0.86)] px-2.5 py-2 text-left text-[#f8f2e3] transition-colors hover:border-[#e5b869] sm:flex"
                >
                  {currentTravelMode === 'foot' ? (
                    <Footprints className="h-4 w-4 text-[#7dd3fc]" />
                  ) : currentTravelMode === 'cruise' ? (
                    <Car className="h-4 w-4 text-[#f2cf8d]" />
                  ) : (
                    <Wind className="h-4 w-4 text-[#86efac]" />
                  )}
                  <div className="leading-tight">
                    <div className="text-[10px] font-bold tracking-wider text-[#e5b869] uppercase">
                      {TRAVEL_MODE_LABELS[currentTravelMode].label} [V]
                    </div>
                    <div className="text-[10px] text-[#cbd5e1]">
                      {TRAVEL_MODE_LABELS[currentTravelMode].speedHint}
                    </div>
                  </div>
                </button>
              )}

              {/* Police Wanted Badge (visible only when wanted > 0) */}
              {telemetry && telemetry.police.wantedStars > 0 && (
                <button
                  type="button"
                  onClick={() => openPanel('status')}
                  className="pointer-events-auto flex cursor-pointer items-center gap-1.5 rounded border border-[#ef4444] bg-[rgba(127,29,29,0.9)] px-3 py-1.5 text-left text-white shadow-lg"
                >
                  <ShieldAlert className="h-4 w-4 text-[#fde047]" />
                  <div className="leading-tight">
                    <div className="text-xs font-extrabold tracking-widest text-[#fde047]">
                      {'★'.repeat(telemetry.police.wantedStars)} WANTED
                    </div>
                    <div className="text-[10px] text-[#fecaca]">
                      {telemetry.police.aiState.toUpperCase()}
                      {telemetry.police.cooldownRemainingSec > 0
                        ? ` · ${telemetry.police.cooldownRemainingSec}s`
                        : ''}
                    </div>
                  </div>
                </button>
              )}
            </div>

            {/* Right Controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => openPanel('missions')}
                aria-label="Open Missions, Shops, Wallet & Housing"
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded border border-[rgba(229,184,105,0.42)] bg-[rgba(18,24,31,0.86)] px-2.5 text-xs font-semibold tracking-wider text-[#f2cf8d] uppercase transition-colors hover:bg-[rgba(34,44,56,0.96)] sm:h-10 sm:px-3"
              >
                <Target className="h-3.5 w-3.5 text-[#f59e0b]" />
                <span className="hidden sm:inline">City Menu</span>
              </button>
              <button
                type="button"
                onClick={handleOpenAtlas}
                aria-label="Open World Atlas"
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded border border-[rgba(229,184,105,0.42)] bg-[rgba(18,24,31,0.86)] px-2.5 text-xs font-semibold tracking-wider text-[#f2cf8d] uppercase transition-colors hover:bg-[rgba(34,44,56,0.96)] sm:h-10 sm:px-3"
              >
                <Compass className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Atlas [M]</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded border border-[rgba(255,255,255,0.18)] bg-[rgba(18,24,31,0.86)] text-[#f8f2e3] transition-colors hover:bg-[rgba(34,44,56,0.96)] sm:h-10 sm:w-10"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handlePause}
                aria-label="Open settings and pause"
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded border border-[rgba(255,255,255,0.18)] bg-[rgba(18,24,31,0.86)] px-2.5 text-xs font-semibold tracking-wider text-[#f8f2e3] uppercase transition-colors hover:bg-[rgba(34,44,56,0.96)] sm:h-10 sm:px-3"
              >
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            </div>
          </div>

          {/* Active Mission Strip + Contextual Prompts */}
          <div className="flex flex-col items-center gap-1.5">
            {telemetry?.mission?.activeMissionId && (
              <div className="rounded border border-[rgba(245,158,11,0.5)] bg-[rgba(24,20,14,0.88)] px-3.5 py-1.5 text-center text-xs text-[#fef3c7] shadow-lg">
                <span className="font-bold text-[#fbbf24]">
                  {telemetry.mission.activeMissionTitle}:
                </span>{' '}
                {telemetry.mission.objectiveText}
                {telemetry.mission.distanceToTargetMeters !== null
                  ? ` (${telemetry.mission.distanceToTargetMeters}m)`
                  : ''}
                {telemetry.mission.timeRemainingSec !== null
                  ? ` · ${telemetry.mission.timeRemainingSec}s`
                  : ''}
              </div>
            )}

            {telemetry?.osmLoading && (
              <div className="rounded border border-[rgba(229,184,105,0.35)] bg-[rgba(18,24,31,0.88)] px-3.5 py-1.5 text-xs text-[#f2cf8d]">
                Streaming real OpenStreetMap Uttarakhand roads, terrain &amp; buildings...
              </div>
            )}

            {telemetry?.osmError && (
              <div className="rounded border border-[rgba(239,68,68,0.45)] bg-[rgba(127,29,29,0.85)] px-3.5 py-1.5 text-xs text-[#fecaca]">
                {telemetry.osmError}
              </div>
            )}

            {inspectNotice && inspectNotice !== 'INTERACT_TRIGGER' && (
              <div className="pointer-events-auto flex max-w-lg items-center gap-2 rounded border border-[#e5b869] bg-[rgba(18,24,31,0.94)] px-3.5 py-1.5 text-center text-xs font-medium text-[#fffaf0] shadow-xl">
                <span>{inspectNotice}</span>
                <button
                  type="button"
                  onClick={() => setInspectNotice(null)}
                  aria-label="Close notice"
                  className="cursor-pointer rounded p-0.5 text-[#cbd5e1] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {contextPrompt && (
              <div className="rounded border border-[rgba(94,234,212,0.45)] bg-[rgba(15,28,36,0.9)] px-3.5 py-1.5 text-xs font-semibold text-[#ccfbf1] shadow-lg">
                {contextPrompt}
              </div>
            )}

            {/* Non-blocking landmark arrival toast */}
            {nearbyLandmark && dismissedLandmarkId !== nearbyLandmark.landmark.id ? (
              <div className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded border border-[rgba(229,184,105,0.42)] bg-[rgba(18,24,31,0.88)] px-3.5 py-2 text-left text-[#f8f2e3] shadow-lg">
                <div className="flex-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase">
                    {nearbyLandmark.landmark.accessStatus === 'closed' ? (
                      <span className="flex items-center gap-1 text-[#fca5a5]">
                        <Lock className="h-3 w-3" />
                        Lakshman Jhula Closed · Bajrang Setu Open
                      </span>
                    ) : nearbyLandmark.landmark.enterable ? (
                      <span className="flex items-center gap-1 text-[#fde68a]">
                        <DoorOpen className="h-3 w-3" />
                        {nearbyLandmark.landmark.id === 'mall-of-dehradun'
                          ? 'Enterable 2-Level Mall Open'
                          : 'Press [E] to Inspect Entrance'}
                      </span>
                    ) : (
                      <span className="text-[#e5b869]">
                        {nearbyLandmark.landmark.category} · {nearbyLandmark.distance}m
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs font-semibold">{nearbyLandmark.landmark.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#cbd5e1]">
                    {nearbyLandmark.landmark.accessNote}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedLandmarkId(nearbyLandmark.landmark.id)}
                  aria-label="Dismiss landmark popup"
                  className="cursor-pointer rounded p-0.5 text-[#94a3b8] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : !contextPrompt && nearbyBuilding && nearbyBuilding.name ? (
              <div className="rounded border border-[rgba(255,255,255,0.16)] bg-[rgba(18,24,31,0.82)] px-3 py-1 text-center text-[11px] text-[#e2e8f0]">
                <span className="inline-flex items-center gap-1 font-semibold text-[#f2cf8d]">
                  <Building2 className="h-3 w-3" />
                  {nearbyBuilding.name}
                </span>{' '}
                · {nearbyBuilding.heightMeters}m (
                {nearbyBuilding.heightSource === 'estimated' ? 'approx.' : 'OSM'}) · Press [E]
              </div>
            ) : null}
          </div>

          {/* Bottom Row: Mobile Controls + Driving/Stamina Bar + Hints + Minimap */}
          <div className="flex flex-col gap-2">
            <MobileControls
              onMove={(right, forward) => engineRef.current?.setMobileInput(right, forward)}
              onSprintChange={(active) => engineRef.current?.setMobileSprint(active)}
              onJump={() => engineRef.current?.triggerJump()}
              onInteract={() => engineRef.current?.triggerContextInteract()}
              onToggleVehicle={() => engineRef.current?.toggleVehicle()}
              onVehicleInput={(t, s, hb) => engineRef.current?.setMobileVehicleInput(t, s, hb)}
              onHorn={() => engineRef.current?.honkHorn()}
              isDriving={isDriving}
              canEnterVehicle={Boolean(vehicle?.nearbyVehicle)}
              isSprinting={Boolean(movement?.isSprinting)}
              isExhausted={Boolean(movement?.isExhausted)}
              forceShow={forceTouchControls}
            />

            <div className="flex items-end justify-between gap-3">
              <div className="hidden rounded bg-[rgba(18,24,31,0.72)] px-2.5 py-1 text-[10px] text-[#cbd5e1] sm:block">
                {OSM_ATTRIBUTION}
              </div>

              <div className="flex flex-col items-center gap-1.5">
                {/* Vehicle Dashboard HUD (Speedometer, Fuel, Damage, Lights, Engine) */}
                {isDriving && vehicle ? (
                  <div className="w-72 rounded border border-[rgba(229,184,105,0.48)] bg-[rgba(18,24,31,0.92)] px-3.5 py-2 text-[#f8f2e3] shadow-xl sm:w-80">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#e5b869]">{vehicle.activeVehicleName}</span>
                      <span className="flex items-center gap-1 font-mono text-sm font-extrabold text-white">
                        <Gauge className="h-3.5 w-3.5 text-[#7dd3fc]" />
                        {vehicle.speedKmh} km/h
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-2 text-[10px]">
                      <div>
                        <div className="mb-0.5 flex justify-between text-[#cbd5e1]">
                          <span className="flex items-center gap-1">
                            <Fuel className="h-3 w-3 text-[#f59e0b]" /> Fuel
                          </span>
                          <span className="font-mono">{vehicle.fuelPct}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-sm bg-[#0f1720]">
                          <div
                            style={{ width: `${vehicle.fuelPct}%` }}
                            className={`h-full ${vehicle.fuelPct < 20 ? 'bg-[#ef4444]' : 'bg-[#f59e0b]'}`}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="mb-0.5 flex justify-between text-[#cbd5e1]">
                          <span>Condition</span>
                          <span className="font-mono">{vehicle.healthPct}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-sm bg-[#0f1720]">
                          <div
                            style={{ width: `${vehicle.healthPct}%` }}
                            className={`h-full ${vehicle.healthPct < 35 ? 'bg-[#ef4444]' : 'bg-[#34d399]'}`}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#94a3b8]">
                      <span>Engine [I]: {vehicle.engineOn ? 'ON' : 'OFF'}</span>
                      <span>Lights [L]: {vehicle.headlightsOn ? 'ON' : 'OFF'}</span>
                      <span>Horn [H] · Exit [F]</span>
                    </div>
                  </div>
                ) : (
                  /* Live On-Foot Stamina Bar */
                  staminaEnabled &&
                  currentTravelMode === 'foot' &&
                  movement && (
                    <div className="w-56 rounded border border-[rgba(229,184,105,0.35)] bg-[rgba(18,24,31,0.88)] px-3 py-1.5 text-[#f8f2e3] shadow-lg sm:w-64">
                      <div className="mb-1 flex items-center justify-between text-[10px] font-bold tracking-wider uppercase">
                        <span className="flex items-center gap-1 text-[#e5b869]">
                          <Zap className="h-3 w-3" />
                          {movement.isExhausted
                            ? 'Stamina Recovering...'
                            : movement.isSprinting
                              ? 'Sprinting'
                              : movement.animState === 'jump'
                                ? 'Jumping'
                                : movement.animState === 'land'
                                  ? 'Landing'
                                  : movement.isMoving
                                    ? 'Walking'
                                    : 'Stamina'}
                        </span>
                        <span className="font-mono text-[#cbd5e1]">
                          {movement.horizontalSpeed.toFixed(1)} u/s · {staminaPct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-sm bg-[#0f1720]">
                        <div
                          style={{ width: `${staminaPct}%` }}
                          className={`h-full transition-[width] duration-75 ${
                            movement.isExhausted
                              ? 'bg-[#ef4444]'
                              : staminaPct < 35
                                ? 'bg-[#f59e0b]'
                                : movement.isSprinting
                                  ? 'bg-[#fbbf24]'
                                  : 'bg-[#34d399]'
                          }`}
                        />
                      </div>
                    </div>
                  )
                )}

                <div className="hidden rounded bg-[rgba(18,24,31,0.78)] px-3.5 py-1.5 text-xs tracking-wide text-[#eae2d3] md:block">
                  {isDriving
                    ? 'W/S Gas & Brake · A/D Steer · Space Handbrake · H Horn · L Lights · I Engine · F Exit Vehicle'
                    : pointerLocked
                      ? 'WASD Walk · Shift Sprint · Space Jump · E Interact/Shop/Clean · F Drive · M Atlas · Esc Settings'
                      : 'Click / drag to look · WASD Walk · Shift Sprint · E Interact · F Drive · M Atlas'}
                </div>
              </div>

              <Minimap
                engine={engineRef.current}
                telemetry={telemetry}
                onOpenAtlas={handleOpenAtlas}
              />
            </div>
          </div>
        </div>
      )}

      {/* Pause, Time-of-Day, Weather, Graphics, Audio & Save Settings Modal */}
      {mode === 'paused' && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center overflow-y-auto bg-[rgba(10,15,22,0.62)] p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[rgba(229,184,105,0.4)] bg-[#151d26] p-5 text-[#f8f2e3] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.1)] pb-3">
              <div>
                <div className="text-[10px] font-bold tracking-[0.24em] text-[#e5b869] uppercase">
                  Settings, Weather, Graphics &amp; Save
                </div>
                <h2 className="font-serif text-xl font-bold tracking-wide">DEHRADUN LIFE</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.saveGameNow(false)}
                  className="flex cursor-pointer items-center gap-1.5 rounded border border-[#34d399] bg-[#143322] px-3 py-1.5 text-xs font-bold text-[#a7f3d0] uppercase hover:bg-[#166534]"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Now
                </button>
                <button
                  type="button"
                  onClick={handleResume}
                  className="flex cursor-pointer items-center gap-1.5 rounded bg-[#9e3b2b] px-4 py-1.5 text-xs font-bold tracking-wider text-[#fffaf0] uppercase hover:bg-[#b54533]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Resume
                </button>
              </div>
            </div>

            {telemetry?.lastSavedAt && (
              <div className="mt-2 text-[11px] text-[#94a3b8]">
                Last saved: {new Date(telemetry.lastSavedAt).toLocaleTimeString()} · Est.{' '}
                {telemetry.fpsEstimate} FPS
              </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {/* Left Column: 24-Hour Time Dial & Weather */}
              <div className="space-y-3">
                <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#1b2530] p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[#c7c0b4] uppercase">
                      24-Hour Clock (00:00 – 23:59)
                    </span>
                    <button
                      type="button"
                      onClick={toggleTimePaused}
                      className="flex cursor-pointer items-center gap-1 rounded border border-[rgba(255,255,255,0.15)] bg-[#151d26] px-2 py-1 text-[10px] font-semibold text-[#e8dfd1] hover:border-[#e5b869]"
                    >
                      {timePaused ? <Play className="h-3 w-3 text-[#7fd18b]" /> : <Pause className="h-3 w-3 text-[#f2cf8d]" />}
                      {timePaused ? 'Resume' : 'Pause'}
                    </button>
                  </div>

                  <TimeDial
                    hour={timeHour}
                    clockText={clockText}
                    phaseLabel={phaseLabel}
                    onChange={handleDialChange}
                    onScrubStart={handleScrubStart}
                    onScrubEnd={handleScrubEnd}
                  />

                  <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                    {[
                      { label: 'Sunrise', hour: 6.2 },
                      { label: 'Noon', hour: 12.5 },
                      { label: 'Sunset', hour: 17.9 },
                      { label: 'Night', hour: 22.0 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handlePresetClick(preset.hour)}
                        className="cursor-pointer rounded border border-[rgba(255,255,255,0.12)] bg-[#222f3d] px-2 py-1 text-[10px] font-semibold text-[#e8dfd1] hover:border-[#e5b869]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="mt-2.5 grid grid-cols-5 gap-1">
                    {TIME_SPEEDS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => handleSpeedSelect(spd)}
                        className={`cursor-pointer rounded border py-1 font-mono text-[11px] font-bold ${
                          timeSpeed === spd
                            ? 'border-[#e5b869] bg-[#9e3b2b] text-white'
                            : 'border-[rgba(255,255,255,0.12)] bg-[#151d26] text-[#c7c0b4]'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Weather Selector (Step 20) */}
                <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#1b2530] p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#e5b869] uppercase">
                    <CloudRain className="h-3.5 w-3.5" />
                    Uttarakhand Weather
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {WEATHER_OPTIONS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => engineRef.current?.setWeather(w.id)}
                        className={`cursor-pointer rounded border py-1.5 text-[10px] font-bold ${
                          telemetry?.weather === w.id
                            ? 'border-[#e5b869] bg-[#9e3b2b] text-white'
                            : 'border-[rgba(255,255,255,0.12)] bg-[#151d26] text-[#cbd5e1]'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Column: Graphics, Audio, Controls & World Simulation */}
              <div className="space-y-3">
                {/* Graphics Quality Preset (Steps 20 & 22) */}
                <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#1b2530] p-3.5">
                  <div className="mb-2 text-[11px] font-semibold tracking-wider text-[#e5b869] uppercase">
                    Graphics &amp; Simulation Quality
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {GRAPHICS_OPTIONS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => engineRef.current?.setGraphicsPreset(g.id)}
                        className={`cursor-pointer rounded border py-1.5 text-xs font-bold uppercase ${
                          telemetry?.graphicsPreset === g.id
                            ? 'border-[#e5b869] bg-[#9e3b2b] text-white'
                            : 'border-[rgba(255,255,255,0.12)] bg-[#151d26] text-[#cbd5e1]'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#cbd5e1]">
                    <span>Peaceful Police Mode (No Wanted)</span>
                    <button
                      type="button"
                      onClick={() =>
                        engineRef.current?.setPeacefulMode(!telemetry?.police.peacefulMode)
                      }
                      className={`cursor-pointer rounded border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        telemetry?.police.peacefulMode
                          ? 'border-[#34d399] bg-[#143322] text-[#a7f3d0]'
                          : 'border-[rgba(255,255,255,0.18)] bg-[#151d26] text-[#94a3b8]'
                      }`}
                    >
                      {telemetry?.police.peacefulMode ? 'Peaceful ON' : 'Standard'}
                    </button>
                  </div>
                </div>

                {/* Audio Volume Sliders (Step 21) */}
                <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#1b2530] p-3.5 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[#e5b869] uppercase">
                      Audio &amp; Ambience
                    </span>
                    <button
                      type="button"
                      onClick={toggleMute}
                      className="cursor-pointer rounded border border-[rgba(255,255,255,0.18)] bg-[#151d26] px-2 py-0.5 text-[10px] font-bold uppercase"
                    >
                      {muted ? 'Muted' : 'Sound ON'}
                    </button>
                  </div>
                  <div className="space-y-1.5 text-[11px] text-[#cbd5e1]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-20">Master</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={telemetry?.audio.masterVolume ?? 0.8}
                        onChange={(e) =>
                          engineRef.current?.setAudioVolumes({ master: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-[#e5b869]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-20">Effects</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={telemetry?.audio.sfxVolume ?? 0.85}
                        onChange={(e) =>
                          engineRef.current?.setAudioVolumes({ sfx: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-[#e5b869]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-20">Ambient</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={telemetry?.audio.ambientVolume ?? 0.6}
                        onChange={(e) =>
                          engineRef.current?.setAudioVolumes({ ambient: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-[#e5b869]"
                      />
                    </div>
                  </div>
                </div>

                {/* Movement, Camera Sensitivity & Touch Controls */}
                <div className="rounded-md border border-[rgba(255,255,255,0.1)] bg-[#1b2530] p-3.5 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[#e5b869] uppercase">
                      Movement &amp; Controls
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleStamina}
                      className={`cursor-pointer rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        staminaEnabled
                          ? 'border-[#34d399] bg-[rgba(16,185,129,0.2)] text-[#a7f3d0]'
                          : 'border-[rgba(255,255,255,0.2)] bg-[#151d26] text-[#94a3b8]'
                      }`}
                    >
                      Stamina: {staminaEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="space-y-1.5 text-[11px] text-[#cbd5e1]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-24">Walk ({walkSpeed.toFixed(1)})</span>
                      <input
                        type="range"
                        min={2.5}
                        max={7.0}
                        step={0.1}
                        value={walkSpeed}
                        onChange={(e) => handleWalkSpeedChange(parseFloat(e.target.value))}
                        className="flex-1 accent-[#e5b869]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-24">Sprint ({sprintSpeed.toFixed(1)})</span>
                      <input
                        type="range"
                        min={6.0}
                        max={13.0}
                        step={0.1}
                        value={sprintSpeed}
                        onChange={(e) => handleSprintSpeedChange(parseFloat(e.target.value))}
                        className="flex-1 accent-[#d97706]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-24">
                        Look ({(telemetry?.cameraSensitivity ?? 1).toFixed(1)}x)
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.1}
                        value={telemetry?.cameraSensitivity ?? 1}
                        onChange={(e) =>
                          engineRef.current?.setCameraSensitivity(parseFloat(e.target.value))
                        }
                        className="flex-1 accent-[#7dd3fc]"
                      />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span>On-Screen Touch Controls</span>
                      <button
                        type="button"
                        onClick={() => setForceTouchControls((v) => !v)}
                        className={`cursor-pointer rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          forceTouchControls
                            ? 'border-[#e5b869] bg-[#9e3b2b] text-white'
                            : 'border-[rgba(255,255,255,0.18)] bg-[#151d26] text-[#cbd5e1]'
                        }`}
                      >
                        {forceTouchControls ? 'Always Shown' : 'Auto (Mobile)'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => openPanel('missions')}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-[rgba(229,184,105,0.35)] bg-[#1e2936] px-3 py-2 text-xs font-semibold text-[#f2cf8d] uppercase hover:bg-[#273545]"
              >
                <Target className="h-3.5 w-3.5" />
                Missions &amp; Shops
              </button>
              <button
                type="button"
                onClick={() => setAtlasOpen(true)}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-[rgba(229,184,105,0.35)] bg-[#1e2936] px-3 py-2 text-xs font-semibold text-[#f2cf8d] uppercase hover:bg-[#273545]"
              >
                <Compass className="h-3.5 w-3.5" />
                World Atlas &amp; Bridges
              </button>
              <button
                type="button"
                onClick={() => setOsmModalOpen(true)}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-[rgba(255,255,255,0.18)] bg-[#1e2936] px-3 py-2 text-xs font-semibold text-[#e8dfd1] uppercase hover:bg-[#273545]"
              >
                <MapIcon className="h-3.5 w-3.5 text-[#e5b869]" />
                OSM Data Importer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Open-World Menu Modal (Shops, Wallet/Inventory, Missions, Housing, Police/City Status) */}
      <GamePanelsModal
        open={panelOpen}
        initialTab={panelTab}
        activeBusiness={panelBiz}
        activeProperty={panelProp}
        engine={engineRef.current}
        telemetry={telemetry}
        onClose={() => {
          setPanelOpen(false);
          setPanelBiz(null);
          setPanelProp(null);
        }}
      />

      {/* Uttarakhand World Atlas, Verified Bridges & 27-Landmark Inspector */}
      <WorldAtlasModal
        open={atlasOpen}
        engine={engineRef.current}
        telemetry={telemetry}
        onClose={() => setAtlasOpen(false)}
        onNavigate={handleNavigateLandmark}
      />

      {/* OpenStreetMap Data Import & Verification Modal */}
      <OsmImporterModal open={osmModalOpen} onClose={handleCloseOsmModal} />
    </div>
  );
}
