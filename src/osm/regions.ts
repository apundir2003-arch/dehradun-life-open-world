import type { OsmRegionId, OsmRegionMeta } from './types.ts';

export const UTTARAKHAND_REGIONS: OsmRegionMeta[] = [
  {
    id: 'dehradun',
    name: 'Dehradun',
    subtitle: 'Ghanta Ghar · Rajpur Rd · Paltan Bazaar',
    center: { lat: 30.3255, lon: 78.0437 },
    bbox: {
      minLat: 30.319,
      minLon: 78.036,
      maxLat: 30.332,
      maxLon: 78.051,
    },
  },
  {
    id: 'bhaniyawala',
    name: 'Bhaniyawala',
    subtitle: 'Bhaniyawala Chowk · NH-7 Corridor',
    center: { lat: 30.1865, lon: 78.1515 },
    bbox: {
      minLat: 30.180,
      minLon: 78.144,
      maxLat: 30.193,
      maxLon: 78.159,
    },
  },
  {
    id: 'doiwala',
    name: 'Doiwala',
    subtitle: 'Doiwala Town · Song River Corridor',
    center: { lat: 30.1755, lon: 78.1205 },
    bbox: {
      minLat: 30.169,
      minLon: 78.113,
      maxLat: 30.182,
      maxLon: 78.128,
    },
  },
  {
    id: 'jolly-grant',
    name: 'Jolly Grant',
    subtitle: 'Jolly Grant Airport · Thano Rd',
    center: { lat: 30.1945, lon: 78.1805 },
    bbox: {
      minLat: 30.188,
      minLon: 78.173,
      maxLat: 30.201,
      maxLon: 78.188,
    },
  },
  {
    id: 'rishikesh',
    name: 'Rishikesh',
    subtitle: 'Triveni Ghat · Ganga River · Laxman Jhula',
    center: { lat: 30.1065, lon: 78.2965 },
    bbox: {
      minLat: 30.100,
      minLon: 78.289,
      maxLat: 30.113,
      maxLon: 78.304,
    },
  },
  {
    id: 'mussoorie',
    name: 'Mussoorie',
    subtitle: 'Mall Road · Library Chowk · Picture Palace',
    center: { lat: 30.459, lon: 78.067 },
    bbox: {
      minLat: 30.453,
      minLon: 78.059,
      maxLat: 30.465,
      maxLon: 78.075,
    },
  },
];

export function getRegionById(id: string): OsmRegionMeta | undefined {
  return UTTARAKHAND_REGIONS.find((r) => r.id === (id as OsmRegionId));
}
