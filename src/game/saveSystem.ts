import { WeatherMode } from './dayNight';
import { MovementConfig } from './player';
import { CrowdDensityPreset } from './crowdManager';
import { WildlifeDensityPreset } from './wildlifeManager';
import { TrafficDensityPreset } from './trafficManager';
import { LitterDensityPreset } from './sanitationManager';
import { MissionSaveSnapshot } from './missionManager';

export type GraphicsQualityPreset = 'low' | 'medium' | 'high';

export const SAVE_SCHEMA_VERSION = 3;
export const MASTER_SAVE_KEY = 'dehradun_life_master_save_v3';

export interface AudioSettingsSave {
  muted: boolean;
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  ambientVolume: number; // 0..1
}

export interface MasterSavePayload {
  schemaVersion: number;
  savedAtIso: string;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
  };
  clock: {
    timeSeconds: number;
    timeSpeed: number;
    timePaused: boolean;
  };
  environment: {
    weather: WeatherMode;
    graphicsPreset: GraphicsQualityPreset;
  };
  audio: AudioSettingsSave;
  controls: {
    cameraSensitivity: number; // 0.5..2.0 multiplier
    movement: Partial<MovementConfig>;
  };
  worldDensity: {
    crowd: CrowdDensityPreset;
    wildlife: WildlifeDensityPreset;
    traffic: TrafficDensityPreset;
    litter: LitterDensityPreset;
    peacefulPolice: boolean;
  };
  missions: MissionSaveSnapshot;
  activeVehicle?: {
    id: string;
    x: number;
    z: number;
    heading: number;
    fuel: number;
    health: number;
  } | null;
}

function getStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function oneOf<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

/**
 * Validates and safely migrates any raw parsed save object (v1/v2/v3 or partially corrupted)
 * into a clean MasterSavePayload without crashing.
 */
export function sanitizeAndMigrateSave(raw: unknown): MasterSavePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const playerRaw = (obj.player as Record<string, unknown> | undefined) ?? {};
  const clockRaw = (obj.clock as Record<string, unknown> | undefined) ?? {};
  const envRaw = (obj.environment as Record<string, unknown> | undefined) ?? {};
  const audioRaw = (obj.audio as Record<string, unknown> | undefined) ?? {};
  const ctrlRaw = (obj.controls as Record<string, unknown> | undefined) ?? {};
  const densityRaw = (obj.worldDensity as Record<string, unknown> | undefined) ?? {};
  const missionsRaw = (obj.missions as Record<string, unknown> | undefined) ?? {};

  const px = clampFinite(playerRaw.x, -45000, 45000, 0);
  const py = clampFinite(playerRaw.y, -400, 3200, 0);
  const pz = clampFinite(playerRaw.z, -45000, 45000, 16);
  const yaw = clampFinite(playerRaw.yaw, -Math.PI * 4, Math.PI * 4, Math.PI);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAtIso: typeof obj.savedAtIso === 'string' ? obj.savedAtIso : new Date().toISOString(),
    player: { x: px, y: py, z: pz, yaw },
    clock: {
      timeSeconds: clampFinite(clockRaw.timeSeconds, 0, 86399.9, 8.5 * 3600),
      timeSpeed: clampFinite(clockRaw.timeSpeed, 0.5, 10, 1),
      timePaused: Boolean(clockRaw.timePaused),
    },
    environment: {
      weather: oneOf(
        envRaw.weather,
        ['clear', 'cloudy', 'rain', 'fog', 'hill-mist'] as const,
        'clear'
      ),
      graphicsPreset: oneOf(
        envRaw.graphicsPreset,
        ['low', 'medium', 'high'] as const,
        'medium'
      ),
    },
    audio: {
      muted: Boolean(audioRaw.muted),
      masterVolume: clampFinite(audioRaw.masterVolume, 0, 1, 0.8),
      sfxVolume: clampFinite(audioRaw.sfxVolume, 0, 1, 0.85),
      ambientVolume: clampFinite(audioRaw.ambientVolume, 0, 1, 0.6),
    },
    controls: {
      cameraSensitivity: clampFinite(ctrlRaw.cameraSensitivity, 0.4, 2.2, 1.0),
      movement:
        ctrlRaw.movement && typeof ctrlRaw.movement === 'object'
          ? (ctrlRaw.movement as Partial<MovementConfig>)
          : {},
    },
    worldDensity: {
      crowd: oneOf(densityRaw.crowd, ['low', 'medium', 'high'] as const, 'medium'),
      wildlife: oneOf(densityRaw.wildlife, ['low', 'medium', 'high'] as const, 'medium'),
      traffic: oneOf(densityRaw.traffic, ['low', 'medium', 'high'] as const, 'medium'),
      litter: oneOf(densityRaw.litter, ['low', 'medium', 'high'] as const, 'medium'),
      peacefulPolice: Boolean(densityRaw.peacefulPolice),
    },
    missions: {
      completedIds: Array.isArray(missionsRaw.completedIds)
        ? missionsRaw.completedIds.filter((x): x is string => typeof x === 'string')
        : [],
      totalCompletions: Math.max(0, Math.floor(clampFinite(missionsRaw.totalCompletions, 0, 10000, 0))),
      activeMissionId:
        typeof missionsRaw.activeMissionId === 'string' ? missionsRaw.activeMissionId : null,
      checkpointIndex: Math.max(0, Math.floor(clampFinite(missionsRaw.checkpointIndex, 0, 20, 0))),
    },
    activeVehicle: (() => {
      const av = obj.activeVehicle as Record<string, unknown> | null | undefined;
      if (!av || typeof av !== 'object' || typeof av.id !== 'string' || !av.id) return null;
      return {
        id: av.id,
        x: clampFinite(av.x, -45000, 45000, px),
        z: clampFinite(av.z, -45000, 45000, pz),
        heading: clampFinite(av.heading, -Math.PI * 4, Math.PI * 4, yaw),
        fuel: clampFinite(av.fuel, 0, 100, 85),
        health: clampFinite(av.health, 15, 100, 100),
      };
    })(),
  };
}

export function loadMasterSave(): { data: MasterSavePayload | null; recoveredFromCorrupt: boolean } {
  const storage = getStorageSafe();
  if (!storage) return { data: null, recoveredFromCorrupt: false };

  try {
    const rawStr = storage.getItem(MASTER_SAVE_KEY);
    if (!rawStr) return { data: null, recoveredFromCorrupt: false };
    const parsed = JSON.parse(rawStr);
    const clean = sanitizeAndMigrateSave(parsed);
    if (!clean) {
      return { data: null, recoveredFromCorrupt: true };
    }
    return { data: clean, recoveredFromCorrupt: false };
  } catch {
    // Corrupted JSON is caught safely without crashing
    return { data: null, recoveredFromCorrupt: true };
  }
}

export function saveMasterState(payload: MasterSavePayload): { ok: boolean; savedAt: string } {
  const savedAt = new Date().toISOString();
  const normalized: MasterSavePayload = {
    ...payload,
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAtIso: savedAt,
  };
  const storage = getStorageSafe();
  if (!storage) return { ok: false, savedAt };
  try {
    storage.setItem(MASTER_SAVE_KEY, JSON.stringify(normalized));
    return { ok: true, savedAt };
  } catch {
    return { ok: false, savedAt };
  }
}

export function resetMasterSave(): void {
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(MASTER_SAVE_KEY);
  } catch {
    // ignore
  }
}
