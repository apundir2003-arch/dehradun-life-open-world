import { GeoJsonFeature } from './types';
import naturalDataRaw from '../data/uttarakhandNatural.json';

export interface CorridorFeatureSet {
  roads: GeoJsonFeature[];
  rivers: GeoJsonFeature[];
}

interface NaturalWaterway {
  osmId: string;
  name: string;
  waterway: string;
  coords: Array<[number, number]>;
}

interface NaturalForest {
  osmId: string;
  name: string;
  kind: 'forest' | 'wood' | 'park';
  leafType: string;
  coords: Array<[number, number]>;
}

interface NaturalDataset {
  source: string;
  fetchedAt: string;
  waterways: NaturalWaterway[];
  forests: NaturalForest[];
}

const NATURAL_DATA = naturalDataRaw as NaturalDataset;

export function getMappedOsmNaturalData(): NaturalDataset {
  return NATURAL_DATA;
}

/**
 * Regional connectors + real OSM major waterways (Ganga, Song, Rispana, Bindal, Tons, Chandrabhaga).
 * - Mapped waterways imported from OpenStreetMap Overpass carry `dataSource: 'osm-overpass'`.
 * - Inter-regional highway connectors & gap-filling river spines carry `dataSource: 'approximate-corridor'`
 *   so verified OSM features and regional approximations are always transparently distinguished.
 */
export function getRegionalCorridors(): CorridorFeatureSet {
  const makeRoad = (
    id: string,
    name: string,
    highway: string,
    coords: Array<[number, number]>
  ): GeoJsonFeature => ({
    type: 'Feature',
    id: `corridor/${id}`,
    geometry: {
      type: 'LineString',
      coordinates: coords, // [lon, lat]
    },
    properties: {
      osmId: `corridor/${id}`,
      name,
      highway,
      dataSource: 'approximate-corridor',
    },
  });

  const makeRiver = (
    id: string,
    name: string,
    waterway: string,
    coords: Array<[number, number]>,
    dataSource: 'osm-overpass' | 'approximate-corridor'
  ): GeoJsonFeature => ({
    type: 'Feature',
    id: dataSource === 'osm-overpass' ? id : `corridor/${id}`,
    geometry: {
      type: 'LineString',
      coordinates: coords,
    },
    properties: {
      osmId: dataSource === 'osm-overpass' ? id : `corridor/${id}`,
      name,
      waterway,
      dataSource,
    },
  });

  const roads: GeoJsonFeature[] = [
    // 1. Rajpur Road -> Mussoorie Highway (Dehradun Ghanta Ghar North to Mussoorie Library Chowk)
    makeRoad('dehradun-mussoorie-hwy', 'Rajpur–Mussoorie Road (Approx. Corridor)', 'primary', [
      [78.0445, 30.3315],
      [78.055, 30.352],
      [78.068, 30.376],
      [78.081, 30.402],
      [78.084, 30.428],
      [78.0819, 30.4548], // Mussoorie Mall Road
      [78.0662, 30.4602], // Library Chowk
    ]),

    // 2. Mussoorie Ridge -> Gun Hill, Landour & Kempty Falls Spur
    makeRoad('mussoorie-landour', 'Mall Road – Landour Link (Approx. Corridor)', 'secondary', [
      [78.0662, 30.4602],
      [78.0703, 30.4593],
      [78.0819, 30.4548],
      [78.093, 30.4552],
      [78.1023, 30.4555],
    ]),
    makeRoad('mussoorie-kempty', 'Kempty Falls Road (Approx. Corridor)', 'secondary', [
      [78.0662, 30.4602],
      [78.052, 30.469],
      [78.041, 30.477],
      [78.0333, 30.4833],
    ]),

    // 3. Dehradun -> Rispana -> Mohkampur -> Mall of Dehradun -> Doiwala -> Bhaniyawala -> Jolly Grant -> Rishikesh (NH-7)
    makeRoad('nh7-dehradun-rishikesh', 'Haridwar–Dehradun–Rishikesh NH-7 (Approx. Corridor)', 'trunk', [
      [78.042, 30.3195],
      [78.056, 30.296], // Rispana Bridge corridor
      [78.0695, 30.2815], // Mohkampur ROB corridor
      [78.0822, 30.2669], // Mall of Dehradun
      [78.099, 30.228],
      [78.114, 30.194],
      [78.1205, 30.1755], // Doiwala
      [78.136, 30.181],
      [78.1515, 30.1865], // Bhaniyawala Chowk
      [78.167, 30.1905],
      [78.1805, 30.1945], // Jolly Grant Airport
      [78.215, 30.172],
      [78.252, 30.141],
      [78.289, 30.111],
      [78.2965, 30.1065], // Rishikesh Triveni Ghat
    ]),

    // 4. Rishikesh Riverfront -> Ram Jhula -> Janki Setu -> Tapovan -> Lakshman Jhula / Bajrang Setu
    makeRoad('rishikesh-badrinath-rd', 'Rishikesh–Tapovan Badrinath Rd (Approx. Corridor)', 'primary', [
      [78.2965, 30.1065], // Triveni Ghat
      [78.3055, 30.114], // Ganga Riverfront
      [78.3132, 30.1233], // Ram Jhula West Bank
      [78.324, 30.1302], // Tapovan
      [78.3292, 30.1264], // Lakshman Jhula / Bajrang Setu West Bank
    ]),

    // 5. Dehradun Landmark & Flyover Arterials (Chakrata Rd -> Bindal -> Ballupur -> FRI; GMS Rd -> Balliwala -> ISBT)
    makeRoad('chakrata-fri', 'Chakrata Road – Ballupur – FRI (Approx. Corridor)', 'primary', [
      [78.0365, 30.325],
      [78.0278, 30.3278], // Bindal Pul
      [78.0117, 30.3338], // Ballupur Flyover
      [77.9979, 30.3437], // FRI
    ]),
    makeRoad('gms-balliwala-isbt', 'GMS Road – Balliwala – ISBT (Approx. Corridor)', 'primary', [
      [78.0117, 30.3338], // Ballupur
      [78.0091, 30.3173], // Balliwala Flyover
      [78.004, 30.302],
      [77.998, 30.2878], // ISBT Flyover & Terminal
    ]),
    makeRoad('saharanpur-isbt', 'Saharanpur Road – Railway Stn & ISBT (Approx. Corridor)', 'primary', [
      [78.0381, 30.3204], // Paltan Bazaar
      [78.0336, 30.3139], // Railway Station / Prince Chowk ROB
      [78.017, 30.301],
      [77.998, 30.2878], // ISBT Dehradun
    ]),
    makeRoad('tapkeshwar-spur', 'Garhi Cantt – Tapkeshwar Rd (Approx. Corridor)', 'secondary', [
      [78.0365, 30.331],
      [78.027, 30.3445],
      [78.0167, 30.3572], // Tapkeshwar Temple
    ]),
    makeRoad('robbers-cave-spur', 'Anarwala – Guchhupani Rd (Approx. Corridor)', 'secondary', [
      [78.055, 30.352],
      [78.0598, 30.3754], // Robber's Cave
    ]),
    makeRoad('sahastradhara-spur', 'Sahastradhara Road (Approx. Corridor)', 'secondary', [
      [78.0505, 30.3285],
      [78.089, 30.3575],
      [78.1316, 30.3872], // Sahastradhara
    ]),
    // 6. Bhaniyawala – Doiwala Village & Airport Connector Lane
    makeRoad('bhaniyawala-village-link', 'Bhaniyawala – Jolly Grant Rural Link (Approx. Corridor)', 'secondary', [
      [78.1205, 30.1755], // Doiwala
      [78.134, 30.1725], // Rural agricultural belt
      [78.1515, 30.181], // South Bhaniyawala lanes
      [78.1515, 30.1865], // Bhaniyawala Chowk
      [78.165, 30.194], // Airport road village approach
      [78.1805, 30.1945], // Jolly Grant
    ]),
  ];

  // Real OpenStreetMap waterways fetched via Overpass API (Ganga, Song, Rispana, Bindal, Tons, Chandrabhaga)
  const rivers: GeoJsonFeature[] = NATURAL_DATA.waterways.map((w) =>
    makeRiver(w.osmId, w.name, w.waterway, w.coords, 'osm-overpass')
  );

  // Fill remaining regional river spines clearly marked as approximate-corridor where Overpass returned partial segments
  rivers.push(
    makeRiver(
      'ganga-rishikesh',
      'Ganga River (Approx. Spine)',
      'river',
      [
        [78.336, 30.136],
        [78.33, 30.1264],
        [78.319, 30.1255],
        [78.3145, 30.1233],
        [78.308, 30.1155],
        [78.299, 30.1055],
        [78.292, 30.095],
      ],
      'approximate-corridor'
    ),
    makeRiver(
      'song-river',
      'Song River (Approx. Spine)',
      'river',
      [
        [78.1316, 30.3872],
        [78.132, 30.28],
        [78.128, 30.176],
        [78.14, 30.155],
      ],
      'approximate-corridor'
    ),
    makeRiver(
      'rispana-rao-corridor',
      'Rispana River (Approx. Spine)',
      'stream',
      [
        [78.081, 30.365],
        [78.069, 30.334],
        [78.0615, 30.312],
        [78.057, 30.2945], // Under Rispana Bridge
        [78.059, 30.272],
      ],
      'approximate-corridor'
    ),
    makeRiver(
      'bindal-rao-corridor',
      'Bindal River (Approx. Spine)',
      'stream',
      [
        [78.034, 30.352],
        [78.0305, 30.338],
        [78.0278, 30.3278], // Under Bindal Pul
        [78.0265, 30.308],
        [78.031, 30.288],
      ],
      'approximate-corridor'
    )
  );

  return { roads, rivers };
}
