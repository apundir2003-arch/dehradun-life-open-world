import * as THREE from 'three';
import { latLonToWorld, getTerrainHeight } from '../osm/geoProjection';
import { OsmRegionId } from '../osm/types';
import { ColliderBox, ColliderCircle } from './player';
import { ProceduralTextures } from './textures';
import { buildSignboardMesh, disposeOwnedSignboardResources } from './signboards';

export type LandmarkAccessStatus = 'open' | 'closed' | 'viewpoint';

export interface LandmarkDef {
  id: string;
  name: string;
  regionId: OsmRegionId;
  regionName: string;
  category: string;
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  elevationY: number;
  footprintRadius: number;
  accessStatus: LandmarkAccessStatus;
  accessNote: string;
  enterable: boolean;
  entranceNote: string;
  dataSource: 'osm-verified' | 'verified-coords-approx-model';
  description: string;
  /** Safe spawn offset [dx, dz] when inspecting or fast-travelling to this landmark */
  visitOffset: [number, number];
}

interface ActiveLandmarkInstance {
  def: LandmarkDef;
  group: THREE.Group;
  boxes: ColliderBox[];
  circles: ColliderCircle[];
}

function makeLandmarkDef(
  raw: Omit<LandmarkDef, 'worldX' | 'worldZ' | 'elevationY'>
): LandmarkDef {
  const pt = latLonToWorld(raw.lat, raw.lon);
  const elev = getTerrainHeight(pt.x, pt.z);
  return {
    ...raw,
    worldX: pt.x,
    worldZ: pt.z,
    elevationY: elev,
  };
}

export const UTTARAKHAND_LANDMARKS: LandmarkDef[] = [
  // ================= DEHRADUN (11 LANDMARKS) =================
  makeLandmarkDef({
    id: 'ghanta-ghar',
    name: 'Ghanta Ghar (Clock Tower)',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Historic Monument',
    lat: 30.3243284,
    lon: 78.041866,
    footprintRadius: 12,
    accessStatus: 'open',
    accessNote: 'Public roundabout plaza at the heart of Dehradun (OSM way/1556686564).',
    enterable: false,
    entranceNote: 'Hexagonal six-faced heritage clock tower monument; walkable plaza perimeter.',
    dataSource: 'osm-verified',
    description: 'Iconic six-faced red-brick and cream colonial clock tower anchoring Dehradun.',
    visitOffset: [0, 16],
  }),
  makeLandmarkDef({
    id: 'fri-dehradun',
    name: 'Forest Research Institute (FRI)',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Heritage Institute',
    lat: 30.34367,
    lon: 77.99786,
    footprintRadius: 68,
    accessStatus: 'open',
    accessNote: 'Open campus lawns and Greco-Roman red-brick heritage facade.',
    enterable: true,
    entranceNote: 'Main colonnaded portico entrance ready for future museum interior.',
    dataSource: 'verified-coords-approx-model',
    description: 'Grand 1929 Greco-Roman red-brick palace with central dome, pavilions, and vast lawns.',
    visitOffset: [0, 52],
  }),
  makeLandmarkDef({
    id: 'parade-ground',
    name: 'Parade Ground',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Civic Park & Sports',
    lat: 30.3242807,
    lon: 78.0481467,
    footprintRadius: 56,
    accessStatus: 'open',
    accessNote: 'Open public civic ground & walking track (OSM way/104352315).',
    enterable: false,
    entranceNote: 'Open ceremonial oval, perimeter track, and spectator pavilion.',
    dataSource: 'osm-verified',
    description: 'Central Dehradun public oval hosting parades, sports, and evening walks.',
    visitOffset: [0, 48],
  }),
  makeLandmarkDef({
    id: 'paltan-bazaar',
    name: 'Paltan Bazaar',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Historic Market',
    lat: 30.3204,
    lon: 78.0381,
    footprintRadius: 28,
    accessStatus: 'open',
    accessNote: 'Bustling heritage market gateway and arcaded bazaar promenade.',
    enterable: true,
    entranceNote: 'Shophouse storefronts & archway prepared for future shop interiors.',
    dataSource: 'verified-coords-approx-model',
    description: 'Dehradun’s famous pedestrian market stretching south of Ghanta Ghar.',
    visitOffset: [0, 26],
  }),
  makeLandmarkDef({
    id: 'dehradun-railway-station',
    name: 'Dehradun Railway Station',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Transit Terminal',
    lat: 30.3139,
    lon: 78.0336,
    footprintRadius: 46,
    accessStatus: 'open',
    accessNote: 'Northern Railway terminal concourse, arched facade, and covered platforms.',
    enterable: true,
    entranceNote: 'Main station concourse portal ready for future interior expansion.',
    dataSource: 'verified-coords-approx-model',
    description: 'Historic terminal railway station with sandstone arches, clock pediment, and platform sheds.',
    visitOffset: [0, 38],
  }),
  makeLandmarkDef({
    id: 'isbt-dehradun',
    name: 'ISBT Dehradun',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Bus Terminal',
    lat: 30.28782,
    lon: 77.99803,
    footprintRadius: 44,
    accessStatus: 'open',
    accessNote: 'Inter-State Bus Terminus on Saharanpur Road with sweeping bus bays.',
    enterable: true,
    entranceNote: 'Terminal hall entry bays ready for future transit interior.',
    dataSource: 'verified-coords-approx-model',
    description: 'Curved concrete-and-glass inter-state bus hub serving Garhwal and North India.',
    visitOffset: [0, 40],
  }),
  makeLandmarkDef({
    id: 'robbers-cave',
    name: "Robber's Cave (Guchhupani)",
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Natural Gorge',
    lat: 30.37541,
    lon: 78.05976,
    footprintRadius: 34,
    accessStatus: 'open',
    accessNote: 'Narrow limestone canyon with shallow stream flowing between cliff walls.',
    enterable: false,
    entranceNote: 'Walkable stream corridor flanked by towering layered rock cliffs.',
    dataSource: 'verified-coords-approx-model',
    description: 'Famous narrow river cave formation where a cool mountain stream passes through rock cliffs.',
    visitOffset: [0, 32],
  }),
  makeLandmarkDef({
    id: 'sahastradhara',
    name: 'Sahastradhara',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Waterfalls & Springs',
    lat: 30.38723,
    lon: 78.13161,
    footprintRadius: 36,
    accessStatus: 'open',
    accessNote: 'Thousandfold sulphur spring terraces, stepped cascades, and ropeway pylon.',
    enterable: false,
    entranceNote: 'Open riverside cliff cascades and bathing terraces.',
    dataSource: 'verified-coords-approx-model',
    description: 'Mineral-rich terraced waterfalls along the Baldi River foothills.',
    visitOffset: [0, 34],
  }),
  makeLandmarkDef({
    id: 'tapkeshwar-temple',
    name: 'Tapkeshwar Mahadev Temple',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Temple & Cave Shrine',
    lat: 30.35722,
    lon: 78.01667,
    footprintRadius: 28,
    accessStatus: 'open',
    accessNote: 'Riverside Shiva cave temple with saffron shikhara spires and stepped archway.',
    enterable: true,
    entranceNote: 'Cave shrine threshold ready for future sanctuary interior.',
    dataSource: 'verified-coords-approx-model',
    description: 'Ancient hillside Shiva shrine beside a seasonal stream where water drips inside the cave.',
    visitOffset: [0, 28],
  }),
  makeLandmarkDef({
    id: 'rajpur-road',
    name: 'Rajpur Road Promenade',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'City Boulevard',
    lat: 30.3285,
    lon: 78.0455,
    footprintRadius: 20,
    accessStatus: 'open',
    accessNote: 'Tree-lined arterial boulevard linking Clock Tower northward toward Mussoorie.',
    enterable: false,
    entranceNote: 'Open boulevard with heritage gateway arch and roadside commercial frontages.',
    dataSource: 'osm-verified',
    description: 'Dehradun’s signature commercial and heritage avenue climbing toward Rajpur and the hills.',
    visitOffset: [16, 16],
  }),
  makeLandmarkDef({
    id: 'mall-of-dehradun',
    name: 'Mall of Dehradun',
    regionId: 'dehradun',
    regionName: 'Dehradun',
    category: 'Shopping Mall',
    lat: 30.26688,
    lon: 78.08219,
    footprintRadius: 48,
    accessStatus: 'open',
    accessNote: 'Enterable 2-level glass-atrium shopping mall with escalators, glass elevator, food court & cinema lobby.',
    enterable: true,
    entranceNote: 'Walk straight through the automatic sliding glass doors into the Ground Floor Atrium.',
    dataSource: 'verified-coords-approx-model',
    description: 'Modern enterable 2-storey retail complex with marked parking, escalators, fictional tenants, food court, and multiplex lobby.',
    visitOffset: [0, 34],
  }),

  // ================= BHANIYAWALA, DOIWALA & JOLLY GRANT (3 LANDMARKS) =================
  makeLandmarkDef({
    id: 'jolly-grant-airport',
    name: 'Jolly Grant Airport (Dehradun)',
    regionId: 'jolly-grant',
    regionName: 'Jolly Grant',
    category: 'Airport Terminal',
    lat: 30.1945,
    lon: 78.1805,
    footprintRadius: 72,
    accessStatus: 'open',
    accessNote: 'Garhwali-motif terminal building, ATC control tower, hangar, and runway apron.',
    enterable: true,
    entranceNote: 'Departure forecourt doors prepared for future terminal hall interior.',
    dataSource: 'verified-coords-approx-model',
    description: 'Dehradun’s valley airport featuring sloped Himalayan roofs, ATC tower, and runway strip.',
    visitOffset: [0, 62],
  }),
  makeLandmarkDef({
    id: 'bhaniyawala-chowk',
    name: 'Bhaniyawala Chowk & Market',
    regionId: 'bhaniyawala',
    regionName: 'Bhaniyawala',
    category: 'Town Junction',
    lat: 30.1865,
    lon: 78.1515,
    footprintRadius: 24,
    accessStatus: 'open',
    accessNote: 'Highway junction linking Dehradun, Airport Road, and Rishikesh with local market row.',
    enterable: true,
    entranceNote: 'Local bazaar arcade ready for future village shop interiors.',
    dataSource: 'osm-verified',
    description: 'Active valley crossroads surrounded by real OSM-mapped Bhaniyawala homes and shops.',
    visitOffset: [0, 26],
  }),
  makeLandmarkDef({
    id: 'doiwala-town',
    name: 'Doiwala Town & Song Bridge',
    regionId: 'doiwala',
    regionName: 'Doiwala',
    category: 'Valley Town',
    lat: 30.1755,
    lon: 78.1205,
    footprintRadius: 30,
    accessStatus: 'open',
    accessNote: 'Doiwala sugar-mill town center and nearby Song River bridge crossing.',
    enterable: true,
    entranceNote: 'Town hall & market pavilion ready for future interior expansion.',
    dataSource: 'osm-verified',
    description: 'Historic Doon Valley town along NH-7 with real mapped streets and Song River crossing.',
    visitOffset: [0, 30],
  }),

  // ================= RISHIKESH (5 LANDMARKS — VERIFIED BRIDGE ACCESS) =================
  makeLandmarkDef({
    id: 'ram-jhula',
    name: 'Ram Jhula',
    regionId: 'rishikesh',
    regionName: 'Rishikesh',
    category: 'Suspension Bridge',
    lat: 30.1233,
    lon: 78.3145,
    footprintRadius: 48,
    accessStatus: 'open',
    accessNote: 'OPEN: Operational pedestrian & two-wheeler suspension bridge over the Ganga.',
    enterable: false,
    entranceNote: 'Walkable deck connecting Shivananda Nagar and Swargashram banks.',
    dataSource: 'verified-coords-approx-model',
    description: 'Iconic 1986 twin-tower iron suspension bridge spanning the Ganga in Rishikesh (Open).',
    visitOffset: [-44, 14],
  }),
  makeLandmarkDef({
    id: 'lakshman-jhula',
    name: 'Lakshman Jhula & Bajrang Setu',
    regionId: 'rishikesh',
    regionName: 'Rishikesh',
    category: 'Historic & Modern Bridges',
    lat: 30.1264,
    lon: 78.33,
    footprintRadius: 54,
    accessStatus: 'closed',
    accessNote:
      'LAKSHMAN JHULA: PERMANENTLY CLOSED (barricaded since 2019/2022; viewable from banks). BAJRANG SETU beside it is OPEN.',
    enterable: false,
    entranceNote:
      'Lakshman Jhula approaches are physically barricaded; cross via adjacent Bajrang Setu glass-floor bridge.',
    dataSource: 'verified-coords-approx-model',
    description:
      'Historic 1929 Lakshman Jhula (closed & barricaded) paired with the open modern Bajrang Setu suspension bridge.',
    visitOffset: [-42, 22],
  }),
  makeLandmarkDef({
    id: 'triveni-ghat',
    name: 'Triveni Ghat',
    regionId: 'rishikesh',
    regionName: 'Rishikesh',
    category: 'Sacred River Ghat',
    lat: 30.1055,
    lon: 78.2977,
    footprintRadius: 38,
    accessStatus: 'open',
    accessNote: 'Open riverside stepped ghat, Maha Aarti mandap, and Ganga viewing terrace.',
    enterable: false,
    entranceNote: 'Walkable stone steps descending to the sacred Ganga riverbank.',
    dataSource: 'verified-coords-approx-model',
    description: 'Rishikesh’s most revered bathing ghat famed for its evening Ganga Aarti pavilion.',
    visitOffset: [-28, 22],
  }),
  makeLandmarkDef({
    id: 'tapovan-rishikesh',
    name: 'Tapovan Yoga Enclave',
    regionId: 'rishikesh',
    regionName: 'Rishikesh',
    category: 'Spiritual & Retreat District',
    lat: 30.1302,
    lon: 78.324,
    footprintRadius: 30,
    accessStatus: 'open',
    accessNote: 'Hillside yoga ashram courtyard, terraced hostels, and mountain outlook.',
    enterable: true,
    entranceNote: 'Ashram meditation hall archway ready for future interior.',
    dataSource: 'verified-coords-approx-model',
    description: 'Serene spiritual enclave perched on the western slopes above Lakshman Jhula.',
    visitOffset: [0, 30],
  }),
  makeLandmarkDef({
    id: 'ganga-riverfront',
    name: 'Ganga Riverfront Promenade',
    regionId: 'rishikesh',
    regionName: 'Rishikesh',
    category: 'Riverfront',
    lat: 30.114,
    lon: 78.3055,
    footprintRadius: 34,
    accessStatus: 'open',
    accessNote: 'Open stone embankment, viewing gazebos, and riverside walkway along the Ganga.',
    enterable: false,
    entranceNote: 'Continuous walkable ghat promenade overlooking the turquoise Ganga.',
    dataSource: 'verified-coords-approx-model',
    description: 'Scenic riverside promenade with stone balustrades and lamp-lit pavilions.',
    visitOffset: [-26, 18],
  }),
  makeLandmarkDef({
    id: 'parmarth-niketan',
    name: 'Parmarth Niketan Ashram',
    regionId: 'rishikesh',
    regionName: 'Rishikesh',
    category: 'Sacred Ashram & Ghat',
    lat: 30.1195,
    lon: 78.3106,
    footprintRadius: 38,
    accessStatus: 'open',
    accessNote: 'Renowned Swargashram riverside spiritual ashram, garden courtyard, and Ganga Aarti ghat.',
    enterable: true,
    entranceNote: 'Main arched ashram gateway ready for future prayer hall interior.',
    dataSource: 'verified-coords-approx-model',
    description: 'Iconic saffron-and-cream riverside ashram on the eastern bank of the Ganga in Rishikesh.',
    visitOffset: [-34, 20],
  }),

  // ================= MUSSOORIE (7 LANDMARKS) =================
  makeLandmarkDef({
    id: 'mussoorie-mall-road',
    name: 'Mussoorie Mall Road',
    regionId: 'mussoorie',
    regionName: 'Mussoorie',
    category: 'Hill Station Promenade',
    lat: 30.4548,
    lon: 78.0819,
    footprintRadius: 34,
    accessStatus: 'open',
    accessNote: 'Elevated colonial hill-station promenade with pitched-roof shops and railings.',
    enterable: true,
    entranceNote: 'Colonial promenade storefronts ready for future interior expansion.',
    dataSource: 'osm-verified',
    description: 'The iconic hilltop promenade overlooking the Doon Valley with heritage lamp posts.',
    visitOffset: [0, 28],
  }),
  makeLandmarkDef({
    id: 'library-chowk',
    name: 'Library Chowk (Gandhi Chowk)',
    regionId: 'mussoorie',
    regionName: 'Mussoorie',
    category: 'Heritage Square',
    lat: 30.4602,
    lon: 78.0662,
    footprintRadius: 28,
    accessStatus: 'open',
    accessNote: 'Western gateway to Mall Road featuring the Victorian Mussoorie Library.',
    enterable: true,
    entranceNote: 'Heritage library verandah prepared for future reading-room interior.',
    dataSource: 'verified-coords-approx-model',
    description: 'Historic octagonal Victorian library and roundabout anchoring western Mussoorie.',
    visitOffset: [0, 26],
  }),
  makeLandmarkDef({
    id: 'gun-hill',
    name: 'Gun Hill Point',
    regionId: 'mussoorie',
    regionName: 'Mussoorie',
    category: 'Mountain Viewpoint',
    lat: 30.4593,
    lon: 78.0703,
    footprintRadius: 30,
    accessStatus: 'viewpoint',
    accessNote: 'Second-highest peak of Mussoorie with panoramic deck, ropeway terminal, and historic cannon.',
    enterable: false,
    entranceNote: '360-degree Himalayan viewing deck and cable-car upper station.',
    dataSource: 'verified-coords-approx-model',
    description: 'Elevated mountain summit viewpoint featuring the ropeway station and historic noon cannon.',
    visitOffset: [0, 28],
  }),
  makeLandmarkDef({
    id: 'landour',
    name: 'Landour Cantonment (Char Dukaan)',
    regionId: 'mussoorie',
    regionName: 'Mussoorie',
    category: 'Heritage Hilltop',
    lat: 30.4555,
    lon: 78.1023,
    footprintRadius: 32,
    accessStatus: 'open',
    accessNote: 'Quiet pine-shaded colonial ridge with St. Paul’s stone church and cottages.',
    enterable: true,
    entranceNote: 'Heritage stone chapel & cottage porches ready for future interiors.',
    dataSource: 'verified-coords-approx-model',
    description: 'Tranquil colonial cantonment above Mussoorie with stone church spire and deodar pines.',
    visitOffset: [0, 28],
  }),
  makeLandmarkDef({
    id: 'kempty-falls',
    name: 'Kempty Falls',
    regionId: 'mussoorie',
    regionName: 'Mussoorie',
    category: 'Mountain Waterfall',
    lat: 30.4833,
    lon: 78.0333,
    footprintRadius: 36,
    accessStatus: 'open',
    accessNote: 'Multi-tier mountain waterfall plunging into a rocky turquoise pool.',
    enterable: false,
    entranceNote: 'Viewing bridge and stepped rocky banks facing the main cascade.',
    dataSource: 'verified-coords-approx-model',
    description: 'Famous hillside waterfall cascading down split rocky cliffs north-west of Mussoorie.',
    visitOffset: [0, 34],
  }),
  makeLandmarkDef({
    id: 'camels-back-road',
    name: "Camel's Back Road Viewpoint",
    regionId: 'mussoorie',
    regionName: 'Mussoorie',
    category: 'Scenic Ridge Walk',
    lat: 30.4614,
    lon: 78.075,
    footprintRadius: 28,
    accessStatus: 'viewpoint',
    accessNote: 'Peaceful 3 km hillside promenade named after its distinctive camel-hump rock ridge.',
    enterable: false,
    entranceNote: 'Open stone-parapet ridge walkway with Himalayan sunset benches.',
    dataSource: 'verified-coords-approx-model',
    description: 'Scenic Mussoorie walking loop featuring the natural camel-shaped rock formation and valley views.',
    visitOffset: [0, 24],
  }),
  makeLandmarkDef({
    id: 'company-garden',
    name: 'Company Garden (Municipal Garden)',
    regionId: 'mussoorie',
    regionName: 'Mussoorie',
    category: 'Botanical Park',
    lat: 30.4648,
    lon: 78.0512,
    footprintRadius: 36,
    accessStatus: 'open',
    accessNote: 'Landscaped colonial-era hilltop botanical garden with ornamental pond and pagoda gazebo.',
    enterable: false,
    entranceNote: 'Open floral terraces, Victorian entrance arch, and boating pond promenade.',
    dataSource: 'verified-coords-approx-model',
    description: 'Lush tiered hill garden in Happy Valley with pine slopes, ornamental waterfall, and gazebo.',
    visitOffset: [0, 32],
  }),
];

/**
 * Shared reusable PBR materials for landmarks (disposed once with LandmarkManager)
 */
interface LandmarkMaterials {
  brick: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  sandstone: THREE.MeshStandardMaterial;
  darkStone: THREE.MeshStandardMaterial;
  slateRoof: THREE.MeshStandardMaterial;
  redRoof: THREE.MeshStandardMaterial;
  greenRoof: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  yellowSteel: THREE.MeshStandardMaterial;
  saffron: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  glassFloor: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  foam: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  lawn: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  barricadeRed: THREE.MeshStandardMaterial;
  barricadeYellow: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  all: THREE.Material[];
}

function createLandmarkMaterials(textures: ProceduralTextures): LandmarkMaterials {
  const brick = new THREE.MeshStandardMaterial({ map: textures.brick, roughness: 0.8 });
  const cream = new THREE.MeshStandardMaterial({ map: textures.plaster, roughness: 0.72 });
  const sandstone = new THREE.MeshStandardMaterial({ color: 0xc99c72, roughness: 0.82 });
  const darkStone = new THREE.MeshStandardMaterial({ color: 0x524c47, roughness: 0.88 });
  const slateRoof = new THREE.MeshStandardMaterial({ color: 0x3b4854, roughness: 0.7 });
  const redRoof = new THREE.MeshStandardMaterial({ color: 0x8f3328, roughness: 0.68 });
  const greenRoof = new THREE.MeshStandardMaterial({ color: 0x2a6144, roughness: 0.66 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xc7d0d8, roughness: 0.35, metalness: 0.72 });
  const yellowSteel = new THREE.MeshStandardMaterial({
    color: 0xd9a132,
    roughness: 0.42,
    metalness: 0.45,
  });
  const saffron = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.7 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a63a, roughness: 0.28, metalness: 0.84 });
  const glass = new THREE.MeshStandardMaterial({
    map: textures.facadeGlass,
    emissiveMap: textures.emissiveGlass,
    emissive: new THREE.Color(0xcce6ff),
    emissiveIntensity: 0,
    roughness: 0.22,
    metalness: 0.42,
  });
  const glassFloor = new THREE.MeshStandardMaterial({
    color: 0x9be3f5,
    roughness: 0.14,
    metalness: 0.2,
    transparent: true,
    opacity: 0.68,
  });
  const water = new THREE.MeshStandardMaterial({
    color: 0x2d879c,
    roughness: 0.18,
    metalness: 0.15,
    transparent: true,
    opacity: 0.88,
  });
  const foam = new THREE.MeshStandardMaterial({
    color: 0xe6f6fa,
    roughness: 0.4,
    transparent: true,
    opacity: 0.85,
  });
  const asphalt = new THREE.MeshStandardMaterial({ map: textures.asphalt, roughness: 0.88 });
  const lawn = new THREE.MeshStandardMaterial({ color: 0x3e7538, roughness: 0.92 });
  const rock = new THREE.MeshStandardMaterial({ color: 0x6b6760, roughness: 0.94, flatShading: true });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.85 });
  const barricadeRed = new THREE.MeshStandardMaterial({
    color: 0xc92a2a,
    emissive: 0x450b0b,
    roughness: 0.5,
  });
  const barricadeYellow = new THREE.MeshStandardMaterial({
    color: 0xf0c420,
    emissive: 0x3b2c04,
    roughness: 0.45,
  });
  const pineFoliage = new THREE.MeshStandardMaterial({ color: 0x264d2b, roughness: 0.88 });

  const all: THREE.Material[] = [
    brick,
    cream,
    sandstone,
    darkStone,
    slateRoof,
    redRoof,
    greenRoof,
    steel,
    yellowSteel,
    saffron,
    gold,
    glass,
    glassFloor,
    water,
    foam,
    asphalt,
    lawn,
    rock,
    wood,
    barricadeRed,
    barricadeYellow,
    pineFoliage,
  ];

  return {
    brick,
    cream,
    sandstone,
    darkStone,
    slateRoof,
    redRoof,
    greenRoof,
    steel,
    yellowSteel,
    saffron,
    gold,
    glass,
    glassFloor,
    water,
    foam,
    asphalt,
    lawn,
    rock,
    wood,
    barricadeRed,
    barricadeYellow,
    pineFoliage,
    all,
  };
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCylinder(
  parent: THREE.Group,
  rt: number,
  rb: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function buildSuspensionBridge(
  parent: THREE.Group,
  m: LandmarkMaterials,
  opts: {
    span: number;
    width: number;
    deckY: number;
    towerH: number;
    towerMat: THREE.Material;
    deckMat: THREE.Material;
    cableMat: THREE.Material;
    glassWalkways?: boolean;
    closedBarricades?: boolean;
  }
) {
  const { span, width, deckY, towerH, towerMat, deckMat, cableMat } = opts;
  const half = span / 2;

  // Main deck
  addBox(parent, span, 0.45, width, 0, deckY, 0, deckMat);

  if (opts.glassWalkways) {
    // Bajrang Setu side glass skywalk panels
    addBox(parent, span - 4, 0.14, 1.35, 0, deckY + 0.24, width / 2 + 0.65, m.glassFloor, false);
    addBox(parent, span - 4, 0.14, 1.35, 0, deckY + 0.24, -width / 2 - 0.65, m.glassFloor, false);
  }

  // Twin side railings
  const railZ = opts.glassWalkways ? width / 2 + 1.3 : width / 2 - 0.12;
  addBox(parent, span, 1.1, 0.16, 0, deckY + 0.75, railZ, cableMat, false);
  addBox(parent, span, 1.1, 0.16, 0, deckY + 0.75, -railZ, cableMat, false);

  // Twin suspension towers at east & west banks
  for (const dir of [-1, 1]) {
    const tx = dir * (half - 6);
    addBox(parent, 1.4, towerH, 1.4, tx, towerH / 2, railZ + 0.4, towerMat);
    addBox(parent, 1.4, towerH, 1.4, tx, towerH / 2, -railZ - 0.4, towerMat);
    // Upper crossbeams + heritage arch crown
    addBox(parent, 1.5, 1.2, (railZ + 0.4) * 2 + 1.4, tx, towerH - 1.2, 0, towerMat);
    addBox(parent, 1.3, 0.9, (railZ + 0.4) * 2 + 0.8, tx, deckY + 5.2, 0, towerMat);
    addBox(parent, 2.2, 1.6, 2.2, tx, towerH + 0.9, railZ + 0.4, m.saffron);
    addBox(parent, 2.2, 1.6, 2.2, tx, towerH + 0.9, -railZ - 0.4, m.saffron);

    // Bank approach ramp
    const rampLen = 10;
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.4, width), m.darkStone);
    ramp.position.set(dir * (half + rampLen / 2 - 0.6), deckY / 2, 0);
    ramp.rotation.z = dir * Math.atan2(deckY, rampLen);
    ramp.receiveShadow = true;
    parent.add(ramp);
  }

  // Catenary main suspension cables & vertical hangers
  const segments = 14;
  for (const side of [-1, 1]) {
    const cz = side * (railZ + 0.35);
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const x0 = -(half - 6) + t0 * (span - 12);
      const x1 = -(half - 6) + t1 * (span - 12);
      const sag = (t: number) => {
        const u = (t - 0.5) * 2; // -1..1
        return deckY + 2.4 + (towerH - deckY - 3.0) * u * u;
      };
      const y0 = sag(t0);
      const y1 = sag(t1);
      const segLen = Math.hypot(x1 - x0, y1 - y0);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, segLen, 6), cableMat);
      cable.position.set((x0 + x1) / 2, (y0 + y1) / 2, cz);
      cable.rotation.z = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2;
      parent.add(cable);

      // Vertical suspender rod
      if (i > 0 && i < segments) {
        const rodH = Math.max(0.5, y0 - deckY);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, rodH, 5), cableMat);
        rod.position.set(x0, deckY + rodH / 2, cz);
        parent.add(rod);
      }
    }
  }

  // Closure barricades for permanently closed Lakshman Jhula
  if (opts.closedBarricades) {
    for (const dir of [-1, 1]) {
      const bx = dir * (half - 1.5);
      // Heavy red/yellow striped barrier wall + steel gate + warning posts
      addBox(parent, 0.6, 2.2, width + 1.4, bx, deckY + 1.3, 0, m.barricadeRed);
      addBox(parent, 0.72, 0.45, width + 1.5, bx, deckY + 1.85, 0, m.barricadeYellow);
      addBox(parent, 0.72, 0.45, width + 1.5, bx, deckY + 0.85, 0, m.barricadeYellow);
      // Signboard above barrier
      addBox(parent, 0.2, 1.3, 3.6, bx, deckY + 3.4, 0, m.barricadeRed);
      addBox(parent, 0.24, 0.9, 3.2, bx, deckY + 3.4, 0, m.barricadeYellow);
    }
  }
}

function buildLandmarkGeometry(
  def: LandmarkDef,
  m: LandmarkMaterials
): { group: THREE.Group; boxes: ColliderBox[]; circles: ColliderCircle[] } {
  const group = new THREE.Group();
  group.position.set(def.worldX, def.elevationY, def.worldZ);
  const boxes: ColliderBox[] = [];
  const circles: ColliderCircle[] = [];

  const addWorldBoxCollider = (cx: number, cz: number, w: number, d: number) => {
    boxes.push({
      minX: def.worldX + cx - w / 2,
      maxX: def.worldX + cx + w / 2,
      minZ: def.worldZ + cz - d / 2,
      maxZ: def.worldZ + cz + d / 2,
    });
  };

  switch (def.id) {
    case 'ghanta-ghar': {
      // Ghanta Ghar tower itself is already built at (0,0,0) in world.ts so we never duplicate it!
      break;
    }

    case 'fri-dehradun': {
      // Iconic Greco-Roman Red-Brick Palace (Forest Research Institute)
      // Vast manicured front lawn
      addBox(group, 118, 0.14, 96, 0, 0.07, 10, m.lawn, false);
      // Approach driveway
      addBox(group, 14, 0.18, 50, 0, 0.09, 34, m.asphalt, false);
      // Main grand palace facade (long symmetrical wings + central dome)
      addBox(group, 96, 13, 24, 0, 6.5, -14, m.brick);
      addBox(group, 98, 1.2, 25.4, 0, 13.4, -14, m.cream);
      // Central projecting portico with classical columns
      addBox(group, 24, 15.5, 10, 0, 7.75, -1, m.brick);
      for (let i = -3; i <= 3; i++) {
        addCylinder(group, 0.55, 0.65, 12.5, 10, i * 3.2, 6.5, 4.2, m.cream);
      }
      addBox(group, 25, 1.8, 11, 0, 15.6, -0.5, m.cream);
      // Central dome + cupola
      addCylinder(group, 6.4, 6.8, 3.6, 16, 0, 18.2, -10, m.cream);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(6.2, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        m.brick
      );
      dome.position.set(0, 19.8, -10);
      dome.castShadow = true;
      group.add(dome);
      addCylinder(group, 0.25, 0.35, 3.8, 8, 0, 27.2, -10, m.gold);
      // Twin side wing pavilions & turrets
      for (const sx of [-42, 42]) {
        addBox(group, 16, 16.5, 28, sx, 8.25, -12, m.brick);
        addBox(group, 17, 1.2, 29, sx, 16.8, -12, m.cream);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(7.2, 4.5, 4), m.redRoof);
        cap.position.set(sx, 19.5, -12);
        cap.rotation.y = Math.PI / 4;
        group.add(cap);
      }
      addWorldBoxCollider(0, -14, 98, 28);
      break;
    }

    case 'parade-ground': {
      // Ceremonial grass oval + red running track + spectator pavilion
      addCylinder(group, 48, 48, 0.14, 40, 0, 0.07, 0, m.redRoof, false);
      addCylinder(group, 41, 41, 0.18, 40, 0, 0.09, 0, m.lawn, false);
      // North ceremonial pavilion stand
      addBox(group, 34, 6.5, 10, 0, 3.25, -50, m.cream);
      addBox(group, 36, 0.8, 13, 0, 7.2, -49, m.greenRoof);
      // Flagpole mast
      addCylinder(group, 0.14, 0.22, 16, 8, 0, 8, -42, m.steel);
      addBox(group, 3.6, 2.1, 0.1, 1.8, 14.5, -42, m.saffron, false);
      addWorldBoxCollider(0, -50, 35, 11);
      break;
    }

    case 'paltan-bazaar': {
      // Iconic Paltan Bazaar heritage entrance arch + twin market arcades
      addBox(group, 18, 0.12, 44, 0, 0.06, 0, m.darkStone, false);
      // Heritage Welcome Gate Arch spanning the bazaar street
      addBox(group, 2.8, 9.5, 2.8, -6.5, 4.75, 14, m.cream);
      addBox(group, 2.8, 9.5, 2.8, 6.5, 4.75, 14, m.cream);
      addBox(group, 16.5, 2.6, 3.0, 0, 9.8, 14, m.brick);
      addBox(group, 17.5, 0.9, 3.4, 0, 11.4, 14, m.gold);
      for (const sx of [-6.5, 6.5]) {
        const chhatri = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), m.saffron);
        chhatri.position.set(sx, 11.8, 14);
        group.add(chhatri);
      }
      // Flanking bazaar shophouse rows with awnings
      for (const side of [-1, 1]) {
        addBox(group, 8, 9, 36, side * 12, 4.5, -4, m.sandstone);
        addBox(group, 3.2, 0.35, 36, side * 7.2, 3.6, -4, side < 0 ? m.redRoof : m.greenRoof);
        addWorldBoxCollider(side * 12, -4, 8, 36);
      }
      addWorldBoxCollider(-6.5, 14, 3, 3);
      addWorldBoxCollider(6.5, 14, 3, 3);
      break;
    }

    case 'dehradun-railway-station': {
      // Main station building with sandstone portico, clock gable, and twin railway platform sheds
      addBox(group, 52, 10.5, 16, 0, 5.25, 10, m.sandstone);
      addBox(group, 18, 14.5, 17.5, 0, 7.25, 10.5, m.cream);
      addBox(group, 20, 1.4, 6, 0, 5.2, 20, m.redRoof);
      // Iconic arched dome crest
      const stDome = new THREE.Mesh(new THREE.SphereGeometry(4.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), m.brick);
      stDome.position.set(0, 14.4, 10.5);
      group.add(stDome);
      // Platform canopies & steel rails behind terminal
      for (const pz of [-8, -22]) {
        addBox(group, 64, 0.9, 6.5, 0, 0.45, pz, m.darkStone);
        addBox(group, 58, 0.4, 7.2, 0, 5.4, pz, m.slateRoof);
        for (let px = -24; px <= 24; px += 12) {
          addCylinder(group, 0.2, 0.24, 5.0, 8, px, 2.9, pz, m.steel);
        }
      }
      // Railway tracks
      for (const tz of [-14, -16]) {
        addBox(group, 72, 0.14, 0.2, 0, 0.12, tz, m.steel, false);
      }
      addWorldBoxCollider(0, 10, 52, 17);
      break;
    }

    case 'isbt-dehradun': {
      // Modern sweeping Inter-State Bus Terminus
      addBox(group, 68, 0.14, 64, 0, 0.07, 0, m.asphalt, false);
      addBox(group, 52, 11, 18, 0, 5.5, -14, m.glass);
      addBox(group, 56, 1.5, 22, 0, 11.6, -13, m.cream);
      // Cantilevered bus bay shelter wing
      addBox(group, 54, 0.6, 14, 0, 5.6, 4, m.steel);
      for (let bx = -22; bx <= 22; bx += 11) {
        addCylinder(group, 0.35, 0.4, 5.5, 10, bx, 2.75, 4, m.cream);
      }
      // Entry signage arch
      addBox(group, 22, 1.8, 1.4, 0, 8.2, 24, m.saffron);
      addBox(group, 1.4, 8.5, 1.4, -10.5, 4.25, 24, m.cream);
      addBox(group, 1.4, 8.5, 1.4, 10.5, 4.25, 24, m.cream);
      addWorldBoxCollider(0, -14, 52, 18);
      break;
    }

    case 'robbers-cave': {
      // Narrow dramatic limestone gorge with stream flowing through middle
      addBox(group, 10, 0.16, 60, 0, 0.08, 0, m.water, false);
      for (const side of [-1, 1]) {
        for (let z = -22; z <= 22; z += 11) {
          const h = 15 + Math.abs(Math.sin(z * 0.25)) * 9;
          addBox(group, 12, h, 12, side * 10.5, h / 2, z, m.rock);
        }
        addWorldBoxCollider(side * 10.5, 0, 11, 56);
      }
      // Natural overhanging cave rock bridge halfway through gorge
      addBox(group, 16, 4.8, 14, 0, 11.5, -4, m.rock);
      break;
    }

    case 'sahastradhara': {
      // Tiered mineral cliff waterfalls + plunge pools + ropeway tower
      addCylinder(group, 22, 24, 0.25, 24, 0, 0.12, 8, m.water, false);
      // Stepped limestone cliff walls
      addBox(group, 42, 18, 16, 0, 9, -14, m.rock);
      addBox(group, 34, 10, 12, 0, 5, -4, m.rock);
      // Multiple shimmering waterfall ribbons
      for (const wx of [-12, -4, 4, 11]) {
        addBox(group, 2.8, 17, 1.2, wx, 9, -5.8, m.water, false);
        addBox(group, 3.6, 0.8, 3.2, wx, 0.4, 1.8, m.foam, false);
      }
      // Ropeway pylon on ridge
      addCylinder(group, 0.45, 0.75, 14, 8, 18, 24, -14, m.steel);
      addBox(group, 6, 0.7, 0.7, 18, 30.5, -14, m.yellowSteel);
      addWorldBoxCollider(0, -12, 42, 18);
      break;
    }

    case 'tapkeshwar-temple': {
      // Riverside Shiva cave temple with saffron Shikhara spires and stone torana arch
      addBox(group, 28, 0.6, 26, 0, 0.3, 0, m.darkStone);
      // Rocky hillside backing cave shrine
      addBox(group, 24, 14, 12, 0, 7, -11, m.rock);
      // Temple sanctum & tiered North Indian Shikhara spire
      addBox(group, 11, 6.5, 10, 0, 3.5, -1, m.cream);
      addCylinder(group, 1.8, 4.4, 7.5, 8, 0, 10.5, -1, m.saffron);
      addCylinder(group, 0.4, 1.5, 2.6, 8, 0, 15.2, -1, m.gold);
      // Side mandap pavilion
      addBox(group, 7, 4.2, 7, -9, 2.3, 4, m.saffron);
      const mandapTop = new THREE.Mesh(new THREE.ConeGeometry(4.5, 3.6, 4), m.redRoof);
      mandapTop.position.set(-9, 6.2, 4);
      mandapTop.rotation.y = Math.PI / 4;
      group.add(mandapTop);
      // Welcome arch
      addBox(group, 1.2, 6.2, 1.2, -4.2, 3.2, 12, m.saffron);
      addBox(group, 1.2, 6.2, 1.2, 4.2, 3.2, 12, m.saffron);
      addBox(group, 10.6, 1.6, 1.6, 0, 6.8, 12, m.saffron);
      addWorldBoxCollider(0, -7, 24, 18);
      break;
    }

    case 'rajpur-road': {
      // Heritage Rajpur Road boulevard gateway & shaded divider planters
      addBox(group, 1.8, 8.2, 1.8, -8.5, 4.1, 0, m.cream);
      addBox(group, 1.8, 8.2, 1.8, 8.5, 4.1, 0, m.cream);
      addBox(group, 19.5, 2.0, 2.2, 0, 8.6, 0, m.brick);
      addBox(group, 18, 0.5, 2.6, 0, 9.8, 0, m.gold);
      addWorldBoxCollider(-8.5, 0, 2, 2);
      addWorldBoxCollider(8.5, 0, 2, 2);
      break;
    }

    case 'mall-of-dehradun':
      // Rendered as a full enterable 2-level interior + exterior complex by MallInteriorManager
      break;

    case 'jolly-grant-airport': {
      // Runway & apron strip
      addBox(group, 140, 0.14, 24, 0, 0.07, -42, m.asphalt, false);
      for (let dx = -56; dx <= 56; dx += 14) {
        addBox(group, 6, 0.18, 0.7, dx, 0.1, -42, m.cream, false);
      }
      // Garhwali-inspired Airport Terminal Building
      addBox(group, 64, 10.5, 22, 0, 5.25, 0, m.glass);
      // Sloped Himalayan steel roof wings
      const roof = new THREE.Mesh(new THREE.ConeGeometry(44, 5.5, 4), m.slateRoof);
      roof.scale.set(1.2, 1, 0.52);
      roof.position.set(0, 13.2, 0);
      roof.rotation.y = Math.PI / 4;
      group.add(roof);
      // Entrance canopy
      addBox(group, 34, 0.7, 9, 0, 5.4, 15, m.steel);
      // Air Traffic Control (ATC) Tower
      addCylinder(group, 2.8, 3.8, 22, 10, 42, 11, -10, m.cream);
      addCylinder(group, 5.2, 3.6, 4.2, 10, 42, 24, -10, m.glass);
      addCylinder(group, 5.8, 5.8, 0.8, 10, 42, 26.4, -10, m.redRoof);
      // Aircraft Hangar
      addBox(group, 26, 9, 20, -48, 4.5, -14, m.steel);
      addWorldBoxCollider(0, 0, 64, 22);
      addWorldBoxCollider(42, -10, 8, 8);
      addWorldBoxCollider(-48, -14, 26, 20);
      break;
    }

    case 'bhaniyawala-chowk': {
      // Roundabout junction island + highway overhead gantry + market pavilion
      addCylinder(group, 7.5, 8, 0.5, 24, 0, 0.25, 0, m.darkStone);
      addCylinder(group, 6.8, 6.8, 0.55, 24, 0, 0.3, 0, m.lawn);
      addCylinder(group, 0.35, 0.5, 9, 8, 0, 4.5, 0, m.steel);
      // Highway directional gantry
      addBox(group, 1.0, 7.2, 1.0, -9, 3.6, 14, m.steel);
      addBox(group, 1.0, 7.2, 1.0, 9, 3.6, 14, m.steel);
      addBox(group, 19, 1.6, 0.5, 0, 6.8, 14, m.greenRoof);
      circles.push({ x: def.worldX, z: def.worldZ, radius: 7.8 });
      break;
    }

    case 'doiwala-town': {
      // Doiwala Town Hall & Song River girder bridge nearby
      addBox(group, 22, 8.5, 14, 0, 4.25, -8, m.sandstone);
      addBox(group, 24, 1.0, 16, 0, 8.9, -8, m.redRoof);
      addBox(group, 8, 4.5, 6, 0, 2.25, 2, m.cream);
      // Song River crossing parapet marker
      addBox(group, 28, 1.2, 1.0, 0, 1.1, 18, m.darkStone);
      addWorldBoxCollider(0, -8, 22, 15);
      break;
    }

    case 'ram-jhula': {
      // Ganga river channel beneath bridge
      addBox(group, 76, 0.16, 90, 0, 0.08, 0, m.water, false);
      // OPEN Ram Jhula suspension bridge (walkable across!)
      buildSuspensionBridge(group, m, {
        span: 84,
        width: 4.8,
        deckY: 3.4,
        towerH: 19,
        towerMat: m.cream,
        deckMat: m.steel,
        cableMat: m.steel,
        closedBarricades: false,
      });
      // Suspension bridge tower side legs (bridge deck center remains 100% open)
      for (const tx of [-38, 38]) {
        for (const tz of [-3.3, 3.3]) {
          addWorldBoxCollider(tx, tz, 1.8, 1.8);
        }
      }
      break;
    }

    case 'lakshman-jhula': {
      // Ganga river channel beneath both bridges
      addBox(group, 82, 0.16, 110, 0, 0.08, 0, m.water, false);

      // 1. Historic LAKSHMAN JHULA (PERMANENTLY CLOSED & BARRICADED at z = -12)
      const ljGroup = new THREE.Group();
      ljGroup.position.set(0, 0, -12);
      buildSuspensionBridge(ljGroup, m, {
        span: 82,
        width: 4.0,
        deckY: 3.6,
        towerH: 18,
        towerMat: m.sandstone,
        deckMat: m.darkStone,
        cableMat: m.steel,
        closedBarricades: true,
      });
      group.add(ljGroup);
      // Solid collision barricades preventing crossing Lakshman Jhula (viewable from both banks!)
      addWorldBoxCollider(-39.5, -12, 3.2, 7.5);
      addWorldBoxCollider(39.5, -12, 3.2, 7.5);
      addWorldBoxCollider(0, -12, 76, 5.2);

      // 2. Modern BAJRANG SETU (OPEN glass-floor replacement bridge at z = +16)
      const bsGroup = new THREE.Group();
      bsGroup.position.set(0, 0, 16);
      buildSuspensionBridge(bsGroup, m, {
        span: 86,
        width: 5.0,
        deckY: 3.8,
        towerH: 22,
        towerMat: m.saffron,
        deckMat: m.asphalt,
        cableMat: m.yellowSteel,
        glassWalkways: true,
        closedBarricades: false,
      });
      group.add(bsGroup);
      for (const tx of [-39, 39]) {
        for (const tz of [16 - 3.4, 16 + 3.4]) {
          addWorldBoxCollider(tx, tz, 1.8, 1.8);
        }
      }
      break;
    }

    case 'triveni-ghat': {
      // Wide Ganga riverfront + stepped ghat + ornate Maha Aarti mandap pavilion
      addBox(group, 50, 0.16, 68, 22, 0.08, 0, m.water, false);
      for (let s = 0; s < 5; s++) {
        addBox(group, 4.2, 0.45 * (5 - s), 56, -12 + s * 3.4, 0.22 * (5 - s), 0, m.sandstone);
      }
      // Central Aarti Mandap Pavilion
      addBox(group, 14, 0.8, 14, -18, 2.4, 0, m.cream);
      for (const [px, pz] of [
        [-23, -5],
        [-13, -5],
        [-23, 5],
        [-13, 5],
      ]) {
        addCylinder(group, 0.42, 0.48, 5.6, 10, px, 5.4, pz, m.saffron);
      }
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(10.5, 4.5, 4), m.saffron);
      canopy.position.set(-18, 10.4, 0);
      canopy.rotation.y = Math.PI / 4;
      group.add(canopy);
      addCylinder(group, 0.15, 0.3, 1.8, 8, -18, 13.4, 0, m.gold);
      addWorldBoxCollider(-18, 0, 8, 8);
      break;
    }

    case 'tapovan-rishikesh': {
      // Terraced Yoga Ashram & Meditation Hall
      addBox(group, 28, 9.5, 18, 0, 4.75, -8, m.cream);
      addBox(group, 30, 1.0, 20, 0, 9.8, -8, m.saffron);
      // Rooftop meditation dome
      const yogaDome = new THREE.Mesh(
        new THREE.SphereGeometry(5.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        m.gold
      );
      yogaDome.position.set(0, 10.2, -8);
      group.add(yogaDome);
      // Courtyard terrace
      addBox(group, 34, 0.4, 16, 0, 0.2, 10, m.sandstone);
      addWorldBoxCollider(0, -8, 28, 18);
      break;
    }

    case 'ganga-riverfront': {
      // Scenic stone riverfront embankment + twin viewing gazebos
      addBox(group, 46, 0.16, 66, 20, 0.08, 0, m.water, false);
      addBox(group, 14, 1.8, 60, -8, 0.9, 0, m.sandstone);
      for (const gz of [-16, 16]) {
        addCylinder(group, 4.2, 4.4, 0.4, 8, -8, 2.0, gz, m.cream);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.8, 8), m.saffron);
        roof.position.set(-8, 6.6, gz);
        group.add(roof);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          addCylinder(group, 0.2, 0.22, 3.6, 8, -8 + Math.cos(a) * 3.2, 3.8, gz + Math.sin(a) * 3.2, m.cream);
        }
        circles.push({ x: def.worldX - 8, z: def.worldZ + gz, radius: 3.8, label: 'Ganga Riverfront Gazebo' });
      }
      break;
    }

    case 'mussoorie-mall-road': {
      // Hill-station Mall Road paved promenade, iron railings, and pitched-roof Victorian shops
      addBox(group, 60, 0.2, 14, 0, 0.1, 0, m.darkStone, false);
      // Valley-facing decorative railing
      addBox(group, 60, 1.1, 0.25, 0, 0.65, 6.8, m.steel, false);
      addWorldBoxCollider(0, 6.8, 60, 0.45);
      // Row of colonial sloped-roof hillside shops
      for (let sx = -20; sx <= 20; sx += 14) {
        addBox(group, 12, 8.5, 10, sx, 4.25, -12, m.cream);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(8.8, 3.6, 4), sx === 0 ? m.redRoof : m.greenRoof);
        roof.position.set(sx, 10.3, -12);
        roof.rotation.y = Math.PI / 4;
        group.add(roof);
        addWorldBoxCollider(sx, -12, 12, 10);
      }
      break;
    }

    case 'library-chowk': {
      // Historic Octagonal Mussoorie Victorian Library & Chowk
      addCylinder(group, 16, 16.5, 0.25, 24, 0, 0.12, 0, m.darkStone, false);
      addCylinder(group, 9.5, 10.2, 8.5, 8, 0, 4.4, -8, m.cream);
      const libRoof = new THREE.Mesh(new THREE.ConeGeometry(11.2, 4.5, 8), m.redRoof);
      libRoof.position.set(0, 10.9, -8);
      group.add(libRoof);
      addCylinder(group, 0.25, 0.4, 2.8, 8, 0, 14.4, -8, m.gold);
      // Surrounding pine trees
      for (const [px, pz] of [
        [-14, -12],
        [14, -12],
        [-15, 6],
        [15, 6],
      ]) {
        addCylinder(group, 0.3, 0.45, 5, 6, px, 2.5, pz, m.wood);
        const p1 = new THREE.Mesh(new THREE.ConeGeometry(3.2, 6.5, 7), m.pineFoliage);
        p1.position.set(px, 6.5, pz);
        group.add(p1);
      }
      circles.push({ x: def.worldX, z: def.worldZ - 8, radius: 10.2 });
      break;
    }

    case 'gun-hill': {
      // Panoramic summit viewing platform, ropeway station & historic cannon
      addCylinder(group, 22, 24, 1.2, 24, 0, 0.6, 0, m.darkStone);
      // Ropeway upper terminal house
      addBox(group, 14, 7.5, 10, -8, 4.5, -8, m.cream);
      const stationRoof = new THREE.Mesh(new THREE.ConeGeometry(10.5, 3.2, 4), m.redRoof);
      stationRoof.position.set(-8, 9.8, -8);
      stationRoof.rotation.y = Math.PI / 4;
      group.add(stationRoof);
      // Historic Noon Cannon monument on stone plinth
      addBox(group, 4.2, 1.6, 3.2, 8, 1.8, 4, m.sandstone);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 4.2, 10), m.darkStone);
      barrel.position.set(8, 3.1, 4);
      barrel.rotation.z = Math.PI / 2.2;
      group.add(barrel);
      addWorldBoxCollider(-8, -8, 14, 10);
      addWorldBoxCollider(8, 4, 4.4, 3.4);
      break;
    }

    case 'landour': {
      // St. Paul's Stone Chapel & Pine-shaded Char Dukaan cottages
      addBox(group, 14, 9.5, 22, 0, 4.75, -8, m.darkStone);
      const churchRoof = new THREE.Mesh(new THREE.ConeGeometry(13, 5.2, 4), m.slateRoof);
      churchRoof.position.set(0, 12.0, -8);
      churchRoof.rotation.y = Math.PI / 4;
      group.add(churchRoof);
      // Stone bell-tower spire
      addBox(group, 5, 15, 5, 0, 7.5, 4, m.darkStone);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.6, 8.5, 4), m.slateRoof);
      spire.position.set(0, 19.2, 4);
      spire.rotation.y = Math.PI / 4;
      group.add(spire);
      // Deodar pine grove
      for (const [px, pz] of [
        [-15, -4],
        [-14, 10],
        [15, -6],
        [14, 9],
      ]) {
        addCylinder(group, 0.35, 0.5, 6, 6, px, 3, pz, m.wood);
        const c1 = new THREE.Mesh(new THREE.ConeGeometry(3.8, 8, 7), m.pineFoliage);
        c1.position.set(px, 8, pz);
        group.add(c1);
        const c2 = new THREE.Mesh(new THREE.ConeGeometry(2.8, 6.5, 7), m.pineFoliage);
        c2.position.set(px, 12.2, pz);
        group.add(c2);
      }
      addWorldBoxCollider(0, -6, 15, 26);
      break;
    }

    case 'kempty-falls': {
      // Twin rocky cliff cascade + deep turquoise plunge pool + viewing bridge
      addCylinder(group, 22, 22, 0.25, 24, 0, 0.12, 8, m.water, false);
      addBox(group, 44, 24, 18, 0, 12, -16, m.rock);
      addBox(group, 18, 12, 12, -14, 6, -4, m.rock);
      addBox(group, 18, 12, 12, 14, 6, -4, m.rock);
      // Main twin waterfall sheets + mist foam
      addBox(group, 7.5, 22, 1.5, -2.5, 11.2, -6.5, m.water, false);
      addBox(group, 5.5, 20, 1.5, 5.5, 10.2, -6.5, m.water, false);
      addBox(group, 15, 0.9, 5.5, 1, 0.45, -2, m.foam, false);
      // Viewing footbridge across downstream pool
      addBox(group, 24, 0.45, 3.2, 0, 1.8, 18, m.wood);
      addWorldBoxCollider(0, -15, 44, 18);
      break;
    }

    case 'parmarth-niketan': {
      // Iconic Swargashram cream-and-saffron riverside ashram & stepped Ganga Aarti ghat
      addBox(group, 28, 0.4, 24, 0, 0.2, 0, m.sandstone, false);
      // Main 2-storey arched ashram hall
      addBox(group, 24, 9.5, 13, 6, 4.75, -6, m.cream);
      addBox(group, 25, 0.7, 14, 6, 9.8, -6, m.saffron);
      // Central saffron ceremonial dome
      const mainDome = new THREE.Mesh(new THREE.ConeGeometry(4.2, 5.5, 8), m.saffron);
      mainDome.position.set(6, 12.8, -6);
      group.add(mainDome);
      addCylinder(group, 0.2, 0.35, 2.2, 8, 6, 16.2, -6, m.gold);
      // Arched entrance gateway facing the riverfront
      addBox(group, 2.2, 6.2, 2.2, -8, 3.1, 4, m.cream);
      addBox(group, 2.2, 6.2, 2.2, -8, 3.1, -4, m.cream);
      addBox(group, 2.8, 1.8, 10.8, -8, 6.8, 0, m.saffron);
      // Stepped bathing ghat descending toward west Ganga bank
      for (let s = 0; s < 5; s++) {
        addBox(group, 2.4, 0.36, 22, -14 - s * 1.9, 0.9 - s * 0.16, 0, m.sandstone, false);
      }
      // Courtyard meditation mandap
      for (const [px, pz] of [
        [-2, 7],
        [4, 7],
        [-2, 12],
        [4, 12],
      ]) {
        addCylinder(group, 0.26, 0.3, 4.2, 8, px, 2.1, pz, m.cream);
      }
      const mandapRoof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.4, 4), m.saffron);
      mandapRoof.position.set(1, 5.2, 9.5);
      mandapRoof.rotation.y = Math.PI / 4;
      group.add(mandapRoof);
      addWorldBoxCollider(6, -6, 24, 13);
      break;
    }

    case 'camels-back-road': {
      // Scenic stone-parapet ridge walk with natural camel-hump rock outcrop & heritage lamps
      addBox(group, 34, 0.35, 8.5, 0, 0.18, 0, m.darkStone, false);
      // Low stone viewpoint parapet along north valley edge
      addBox(group, 34, 1.15, 0.65, 0, 0.72, -4.1, m.sandstone);
      // Iconic twin-hump camel rock formation rising behind the trail
      const hump1 = new THREE.Mesh(new THREE.DodecahedronGeometry(6.8, 1), m.rock);
      hump1.scale.set(1.2, 1.0, 0.85);
      hump1.position.set(-5, 5.2, -12);
      hump1.castShadow = true;
      group.add(hump1);
      const hump2 = new THREE.Mesh(new THREE.DodecahedronGeometry(5.2, 1), m.rock);
      hump2.scale.set(1.1, 0.95, 0.85);
      hump2.position.set(5.5, 4.0, -11.5);
      hump2.castShadow = true;
      group.add(hump2);
      // Timber viewpoint benches & Himalayan deodar pines
      for (const bx of [-9, 0, 9]) {
        addBox(group, 2.6, 0.65, 0.9, bx, 0.55, -2.5, m.wood);
      }
      for (const [px, pz] of [
        [-15, -6],
        [15, -6],
      ]) {
        addCylinder(group, 0.3, 0.45, 5.5, 6, px, 2.75, pz, m.wood);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4, 7.2, 7), m.pineFoliage);
        cone.position.set(px, 7.6, pz);
        group.add(cone);
      }
      addWorldBoxCollider(0, -12, 22, 11);
      break;
    }

    case 'company-garden': {
      // Tiered Victorian hill-station botanical garden with pond, pagoda gazebo & arch
      addCylinder(group, 26, 27, 0.3, 28, 0, 0.15, 0, m.lawn, false);
      // Ornamental boating pond
      addCylinder(group, 11.5, 11.5, 0.34, 24, 0, 0.2, -2, m.water, false);
      // Central octagonal garden pagoda gazebo
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        addCylinder(group, 0.18, 0.2, 3.8, 6, Math.sin(a) * 3.2, 2.2, -2 + Math.cos(a) * 3.2, m.cream);
      }
      addCylinder(group, 4.0, 4.2, 0.45, 6, 0, 0.45, -2, m.sandstone);
      const pagodaRoof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2.6, 6), m.redRoof);
      pagodaRoof.position.set(0, 5.3, -2);
      group.add(pagodaRoof);
      // Victorian entrance archway on south walkway
      addBox(group, 1.5, 5.4, 1.5, -4.5, 2.7, 17, m.brick);
      addBox(group, 1.5, 5.4, 1.5, 4.5, 2.7, 17, m.brick);
      addBox(group, 11.2, 1.4, 1.8, 0, 5.9, 17, m.cream);
      // Ornamental hillside pine border
      for (const [px, pz] of [
        [-19, -12],
        [19, -12],
        [-20, 8],
        [20, 8],
      ]) {
        addCylinder(group, 0.3, 0.42, 4.8, 6, px, 2.4, pz, m.wood);
        const pine = new THREE.Mesh(new THREE.ConeGeometry(3.1, 6.8, 7), m.pineFoliage);
        pine.position.set(px, 6.8, pz);
        group.add(pine);
      }
      circles.push({ x: def.worldX, z: def.worldZ - 2, radius: 4.5 });
      break;
    }
  }

  // Mount a crisp, readable 3D architectural heritage signboard facing the visitor approach
  // Placed cleanly beside the approach path so it never blocks movement or overlaps the player.
  const approachX = def.visitOffset[0] * 0.48;
  const approachZ = def.visitOffset[1] * 0.48;
  const signAngle = Math.atan2(def.visitOffset[0], def.visitOffset[1]);
  const signStyle = def.accessStatus === 'closed' ? 'closed' : 'landmark';
  const signSubtitle =
    def.id === 'lakshman-jhula'
      ? 'LAKSHMAN JHULA CLOSED · USE BAJRANG SETU'
      : `${def.regionName} · ${def.category}`;
  const signboard = buildSignboardMesh({
    title: def.name,
    subtitle: signSubtitle,
    style: signStyle,
    width: 5.4,
    height: 1.55,
    withPosts: true,
    postHeight: 2.35,
  });
  // Offset slightly to the right of the direct approach axis so the path stays 100% open
  const perpX = Math.cos(signAngle) * 4.2;
  const perpZ = -Math.sin(signAngle) * 4.2;
  signboard.position.set(approachX + perpX, 2.55, approachZ + perpZ);
  signboard.rotation.y = signAngle;
  group.add(signboard);

  return { group, boxes, circles };
}

export class LandmarkManager {
  private readonly scene: THREE.Scene;
  private readonly materials: LandmarkMaterials;
  private readonly active = new Map<string, ActiveLandmarkInstance>();
  private readonly streamRadius = 1550;

  constructor(scene: THREE.Scene, textures: ProceduralTextures) {
    this.scene = scene;
    this.materials = createLandmarkMaterials(textures);
  }

  public getEmissiveMaterials(): THREE.MeshStandardMaterial[] {
    return [this.materials.glass];
  }

  public getAllLandmarks(): LandmarkDef[] {
    return UTTARAKHAND_LANDMARKS;
  }

  public getLandmarkById(id: string): LandmarkDef | undefined {
    return UTTARAKHAND_LANDMARKS.find((l) => l.id === id);
  }

  public update(playerX: number, playerZ: number) {
    for (const def of UTTARAKHAND_LANDMARKS) {
      if (def.id === 'ghanta-ghar') continue; // Built permanently in world.ts
      const dist = Math.hypot(playerX - def.worldX, playerZ - def.worldZ);
      const isLoaded = this.active.has(def.id);

      if (dist <= this.streamRadius && !isLoaded) {
        const built = buildLandmarkGeometry(def, this.materials);
        this.scene.add(built.group);
        this.active.set(def.id, {
          def,
          group: built.group,
          boxes: built.boxes,
          circles: built.circles,
        });
      } else if (dist > this.streamRadius + 250 && isLoaded) {
        const inst = this.active.get(def.id)!;
        this.disposeInstance(inst);
        this.active.delete(def.id);
      }
    }
  }

  public appendActiveColliders(
    playerX: number,
    playerZ: number,
    outBoxes: ColliderBox[],
    outCircles: ColliderCircle[]
  ) {
    for (const inst of this.active.values()) {
      if (Math.hypot(playerX - inst.def.worldX, playerZ - inst.def.worldZ) > 220) continue;
      for (const b of inst.boxes) outBoxes.push(b);
      for (const c of inst.circles) outCircles.push(c);
    }
  }

  public getNearbyLandmark(
    playerX: number,
    playerZ: number,
    maxDistance = 85
  ): { landmark: LandmarkDef; distance: number } | null {
    let best: LandmarkDef | null = null;
    let bestDist = Infinity;

    for (const def of UTTARAKHAND_LANDMARKS) {
      const dist = Math.hypot(playerX - def.worldX, playerZ - def.worldZ);
      const triggerRange = Math.max(maxDistance, def.footprintRadius + 24);
      if (dist <= triggerRange && dist < bestDist) {
        best = def;
        bestDist = dist;
      }
    }

    return best ? { landmark: best, distance: Math.round(bestDist) } : null;
  }

  public getActiveCount(): number {
    // Include Ghanta Ghar which is always present
    return this.active.size + 1;
  }

  private disposeInstance(inst: ActiveLandmarkInstance) {
    this.scene.remove(inst.group);
    disposeOwnedSignboardResources(inst.group);
    inst.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
  }

  public dispose() {
    for (const inst of this.active.values()) {
      this.disposeInstance(inst);
    }
    this.active.clear();
    for (const mat of this.materials.all) {
      mat.dispose();
    }
  }
}
