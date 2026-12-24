import { osmElementsToDataset } from './parser.ts';
import type { RawOsmElement } from './parser.ts';
import type { OsmBBox, OsmRegionDataset, OsmRegionMeta } from './types.ts';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

const USER_AGENT = 'DehradunLifeOpenWorld/1.0 (+https://openstreetmap.org)';

function buildOverpassQuery(bbox: OsmBBox): string {
  const b = `${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}`;
  return `[out:json][timeout:18];(
    way["highway"](${b});
    way["building"](${b});
    way["bridge"](${b});
    way["man_made"="bridge"](${b});
    way["waterway"](${b});
    way["natural"="water"](${b});
    node["shop"](${b});
    way["shop"](${b});
    node["amenity"](${b});
    way["amenity"](${b});
    node["tourism"](${b});
    node["historic"](${b});
    node["aeroway"](${b});
    way["aeroway"](${b});
    node["railway"](${b});
    node["place"](${b});
  );(._;>;);out body;`;
}

async function fetchFromOverpass(bbox: OsmBBox): Promise<RawOsmElement[] | null> {
  const query = buildOverpassQuery(bbox);
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': USER_AGENT,
        },
        body: new URLSearchParams({ data: query }).toString(),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) continue;
      const json = (await res.json()) as { elements?: RawOsmElement[] };
      if (json && Array.isArray(json.elements) && json.elements.length > 0) {
        return json.elements;
      }
    } catch {
      // Try next Overpass mirror or fallback to OSM 0.6 tiled API
    }
  }
  return null;
}

function splitBBoxTiles(bbox: OsmBBox, rows = 2, cols = 2): OsmBBox[] {
  const tiles: OsmBBox[] = [];
  const dLat = (bbox.maxLat - bbox.minLat) / rows;
  const dLon = (bbox.maxLon - bbox.minLon) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tiles.push({
        minLat: Number((bbox.minLat + r * dLat).toFixed(6)),
        minLon: Number((bbox.minLon + c * dLon).toFixed(6)),
        maxLat: Number((bbox.minLat + (r + 1) * dLat).toFixed(6)),
        maxLon: Number((bbox.minLon + (c + 1) * dLon).toFixed(6)),
      });
    }
  }
  return tiles;
}

async function fetchFromOsmApiV06(bbox: OsmBBox): Promise<RawOsmElement[]> {
  const tiles = splitBBoxTiles(bbox, 2, 2);
  const seen = new Map<string, RawOsmElement>();

  for (const tile of tiles) {
    const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${tile.minLon},${tile.minLat},${tile.maxLon},${tile.maxLat}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`OpenStreetMap API returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as { elements?: RawOsmElement[] };
    if (!json || !Array.isArray(json.elements)) {
      throw new Error('Malformed OpenStreetMap API response');
    }

    for (const el of json.elements) {
      seen.set(`${el.type}:${el.id}`, el);
    }
  }

  return Array.from(seen.values());
}

export async function fetchRegionFromOpenStreetMap(
  region: OsmRegionMeta
): Promise<OsmRegionDataset> {
  // 1. Try manageable Overpass API query first
  const overpassElements = await fetchFromOverpass(region.bbox);
  if (overpassElements && overpassElements.length > 0) {
    return osmElementsToDataset(overpassElements, {
      regionId: region.id,
      regionName: region.name,
      source: 'overpass',
      bbox: region.bbox,
      center: region.center,
    });
  }

  // 2. Reliable fallback: official OSM API v0.6 tiled map.json
  const osmElements = await fetchFromOsmApiV06(region.bbox);
  return osmElementsToDataset(osmElements, {
    regionId: region.id,
    regionName: region.name,
    source: 'osm-api-v0.6',
    bbox: region.bbox,
    center: region.center,
  });
}
