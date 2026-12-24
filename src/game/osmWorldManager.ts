import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GeoJsonFeature, OsmRegionDataset } from '../osm/types';
import { latLonToWorld, getTerrainHeight } from '../osm/geoProjection';
import { getRegionalCorridors } from '../osm/corridors';
import { UTTARAKHAND_LANDMARKS } from './landmarks';
import { ColliderBox, ColliderPolygon } from './player';
import { ProceduralTextures } from './textures';
import { GraphicsQualityPreset } from './saveSystem';
import {
  buildSignboardMesh,
  disposeOwnedSignboardResources,
  SignboardStyle,
} from './signboards';

export type BuildingCategory =
  | 'residential'
  | 'apartments'
  | 'commercial'
  | 'shop'
  | 'office'
  | 'hotel'
  | 'school'
  | 'hospital'
  | 'religious'
  | 'industrial';

export type RoofShape = 'flat' | 'gabled' | 'hipped' | 'dome' | 'water_tower';

export type PoiMapCategory =
  | 'shop'
  | 'restaurant'
  | 'hospital'
  | 'fuel'
  | 'hotel'
  | 'temple'
  | 'school'
  | 'office'
  | 'transport'
  | 'other';

export interface IndexedRoad {
  id: string;
  name: string;
  highway: string;
  width: number;
  isBridge: boolean;
  isCorridor: boolean;
  regionId: string;
  points: Array<{ x: number; z: number }>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface IndexedRiver {
  id: string;
  name: string;
  width: number;
  isPolygon: boolean;
  isCorridor: boolean;
  points: Array<{ x: number; z: number }>;
}

export interface IndexedBuilding {
  id: string;
  /** Verified OSM building or matched OSM business/POI name (empty if unverified/unnamed) */
  name: string;
  /** Subtitle from OSM tag (e.g. "Confectionery", "Hospital") */
  signSubtitle: string;
  /** True when the building explicitly carries an OSM shop/amenity/business tag */
  isExplicitShop: boolean;
  category: BuildingCategory;
  roofShape: RoofShape;
  regionId: string;
  polygon: Array<{ x: number; z: number }>;
  centroidX: number;
  centroidZ: number;
  entranceX: number;
  entranceZ: number;
  entranceAngle: number;
  entranceWidth: number;
  baseY: number;
  height: number;
  heightSource: 'osm-verified' | 'osm-levels' | 'estimated';
  areaSqM: number;
  collider: ColliderBox;
  polygonCollider: ColliderPolygon;
}

export interface IndexedPoi {
  id: string;
  name: string;
  hasVerifiedName: boolean;
  kind: string;
  mapCategory: PoiMapCategory;
  x: number;
  z: number;
  regionId: string;
}

export interface OsmWorldStats {
  loadedRegions: number;
  totalRoads: number;
  corridorRoads: number;
  totalBuildingsRaw: number;
  totalBuildingsRendered: number;
  overlapFilteredBuildings: number;
  osmVerifiedHeightCount: number;
  estimatedHeightCount: number;
  namedSignboardBuildings: number;
  totalBridges: number;
  totalRivers: number;
  totalPois: number;
  verifiedNamedPois: number;
  totalChunksIndexed: number;
  activeHighDetailChunks: number;
  activeLowLodChunks: number;
  categoryBreakdown: Record<BuildingCategory, number>;
}

export interface MinimapPoiItem {
  id: string;
  name: string;
  mapCategory: PoiMapCategory;
  x: number;
  z: number;
}

export interface MinimapRoadLabel {
  name: string;
  x: number;
  z: number;
  width: number;
}

export interface MinimapSnapshot {
  roads: Array<{ points: Array<{ x: number; z: number }>; width: number; isCorridor: boolean }>;
  rivers: Array<{ points: Array<{ x: number; z: number }>; width: number }>;
  buildings: Array<{ x: number; z: number; w: number; d: number; category: BuildingCategory }>;
  pois: MinimapPoiItem[];
  roadLabels: MinimapRoadLabel[];
}

interface ChunkBucket {
  key: string;
  cx: number;
  cz: number;
  roads: IndexedRoad[];
  rivers: IndexedRiver[];
  buildings: IndexedBuilding[];
  pois: IndexedPoi[];
}

interface BuiltChunkMesh {
  key: string;
  detail: 'high' | 'low';
  group: THREE.Group;
  colliders: ColliderBox[];
  polygonColliders: ColliderPolygon[];
}

export const CHUNK_SIZE = 250; // 250m x 250m spatial chunks

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function getRoadWidth(highway: string): number {
  switch (highway) {
    case 'motorway':
    case 'trunk':
      return 12.5;
    case 'primary':
    case 'trunk_link':
    case 'primary_link':
      return 10.5;
    case 'secondary':
    case 'secondary_link':
      return 8.6;
    case 'tertiary':
    case 'tertiary_link':
      return 7.2;
    case 'residential':
    case 'living_street':
    case 'unclassified':
    case 'road':
      return 5.6;
    case 'service':
    case 'track':
      return 3.8;
    case 'pedestrian':
    case 'footway':
    case 'path':
    case 'steps':
    case 'cycleway':
      return 2.4;
    default:
      return 5.0;
  }
}

function polygonAreaAndCentroid(pts: Array<{ x: number; z: number }>): {
  area: number;
  cx: number;
  cz: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  let area2 = 0;
  let cx = 0;
  let cz = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const cross = p0.x * p1.z - p1.x * p0.z;
    area2 += cross;
    cx += (p0.x + p1.x) * cross;
    cz += (p0.z + p1.z) * cross;
    if (p0.x < minX) minX = p0.x;
    if (p0.x > maxX) maxX = p0.x;
    if (p0.z < minZ) minZ = p0.z;
    if (p0.z > maxZ) maxZ = p0.z;
  }

  const area = Math.abs(area2) * 0.5;
  if (Math.abs(area2) > 1e-4) {
    cx /= 3 * area2;
    cz /= 3 * area2;
  } else {
    cx = (minX + maxX) * 0.5;
    cz = (minZ + maxZ) * 0.5;
  }

  return { area, cx, cz, minX, maxX, minZ, maxZ };
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const projX = ax + t * dx;
  const projZ = az + t * dz;
  const ex = px - projX;
  const ez = pz - projZ;
  return ex * ex + ez * ez;
}

function classifyBuilding(
  props: Record<string, string | number | boolean | undefined>,
  areaSqM: number,
  regionId: string,
  seed: number
): BuildingCategory {
  const b = String(props.building || '').toLowerCase();
  const amenity = String(props.amenity || '').toLowerCase();
  const shop = String(props.shop || '').toLowerCase();
  const tourism = String(props.tourism || '').toLowerCase();
  const office = String(props.office || '').toLowerCase();
  const name = String(props.name || '').toLowerCase();

  // Explicit OSM architectural/functional tag matching first
  if (
    b === 'hospital' ||
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    name.includes('hospital') ||
    name.includes('clinic')
  ) {
    return 'hospital';
  }
  if (
    b === 'school' ||
    b === 'college' ||
    b === 'university' ||
    amenity === 'school' ||
    amenity === 'college' ||
    amenity === 'university' ||
    name.includes('school') ||
    name.includes('college') ||
    name.includes('institute') ||
    name.includes('academy')
  ) {
    return 'school';
  }
  if (
    b === 'temple' ||
    b === 'church' ||
    b === 'mosque' ||
    b === 'gurdwara' ||
    b === 'religious' ||
    amenity === 'place_of_worship' ||
    name.includes('mandir') ||
    name.includes('temple') ||
    name.includes('church') ||
    name.includes('masjid') ||
    name.includes('ashram') ||
    name.includes('gurdwara')
  ) {
    return 'religious';
  }
  if (
    b === 'hotel' ||
    tourism === 'hotel' ||
    tourism === 'guest_house' ||
    tourism === 'resort' ||
    tourism === 'hostel' ||
    name.includes('hotel') ||
    name.includes('resort') ||
    name.includes('inn')
  ) {
    return 'hotel';
  }
  if (
    b === 'industrial' ||
    b === 'warehouse' ||
    b === 'factory' ||
    b === 'hangar' ||
    Boolean(props.aeroway) ||
    name.includes('factory') ||
    name.includes('warehouse') ||
    name.includes('mill')
  ) {
    return 'industrial';
  }
  if (
    b === 'office' ||
    b === 'government' ||
    b === 'public' ||
    Boolean(office) ||
    amenity === 'bank' ||
    name.includes('office') ||
    name.includes('bank') ||
    name.includes('bhawan')
  ) {
    return 'office';
  }
  if (
    b === 'retail' ||
    b === 'shop' ||
    b === 'kiosk' ||
    Boolean(shop) ||
    name.includes('bazaar') ||
    name.includes('market') ||
    name.includes('store') ||
    name.includes('traders') ||
    name.includes('emporium')
  ) {
    return 'shop';
  }
  if (
    b === 'commercial' ||
    b === 'supermarket' ||
    name.includes('mall') ||
    name.includes('plaza') ||
    name.includes('complex') ||
    name.includes('centre') ||
    name.includes('center')
  ) {
    return 'commercial';
  }
  if (
    b === 'apartments' ||
    b === 'dormitory' ||
    name.includes('apartment') ||
    name.includes('residency') ||
    name.includes('enclave') ||
    name.includes('tower')
  ) {
    return 'apartments';
  }
  if (b === 'house' || b === 'detached' || b === 'residential' || b === 'semidetached_house') {
    return 'residential';
  }

  // Fallback architectural inference for generic `building=yes` footprints using footprint scale + regional context
  if (regionId === 'jolly-grant' && areaSqM > 420) return 'industrial';
  if (areaSqM > 950) {
    if (seed < 0.35) return 'commercial';
    if (seed < 0.6) return 'school';
    if (seed < 0.8) return 'office';
    return 'industrial';
  }
  if (areaSqM > 460) {
    if (seed < 0.32) return 'apartments';
    if (seed < 0.56) return 'commercial';
    if (seed < 0.72) return 'hotel';
    if (seed < 0.86) return 'office';
    if (seed < 0.94) return 'hospital';
    return 'school';
  }
  if (areaSqM > 200) {
    if (regionId === 'dehradun' || regionId === 'mussoorie' || regionId === 'rishikesh') {
      if (seed < 0.28) return 'shop';
      if (seed < 0.52) return 'commercial';
      if (seed < 0.74) return 'apartments';
      if (seed < 0.88) return 'hotel';
      return 'residential';
    }
    return seed < 0.22 ? 'shop' : 'residential';
  }

  // Smaller footprints (< 200 sqm): predominantly homes & neighborhood shops
  if (regionId === 'dehradun' && seed < 0.24) return 'shop';
  if (seed > 0.97) return 'religious';
  return 'residential';
}

function estimateBuildingHeight(
  props: Record<string, string | number | boolean | undefined>,
  category: BuildingCategory,
  areaSqM: number,
  seed: number
): { height: number; source: 'osm-verified' | 'osm-levels' | 'estimated' } {
  const rawHeight = props.height ? parseFloat(String(props.height)) : NaN;
  if (!Number.isNaN(rawHeight) && rawHeight >= 2.5 && rawHeight <= 80) {
    return { height: rawHeight, source: 'osm-verified' };
  }

  const rawLevels = props['building:levels'] ? parseFloat(String(props['building:levels'])) : NaN;
  if (!Number.isNaN(rawLevels) && rawLevels >= 1 && rawLevels <= 20) {
    return { height: rawLevels * 3.3 + 0.8, source: 'osm-levels' };
  }

  // Realistic Uttarakhand category-specific approximate height estimates (clearly tagged as estimated)
  switch (category) {
    case 'residential':
      return { height: 4.5 + seed * 4.8, source: 'estimated' }; // 1–2.5 floors
    case 'apartments':
      return { height: 11.5 + seed * 9.5, source: 'estimated' }; // 3–6 floors
    case 'shop':
      return { height: 5.5 + seed * 5.0, source: 'estimated' }; // 1.5–3 floors
    case 'commercial':
      return { height: 9.5 + seed * 9.0, source: 'estimated' }; // 3–5 floors
    case 'office':
      return { height: 10.5 + seed * 8.5, source: 'estimated' };
    case 'hotel':
      return { height: 10.0 + seed * 8.0, source: 'estimated' };
    case 'school':
      return { height: 7.5 + seed * 5.0, source: 'estimated' };
    case 'hospital':
      return { height: 11.0 + seed * 7.5, source: 'estimated' };
    case 'religious':
      return { height: 7.0 + seed * 5.5, source: 'estimated' };
    case 'industrial':
      return { height: Math.min(12, 6.0 + (areaSqM / 400) * 2.0 + seed * 2.5), source: 'estimated' };
  }
}

function classifyRoofShape(
  props: Record<string, string | number | boolean | undefined>,
  category: BuildingCategory,
  centroidZ: number
): RoofShape {
  const b = String(props.building || '').toLowerCase();
  const roof = String(props['roof:shape'] || '').toLowerCase();
  if (b === 'water_tower' || String(props.man_made || '').toLowerCase() === 'water_tower') {
    return 'water_tower';
  }
  if (category === 'religious' || roof === 'dome' || roof === 'onion') {
    return 'dome';
  }
  if (b === 'gabled' || roof === 'gabled' || roof === 'pitched') {
    return 'gabled';
  }
  if (roof === 'hipped' || roof === 'pyramidal' || centroidZ < -9000) {
    return 'hipped';
  }
  return 'flat';
}

function classifyPoiCategory(
  props: Record<string, string | number | boolean | undefined>
): PoiMapCategory {
  const shop = String(props.shop || '').toLowerCase();
  const amenity = String(props.amenity || '').toLowerCase();
  const tourism = String(props.tourism || '').toLowerCase();
  const name = String(props.name || '').toLowerCase();

  if (
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    amenity === 'pharmacy' ||
    amenity === 'doctors' ||
    name.includes('hospital') ||
    name.includes('clinic')
  ) {
    return 'hospital';
  }
  if (amenity === 'fuel' || name.includes('petrol') || name.includes('indian oil') || name.includes('hpcl') || name.includes('bharat petroleum')) {
    return 'fuel';
  }
  if (
    amenity === 'restaurant' ||
    amenity === 'cafe' ||
    amenity === 'fast_food' ||
    amenity === 'food_court' ||
    shop === 'confectionery' ||
    shop === 'bakery' ||
    name.includes('sweet') ||
    name.includes('cafe') ||
    name.includes('restaurant') ||
    name.includes('dhaba')
  ) {
    return 'restaurant';
  }
  if (tourism === 'hotel' || tourism === 'guest_house' || tourism === 'resort' || tourism === 'hostel' || name.includes('hotel')) {
    return 'hotel';
  }
  if (amenity === 'place_of_worship' || name.includes('temple') || name.includes('mandir') || name.includes('church') || name.includes('ashram') || name.includes('masjid')) {
    return 'temple';
  }
  if (amenity === 'school' || amenity === 'college' || amenity === 'university' || amenity === 'library' || name.includes('school') || name.includes('library')) {
    return 'school';
  }
  if (amenity === 'bus_station' || amenity === 'bus_stop' || amenity === 'taxi' || name.includes('bus') || name.includes('station') || name.includes('airport')) {
    return 'transport';
  }
  if (amenity === 'bank' || amenity === 'atm' || amenity === 'post_office' || amenity === 'police' || props.office) {
    return 'office';
  }
  if (shop || amenity === 'marketplace') {
    return 'shop';
  }
  return 'other';
}

function categoryToSignStyle(cat: BuildingCategory): SignboardStyle {
  switch (cat) {
    case 'hospital':
      return 'hospital';
    case 'school':
      return 'school';
    case 'hotel':
      return 'hotel';
    case 'religious':
      return 'religious';
    case 'office':
      return 'office';
    case 'shop':
    case 'commercial':
      return 'shop';
    default:
      return 'generic';
  }
}

function formatOsmSubtitle(kind: string, fallbackCategory: BuildingCategory): string {
  const clean = kind.replace(/_/g, ' ').trim();
  if (!clean || clean === 'yes' || clean === 'poi') {
    return fallbackCategory;
  }
  return clean;
}

/**
 * Finds the best outward-facing front wall edge on the building's actual polygon
 * (oriented toward the nearest road if available, otherwise the south-facing edge)
 * so doorways, awnings, and 3D signboards sit flush on the real building wall.
 */
function computeBuildingEntrance(
  poly: Array<{ x: number; z: number }>,
  cx: number,
  cz: number,
  roads: IndexedRoad[]
): { x: number; z: number; angle: number; edgeWidth: number } {
  // Find nearest road midpoint/vertex within 55m to orient the facade toward the street
  let targetX = cx;
  let targetZ = cz + 20; // default face south (+Z)
  let bestRoadDistSq = 55 * 55;

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (cx < r.minX - 55 || cx > r.maxX + 55 || cz < r.minZ - 55 || cz > r.maxZ + 55) continue;
    for (let j = 0; j < r.points.length; j++) {
      const rp = r.points[j];
      const dx = rp.x - cx;
      const dz = rp.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestRoadDistSq && dSq > 4) {
        bestRoadDistSq = dSq;
        targetX = rp.x;
        targetZ = rp.z;
      }
    }
  }

  let bestScore = -Infinity;
  let bestX = cx;
  let bestZ = cz;
  let bestAngle = 0;
  let bestLen = 4;

  const toRoadX = targetX - cx;
  const toRoadZ = targetZ - cz;
  const toRoadLen = Math.hypot(toRoadX, toRoadZ) || 1;
  const dirX = toRoadX / toRoadLen;
  const dirZ = toRoadZ / toRoadLen;

  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const edgeLen = Math.hypot(ex, ez);
    if (edgeLen < 1.8) continue;

    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;

    // Two candidate normals perpendicular to the edge; pick the one pointing AWAY from centroid
    let nx = -ez / edgeLen;
    let nz = ex / edgeLen;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) {
      nx = -nx;
      nz = -nz;
    }

    const align = nx * dirX + nz * dirZ;
    const score = align * 2.4 + Math.min(edgeLen, 12) * 0.06;
    if (score > bestScore) {
      bestScore = score;
      bestX = mx + nx * 0.14;
      bestZ = mz + nz * 0.14;
      bestAngle = Math.atan2(nx, nz);
      bestLen = edgeLen;
    }
  }

  return { x: bestX, z: bestZ, angle: bestAngle, edgeWidth: bestLen };
}

function buildRibbonGeometry(
  points: Array<{ x: number; z: number }>,
  width: number,
  yOffset: number,
  maxSubSegLen = 22
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = width * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  let accumLen = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const pStart = points[i];
    const pEnd = points[i + 1];
    const totalDx = pEnd.x - pStart.x;
    const totalDz = pEnd.z - pStart.z;
    const totalLen = Math.hypot(totalDx, totalDz);
    if (totalLen < 0.05) continue;

    // Subdivide long segments every ~22m so roads & rivers conform tightly to real Copernicus DEM hills
    const steps = Math.max(1, Math.ceil(totalLen / maxSubSegLen));
    const nx = (-totalDz / totalLen) * halfW;
    const nz = (totalDx / totalLen) * halfW;

    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const ax = pStart.x + totalDx * t0;
      const az = pStart.z + totalDz * t0;
      const bx = pStart.x + totalDx * t1;
      const bz = pStart.z + totalDz * t1;
      const segLen = totalLen / steps;

      const aLx = ax + nx;
      const aLz = az + nz;
      const aRx = ax - nx;
      const aRz = az - nz;

      const bLx = bx + nx;
      const bLz = bz + nz;
      const bRx = bx - nx;
      const bRz = bz - nz;

      // Sample terrain at left & right edges so road cross-sections never bury or float on side-slopes
      const yAL = getTerrainHeight(aLx, aLz) + yOffset;
      const yAR = getTerrainHeight(aRx, aRz) + yOffset;
      const yBL = getTerrainHeight(bLx, bLz) + yOffset;
      const yBR = getTerrainHeight(bRx, bRz) + yOffset;

      const v0 = accumLen * 0.1;
      accumLen += segLen;
      const v1 = accumLen * 0.1;

      positions.push(
        aLx, yAL, aLz,
        bLx, yBL, bLz,
        bRx, yBR, bRz,

        aLx, yAL, aLz,
        bRx, yBR, bRz,
        aRx, yAR, aRz
      );

      uvs.push(
        0, v0,
        0, v1,
        1, v1,

        0, v0,
        1, v1,
        1, v0
      );
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function buildSidewalkRibbonsGeometry(
  points: Array<{ x: number; z: number }>,
  roadWidth: number,
  roadYOffset: number,
  sidewalkWidth = 1.35
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfRoad = roadWidth * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  let accumLen = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const pStart = points[i];
    const pEnd = points[i + 1];
    const totalDx = pEnd.x - pStart.x;
    const totalDz = pEnd.z - pStart.z;
    const totalLen = Math.hypot(totalDx, totalDz);
    if (totalLen < 0.8) continue;

    const steps = Math.max(1, Math.ceil(totalLen / 24));
    const ux = -totalDz / totalLen;
    const uz = totalDx / totalLen;

    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const ax = pStart.x + totalDx * t0;
      const az = pStart.z + totalDz * t0;
      const bx = pStart.x + totalDx * t1;
      const bz = pStart.z + totalDz * t1;
      const segLen = totalLen / steps;
      const v0 = accumLen * 0.25;
      accumLen += segLen;
      const v1 = accumLen * 0.25;

      for (const side of [-1, 1]) {
        const innerOff = halfRoad * side;
        const outerOff = (halfRoad + sidewalkWidth) * side;

        const aIx = ax + ux * innerOff;
        const aIz = az + uz * innerOff;
        const aOx = ax + ux * outerOff;
        const aOz = az + uz * outerOff;
        const bIx = bx + ux * innerOff;
        const bIz = bz + uz * innerOff;
        const bOx = bx + ux * outerOff;
        const bOz = bz + uz * outerOff;

        const curbRaise = roadYOffset + 0.14;
        const yAI = getTerrainHeight(aIx, aIz) + curbRaise;
        const yAO = getTerrainHeight(aOx, aOz) + curbRaise;
        const yBI = getTerrainHeight(bIx, bIz) + curbRaise;
        const yBO = getTerrainHeight(bOx, bOz) + curbRaise;

        // Top walkway surface (ensure upward-facing winding for both sides)
        if (side > 0) {
          positions.push(
            aOx, yAO, aOz,
            bOx, yBO, bOz,
            bIx, yBI, bIz,
            aOx, yAO, aOz,
            bIx, yBI, bIz,
            aIx, yAI, aIz
          );
        } else {
          positions.push(
            aIx, yAI, aIz,
            bIx, yBI, bIz,
            bOx, yBO, bOz,
            aIx, yAI, aIz,
            bOx, yBO, bOz,
            aOx, yAO, aOz
          );
        }

        uvs.push(
          0, v0,
          0, v1,
          1, v1,
          0, v0,
          1, v1,
          1, v0
        );
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function buildBridgeParapetsGeometry(
  points: Array<{ x: number; z: number }>,
  width: number,
  deckYOffset: number
): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const halfW = width * 0.5;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.4) continue;

    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const my = getTerrainHeight(mx, mz) + deckYOffset;
    const angle = Math.atan2(dx, dz);
    const nx = (-dz / segLen) * (halfW + 0.18);
    const nz = (dx / segLen) * (halfW + 0.18);

    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.32, 0.95, segLen);
      rail.rotateY(angle);
      rail.translate(mx + nx * side, my + 0.45, mz + nz * side);
      parts.push(rail.toNonIndexed());
    }
  }

  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildExtrudedBuildingGeometry(b: IndexedBuilding): THREE.BufferGeometry | null {
  if (b.polygon.length < 3) return null;

  // Compute lowest terrain corner across footprint so every building extrudes a grounded
  // foundation skirt down into hill slopes (ZERO floating buildings on Mussoorie or foothill terrain!)
  let minGroundY = b.baseY;
  for (let i = 0; i < b.polygon.length; i++) {
    const cy = getTerrainHeight(b.polygon[i].x, b.polygon[i].z);
    if (cy < minGroundY) minGroundY = cy;
  }
  const skirtBottomY = minGroundY - 3.2;
  const totalExtrudeH = b.baseY + b.height - skirtBottomY;

  // THREE.Shape lives in XY; we rotateX(-PI/2) so shape (x, y) -> world (x, -y) -> pass (x, -z)
  const shape = new THREE.Shape();
  shape.moveTo(b.polygon[0].x, -b.polygon[0].z);
  for (let i = 1; i < b.polygon.length; i++) {
    shape.lineTo(b.polygon[i].x, -b.polygon[i].z);
  }
  shape.closePath();

  try {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(2.5, totalExtrudeH),
      bevelEnabled: false,
      steps: 1,
      curveSegments: 1,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, skirtBottomY, 0);
    // Ensure consistent non-indexed attributes (position, normal, uv) for mergeGeometries
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    if (nonIdx !== geo) geo.dispose();
    return nonIdx;
  } catch {
    return null;
  }
}

export class OsmWorldIndex {
  public readonly chunks = new Map<string, ChunkBucket>();
  public readonly stats: OsmWorldStats;

  constructor(datasets: OsmRegionDataset[]) {
    const categoryBreakdown: Record<BuildingCategory, number> = {
      residential: 0,
      apartments: 0,
      commercial: 0,
      shop: 0,
      office: 0,
      hotel: 0,
      school: 0,
      hospital: 0,
      religious: 0,
      industrial: 0,
    };

    const allRoads: IndexedRoad[] = [];
    const seenRoadIds = new Set<string>();
    const seenBuildingIds = new Set<string>();
    const seenRiverIds = new Set<string>();
    const seenPoiIds = new Set<string>();

    let totalBridges = 0;
    let totalRivers = 0;
    let totalPois = 0;
    let verifiedNamedPois = 0;
    let totalBuildingsRaw = 0;
    let totalBuildingsRendered = 0;
    let overlapFilteredBuildings = 0;
    let osmVerifiedHeightCount = 0;
    let estimatedHeightCount = 0;
    let namedSignboardBuildings = 0;
    let corridorRoads = 0;

    const getOrCreateChunk = (cx: number, cz: number): ChunkBucket => {
      const k = chunkKey(cx, cz);
      let bucket = this.chunks.get(k);
      if (!bucket) {
        bucket = { key: k, cx, cz, roads: [], rivers: [], buildings: [], pois: [] };
        this.chunks.set(k, bucket);
      }
      return bucket;
    };

    const addRoadFeature = (
      feat: GeoJsonFeature,
      regionId: string,
      forceBridge = false,
      isCorridor = false
    ) => {
      if (feat.geometry.type !== 'LineString') return;
      const id = String(feat.properties.osmId || feat.id);
      if (seenRoadIds.has(id)) return;
      seenRoadIds.add(id);

      const coords = feat.geometry.coordinates as [number, number][];
      if (!coords || coords.length < 2) return;

      const pts: Array<{ x: number; z: number }> = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;

      for (const [lon, lat] of coords) {
        const w = latLonToWorld(lat, lon);
        pts.push(w);
        if (w.x < minX) minX = w.x;
        if (w.x > maxX) maxX = w.x;
        if (w.z < minZ) minZ = w.z;
        if (w.z > maxZ) maxZ = w.z;
      }

      const highway = String(feat.properties.highway || 'unclassified');
      const isBridge =
        forceBridge ||
        (Boolean(feat.properties.bridge) && feat.properties.bridge !== 'no');

      const road: IndexedRoad = {
        id,
        name: String(feat.properties.name || ''),
        highway,
        width: getRoadWidth(highway),
        isBridge,
        isCorridor,
        regionId,
        points: pts,
        minX,
        maxX,
        minZ,
        maxZ,
      };

      allRoads.push(road);
      if (isBridge) totalBridges++;
      if (isCorridor) corridorRoads++;

      // Register road in every chunk its bounding box intersects
      const cMinX = Math.floor(minX / CHUNK_SIZE);
      const cMaxX = Math.floor(maxX / CHUNK_SIZE);
      const cMinZ = Math.floor(minZ / CHUNK_SIZE);
      const cMaxZ = Math.floor(maxZ / CHUNK_SIZE);

      // Avoid huge long corridors adding duplicate geometry across dozens of chunks by slicing segments per chunk
      if (cMaxX - cMinX > 2 || cMaxZ - cMinZ > 2) {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const segLen = Math.hypot(b.x - a.x, b.z - a.z);
          const steps = Math.max(1, Math.ceil(segLen / 180));
          for (let s = 0; s < steps; s++) {
            const t0 = s / steps;
            const t1 = (s + 1) / steps;
            const p0 = { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 };
            const p1 = { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 };
            const mx = (p0.x + p1.x) * 0.5;
            const mz = (p0.z + p1.z) * 0.5;
            const bucket = getOrCreateChunk(Math.floor(mx / CHUNK_SIZE), Math.floor(mz / CHUNK_SIZE));
            bucket.roads.push({
              ...road,
              id: `${road.id}_s${i}_${s}`,
              points: [p0, p1],
              minX: Math.min(p0.x, p1.x),
              maxX: Math.max(p0.x, p1.x),
              minZ: Math.min(p0.z, p1.z),
              maxZ: Math.max(p0.z, p1.z),
            });
          }
        }
      } else {
        const cx = Math.floor(((minX + maxX) * 0.5) / CHUNK_SIZE);
        const cz = Math.floor(((minZ + maxZ) * 0.5) / CHUNK_SIZE);
        getOrCreateChunk(cx, cz).roads.push(road);
      }
    };

    const addRiverFeature = (feat: GeoJsonFeature, isCorridor = false) => {
      const id = String(feat.properties.osmId || feat.id);
      if (seenRiverIds.has(id)) return;
      seenRiverIds.add(id);

      let coords: [number, number][] = [];
      let isPolygon = false;
      if (feat.geometry.type === 'LineString') {
        coords = feat.geometry.coordinates as [number, number][];
      } else if (feat.geometry.type === 'Polygon') {
        coords = (feat.geometry.coordinates as [number, number][][])[0] || [];
        isPolygon = true;
      }
      if (coords.length < 2) return;

      const pts = coords.map(([lon, lat]) => latLonToWorld(lat, lon));
      const ww = String(feat.properties.waterway || '');
      const width = isCorridor
        ? id.includes('ganga')
          ? 64
          : 26
        : ww === 'river'
          ? 28
          : ww === 'canal'
            ? 12
            : 8;

      totalRivers++;

      // Slice long rivers per chunk cleanly
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        const steps = Math.max(1, Math.ceil(segLen / 180));
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;
          const p0 = { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 };
          const p1 = { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 };
          const mx = (p0.x + p1.x) * 0.5;
          const mz = (p0.z + p1.z) * 0.5;
          getOrCreateChunk(Math.floor(mx / CHUNK_SIZE), Math.floor(mz / CHUNK_SIZE)).rivers.push({
            id: `${id}_${i}_${s}`,
            name: String(feat.properties.name || 'River'),
            width,
            isPolygon,
            isCorridor,
            points: [p0, p1],
          });
        }
      }
    };

    // 1. Ingest Bridges & Roads first (so building overlap prevention can test against roads!)
    for (const ds of datasets) {
      for (const b of ds.layers.bridges.features) {
        addRoadFeature(b, ds.regionId, true, false);
      }
      for (const r of ds.layers.roads.features) {
        addRoadFeature(r, ds.regionId, false, false);
      }
      for (const riv of ds.layers.rivers.features) {
        addRiverFeature(riv, false);
      }
    }

    // 2. Ingest clearly labeled approximate inter-regional highway corridors & river spines
    const corridors = getRegionalCorridors();
    for (const r of corridors.roads) {
      addRoadFeature(r, 'corridor', false, true);
    }
    for (const riv of corridors.rivers) {
      addRiverFeature(riv, true);
    }

    // 3. Ingest Shops & POIs
    for (const ds of datasets) {
      const poiList = [...ds.layers.shops.features, ...ds.layers.pois.features];
      for (const f of poiList) {
        const id = String(f.properties.osmId || f.id);
        if (seenPoiIds.has(id)) continue;
        seenPoiIds.add(id);
        let lon = 0;
        let lat = 0;
        if (f.geometry.type === 'Point') {
          [lon, lat] = f.geometry.coordinates as [number, number];
        } else if (f.geometry.type === 'Polygon') {
          const ring = (f.geometry.coordinates as [number, number][][])[0];
          if (!ring || ring.length === 0) continue;
          [lon, lat] = ring[0];
        } else {
          continue;
        }
        const pt = latLonToWorld(lat, lon);
        const cx = Math.floor(pt.x / CHUNK_SIZE);
        const cz = Math.floor(pt.z / CHUNK_SIZE);
        const kind = String(
          f.properties.shop ||
            f.properties.amenity ||
            f.properties.tourism ||
            f.properties.historic ||
            f.properties.leisure ||
            'poi'
        );
        const rawName = typeof f.properties.name === 'string' ? f.properties.name.trim() : '';
        const hasVerifiedName = rawName.length >= 2;
        if (hasVerifiedName) verifiedNamedPois++;
        const mapCategory = classifyPoiCategory(f.properties);
        getOrCreateChunk(cx, cz).pois.push({
          id,
          name: hasVerifiedName ? rawName : kind,
          hasVerifiedName,
          kind,
          mapCategory,
          x: pt.x,
          z: pt.z,
          regionId: ds.regionId,
        });
        totalPois++;
      }
    }

    // 4. Ingest Real OSM Buildings with classification, height estimation, and overlap prevention
    for (const ds of datasets) {
      for (const feat of ds.layers.buildings.features) {
        const id = String(feat.properties.osmId || feat.id);
        if (seenBuildingIds.has(id)) continue;
        seenBuildingIds.add(id);
        totalBuildingsRaw++;

        // Skip Ghanta Ghar OSM polygon (already rendered with bespoke multi-part 3D model at (0,0))
        if (id === 'way/1556686564') {
          overlapFilteredBuildings++;
          continue;
        }

        let ring: [number, number][] | null = null;
        if (feat.geometry.type === 'Polygon') {
          ring = (feat.geometry.coordinates as [number, number][][])[0] || null;
        }
        if (!ring || ring.length < 3) {
          overlapFilteredBuildings++;
          continue;
        }

        // Convert to local world coords and strip closing duplicate vertex
        const poly: Array<{ x: number; z: number }> = [];
        for (let i = 0; i < ring.length; i++) {
          const [lon, lat] = ring[i];
          const w = latLonToWorld(lat, lon);
          if (i === ring.length - 1 && poly.length > 0) {
            if (Math.hypot(w.x - poly[0].x, w.z - poly[0].z) < 0.05) continue;
          }
          poly.push(w);
        }
        if (poly.length < 3) {
          overlapFilteredBuildings++;
          continue;
        }

        const geomStats = polygonAreaAndCentroid(poly);
        // Filter degenerate slivers or giant malformed outlines
        if (geomStats.area < 8 || geomStats.area > 45000) {
          overlapFilteredBuildings++;
          continue;
        }

        // Check overlap with bespoke landmark footprints (including Ghanta Ghar)
        let overlapsLandmark = false;
        for (const lm of UTTARAKHAND_LANDMARKS) {
          const dist = Math.hypot(geomStats.cx - lm.worldX, geomStats.cz - lm.worldZ);
          if (dist < lm.footprintRadius * 0.82) {
            overlapsLandmark = true;
            break;
          }
        }
        if (overlapsLandmark) {
          overlapFilteredBuildings++;
          continue;
        }

        const cx = Math.floor(geomStats.cx / CHUNK_SIZE);
        const cz = Math.floor(geomStats.cz / CHUNK_SIZE);
        const bucket = getOrCreateChunk(cx, cz);

        // Check centroid overlap with road centerlines in the same chunk (prevent building sitting directly on a road)
        let overlapsRoad = false;
        for (const r of bucket.roads) {
          if (
            geomStats.cx < r.minX - r.width ||
            geomStats.cx > r.maxX + r.width ||
            geomStats.cz < r.minZ - r.width ||
            geomStats.cz > r.maxZ + r.width
          ) {
            continue;
          }
          const clearanceSq = (r.width * 0.42) ** 2;
          for (let i = 0; i < r.points.length - 1; i++) {
            const a = r.points[i];
            const b = r.points[i + 1];
            if (pointToSegmentDistSq(geomStats.cx, geomStats.cz, a.x, a.z, b.x, b.z) < clearanceSq) {
              overlapsRoad = true;
              break;
            }
          }
          if (overlapsRoad) break;
        }
        if (overlapsRoad) {
          overlapFilteredBuildings++;
          continue;
        }

        const seed = hashString(id);
        const category = classifyBuilding(feat.properties, geomStats.area, ds.regionId, seed);
        const roofShape = classifyRoofShape(feat.properties, category, geomStats.cz);
        const { height, source } = estimateBuildingHeight(
          feat.properties,
          category,
          geomStats.area,
          seed
        );

        if (source === 'estimated') estimatedHeightCount++;
        else osmVerifiedHeightCount++;

        categoryBreakdown[category]++;
        totalBuildingsRendered++;

        const baseY = getTerrainHeight(geomStats.cx, geomStats.cz);
        const rawName = typeof feat.properties.name === 'string' ? feat.properties.name.trim() : '';
        const isExplicitShop = Boolean(
          feat.properties.shop ||
            String(feat.properties.building || '').toLowerCase() === 'retail' ||
            String(feat.properties.building || '').toLowerCase() === 'shop'
        );
        const rawKind = String(
          feat.properties.shop ||
            feat.properties.amenity ||
            feat.properties.tourism ||
            feat.properties.building ||
            ''
        );
        const entrance = computeBuildingEntrance(poly, geomStats.cx, geomStats.cz, bucket.roads);
        const labelText = rawName || `OSM ${category}`;

        if (rawName) namedSignboardBuildings++;

        bucket.buildings.push({
          id,
          name: rawName,
          signSubtitle: formatOsmSubtitle(rawKind, category),
          isExplicitShop,
          category,
          roofShape,
          regionId: ds.regionId,
          polygon: poly,
          centroidX: geomStats.cx,
          centroidZ: geomStats.cz,
          entranceX: entrance.x,
          entranceZ: entrance.z,
          entranceAngle: entrance.angle,
          entranceWidth: entrance.edgeWidth,
          baseY,
          height,
          heightSource: source,
          areaSqM: Math.round(geomStats.area),
          collider: {
            minX: geomStats.minX,
            maxX: geomStats.maxX,
            minZ: geomStats.minZ,
            maxZ: geomStats.maxZ,
            label: labelText,
          },
          polygonCollider: {
            polygon: poly,
            minX: geomStats.minX,
            maxX: geomStats.maxX,
            minZ: geomStats.minZ,
            maxZ: geomStats.maxZ,
            label: labelText,
          },
        });
      }
    }

    // 5. Associate verified named OSM POIs (shops, clinics, cafes, banks) to their closest unnamed building footprint
    //    within 14m so real verified business names appear on the matching building's 3D entrance signboard!
    for (const bucket of this.chunks.values()) {
      for (const poi of bucket.pois) {
        if (!poi.hasVerifiedName) continue;
        let bestB: IndexedBuilding | null = null;
        let bestDistSq = 14 * 14;

        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            const nb = this.chunks.get(chunkKey(bucket.cx + dx, bucket.cz + dz));
            if (!nb) continue;
            for (const b of nb.buildings) {
              if (b.name) continue;
              const cx = THREE.MathUtils.clamp(poi.x, b.collider.minX, b.collider.maxX);
              const cz = THREE.MathUtils.clamp(poi.z, b.collider.minZ, b.collider.maxZ);
              const dSq = (poi.x - cx) ** 2 + (poi.z - cz) ** 2;
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestB = b;
              }
            }
          }
        }

        if (bestB) {
          bestB.name = poi.name;
          bestB.signSubtitle = formatOsmSubtitle(poi.kind, bestB.category);
          bestB.collider.label = poi.name;
          bestB.polygonCollider.label = poi.name;
          if (poi.mapCategory === 'hospital') bestB.category = 'hospital';
          else if (poi.mapCategory === 'hotel') bestB.category = 'hotel';
          else if (poi.mapCategory === 'temple') bestB.category = 'religious';
          else if (poi.mapCategory === 'school') bestB.category = 'school';
          else if (poi.mapCategory === 'shop' || poi.mapCategory === 'restaurant') {
            bestB.category = 'shop';
            bestB.isExplicitShop = true;
          }
          namedSignboardBuildings++;
        }
      }
    }

    this.stats = {
      loadedRegions: datasets.length,
      totalRoads: allRoads.length - corridorRoads,
      corridorRoads,
      totalBuildingsRaw,
      totalBuildingsRendered,
      overlapFilteredBuildings,
      osmVerifiedHeightCount,
      estimatedHeightCount,
      namedSignboardBuildings,
      totalBridges,
      totalRivers,
      totalPois,
      verifiedNamedPois,
      totalChunksIndexed: this.chunks.size,
      activeHighDetailChunks: 0,
      activeLowLodChunks: 0,
      categoryBreakdown,
    };
  }
}

export class OsmWorldManager {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly categoryMaterials: Record<BuildingCategory, THREE.MeshStandardMaterial>;
  private readonly lowLodMat: THREE.MeshStandardMaterial;
  private readonly roadAsphaltMat: THREE.MeshStandardMaterial;
  private readonly roadLocalAsphaltMat: THREE.MeshStandardMaterial;
  private readonly sidewalkMat: THREE.MeshStandardMaterial;
  private readonly roadPathMat: THREE.MeshStandardMaterial;
  private readonly corridorMat: THREE.MeshStandardMaterial;
  private readonly bridgeParapetMat: THREE.MeshStandardMaterial;
  private readonly riverMat: THREE.MeshPhysicalMaterial;
  private readonly waterNormalMap: THREE.Texture;
  private readonly tankMat: THREE.MeshStandardMaterial;
  private readonly acUnitMat: THREE.MeshStandardMaterial;
  private readonly parapetMat: THREE.MeshStandardMaterial;
  private readonly hillRoofMat: THREE.MeshStandardMaterial;
  private readonly spireMat: THREE.MeshStandardMaterial;
  private readonly doorMat: THREE.MeshStandardMaterial;
  private readonly awningMat: THREE.MeshStandardMaterial;
  private readonly waterTowerMat: THREE.MeshStandardMaterial;
  private readonly allMaterials: THREE.Material[];

  private index: OsmWorldIndex | null = null;
  private readonly activeChunks = new Map<string, BuiltChunkMesh>();
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;
  private graphicsPreset: GraphicsQualityPreset = 'medium';
  private maxChunkRadius = 2;

  constructor(scene: THREE.Scene, textures: ProceduralTextures) {
    this.scene = scene;
    this.scene.add(this.root);
    this.waterNormalMap = textures.waterNormal;

    // 10 Distinct PBR architectural category materials (albedo + tangent-space normal + roughness + night window emissive)
    const residential = new THREE.MeshStandardMaterial({
      map: textures.buildingFacadeA,
      normalMap: textures.buildingNormalA,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.buildingRoughnessA,
      emissiveMap: textures.buildingEmissiveA,
      emissive: new THREE.Color(0xffcc7a),
      emissiveIntensity: 0,
      roughness: 0.92,
      metalness: 0.04,
    });
    const apartments = new THREE.MeshStandardMaterial({
      map: textures.buildingFacadeB,
      normalMap: textures.buildingNormalB,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: textures.buildingRoughnessB,
      emissiveMap: textures.buildingEmissiveB,
      emissive: new THREE.Color(0xffc970),
      emissiveIntensity: 0,
      roughness: 0.9,
      metalness: 0.05,
    });
    const commercial = new THREE.MeshStandardMaterial({
      map: textures.facadeGlass,
      normalMap: textures.normalGlass,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: textures.roughnessGlass,
      emissiveMap: textures.emissiveGlass,
      emissive: new THREE.Color(0xdbeeff),
      emissiveIntensity: 0,
      roughness: 0.62,
      metalness: 0.34,
    });
    const shop = new THREE.MeshStandardMaterial({
      map: textures.facadeShop,
      normalMap: textures.normalShop,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.roughnessShop,
      emissiveMap: textures.emissiveShop,
      emissive: new THREE.Color(0xffcf75),
      emissiveIntensity: 0,
      roughness: 0.88,
      metalness: 0.08,
    });
    const office = new THREE.MeshStandardMaterial({
      map: textures.facadeGlass,
      normalMap: textures.normalGlass,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: textures.roughnessGlass,
      emissiveMap: textures.emissiveGlass,
      color: new THREE.Color(0xc8d8e6),
      emissive: new THREE.Color(0xd9ecff),
      emissiveIntensity: 0,
      roughness: 0.56,
      metalness: 0.38,
    });
    const hotel = new THREE.MeshStandardMaterial({
      map: textures.buildingFacadeA,
      normalMap: textures.buildingNormalA,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: textures.buildingRoughnessA,
      emissiveMap: textures.buildingEmissiveA,
      color: new THREE.Color(0xf6e6cd),
      emissive: new THREE.Color(0xffd78c),
      emissiveIntensity: 0,
      roughness: 0.82,
      metalness: 0.06,
    });
    const school = new THREE.MeshStandardMaterial({
      map: textures.facadeInstitutional,
      normalMap: textures.brickNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      emissiveMap: textures.buildingEmissiveA,
      emissive: new THREE.Color(0xffcf82),
      emissiveIntensity: 0,
      roughness: 0.86,
      metalness: 0.03,
    });
    const hospital = new THREE.MeshStandardMaterial({
      map: textures.facadeHospital,
      normalMap: textures.normalGlass,
      normalScale: new THREE.Vector2(0.55, 0.55),
      emissiveMap: textures.emissiveGlass,
      emissive: new THREE.Color(0xd9f7f7),
      emissiveIntensity: 0,
      roughness: 0.62,
      metalness: 0.14,
    });
    const religious = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.plasterRoughness,
      color: new THREE.Color(0xf2c288),
      emissive: new THREE.Color(0xffb55c),
      emissiveIntensity: 0,
      roughness: 0.84,
    });
    const industrial = new THREE.MeshStandardMaterial({
      map: textures.facadeIndustrial,
      normalMap: textures.normalIndustrial,
      normalScale: new THREE.Vector2(0.95, 0.95),
      emissive: new THREE.Color(0x8899aa),
      emissiveIntensity: 0,
      roughness: 0.7,
      metalness: 0.34,
    });

    this.categoryMaterials = {
      residential,
      apartments,
      commercial,
      shop,
      office,
      hotel,
      school,
      hospital,
      religious,
      industrial,
    };

    this.lowLodMat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      color: 0xc2b6a3,
      roughness: 0.9,
    });

    this.roadAsphaltMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltMarked,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.asphaltRoughness,
      roughness: 0.94,
      metalness: 0.03,
    });

    this.roadLocalAsphaltMat = new THREE.MeshStandardMaterial({
      map: textures.asphalt,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.asphaltRoughness,
      roughness: 0.95,
      metalness: 0.02,
    });

    this.sidewalkMat = new THREE.MeshStandardMaterial({
      map: textures.sidewalk,
      normalMap: textures.sidewalkNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.88,
      metalness: 0.02,
    });

    this.roadPathMat = new THREE.MeshStandardMaterial({
      map: textures.cobble,
      normalMap: textures.cobbleNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0xbcb2a6,
      roughness: 0.92,
    });

    this.corridorMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltMarked,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: textures.asphaltRoughness,
      color: 0xc8cfd6,
      roughness: 0.92,
      metalness: 0.03,
    });

    this.bridgeParapetMat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0xdad3c6,
      roughness: 0.86,
    });

    this.riverMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d778c,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.14,
      metalness: 0.16,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      reflectivity: 0.92,
      transparent: true,
      opacity: 0.9,
    });

    this.tankMat = new THREE.MeshStandardMaterial({
      color: 0x1f242b,
      roughness: 0.58,
      metalness: 0.08,
    });

    this.acUnitMat = new THREE.MeshStandardMaterial({
      color: 0xd9dee3,
      roughness: 0.52,
      metalness: 0.25,
    });

    this.parapetMat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0xd8ccb8,
      roughness: 0.86,
    });

    this.hillRoofMat = new THREE.MeshStandardMaterial({
      map: textures.roofTile,
      normalMap: textures.roofTileNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: 0xb64a3a,
      roughness: 0.72,
      metalness: 0.1,
    });

    this.spireMat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0xe0742c,
      roughness: 0.64,
      metalness: 0.08,
    });

    this.doorMat = new THREE.MeshStandardMaterial({
      map: textures.bark,
      normalMap: textures.barkNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0x4b3424,
      roughness: 0.6,
      metalness: 0.08,
    });

    this.awningMat = new THREE.MeshStandardMaterial({
      normalMap: textures.fabricNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0xa43d2d,
      roughness: 0.78,
    });

    this.waterTowerMat = new THREE.MeshStandardMaterial({
      map: textures.plaster,
      normalMap: textures.plasterNormal,
      color: 0xb8c4cf,
      roughness: 0.72,
      metalness: 0.14,
    });

    this.allMaterials = [
      ...Object.values(this.categoryMaterials),
      this.lowLodMat,
      this.roadAsphaltMat,
      this.roadLocalAsphaltMat,
      this.sidewalkMat,
      this.roadPathMat,
      this.corridorMat,
      this.bridgeParapetMat,
      this.riverMat,
      this.tankMat,
      this.acUnitMat,
      this.parapetMat,
      this.hillRoofMat,
      this.spireMat,
      this.doorMat,
      this.awningMat,
      this.waterTowerMat,
    ];
  }

  public setGraphicsPreset(preset: GraphicsQualityPreset, playerX?: number, playerZ?: number) {
    if (this.graphicsPreset === preset) return;
    this.graphicsPreset = preset;
    this.maxChunkRadius = preset === 'high' ? 3 : 2;
    this.clearActiveChunks();
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
    if (playerX !== undefined && playerZ !== undefined) {
      this.update(playerX, playerZ);
    }
  }

  public updateWater(dt: number) {
    this.waterNormalMap.offset.x = (this.waterNormalMap.offset.x + dt * 0.055) % 1;
    this.waterNormalMap.offset.y = (this.waterNormalMap.offset.y + dt * 0.14) % 1;
  }

  public setWetRoads(wet: boolean) {
    this.roadAsphaltMat.roughness = wet ? 0.24 : 0.94;
    this.roadAsphaltMat.metalness = wet ? 0.26 : 0.03;
    this.roadLocalAsphaltMat.roughness = wet ? 0.26 : 0.95;
    this.roadLocalAsphaltMat.metalness = wet ? 0.24 : 0.02;
    this.corridorMat.roughness = wet ? 0.24 : 0.92;
    this.corridorMat.metalness = wet ? 0.25 : 0.03;
    this.roadPathMat.roughness = wet ? 0.34 : 0.92;
    this.sidewalkMat.roughness = wet ? 0.3 : 0.88;
    this.sidewalkMat.metalness = wet ? 0.18 : 0.02;
  }

  public getBuildingEmissiveMaterials(): THREE.MeshStandardMaterial[] {
    return Object.values(this.categoryMaterials);
  }

  public loadDatasets(datasets: OsmRegionDataset[]) {
    this.clearActiveChunks();
    this.index = new OsmWorldIndex(datasets);
    this.lastCenterCx = Number.NaN;
    this.lastCenterCz = Number.NaN;
  }

  public getStats(): OsmWorldStats | null {
    if (!this.index) return null;
    let high = 0;
    let low = 0;
    for (const c of this.activeChunks.values()) {
      if (c.detail === 'high') high++;
      else low++;
    }
    this.index.stats.activeHighDetailChunks = high;
    this.index.stats.activeLowLodChunks = low;
    return this.index.stats;
  }

  public update(playerX: number, playerZ: number) {
    if (!this.index) return;
    const centerCx = Math.floor(playerX / CHUNK_SIZE);
    const centerCz = Math.floor(playerZ / CHUNK_SIZE);

    if (centerCx === this.lastCenterCx && centerCz === this.lastCenterCz) {
      return;
    }
    this.lastCenterCx = centerCx;
    this.lastCenterCz = centerCz;

    const desired = new Map<string, 'high' | 'low'>();
    const maxRadius = this.maxChunkRadius;

    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      for (let dz = -maxRadius; dz <= maxRadius; dz++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const k = chunkKey(cx, cz);
        if (!this.index.chunks.has(k)) continue;
        const cheb = Math.max(Math.abs(dx), Math.abs(dz));
        desired.set(k, cheb <= 1 ? 'high' : 'low');
      }
    }

    // Unload distant or detail-mismatched chunks
    for (const [k, built] of this.activeChunks.entries()) {
      const targetDetail = desired.get(k);
      if (!targetDetail || targetDetail !== built.detail) {
        this.disposeChunk(built);
        this.activeChunks.delete(k);
      }
    }

    // Build newly visible chunks
    for (const [k, detail] of desired.entries()) {
      if (this.activeChunks.has(k)) continue;
      const bucket = this.index.chunks.get(k);
      if (!bucket) continue;
      const built = this.buildChunk(bucket, detail);
      this.root.add(built.group);
      this.activeChunks.set(k, built);
    }
  }

  private buildChunk(bucket: ChunkBucket, detail: 'high' | 'low'): BuiltChunkMesh {
    const group = new THREE.Group();
    const colliders: ColliderBox[] = [];
    const polygonColliders: ColliderPolygon[] = [];

    // 1. Navigable 3D Roads (marked arterial asphalt, local paved lanes, stone sidewalks/curbs, paths, corridors, bridges)
    const markedPavedGeos: THREE.BufferGeometry[] = [];
    const localPavedGeos: THREE.BufferGeometry[] = [];
    const sidewalkGeos: THREE.BufferGeometry[] = [];
    const pathGeos: THREE.BufferGeometry[] = [];
    const corridorGeos: THREE.BufferGeometry[] = [];
    const parapetGeos: THREE.BufferGeometry[] = [];

    for (const r of bucket.roads) {
      if (detail === 'low' && r.width < 5.2 && !r.isCorridor) continue;

      const isPath = r.width <= 3.0;
      const yOff = r.isBridge
        ? 0.45
        : r.isCorridor
          ? 0.08
          : r.width >= 9
            ? 0.115
            : r.width >= 6
              ? 0.098
              : isPath
                ? 0.07
                : 0.086;

      const ribbon = buildRibbonGeometry(r.points, r.width, yOff);
      if (!ribbon) continue;

      if (r.isCorridor) corridorGeos.push(ribbon);
      else if (isPath) pathGeos.push(ribbon);
      else if (r.width >= 6.8) markedPavedGeos.push(ribbon);
      else localPavedGeos.push(ribbon);

      if (
        detail === 'high' &&
        this.graphicsPreset !== 'low' &&
        r.width >= 7.0 &&
        !r.isBridge &&
        !r.isCorridor
      ) {
        const sw = buildSidewalkRibbonsGeometry(r.points, r.width, yOff, 1.3);
        if (sw) sidewalkGeos.push(sw);
      }

      if (r.isBridge && detail === 'high') {
        const parapet = buildBridgeParapetsGeometry(r.points, r.width, yOff);
        if (parapet) parapetGeos.push(parapet);
      }
    }

    const addMerged = (
      geos: THREE.BufferGeometry[],
      mat: THREE.Material,
      castShadow: boolean,
      receiveShadow: boolean
    ) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    };

    addMerged(markedPavedGeos, this.roadAsphaltMat, false, true);
    addMerged(localPavedGeos, this.roadLocalAsphaltMat, false, true);
    addMerged(sidewalkGeos, this.sidewalkMat, false, true);
    addMerged(pathGeos, this.roadPathMat, false, true);
    addMerged(corridorGeos, this.corridorMat, false, true);
    addMerged(parapetGeos, this.bridgeParapetMat, true, true);

    // 2. OSM Rivers & Regional River Spines + Pebbled Riverbanks (sits cleanly BELOW roads so water never floods roads)
    const riverGeos: THREE.BufferGeometry[] = [];
    const bankGeos: THREE.BufferGeometry[] = [];
    for (const riv of bucket.rivers) {
      const bankRibbon = buildRibbonGeometry(riv.points, riv.width + 6.5, 0.012, 24);
      if (bankRibbon) bankGeos.push(bankRibbon);
      const ribbon = buildRibbonGeometry(riv.points, riv.width, 0.025, 24);
      if (ribbon) riverGeos.push(ribbon);
    }
    addMerged(bankGeos, this.roadPathMat, false, true);
    addMerged(riverGeos, this.riverMat, false, true);

    // 3. Real OSM Buildings
    if (detail === 'high') {
      const byCategory: Partial<Record<BuildingCategory, THREE.BufferGeometry[]>> = {};
      const tankPositions: Array<{ x: number; y: number; z: number }> = [];
      const acUnitSpecs: Array<{ x: number; y: number; z: number; rotY: number }> = [];
      const balconySpecs: Array<{ x: number; y: number; z: number; w: number; d: number }> = [];
      const roofParapetSpecs: Array<{ x: number; y: number; z: number; w: number; d: number }> = [];
      const doorSpecs: Array<{ x: number; y: number; z: number; rotY: number }> = [];
      const awningSpecs: Array<{ x: number; y: number; z: number; rotY: number; w: number }> = [];
      const hillRoofSpecs: Array<{ x: number; y: number; z: number; r: number; h: number }> = [];
      const spireSpecs: Array<{ x: number; y: number; z: number; r: number }> = [];
      const waterTowerSpecs: Array<{ x: number; y: number; z: number; r: number }> = [];

      let signboardsMounted = 0;
      const MAX_SIGNBOARDS_PER_CHUNK = 18;
      const allowRichProps = this.graphicsPreset !== 'low';

      for (const b of bucket.buildings) {
        const geo = buildExtrudedBuildingGeometry(b);
        if (!geo) continue;
        if (!byCategory[b.category]) byCategory[b.category] = [];
        byCategory[b.category]!.push(geo);
        colliders.push(b.collider);
        polygonColliders.push(b.polygonCollider);

        const bw = Math.max(3, b.collider.maxX - b.collider.minX);
        const bd = Math.max(3, b.collider.maxZ - b.collider.minZ);
        const roofY = b.baseY + b.height;

        // Ground-floor architectural doorway placed flush on the real street-facing polygon edge
        if (b.areaSqM >= 32) {
          doorSpecs.push({
            x: b.entranceX,
            y: b.baseY + 1.28,
            z: b.entranceZ,
            rotY: b.entranceAngle,
          });
        }

        // Shopfront awnings on shops & commercial storefronts
        if ((b.category === 'shop' || b.category === 'commercial') && b.entranceWidth >= 3.2) {
          const aw = Math.min(b.entranceWidth * 0.72, 6.2);
          const nx = Math.sin(b.entranceAngle);
          const nz = Math.cos(b.entranceAngle);
          awningSpecs.push({
            x: b.entranceX + nx * 0.48,
            y: b.baseY + 2.98,
            z: b.entranceZ + nz * 0.48,
            rotY: b.entranceAngle,
            w: aw,
          });
        }

        // 3D Wall-Mounted Building Signboard near entrance — VERIFIED OSM NAMES ONLY!
        if (signboardsMounted < MAX_SIGNBOARDS_PER_CHUNK && b.name && b.entranceWidth >= 2.6) {
          const signW = THREE.MathUtils.clamp(b.entranceWidth * 0.65, 2.6, 5.2);
          const signH = 0.92;
          const sign = buildSignboardMesh({
            title: b.name,
            subtitle: b.signSubtitle,
            style: categoryToSignStyle(b.category),
            width: signW,
            height: signH,
            withPosts: false,
          });
          const nx = Math.sin(b.entranceAngle);
          const nz = Math.cos(b.entranceAngle);
          const signY = b.baseY + Math.min(b.height - 0.7, 3.65);
          sign.position.set(b.entranceX + nx * 0.16, signY, b.entranceZ + nz * 0.16);
          sign.rotation.y = b.entranceAngle;
          group.add(sign);
          signboardsMounted++;
        } else if (
          signboardsMounted < 6 &&
          b.isExplicitShop &&
          !b.name &&
          b.entranceWidth >= 3.5 &&
          b.areaSqM >= 55
        ) {
          // Generic placeholder fascia ONLY for OSM-tagged shops without a verified name (never invented!)
          const signW = THREE.MathUtils.clamp(b.entranceWidth * 0.55, 2.4, 3.8);
          const sign = buildSignboardMesh({
            title: b.signSubtitle.toUpperCase(),
            subtitle: 'LOCAL MARKET',
            style: 'generic',
            width: signW,
            height: 0.78,
            withPosts: false,
          });
          const nx = Math.sin(b.entranceAngle);
          const nz = Math.cos(b.entranceAngle);
          const signY = b.baseY + Math.min(b.height - 0.7, 3.55);
          sign.position.set(b.entranceX + nx * 0.16, signY, b.entranceZ + nz * 0.16);
          sign.rotation.y = b.entranceAngle;
          group.add(sign);
          signboardsMounted++;
        }

        // Balconies / floor cornice ledges on multi-storey apartments, hotels, shops & commercial blocks
        if (
          b.height >= 7.2 &&
          (b.category === 'apartments' ||
            b.category === 'hotel' ||
            b.category === 'shop' ||
            b.category === 'commercial' ||
            b.category === 'residential')
        ) {
          balconySpecs.push({
            x: b.centroidX,
            y: b.baseY + 3.65,
            z: b.centroidZ,
            w: Math.min(bw + 0.56, 22),
            d: Math.min(bd + 0.56, 22),
          });
          if (b.height >= 11.5) {
            balconySpecs.push({
              x: b.centroidX,
              y: b.baseY + 7.25,
              z: b.centroidZ,
              w: Math.min(bw + 0.5, 22),
              d: Math.min(bd + 0.5, 22),
            });
          }
        }

        // Flat-roof parapet cornice & HVAC/AC condensers for crisp Indian architectural rooflines
        if (b.roofShape === 'flat' && b.areaSqM >= 45 && bw <= 24 && bd <= 24) {
          roofParapetSpecs.push({
            x: b.centroidX,
            y: roofY + 0.34,
            z: b.centroidZ,
            w: bw * 0.94,
            d: bd * 0.94,
          });
          if (allowRichProps && (b.category === 'commercial' || b.category === 'apartments' || b.category === 'office' || b.category === 'hotel')) {
            acUnitSpecs.push({
              x: b.centroidX + Math.min(bw * 0.22, 2.4),
              y: roofY + 0.42,
              z: b.centroidZ - Math.min(bd * 0.18, 2.0),
              rotY: b.entranceAngle,
            });
          }
        }

        // Regional & OSM-tag-driven rooflines
        if (b.roofShape === 'water_tower') {
          waterTowerSpecs.push({
            x: b.centroidX,
            y: roofY,
            z: b.centroidZ,
            r: THREE.MathUtils.clamp(Math.min(bw, bd) * 0.42, 2.2, 5.5),
          });
        } else if (b.roofShape === 'dome') {
          spireSpecs.push({
            x: b.centroidX,
            y: roofY,
            z: b.centroidZ,
            r: THREE.MathUtils.clamp(Math.min(bw, bd) * 0.28, 1.4, 4.2),
          });
        } else if (b.roofShape === 'gabled' || b.roofShape === 'hipped') {
          hillRoofSpecs.push({
            x: b.centroidX,
            y: roofY,
            z: b.centroidZ,
            r: THREE.MathUtils.clamp(Math.max(bw, bd) * 0.62, 2.8, 14.0),
            h: THREE.MathUtils.clamp(Math.min(bw, bd) * 0.25, 1.8, 4.4),
          });
        } else if (
          b.areaSqM >= 55 &&
          (b.category === 'residential' ||
            b.category === 'apartments' ||
            b.category === 'shop' ||
            b.category === 'commercial')
        ) {
          tankPositions.push({ x: b.centroidX - 0.8, y: roofY + 0.7, z: b.centroidZ + 0.5 });
        }
      }

      for (const [cat, geos] of Object.entries(byCategory) as Array<
        [BuildingCategory, THREE.BufferGeometry[]]
      >) {
        addMerged(geos, this.categoryMaterials[cat], true, true);
      }

      const dummy = new THREE.Object3D();

      // Instanced balconies & chajja overhangs
      if (balconySpecs.length > 0) {
        const slab = new THREE.BoxGeometry(1, 0.24, 1).toNonIndexed();
        const lip = new THREE.BoxGeometry(1.03, 0.14, 1.03).toNonIndexed();
        lip.translate(0, 0.24, 0);
        const balGeo = mergeGeometries([slab, lip], false) || slab;
        slab.dispose();
        lip.dispose();
        const balInst = new THREE.InstancedMesh(balGeo, this.parapetMat, balconySpecs.length);
        balInst.castShadow = allowRichProps;
        balInst.receiveShadow = true;
        for (let i = 0; i < balconySpecs.length; i++) {
          const s = balconySpecs[i];
          dummy.position.set(s.x, s.y, s.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(s.w, 1, s.d);
          dummy.updateMatrix();
          balInst.setMatrixAt(i, dummy.matrix);
        }
        balInst.instanceMatrix.needsUpdate = true;
        balInst.computeBoundingSphere();
        group.add(balInst);
      }

      // Instanced rooftop parapet crowns (hollow rim around flat roofs)
      if (roofParapetSpecs.length > 0) {
        const wallF = new THREE.BoxGeometry(1, 0.68, 0.06).toNonIndexed();
        wallF.translate(0, 0, 0.47);
        const wallB = new THREE.BoxGeometry(1, 0.68, 0.06).toNonIndexed();
        wallB.translate(0, 0, -0.47);
        const wallL = new THREE.BoxGeometry(0.06, 0.68, 0.92).toNonIndexed();
        wallL.translate(-0.47, 0, 0);
        const wallR = new THREE.BoxGeometry(0.06, 0.68, 0.92).toNonIndexed();
        wallR.translate(0.47, 0, 0);
        const paraGeo = mergeGeometries([wallF, wallB, wallL, wallR], false) || wallF;
        wallF.dispose();
        wallB.dispose();
        wallL.dispose();
        wallR.dispose();
        const paraInst = new THREE.InstancedMesh(paraGeo, this.parapetMat, roofParapetSpecs.length);
        paraInst.receiveShadow = true;
        for (let i = 0; i < roofParapetSpecs.length; i++) {
          const p = roofParapetSpecs[i];
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(p.w, 1, p.d);
          dummy.updateMatrix();
          paraInst.setMatrixAt(i, dummy.matrix);
        }
        paraInst.instanceMatrix.needsUpdate = true;
        paraInst.computeBoundingSphere();
        group.add(paraInst);
      }

      // Instanced rooftop HVAC / AC condenser units
      if (acUnitSpecs.length > 0) {
        const acGeo = new THREE.BoxGeometry(0.95, 0.72, 0.44);
        const acInst = new THREE.InstancedMesh(acGeo, this.acUnitMat, acUnitSpecs.length);
        for (let i = 0; i < acUnitSpecs.length; i++) {
          const ac = acUnitSpecs[i];
          dummy.position.set(ac.x, ac.y, ac.z);
          dummy.rotation.set(0, ac.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          acInst.setMatrixAt(i, dummy.matrix);
        }
        acInst.instanceMatrix.needsUpdate = true;
        acInst.computeBoundingSphere();
        group.add(acInst);
      }

      // Instanced framed ground-floor entrance doors
      if (doorSpecs.length > 0) {
        const panel = new THREE.BoxGeometry(1.36, 2.38, 0.18).toNonIndexed();
        const lintel = new THREE.BoxGeometry(1.74, 0.22, 0.34).toNonIndexed();
        lintel.translate(0, 1.24, 0.06);
        const step = new THREE.BoxGeometry(1.8, 0.18, 0.54).toNonIndexed();
        step.translate(0, -1.18, 0.16);
        const doorGeo = mergeGeometries([panel, lintel, step], false) || panel;
        panel.dispose();
        lintel.dispose();
        step.dispose();
        const doorInst = new THREE.InstancedMesh(doorGeo, this.doorMat, doorSpecs.length);
        doorInst.receiveShadow = true;
        for (let i = 0; i < doorSpecs.length; i++) {
          const d = doorSpecs[i];
          dummy.position.set(d.x, d.y, d.z);
          dummy.rotation.set(0, d.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          doorInst.setMatrixAt(i, dummy.matrix);
        }
        doorInst.instanceMatrix.needsUpdate = true;
        doorInst.computeBoundingSphere();
        group.add(doorInst);
      }

      // Instanced shopfront awnings with valance fringe
      if (awningSpecs.length > 0) {
        const canopy = new THREE.BoxGeometry(1, 0.12, 1.15).toNonIndexed();
        const valance = new THREE.BoxGeometry(1, 0.24, 0.06).toNonIndexed();
        valance.translate(0, -0.14, 0.56);
        const awnGeo = mergeGeometries([canopy, valance], false) || canopy;
        canopy.dispose();
        valance.dispose();
        const awnInst = new THREE.InstancedMesh(awnGeo, this.awningMat, awningSpecs.length);
        awnInst.castShadow = allowRichProps;
        for (let i = 0; i < awningSpecs.length; i++) {
          const a = awningSpecs[i];
          dummy.position.set(a.x, a.y, a.z);
          dummy.rotation.set(0.26, a.rotY, 0);
          dummy.scale.set(a.w, 1, 1);
          dummy.updateMatrix();
          awnInst.setMatrixAt(i, dummy.matrix);
        }
        awnInst.instanceMatrix.needsUpdate = true;
        awnInst.computeBoundingSphere();
        group.add(awnInst);
      }

      // Instanced sloped / gabled / Mussoorie hill roofs with textured tiles & eaves overhang
      if (hillRoofSpecs.length > 0) {
        const mainPitch = new THREE.ConeGeometry(1.06, 1, 4).toNonIndexed();
        const eaveTrim = new THREE.CylinderGeometry(1.09, 1.12, 0.1, 4).toNonIndexed();
        eaveTrim.translate(0, -0.46, 0);
        const roofGeo = mergeGeometries([mainPitch, eaveTrim], false) || mainPitch;
        mainPitch.dispose();
        eaveTrim.dispose();
        const roofInst = new THREE.InstancedMesh(roofGeo, this.hillRoofMat, hillRoofSpecs.length);
        roofInst.castShadow = allowRichProps;
        roofInst.receiveShadow = true;
        for (let i = 0; i < hillRoofSpecs.length; i++) {
          const hr = hillRoofSpecs[i];
          dummy.position.set(hr.x, hr.y + hr.h * 0.5, hr.z);
          dummy.rotation.set(0, Math.PI / 4, 0);
          dummy.scale.set(hr.r, hr.h, hr.r);
          dummy.updateMatrix();
          roofInst.setMatrixAt(i, dummy.matrix);
        }
        roofInst.instanceMatrix.needsUpdate = true;
        roofInst.computeBoundingSphere();
        group.add(roofInst);
      }

      // Instanced elevated municipal water tower tanks (building=water_tower)
      if (waterTowerSpecs.length > 0) {
        const wtGeo = new THREE.CylinderGeometry(1.15, 0.9, 3.6, 14);
        const wtInst = new THREE.InstancedMesh(wtGeo, this.waterTowerMat, waterTowerSpecs.length);
        for (let i = 0; i < waterTowerSpecs.length; i++) {
          const wt = waterTowerSpecs[i];
          dummy.position.set(wt.x, wt.y + 2.2, wt.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(wt.r, 1, wt.r);
          dummy.updateMatrix();
          wtInst.setMatrixAt(i, dummy.matrix);
        }
        wtInst.instanceMatrix.needsUpdate = true;
        wtInst.computeBoundingSphere();
        group.add(wtInst);
      }

      // Instanced layered religious shikhara spires with amalaka ring & finial
      if (spireSpecs.length > 0) {
        const baseTier = new THREE.ConeGeometry(1.0, 1.7, 8).toNonIndexed();
        const upperTier = new THREE.ConeGeometry(0.62, 1.35, 8).toNonIndexed();
        upperTier.translate(0, 0.85, 0);
        const kalash = new THREE.SphereGeometry(0.18, 8, 6).toNonIndexed();
        kalash.translate(0, 1.56, 0);
        const spireGeo = mergeGeometries([baseTier, upperTier, kalash], false) || baseTier;
        baseTier.dispose();
        upperTier.dispose();
        kalash.dispose();
        const spireInst = new THREE.InstancedMesh(spireGeo, this.spireMat, spireSpecs.length);
        spireInst.castShadow = allowRichProps;
        for (let i = 0; i < spireSpecs.length; i++) {
          const sp = spireSpecs[i];
          dummy.position.set(sp.x, sp.y + sp.r * 0.85, sp.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(sp.r, sp.r, sp.r);
          dummy.updateMatrix();
          spireInst.setMatrixAt(i, dummy.matrix);
        }
        spireInst.instanceMatrix.needsUpdate = true;
        spireInst.computeBoundingSphere();
        group.add(spireInst);
      }

      // Instanced rooftop overhead water tanks (classic Doon Valley urban skyline detail with lid)
      if (tankPositions.length > 0) {
        const body = new THREE.CylinderGeometry(0.64, 0.66, 1.24, 10).toNonIndexed();
        const lid = new THREE.CylinderGeometry(0.54, 0.64, 0.18, 10).toNonIndexed();
        lid.translate(0, 0.7, 0);
        const tankGeo = mergeGeometries([body, lid], false) || body;
        body.dispose();
        lid.dispose();
        const inst = new THREE.InstancedMesh(tankGeo, this.tankMat, tankPositions.length);
        for (let i = 0; i < tankPositions.length; i++) {
          dummy.position.set(tankPositions[i].x, tankPositions[i].y, tankPositions[i].z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
      }

      // 4. Verified Roadside Street-Name Signs along major named OSM roads (placed safely outside roadway)
      const placedRoadNames = new Set<string>();
      let roadSignCount = 0;
      for (const r of bucket.roads) {
        if (roadSignCount >= 3) break;
        const cleanName = r.name.trim();
        if (!cleanName || r.width < 6.0 || placedRoadNames.has(cleanName) || r.points.length < 2) {
          continue;
        }
        const midIdx = Math.floor(r.points.length / 2);
        const a = r.points[Math.max(0, midIdx - 1)];
        const b = r.points[Math.min(r.points.length - 1, midIdx)];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 2) continue;

        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        // Place signboard safely on the road verge (halfWidth + 1.8m) so it never obstructs lanes
        const nx = -dz / len;
        const nz = dx / len;
        const sx = mx + nx * (r.width * 0.5 + 1.8);
        const sz = mz + nz * (r.width * 0.5 + 1.8);
        const sy = getTerrainHeight(sx, sz);

        const roadSign = buildSignboardMesh({
          title: cleanName,
          subtitle: r.isCorridor ? 'REGIONAL HIGHWAY' : 'ROAD',
          style: 'road',
          width: 3.0,
          height: 0.78,
          withPosts: true,
          postHeight: 2.3,
        });
        roadSign.position.set(sx, sy + 2.45, sz);
        roadSign.rotation.y = Math.atan2(-nx, -nz);
        group.add(roadSign);
        placedRoadNames.add(cleanName);
        roadSignCount++;
      }
    } else {
      // Low LOD distant massing (fast single draw call per distant chunk)
      const lodGeos: THREE.BufferGeometry[] = [];
      for (const b of bucket.buildings) {
        if (b.areaSqM < 50) continue;
        const geo = buildExtrudedBuildingGeometry(b);
        if (geo) lodGeos.push(geo);
      }
      addMerged(lodGeos, this.lowLodMat, false, false);
    }

    return {
      key: bucket.key,
      detail,
      group,
      colliders,
      polygonColliders,
    };
  }

  /**
   * Appends exact 2D polygon building colliders directly from the spatial chunk index so every
   * OSM building (residential, apartments, commercial, shop, office, hotel, school, hospital,
   * religious, industrial) ALWAYS collides reliably regardless of render LOD or fast vehicle speed,
   * while NEVER creating invisible AABB corners blocking roads or footpaths.
   */
  public appendActivePolygonColliders(
    playerX: number,
    playerZ: number,
    outPolygons: ColliderPolygon[],
    margin = 4
  ) {
    if (!this.index) return;
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.index.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.buildings.length; i++) {
          const p = bucket.buildings[i].polygonCollider;
          if (
            playerX >= p.minX - margin &&
            playerX <= p.maxX + margin &&
            playerZ >= p.minZ - margin &&
            playerZ <= p.maxZ + margin
          ) {
            outPolygons.push(p);
          }
        }
      }
    }
  }

  public appendActiveColliders(
    playerX: number,
    playerZ: number,
    outBoxes: ColliderBox[],
    margin = 2
  ) {
    if (!this.index) return;
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.index.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.buildings.length; i++) {
          const b = bucket.buildings[i].collider;
          if (
            playerX >= b.minX - margin &&
            playerX <= b.maxX + margin &&
            playerZ >= b.minZ - margin &&
            playerZ <= b.maxZ + margin
          ) {
            outBoxes.push(b);
          }
        }
      }
    }
  }

  /**
   * Exact 2D polygon check for whether a coordinate + clearance radius overlaps any OSM building.
   * Used by vehicle spawning & safe dismount checks without blocking open roads.
   */
  public isPointInsideBuilding(x: number, z: number, pad = 1.2): boolean {
    if (!this.index) return false;
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    const padSq = pad * pad;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.index.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.buildings.length; i++) {
          const p = bucket.buildings[i].polygonCollider;
          if (x < p.minX - pad || x > p.maxX + pad || z < p.minZ - pad || z > p.maxZ + pad) {
            continue;
          }
          const poly = p.polygon;
          // Point-in-polygon check
          let inside = false;
          for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
            const xi = poly[a].x;
            const zi = poly[a].z;
            const xj = poly[b].x;
            const zj = poly[b].z;
            if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
              inside = !inside;
            }
          }
          if (inside) return true;
          // Edge proximity check
          for (let e = 0; e < poly.length; e++) {
            const pa = poly[e];
            const pb = poly[(e + 1) % poly.length];
            if (pointToSegmentDistSq(x, z, pa.x, pa.z, pb.x, pb.z) < padSq) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  public getNearbyBuilding(
    playerX: number,
    playerZ: number,
    maxDist = 18
  ): { building: IndexedBuilding; distance: number } | null {
    if (!this.index) return null;
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    let best: IndexedBuilding | null = null;
    let bestDist = maxDist;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.index.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (!bucket) continue;
        for (const b of bucket.buildings) {
          const d = Math.hypot(playerX - b.centroidX, playerZ - b.centroidZ);
          if (d < bestDist) {
            bestDist = d;
            best = b;
          }
        }
      }
    }

    return best ? { building: best, distance: Math.round(bestDist) } : null;
  }

  /**
   * Returns true if world coordinate (x, z) overlaps an indexed road, river, or building footprint.
   * Used by TerrainManager, VillageManager, WildlifeManager, and VehicleManager to guarantee
   * zero trees, farm plots, animals, or vehicles spawn on roads or inside buildings.
   */
  public isPointObstructedByRoadOrBuilding(x: number, z: number, pad = 3.0): boolean {
    if (!this.index) return false;
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.index.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (!bucket) continue;

        for (let i = 0; i < bucket.buildings.length; i++) {
          const b = bucket.buildings[i].collider;
          if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
            return true;
          }
        }
        for (let i = 0; i < bucket.roads.length; i++) {
          const r = bucket.roads[i];
          const halfW = r.width * 0.5 + pad;
          if (x < r.minX - halfW || x > r.maxX + halfW || z < r.minZ - halfW || z > r.maxZ + halfW) {
            continue;
          }
          const cSq = halfW * halfW;
          for (let j = 0; j < r.points.length - 1; j++) {
            const a = r.points[j];
            const b = r.points[j + 1];
            if (pointToSegmentDistSq(x, z, a.x, a.z, b.x, b.z) < cSq) {
              return true;
            }
          }
        }
        for (let i = 0; i < bucket.rivers.length; i++) {
          const riv = bucket.rivers[i];
          const cSq = (riv.width * 0.5 + pad) ** 2;
          for (let j = 0; j < riv.points.length - 1; j++) {
            const a = riv.points[j];
            const b = riv.points[j + 1];
            if (pointToSegmentDistSq(x, z, a.x, a.z, b.x, b.z) < cSq) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  /**
   * Returns nearby mapped OSM roads for Pedestrian AI sidewalk pathing & Sanitation Truck patrol routes.
   */
  public getNearbyRoads(centerX: number, centerZ: number, radius = 140): IndexedRoad[] {
    if (!this.index) return [];
    const out: IndexedRoad[] = [];
    const pcx = Math.floor(centerX / CHUNK_SIZE);
    const pcz = Math.floor(centerZ / CHUNK_SIZE);
    const span = Math.max(1, Math.ceil(radius / CHUNK_SIZE));
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const bucket = this.index.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (!bucket) continue;
        for (const r of bucket.roads) {
          if (
            r.maxX >= centerX - radius &&
            r.minX <= centerX + radius &&
            r.maxZ >= centerZ - radius &&
            r.minZ <= centerZ + radius
          ) {
            out.push(r);
          }
        }
      }
    }
    return out;
  }

  /**
   * Returns all verified named OSM POIs & businesses indexed across loaded regions (for Step 12 ShopManager).
   */
  public getAllVerifiedPois(): IndexedPoi[] {
    if (!this.index) return [];
    const seen = new Set<string>();
    const result: IndexedPoi[] = [];
    for (const bucket of this.index.chunks.values()) {
      for (const p of bucket.pois) {
        if (!p.hasVerifiedName || seen.has(p.id)) continue;
        seen.add(p.id);
        result.push(p);
      }
    }
    return result;
  }

  public getMinimapSnapshot(
    centerX: number,
    centerZ: number,
    radiusMeters: number
  ): MinimapSnapshot {
    const roads: MinimapSnapshot['roads'] = [];
    const rivers: MinimapSnapshot['rivers'] = [];
    const buildings: MinimapSnapshot['buildings'] = [];
    const pois: MinimapPoiItem[] = [];
    const roadLabels: MinimapRoadLabel[] = [];

    if (!this.index) return { roads, rivers, buildings, pois, roadLabels };

    const chunkSpan = Math.min(28, Math.ceil(radiusMeters / CHUNK_SIZE));
    const pcx = Math.floor(centerX / CHUNK_SIZE);
    const pcz = Math.floor(centerZ / CHUNK_SIZE);
    const seenRoadLabelNames = new Set<string>();
    const seenPoiIds = new Set<string>();
    const includeBuildings = radiusMeters <= 750;

    for (let dx = -chunkSpan; dx <= chunkSpan; dx++) {
      for (let dz = -chunkSpan; dz <= chunkSpan; dz++) {
        const bucket = this.index.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (!bucket) continue;

        for (const r of bucket.roads) {
          if (radiusMeters > 3000 && r.width < 7 && !r.isCorridor) continue;
          roads.push({ points: r.points, width: r.width, isCorridor: r.isCorridor });

          if (r.name && r.width >= 6.5 && !seenRoadLabelNames.has(r.name) && r.points.length >= 2) {
            const mid = r.points[Math.floor(r.points.length / 2)];
            if (
              Math.abs(mid.x - centerX) <= radiusMeters &&
              Math.abs(mid.z - centerZ) <= radiusMeters
            ) {
              seenRoadLabelNames.add(r.name);
              roadLabels.push({ name: r.name, x: mid.x, z: mid.z, width: r.width });
            }
          }
        }
        for (const riv of bucket.rivers) {
          rivers.push({ points: riv.points, width: riv.width });
        }
        if (includeBuildings) {
          for (const b of bucket.buildings) {
            if (
              Math.abs(b.centroidX - centerX) > radiusMeters ||
              Math.abs(b.centroidZ - centerZ) > radiusMeters
            ) {
              continue;
            }
            buildings.push({
              x: b.centroidX,
              z: b.centroidZ,
              w: Math.max(4, b.collider.maxX - b.collider.minX),
              d: Math.max(4, b.collider.maxZ - b.collider.minZ),
              category: b.category,
            });
          }
        }
        for (const p of bucket.pois) {
          if (!p.hasVerifiedName || seenPoiIds.has(p.id)) continue;
          if (Math.abs(p.x - centerX) > radiusMeters || Math.abs(p.z - centerZ) > radiusMeters) {
            continue;
          }
          seenPoiIds.add(p.id);
          pois.push({
            id: p.id,
            name: p.name,
            mapCategory: p.mapCategory,
            x: p.x,
            z: p.z,
          });
        }
      }
    }

    return { roads, rivers, buildings, pois, roadLabels };
  }

  private disposeChunk(built: BuiltChunkMesh) {
    this.root.remove(built.group);
    disposeOwnedSignboardResources(built.group);
    built.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
  }

  private clearActiveChunks() {
    for (const built of this.activeChunks.values()) {
      this.disposeChunk(built);
    }
    this.activeChunks.clear();
  }

  public dispose() {
    this.clearActiveChunks();
    this.scene.remove(this.root);
    for (const mat of this.allMaterials) {
      mat.dispose();
    }
  }
}
