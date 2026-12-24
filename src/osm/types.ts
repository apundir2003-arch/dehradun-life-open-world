export type OsmRegionId =
  | 'dehradun'
  | 'bhaniyawala'
  | 'doiwala'
  | 'jolly-grant'
  | 'rishikesh'
  | 'mussoorie';

export interface OsmBBox {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export interface OsmRegionMeta {
  id: OsmRegionId;
  name: string;
  subtitle: string;
  center: { lat: number; lon: number };
  bbox: OsmBBox;
}

export type OsmFeatureCategory =
  | 'roads'
  | 'buildings'
  | 'bridges'
  | 'rivers'
  | 'shops'
  | 'pois';

export interface GeoJsonGeometry {
  type: 'Point' | 'LineString' | 'Polygon';
  coordinates: number[] | number[][] | number[][][];
}

export interface GeoJsonFeature {
  type: 'Feature';
  id: string;
  geometry: GeoJsonGeometry;
  properties: Record<string, string | number | boolean | undefined>;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export interface OsmCategoryCounts {
  roads: number;
  buildings: number;
  bridges: number;
  rivers: number;
  shops: number;
  pois: number;
  totalFeatures: number;
}

export interface OsmRegionDataset {
  regionId: string;
  regionName: string;
  source: 'overpass' | 'osm-api-v0.6' | 'geojson-upload' | 'osm-pbf-upload' | 'cache';
  importedAt: string;
  attribution: string;
  bbox: OsmBBox;
  center: { lat: number; lon: number };
  counts: OsmCategoryCounts;
  layers: {
    roads: GeoJsonFeatureCollection;
    buildings: GeoJsonFeatureCollection;
    bridges: GeoJsonFeatureCollection;
    rivers: GeoJsonFeatureCollection;
    shops: GeoJsonFeatureCollection;
    pois: GeoJsonFeatureCollection;
  };
}

export interface OsmRegionSummary {
  meta: OsmRegionMeta;
  cached: boolean;
  importedAt?: string;
  source?: OsmRegionDataset['source'];
  counts?: OsmCategoryCounts;
}
