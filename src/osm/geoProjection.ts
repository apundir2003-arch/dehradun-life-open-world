import { UTTARAKHAND_REGIONS } from './regions';
import { OsmRegionId } from './types';
import demDataRaw from '../data/uttarakhandDem.json';

/**
 * Geographic anchor locked to Ghanta Ghar (Clock Tower), Dehradun
 * Verified OSM way/1556686564 centroid: 30.3243284° N, 78.0418660° E
 */
export const ORIGIN_LAT = 30.3243284;
export const ORIGIN_LON = 78.041866;

// WGS84 local tangent plane meters-per-degree at 30.3243° N
export const METERS_PER_DEG_LAT = 110858.0;
export const METERS_PER_DEG_LON =
  111320.0 * Math.cos((ORIGIN_LAT * Math.PI) / 180); // ~96,095 m/deg

interface DemGrid {
  name: string;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  rows: number;
  cols: number;
  elevations: number[];
}

interface DemDataset {
  source: string;
  nativeResolutionMeters: number;
  regionalSpacingMeters: number;
  foothillsSpacingMeters: number;
  fetchedAt: string;
  originLat: number;
  originLon: number;
  originElevationMetersASL: number;
  grids: {
    regional: DemGrid;
    doonMussoorie: DemGrid;
  };
}

const DEM = demDataRaw as DemDataset;
export const ORIGIN_ELEVATION_ASL = DEM.originElevationMetersASL; // 676m ASL at Ghanta Ghar

export const DEM_METADATA = {
  source: DEM.source,
  nativeResolutionMeters: DEM.nativeResolutionMeters,
  regionalSpacingMeters: DEM.regionalSpacingMeters,
  foothillsSpacingMeters: DEM.foothillsSpacingMeters,
  fetchedAt: DEM.fetchedAt,
  originElevationMetersASL: DEM.originElevationMetersASL,
  regionalGridSize: `${DEM.grids.regional.rows}×${DEM.grids.regional.cols}`,
  foothillsGridSize: `${DEM.grids.doonMussoorie.rows}×${DEM.grids.doonMussoorie.cols}`,
  bounds: {
    minLat: DEM.grids.regional.minLat,
    maxLat: DEM.grids.regional.maxLat,
    minLon: DEM.grids.regional.minLon,
    maxLon: DEM.grids.regional.maxLon,
  },
};

export interface WorldPoint2D {
  x: number; // +X = East (meters)
  z: number; // -Z = North (meters)
}

/**
 * Convert WGS84 latitude/longitude into local Three.js world meters.
 * Ghanta Ghar sits at (0, 0).
 */
export function latLonToWorld(lat: number, lon: number): WorldPoint2D {
  return {
    x: (lon - ORIGIN_LON) * METERS_PER_DEG_LON,
    z: -(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT,
  };
}

/**
 * Convert Three.js world meters back to WGS84 latitude/longitude.
 */
export function worldToLatLon(x: number, z: number): { lat: number; lon: number } {
  return {
    lat: ORIGIN_LAT - z / METERS_PER_DEG_LAT,
    lon: ORIGIN_LON + x / METERS_PER_DEG_LON,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Bilinear interpolation across a regular lat/lon DEM elevation grid.
 */
function sampleGridBilinear(grid: DemGrid, lat: number, lon: number): number {
  const u = ((lon - grid.minLon) / (grid.maxLon - grid.minLon)) * (grid.cols - 1);
  const v = ((lat - grid.minLat) / (grid.maxLat - grid.minLat)) * (grid.rows - 1);

  const uClamped = Math.max(0, Math.min(grid.cols - 1.0001, u));
  const vClamped = Math.max(0, Math.min(grid.rows - 1.0001, v));

  const c0 = Math.floor(uClamped);
  const r0 = Math.floor(vClamped);
  const c1 = Math.min(grid.cols - 1, c0 + 1);
  const r1 = Math.min(grid.rows - 1, r0 + 1);

  const fu = uClamped - c0;
  const fv = vClamped - r0;

  const e00 = grid.elevations[r0 * grid.cols + c0];
  const e10 = grid.elevations[r0 * grid.cols + c1];
  const e01 = grid.elevations[r1 * grid.cols + c0];
  const e11 = grid.elevations[r1 * grid.cols + c1];

  const top = e00 + (e10 - e00) * fu;
  const bot = e01 + (e11 - e01) * fu;
  return top + (bot - top) * fv;
}

/**
 * Computes real elevation in meters Above Sea Level (ASL) using Copernicus DEM GLO-90
 * sampled grids (blending the higher-resolution Doon–Mussoorie patch cleanly into the
 * Uttarakhand regional grid with smooth border feathering).
 */
export function getElevationASL(x: number, z: number): number {
  const { lat, lon } = worldToLatLon(x, z);
  const regElev = sampleGridBilinear(DEM.grids.regional, lat, lon);

  const hi = DEM.grids.doonMussoorie;
  let elevASL = regElev;

  if (lat >= hi.minLat && lat <= hi.maxLat && lon >= hi.minLon && lon <= hi.maxLon) {
    const hiElev = sampleGridBilinear(hi, lat, lon);
    // Feather border 0.015 deg (~1.5km) so there is zero seam between hi-res & regional DEM
    const margin = 0.015;
    const wLat =
      smoothstep(hi.minLat, hi.minLat + margin, lat) *
      (1 - smoothstep(hi.maxLat - margin, hi.maxLat, lat));
    const wLon =
      smoothstep(hi.minLon, hi.minLon + margin, lon) *
      (1 - smoothstep(hi.maxLon - margin, hi.maxLon, lon));
    const blend = wLat * wLon;
    elevASL = regElev + (hiElev - regElev) * blend;
  }

  // Keep Ghanta Ghar permanent roundabout plaza flush at ORIGIN_ELEVATION_ASL within 24m
  // and blend smoothly into exact Copernicus DEM elevation by r = 68m
  const distOrigin = Math.hypot(x, z);
  if (distOrigin < 68) {
    const t = smoothstep(24, 68, distOrigin);
    elevASL = ORIGIN_ELEVATION_ASL + (elevASL - ORIGIN_ELEVATION_ASL) * t;
  }

  // Subtle flat apron around Mall of Dehradun (verified 30.26688°N, 78.08219°E) so the enterable
  // ground floor and parking lot stay perfectly level without gaps
  const mallDx = x - 3875.2;
  const mallDz = z - 6368.8;
  const distMall = Math.hypot(mallDx, mallDz);
  if (distMall < 115) {
    const mallBaseASL = sampleGridBilinear(DEM.grids.regional, 30.26688, 78.08219);
    const tMall = smoothstep(68, 115, distMall);
    elevASL = mallBaseASL + (elevASL - mallBaseASL) * tMall;
  }

  return elevASL;
}

/**
 * Local Three.js terrain height relative to Ghanta Ghar (676m ASL = world Y 0).
 * Real elevations preserved: e.g. Mussoorie Mall Road ~+1,300m above Ghanta Ghar,
 * Rishikesh Ram Jhula ~-335m below Ghanta Ghar, Jolly Grant ~-121m, Doiwala ~-190m.
 */
export function getTerrainHeight(x: number, z: number): number {
  return getElevationASL(x, z) - ORIGIN_ELEVATION_ASL;
}

/**
 * Central-difference terrain surface normal (unit vector pointing upward).
 */
export function getTerrainNormal(x: number, z: number, step = 4.0): { x: number; y: number; z: number } {
  const hL = getTerrainHeight(x - step, z);
  const hR = getTerrainHeight(x + step, z);
  const hD = getTerrainHeight(x, z - step);
  const hU = getTerrainHeight(x, z + step);

  const nx = hL - hR;
  const ny = 2 * step;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

/**
 * Terrain slope angle in degrees at world (x, z).
 */
export function getTerrainSlopeDeg(x: number, z: number, step = 4.0): number {
  const n = getTerrainNormal(x, z, step);
  return (Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI;
}

/**
 * Determine which of the 6 Uttarakhand regions is nearest to world coordinates (x, z).
 */
export function getNearestRegionInfo(
  x: number,
  z: number
): { id: OsmRegionId; name: string; distanceMeters: number } {
  let best = UTTARAKHAND_REGIONS[0];
  let bestDist = Infinity;

  for (const region of UTTARAKHAND_REGIONS) {
    const pt = latLonToWorld(region.center.lat, region.center.lon);
    const d = Math.hypot(x - pt.x, z - pt.z);
    if (d < bestDist) {
      bestDist = d;
      best = region;
    }
  }

  return {
    id: best.id,
    name: best.name,
    distanceMeters: Math.round(bestDist),
  };
}
