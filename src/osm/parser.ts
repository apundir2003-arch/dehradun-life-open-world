import type {
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  OsmBBox,
  OsmRegionDataset,
} from './types.ts';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors (ODbL)';

export interface RawOsmNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

export interface RawOsmWay {
  type: 'way';
  id: number;
  nodes?: number[];
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

export interface RawOsmRelation {
  type: 'relation';
  id: number;
  tags?: Record<string, string>;
}

export type RawOsmElement = RawOsmNode | RawOsmWay | RawOsmRelation;

function emptyCollection(): GeoJsonFeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function isClosedRing(coords: number[][]): boolean {
  if (coords.length < 4) return false;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return first[0] === last[0] && first[1] === last[1];
}

function centroidOfLine(coords: number[][]): [number, number] {
  let sumLon = 0;
  let sumLat = 0;
  for (const c of coords) {
    sumLon += c[0];
    sumLat += c[1];
  }
  return [sumLon / coords.length, sumLat / coords.length];
}

function classifyTags(
  tags: Record<string, unknown>,
  geomType: 'Point' | 'LineString' | 'Polygon'
): {
  isBridge: boolean;
  isRoad: boolean;
  isRiver: boolean;
  isBuilding: boolean;
  isShop: boolean;
  isPoi: boolean;
} {
  const bridgeVal = tags.bridge ? String(tags.bridge) : '';
  const manMade = tags.man_made ? String(tags.man_made) : '';
  const highway = tags.highway ? String(tags.highway) : '';
  const waterway = tags.waterway ? String(tags.waterway) : '';
  const natural = tags.natural ? String(tags.natural) : '';
  const water = tags.water ? String(tags.water) : '';
  const building = tags.building ? String(tags.building) : '';
  const shop = tags.shop ? String(tags.shop) : '';
  const amenity = tags.amenity ? String(tags.amenity) : '';
  const tourism = tags.tourism ? String(tags.tourism) : '';
  const historic = tags.historic ? String(tags.historic) : '';
  const aeroway = tags.aeroway ? String(tags.aeroway) : '';
  const railway = tags.railway ? String(tags.railway) : '';
  const leisure = tags.leisure ? String(tags.leisure) : '';

  const isBridge =
    (Boolean(bridgeVal) && bridgeVal !== 'no') || manMade === 'bridge';
  const isRoad = geomType !== 'Point' && Boolean(highway);
  const isRiver =
    Boolean(waterway) ||
    natural === 'water' ||
    Boolean(water);
  const isBuilding =
    geomType !== 'Point' && Boolean(building) && building !== 'no';
  const isShop = Boolean(shop) && shop !== 'no';
  const isPoi =
    Boolean(amenity) ||
    Boolean(tourism) ||
    Boolean(historic) ||
    Boolean(aeroway) ||
    Boolean(railway) ||
    Boolean(leisure) ||
    Boolean(tags.place) ||
    natural === 'peak';

  return { isBridge, isRoad, isRiver, isBuilding, isShop, isPoi };
}

function pickProperties(tags: Record<string, unknown>, osmId: string) {
  const props: Record<string, string | number | boolean | undefined> = { osmId };
  const keys = [
    'name',
    'name:en',
    'highway',
    'lanes',
    'oneway',
    'surface',
    'building',
    'building:levels',
    'height',
    'bridge',
    'layer',
    'waterway',
    'natural',
    'water',
    'shop',
    'amenity',
    'tourism',
    'historic',
    'aeroway',
    'railway',
    'leisure',
    'place',
  ];
  for (const k of keys) {
    if (tags[k] !== undefined && tags[k] !== null && tags[k] !== '') {
      props[k] = String(tags[k]);
    }
  }
  return props;
}

export function osmElementsToDataset(
  elements: RawOsmElement[],
  options: {
    regionId: string;
    regionName: string;
    source: OsmRegionDataset['source'];
    bbox?: OsmBBox;
    center?: { lat: number; lon: number };
  }
): OsmRegionDataset {
  const nodeMap = new Map<number, RawOsmNode>();
  for (const el of elements) {
    if (el.type === 'node') {
      nodeMap.set(el.id, el);
    }
  }

  const layers = {
    roads: emptyCollection(),
    buildings: emptyCollection(),
    bridges: emptyCollection(),
    rivers: emptyCollection(),
    shops: emptyCollection(),
    pois: emptyCollection(),
  };

  let minLat = Infinity;
  let minLon = Infinity;
  let maxLat = -Infinity;
  let maxLon = -Infinity;

  const trackCoord = (lon: number, lat: number) => {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  };

  for (const el of elements) {
    if (el.type === 'node') {
      const tags = el.tags;
      if (!tags || Object.keys(tags).length === 0) continue;

      const c = classifyTags(tags, 'Point');
      if (!c.isShop && !c.isPoi) continue;

      trackCoord(el.lon, el.lat);
      const feature: GeoJsonFeature = {
        type: 'Feature',
        id: `node/${el.id}`,
        geometry: {
          type: 'Point',
          coordinates: [el.lon, el.lat],
        },
        properties: pickProperties(tags, `node/${el.id}`),
      };

      if (c.isShop) layers.shops.features.push(feature);
      if (c.isPoi) layers.pois.features.push(feature);
    } else if (el.type === 'way') {
      const tags = el.tags;
      if (!tags || Object.keys(tags).length === 0) continue;

      let coords: number[][] = [];
      if (el.geometry && el.geometry.length > 0) {
        coords = el.geometry.map((pt) => [pt.lon, pt.lat]);
      } else if (el.nodes && el.nodes.length > 0) {
        for (const nid of el.nodes) {
          const n = nodeMap.get(nid);
          if (n) coords.push([n.lon, n.lat]);
        }
      }

      if (coords.length < 2) continue;

      const closed = isClosedRing(coords);
      const c = classifyTags(tags, closed ? 'Polygon' : 'LineString');
      if (!c.isRoad && !c.isBuilding && !c.isBridge && !c.isRiver && !c.isShop && !c.isPoi) {
        continue;
      }

      for (const pt of coords) {
        trackCoord(pt[0], pt[1]);
      }

      const props = pickProperties(tags, `way/${el.id}`);

      if (c.isBridge) {
        layers.bridges.features.push({
          type: 'Feature',
          id: `way/${el.id}:bridge`,
          geometry: {
            type: closed && !tags.highway ? 'Polygon' : 'LineString',
            coordinates: closed && !tags.highway ? [coords] : coords,
          },
          properties: props,
        });
      }

      if (c.isRoad) {
        layers.roads.features.push({
          type: 'Feature',
          id: `way/${el.id}`,
          geometry: { type: 'LineString', coordinates: coords },
          properties: props,
        });
      }

      if (c.isRiver) {
        layers.rivers.features.push({
          type: 'Feature',
          id: `way/${el.id}:river`,
          geometry: {
            type: closed && !tags.waterway ? 'Polygon' : 'LineString',
            coordinates: closed && !tags.waterway ? [coords] : coords,
          },
          properties: props,
        });
      }

      if (c.isBuilding) {
        const ring = closed ? coords : [...coords, coords[0]];
        layers.buildings.features.push({
          type: 'Feature',
          id: `way/${el.id}`,
          geometry: { type: 'Polygon', coordinates: [ring] },
          properties: props,
        });
      }

      if (c.isShop) {
        const [clon, clat] = centroidOfLine(coords);
        layers.shops.features.push({
          type: 'Feature',
          id: `way/${el.id}:shop`,
          geometry: { type: 'Point', coordinates: [clon, clat] },
          properties: props,
        });
      }

      if (c.isPoi) {
        const [clon, clat] = centroidOfLine(coords);
        layers.pois.features.push({
          type: 'Feature',
          id: `way/${el.id}:poi`,
          geometry: { type: 'Point', coordinates: [clon, clat] },
          properties: props,
        });
      }
    }
  }

  const resolvedBbox: OsmBBox = options.bbox ?? {
    minLat: Number.isFinite(minLat) ? minLat : 30.31,
    minLon: Number.isFinite(minLon) ? minLon : 78.03,
    maxLat: Number.isFinite(maxLat) ? maxLat : 30.34,
    maxLon: Number.isFinite(maxLon) ? maxLon : 78.06,
  };

  const resolvedCenter = options.center ?? {
    lat: (resolvedBbox.minLat + resolvedBbox.maxLat) / 2,
    lon: (resolvedBbox.minLon + resolvedBbox.maxLon) / 2,
  };

  const counts = {
    roads: layers.roads.features.length,
    buildings: layers.buildings.features.length,
    bridges: layers.bridges.features.length,
    rivers: layers.rivers.features.length,
    shops: layers.shops.features.length,
    pois: layers.pois.features.length,
    totalFeatures:
      layers.roads.features.length +
      layers.buildings.features.length +
      layers.bridges.features.length +
      layers.rivers.features.length +
      layers.shops.features.length +
      layers.pois.features.length,
  };

  return {
    regionId: options.regionId,
    regionName: options.regionName,
    source: options.source,
    importedAt: new Date().toISOString(),
    attribution: OSM_ATTRIBUTION,
    bbox: resolvedBbox,
    center: resolvedCenter,
    counts,
    layers,
  };
}

export function parseGeoJsonToDataset(
  geojson: unknown,
  options: {
    regionId: string;
    regionName: string;
    bbox?: OsmBBox;
    center?: { lat: number; lon: number };
  }
): OsmRegionDataset {
  if (!geojson || typeof geojson !== 'object') {
    throw new Error('Invalid GeoJSON payload.');
  }
  const obj = geojson as { type?: string; features?: unknown[] };
  if (obj.type !== 'FeatureCollection' || !Array.isArray(obj.features)) {
    throw new Error('GeoJSON must be a FeatureCollection with a features array.');
  }

  const layers = {
    roads: emptyCollection(),
    buildings: emptyCollection(),
    bridges: emptyCollection(),
    rivers: emptyCollection(),
    shops: emptyCollection(),
    pois: emptyCollection(),
  };

  let minLat = Infinity;
  let minLon = Infinity;
  let maxLat = -Infinity;
  let maxLon = -Infinity;

  const scanCoords = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      const lon = c[0];
      const lat = c[1];
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    } else {
      for (const child of c) scanCoords(child);
    }
  };

  obj.features.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const f = raw as {
      id?: string | number;
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    };
    if (!f.geometry || !f.geometry.type || !f.geometry.coordinates) return;

    const gType = f.geometry.type;
    if (
      gType !== 'Point' &&
      gType !== 'LineString' &&
      gType !== 'Polygon' &&
      gType !== 'MultiPolygon' &&
      gType !== 'MultiLineString'
    ) {
      return;
    }

    const props = f.properties ?? {};
    let normalizedType: 'Point' | 'LineString' | 'Polygon' = 'Point';
    let normalizedCoords: number[] | number[][] | number[][][] = f.geometry.coordinates as
      | number[]
      | number[][]
      | number[][][];

    if (gType === 'MultiPolygon') {
      const mp = f.geometry.coordinates as number[][][][];
      if (!mp[0]) return;
      normalizedType = 'Polygon';
      normalizedCoords = mp[0];
    } else if (gType === 'MultiLineString') {
      const ml = f.geometry.coordinates as number[][][];
      if (!ml[0]) return;
      normalizedType = 'LineString';
      normalizedCoords = ml[0];
    } else {
      normalizedType = gType;
    }

    scanCoords(normalizedCoords);

    const fid = f.id ? String(f.id) : `geojson/${idx}`;
    const c = classifyTags(props, normalizedType);
    const feat: GeoJsonFeature = {
      type: 'Feature',
      id: fid,
      geometry: { type: normalizedType, coordinates: normalizedCoords },
      properties: pickProperties(props, fid),
    };

    if (c.isBridge) layers.bridges.features.push(feat);
    if (c.isRoad) layers.roads.features.push(feat);
    if (c.isRiver) layers.rivers.features.push(feat);
    if (c.isBuilding) layers.buildings.features.push(feat);
    if (c.isShop) layers.shops.features.push(feat);
    if (c.isPoi) layers.pois.features.push(feat);
  });

  const resolvedBbox: OsmBBox = options.bbox ?? {
    minLat: Number.isFinite(minLat) ? minLat : 30.31,
    minLon: Number.isFinite(minLon) ? minLon : 78.03,
    maxLat: Number.isFinite(maxLat) ? maxLat : 30.34,
    maxLon: Number.isFinite(maxLon) ? maxLon : 78.06,
  };

  const resolvedCenter = options.center ?? {
    lat: (resolvedBbox.minLat + resolvedBbox.maxLat) / 2,
    lon: (resolvedBbox.minLon + resolvedBbox.maxLon) / 2,
  };

  const counts = {
    roads: layers.roads.features.length,
    buildings: layers.buildings.features.length,
    bridges: layers.bridges.features.length,
    rivers: layers.rivers.features.length,
    shops: layers.shops.features.length,
    pois: layers.pois.features.length,
    totalFeatures:
      layers.roads.features.length +
      layers.buildings.features.length +
      layers.bridges.features.length +
      layers.rivers.features.length +
      layers.shops.features.length +
      layers.pois.features.length,
  };

  return {
    regionId: options.regionId,
    regionName: options.regionName,
    source: 'geojson-upload',
    importedAt: new Date().toISOString(),
    attribution: OSM_ATTRIBUTION,
    bbox: resolvedBbox,
    center: resolvedCenter,
    counts,
    layers,
  };
}
