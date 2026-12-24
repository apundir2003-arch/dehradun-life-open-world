import * as THREE from 'three';
import { getTerrainHeight, latLonToWorld } from '../osm/geoProjection';
import { EconomyManager, OwnedPropertyRecord } from './economyManager';
import { ColliderBox } from './player';
import { buildSignboardMesh, disposeOwnedSignboardResources } from './signboards';

export interface FictionalPropertyDef {
  id: string;
  name: string;
  regionName: string;
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  buyPriceInr: number; // Explicitly fictional gameplay price
  rentPriceInr: number; // Explicitly fictional gameplay rent
  rooms: number;
  parkingSlots: number;
  style: 'apartment' | 'villa' | 'cottage';
  description: string;
}

export const FURNITURE_OPTIONS = [
  { id: 'sofa', label: 'Living Room Sofa', costInr: 450 },
  { id: 'desk', label: 'Study Desk & Chair', costInr: 320 },
  { id: 'lamp', label: 'Warm Floor Lamp', costInr: 180 },
  { id: 'rug', label: 'Garhwali Woven Rug', costInr: 220 },
  { id: 'plant', label: 'Indoor Palm Planter', costInr: 140 },
] as const;

function makeProp(raw: Omit<FictionalPropertyDef, 'worldX' | 'worldZ'>): FictionalPropertyDef {
  const pt = latLonToWorld(raw.lat, raw.lon);
  return { ...raw, worldX: pt.x, worldZ: pt.z };
}

/**
 * Step 17: Clearly Fictional In-Game Properties aligned to mapped residential areas across
 * Dehradun, Bhaniyawala, Doiwala, Rishikesh and Mussoorie (never implying real estate listings).
 */
export const FICTIONAL_PROPERTIES: FictionalPropertyDef[] = [
  makeProp({
    id: 'prop-rajpur-flat',
    name: 'Doon Enclave Studio Apartment (Fictional)',
    regionName: 'Dehradun',
    lat: 30.3264,
    lon: 78.0442,
    buyPriceInr: 3200,
    rentPriceInr: 650,
    rooms: 2,
    parkingSlots: 1,
    style: 'apartment',
    description: 'Fictional gameplay 2-room city apartment near Rajpur Road & Clock Tower.',
  }),
  makeProp({
    id: 'prop-bhaniyawala-home',
    name: 'Bhaniyawala Courtyard House (Fictional)',
    regionName: 'Bhaniyawala',
    lat: 30.1878,
    lon: 78.1534,
    buyPriceInr: 2400,
    rentPriceInr: 480,
    rooms: 3,
    parkingSlots: 2,
    style: 'villa',
    description: 'Fictional semi-urban 3-room family home with verandah and open parking.',
  }),
  makeProp({
    id: 'prop-doiwala-cottage',
    name: 'Song Valley Garden Home (Fictional)',
    regionName: 'Doiwala',
    lat: 30.1768,
    lon: 78.1225,
    buyPriceInr: 2100,
    rentPriceInr: 420,
    rooms: 2,
    parkingSlots: 2,
    style: 'villa',
    description: 'Fictional Doiwala valley house near orchard lanes and NH-7.',
  }),
  makeProp({
    id: 'prop-rishikesh-retreat',
    name: 'Tapovan Riverside Retreat (Fictional)',
    regionName: 'Rishikesh',
    lat: 30.1294,
    lon: 78.3228,
    buyPriceInr: 3800,
    rentPriceInr: 780,
    rooms: 2,
    parkingSlots: 1,
    style: 'apartment',
    description: 'Fictional peaceful retreat studio overlooking Rishikesh hills.',
  }),
  makeProp({
    id: 'prop-mussoorie-cottage',
    name: 'Deodar Ridge Pine Cottage (Fictional)',
    regionName: 'Mussoorie',
    lat: 30.4562,
    lon: 78.0846,
    buyPriceInr: 4400,
    rentPriceInr: 920,
    rooms: 3,
    parkingSlots: 1,
    style: 'cottage',
    description: 'Fictional hill-station pine cottage near Mussoorie Mall Road.',
  }),
];

/**
 * Step 17: Player Housing & Real Estate Manager.
 * Renders property markers & enterable furnished interior rooms on demand, supports buy/rent with
 * anti-duplicate guards, furniture customization saved in EconomyManager, and rest/sleep interaction.
 */
export class HousingManager {
  private readonly scene: THREE.Scene;
  private readonly economy: EconomyManager;
  private readonly markerRoot = new THREE.Group();
  private readonly interiorRoot = new THREE.Group();

  private activeInteriorProp: FictionalPropertyDef | null = null;
  private readonly interiorColliders: ColliderBox[] = [];
  private returnOutdoorPos: { x: number; y: number; z: number } | null = null;

  // Isolated high-altitude interior studio coordinate (prevents overlapping outdoor OSM buildings)
  private readonly interiorOrigin = new THREE.Vector3(0, 2600, 0);

  constructor(scene: THREE.Scene, economy: EconomyManager) {
    this.scene = scene;
    this.economy = economy;
    this.scene.add(this.markerRoot);
    this.scene.add(this.interiorRoot);
    this.interiorRoot.visible = false;

    // Place clearly labeled fictional property entrance signboards at each property coordinate
    for (const p of FICTIONAL_PROPERTIES) {
      const gy = getTerrainHeight(p.worldX, p.worldZ);
      const sign = buildSignboardMesh({
        title: p.name.replace(' (Fictional)', ''),
        subtitle: `FICTIONAL PROPERTY · RENT ₹${p.rentPriceInr} / BUY ₹${p.buyPriceInr}`,
        style: 'hotel',
        width: 3.6,
        height: 0.9,
        withPosts: true,
        postHeight: 2.3,
      });
      sign.position.set(p.worldX, gy + 2.45, p.worldZ);
      this.markerRoot.add(sign);
    }
  }

  public getAllProperties(): FictionalPropertyDef[] {
    return FICTIONAL_PROPERTIES;
  }

  public getActiveInteriorProperty(): FictionalPropertyDef | null {
    return this.activeInteriorProp;
  }

  public getNearbyProperty(
    px: number,
    pz: number,
    maxDist = 18
  ): { property: FictionalPropertyDef; distance: number } | null {
    if (this.activeInteriorProp) return null;
    let best: FictionalPropertyDef | null = null;
    let bestD = maxDist;
    for (const p of FICTIONAL_PROPERTIES) {
      const d = Math.hypot(px - p.worldX, pz - p.worldZ);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ? { property: best, distance: Math.round(bestD) } : null;
  }

  public acquireProperty(
    propertyId: string,
    mode: 'owned' | 'rented',
    clockText: string
  ): { ok: boolean; message: string } {
    const def = FICTIONAL_PROPERTIES.find((p) => p.id === propertyId);
    if (!def) return { ok: false, message: 'Property not found.' };

    const existing = this.economy.getPropertyRecord(propertyId);
    if (existing?.mode === 'owned') {
      return { ok: false, message: `You already own ${def.name}.` };
    }
    if (existing?.mode === 'rented' && mode === 'rented') {
      return { ok: false, message: `You are already renting ${def.name}.` };
    }

    const price = mode === 'owned' ? def.buyPriceInr : def.rentPriceInr;
    const tx = this.economy.debit(
      price,
      `${mode === 'owned' ? 'Purchased' : 'Rented'} ${def.name}`,
      clockText
    );
    if (!tx.ok) return tx;

    const record: OwnedPropertyRecord = {
      propertyId,
      mode,
      furniture: existing ? [...existing.furniture] : ['sofa', 'lamp'],
    };
    this.economy.savePropertyRecord(record);
    return {
      ok: true,
      message: `${mode === 'owned' ? 'Bought' : 'Rented'} ${def.name} for ₹${price}! You can now enter & customize it.`,
    };
  }

  public toggleFurniture(
    propertyId: string,
    furnitureId: string,
    clockText: string
  ): { ok: boolean; message: string } {
    const rec = this.economy.getPropertyRecord(propertyId);
    if (!rec) return { ok: false, message: 'Rent or buy this property first.' };
    const opt = FURNITURE_OPTIONS.find((f) => f.id === furnitureId);
    if (!opt) return { ok: false, message: 'Unknown furniture item.' };

    const idx = rec.furniture.indexOf(furnitureId);
    if (idx >= 0) {
      rec.furniture.splice(idx, 1);
      this.economy.savePropertyRecord(rec);
      if (this.activeInteriorProp?.id === propertyId) {
        this.rebuildInteriorScene(this.activeInteriorProp, rec.furniture);
      }
      return { ok: true, message: `Removed ${opt.label} from interior.` };
    }

    const tx = this.economy.debit(opt.costInr, `Furniture: ${opt.label}`, clockText);
    if (!tx.ok) return tx;
    rec.furniture.push(furnitureId);
    this.economy.savePropertyRecord(rec);
    if (this.activeInteriorProp?.id === propertyId) {
      this.rebuildInteriorScene(this.activeInteriorProp, rec.furniture);
    }
    return { ok: true, message: `Placed ${opt.label} (-₹${opt.costInr}).` };
  }

  public enterProperty(
    propertyId: string,
    currentOutdoorPos: { x: number; y: number; z: number }
  ): { ok: boolean; spawnPos?: { x: number; y: number; z: number }; message: string } {
    const def = FICTIONAL_PROPERTIES.find((p) => p.id === propertyId);
    const rec = this.economy.getPropertyRecord(propertyId);
    if (!def || !rec) {
      return { ok: false, message: 'Rent or buy this fictional property before entering.' };
    }

    this.returnOutdoorPos = { ...currentOutdoorPos };
    this.activeInteriorProp = def;
    this.rebuildInteriorScene(def, rec.furniture);
    this.interiorRoot.visible = true;

    return {
      ok: true,
      spawnPos: {
        x: this.interiorOrigin.x,
        y: this.interiorOrigin.y + 0.1,
        z: this.interiorOrigin.z + 3.2,
      },
      message: `Entered ${def.name}. Use Housing panel or door [E] to exit.`,
    };
  }

  public exitProperty(): { x: number; y: number; z: number } | null {
    if (!this.activeInteriorProp) return null;
    this.activeInteriorProp = null;
    this.interiorRoot.visible = false;
    this.clearInteriorMeshes();
    const out = this.returnOutdoorPos || { x: 0, y: getTerrainHeight(0, 16), z: 16 };
    this.returnOutdoorPos = null;
    return out;
  }

  public getInteriorGroundY(): number {
    return this.interiorOrigin.y + 0.1;
  }

  public appendInteriorColliders(outBoxes: ColliderBox[]) {
    if (!this.activeInteriorProp) return;
    for (const b of this.interiorColliders) outBoxes.push(b);
  }

  private rebuildInteriorScene(def: FictionalPropertyDef, furniture: string[]) {
    this.clearInteriorMeshes();
    this.interiorColliders.length = 0;

    const ox = this.interiorOrigin.x;
    const oy = this.interiorOrigin.y;
    const oz = this.interiorOrigin.z;
    this.interiorRoot.position.set(ox, oy, oz);

    const floorMat = new THREE.MeshStandardMaterial({
      color: def.style === 'cottage' ? 0x8a5e3c : 0xe5dfd5,
      roughness: 0.55,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: def.style === 'cottage' ? 0xf2e4cc : 0xf4f1eb,
      roughness: 0.78,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.75 });
    const fabricMat = new THREE.MeshStandardMaterial({ color: 0x2c5e8a, roughness: 0.85 });
    const rugMat = new THREE.MeshStandardMaterial({ color: 0xa63a2b, roughness: 0.92 });
    const plantMat = new THREE.MeshStandardMaterial({ color: 0x2f7a42, roughness: 0.8 });

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      this.interiorRoot.add(m);
    };

    // Room floor, ceiling & 4 walls (12m x 10m spacious studio)
    addBox(12, 0.2, 10, 0, 0, 0, floorMat);
    addBox(12, 0.2, 10, 0, 3.8, 0, wallMat);
    addBox(12, 3.8, 0.3, 0, 1.9, -5, wallMat);
    addBox(12, 3.8, 0.3, 0, 1.9, 5, wallMat);
    addBox(0.3, 3.8, 10, -6, 1.9, 0, wallMat);
    addBox(0.3, 3.8, 10, 6, 1.9, 0, wallMat);

    // Exit door frame on south wall
    addBox(1.4, 2.3, 0.36, 0, 1.15, 4.92, woodMat);

    // Bed (always present for rest/sleep point)
    addBox(2.2, 0.55, 2.6, -4.1, 0.35, -3.1, woodMat);
    addBox(2.0, 0.25, 2.4, -4.1, 0.72, -3.1, fabricMat);

    // Customizable Furniture
    if (furniture.includes('sofa')) {
      addBox(2.8, 0.65, 1.05, 2.8, 0.4, -3.5, fabricMat);
      addBox(2.8, 0.85, 0.25, 2.8, 0.75, -3.95, fabricMat);
    }
    if (furniture.includes('desk')) {
      addBox(1.8, 0.78, 0.9, 4.4, 0.45, 1.2, woodMat);
    }
    if (furniture.includes('rug')) {
      addBox(3.6, 0.04, 2.4, 1.2, 0.12, -0.4, rugMat);
    }
    if (furniture.includes('plant')) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.55, 8), rugMat);
      pot.position.set(-4.8, 0.36, 3.4);
      this.interiorRoot.add(pot);
      const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 1), plantMat);
      leaf.position.set(-4.8, 1.15, 3.4);
      this.interiorRoot.add(leaf);
    }

    const warmLight = new THREE.PointLight(0xffe8c2, furniture.includes('lamp') ? 16 : 10, 22, 1.2);
    warmLight.position.set(0, 3.2, 0);
    this.interiorRoot.add(warmLight);

    // Wall colliders keeping player inside the room
    this.interiorColliders.push(
      { minX: ox - 6.4, maxX: ox + 6.4, minZ: oz - 5.4, maxZ: oz - 4.7, label: 'Interior Wall' },
      { minX: ox - 6.4, maxX: ox + 6.4, minZ: oz + 4.7, maxZ: oz + 5.4, label: 'Interior Wall' },
      { minX: ox - 6.4, maxX: ox - 5.6, minZ: oz - 5.4, maxZ: oz + 5.4, label: 'Interior Wall' },
      { minX: ox + 5.6, maxX: ox + 6.4, minZ: oz - 5.4, maxZ: oz + 5.4, label: 'Interior Wall' }
    );
  }

  private clearInteriorMeshes() {
    while (this.interiorRoot.children.length > 0) {
      const c = this.interiorRoot.children[0];
      this.interiorRoot.remove(c);
      c.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
    }
  }

  public dispose() {
    this.clearInteriorMeshes();
    disposeOwnedSignboardResources(this.markerRoot);
    this.scene.remove(this.markerRoot);
    this.scene.remove(this.interiorRoot);
  }
}
