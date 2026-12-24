import { IndexedPoi } from './osmWorldManager';
import { latLonToWorld } from '../osm/geoProjection';

export type ShopCategory =
  | 'supermarket'
  | 'grocery'
  | 'clothing'
  | 'mobile'
  | 'cafe'
  | 'restaurant'
  | 'hotel'
  | 'pharmacy'
  | 'hospital'
  | 'fuel'
  | 'garage'
  | 'barber'
  | 'cinema'
  | 'general';

export interface ShopMenuItem {
  id: string;
  name: string;
  priceInr: number; // Explicitly fictional gameplay price in ₹
  category: 'food' | 'drink' | 'health' | 'fuel' | 'gear' | 'service' | 'ticket';
  description: string;
  energyRestore?: number;
  staminaRestore?: number;
  fuelLiters?: number;
  repairAmount?: number;
  consumable: boolean;
}

export interface InteractiveBusiness {
  id: string;
  name: string;
  category: ShopCategory;
  x: number;
  z: number;
  regionId: string;
  /** True ONLY when backed by a verified named OSM POI; false for clearly fictional stalls/mall tenants */
  isVerifiedOsm: boolean;
  sourceLabel: string;
  /** Configured in-game hours (NOT real-world live opening hours) */
  openHour: number;
  closeHour: number;
  is24Hours?: boolean;
  items: ShopMenuItem[];
}

export interface InventoryItem {
  itemId: string;
  name: string;
  category: ShopMenuItem['category'];
  quantity: number;
  energyRestore?: number;
  staminaRestore?: number;
  fuelLiters?: number;
  consumable: boolean;
}

export interface WalletTransaction {
  id: string;
  timestamp: string;
  label: string;
  amount: number; // positive = income/reward, negative = expense
  balanceAfter: number;
}

export interface OwnedPropertyRecord {
  propertyId: string;
  mode: 'owned' | 'rented';
  furniture: string[];
}

export interface EconomySaveState {
  version: number;
  balanceInr: number;
  energy: number; // 0..100 optional player energy
  inventory: InventoryItem[];
  transactions: WalletTransaction[];
  completedCleanMissions: string[];
  cleanedLitterCount: number;
  properties: OwnedPropertyRecord[];
  vehicleFuelById: Record<string, number>;
  wantedStars: number;
}

const SAVE_KEY = 'dehradun_life_economy_v2';

const CATALOG_BY_CATEGORY: Record<ShopCategory, ShopMenuItem[]> = {
  cafe: [
    {
      id: 'masala-chai',
      name: 'Garhwali Masala Chai',
      priceInr: 25,
      category: 'drink',
      description: 'Hot spiced tea (fictional price). Restores +22 energy & +35 stamina.',
      energyRestore: 22,
      staminaRestore: 35,
      consumable: true,
    },
    {
      id: 'bun-maska',
      name: 'Bun Maska & Samosa',
      priceInr: 45,
      category: 'food',
      description: 'Classic Dehradun tea-stall snack. Restores +32 energy.',
      energyRestore: 32,
      staminaRestore: 20,
      consumable: true,
    },
    {
      id: 'cold-coffee',
      name: 'Himalayan Cold Coffee',
      priceInr: 95,
      category: 'drink',
      description: 'Chilled cafe brew. Restores +30 energy & +50 stamina.',
      energyRestore: 30,
      staminaRestore: 50,
      consumable: true,
    },
  ],
  restaurant: [
    {
      id: 'garhwali-thali',
      name: 'Uttarakhand Veg Thali',
      priceInr: 180,
      category: 'food',
      description: 'Hearty valley meal. Restores +65 energy & +40 stamina.',
      energyRestore: 65,
      staminaRestore: 40,
      consumable: true,
    },
    {
      id: 'veg-momos',
      name: 'Steamed Hill Momos (8 pcs)',
      priceInr: 80,
      category: 'food',
      description: 'Popular Doon & Mussoorie street snack. Restores +38 energy.',
      energyRestore: 38,
      staminaRestore: 25,
      consumable: true,
    },
    {
      id: 'sweet-bal-mithai',
      name: 'Bal Mithai Box',
      priceInr: 140,
      category: 'food',
      description: 'Traditional Uttarakhand sweet box. Restores +45 energy.',
      energyRestore: 45,
      staminaRestore: 30,
      consumable: true,
    },
  ],
  supermarket: [
    {
      id: 'water-bottle',
      name: 'Mineral Water (1L)',
      priceInr: 20,
      category: 'drink',
      description: 'Hydration on hill walks. Restores +18 energy & +40 stamina.',
      energyRestore: 18,
      staminaRestore: 40,
      consumable: true,
    },
    {
      id: 'grocery-pack',
      name: 'Daily Grocery Basket',
      priceInr: 260,
      category: 'food',
      description: 'Fruits, biscuits & snacks for long rides. Restores +55 energy.',
      energyRestore: 55,
      staminaRestore: 35,
      consumable: true,
    },
    {
      id: 'reusable-tote',
      name: 'Cloth Carry Bag',
      priceInr: 60,
      category: 'gear',
      description: 'Eco-friendly market tote bag.',
      consumable: false,
    },
  ],
  grocery: [
    {
      id: 'water-bottle',
      name: 'Mineral Water (1L)',
      priceInr: 20,
      category: 'drink',
      description: 'Hydration on foot. Restores +18 energy & +40 stamina.',
      energyRestore: 18,
      staminaRestore: 40,
      consumable: true,
    },
    {
      id: 'fruit-pack',
      name: 'Fresh Doon Litchi & Fruit Pack',
      priceInr: 110,
      category: 'food',
      description: 'Seasonal local orchard fruit. Restores +40 energy.',
      energyRestore: 40,
      staminaRestore: 30,
      consumable: true,
    },
  ],
  clothing: [
    {
      id: 'hill-jacket',
      name: 'Mussoorie Fleece Jacket',
      priceInr: 850,
      category: 'gear',
      description: 'Warm hill-station jacket (fictional gameplay price).',
      consumable: false,
    },
    {
      id: 'walking-shoes',
      name: 'Trail Walking Shoes',
      priceInr: 1150,
      category: 'gear',
      description: 'Sturdy footwear for Doon Valley & Mussoorie trails.',
      consumable: false,
    },
  ],
  mobile: [
    {
      id: 'power-bank',
      name: 'Portable Power Bank',
      priceInr: 790,
      category: 'gear',
      description: 'Keep your Uttarakhand navigation map charged.',
      consumable: false,
    },
    {
      id: 'sim-pack',
      name: 'Prepaid Valley Data Pack',
      priceInr: 249,
      category: 'service',
      description: 'Fictional gameplay mobile recharge voucher.',
      consumable: false,
    },
  ],
  pharmacy: [
    {
      id: 'first-aid-kit',
      name: 'First-Aid & ORS Kit',
      priceInr: 120,
      category: 'health',
      description: 'Restores +60 energy & full stamina recovery.',
      energyRestore: 60,
      staminaRestore: 100,
      consumable: true,
    },
  ],
  hospital: [
    {
      id: 'clinic-checkup',
      name: 'Outpatient Wellness Checkup',
      priceInr: 200,
      category: 'health',
      description: 'Full energy & stamina restoration (fictional gameplay fee).',
      energyRestore: 100,
      staminaRestore: 100,
      consumable: true,
    },
  ],
  hotel: [
    {
      id: 'hotel-rest',
      name: 'Day Lounge Refresh & Tea',
      priceInr: 350,
      category: 'service',
      description: 'Rest & refresh completely (+100 energy & stamina).',
      energyRestore: 100,
      staminaRestore: 100,
      consumable: true,
    },
  ],
  fuel: [
    {
      id: 'fuel-topup-10',
      name: 'Petrol / Fuel Top-Up (+25%)',
      priceInr: 240,
      category: 'fuel',
      description: 'Refuels active/nearby vehicle by +25% (fictional gameplay rate).',
      fuelLiters: 25,
      consumable: true,
    },
    {
      id: 'fuel-full-tank',
      name: 'Full Tank Refuel (+100%)',
      priceInr: 880,
      category: 'fuel',
      description: 'Fills active/nearby vehicle tank to 100%.',
      fuelLiters: 100,
      consumable: true,
    },
    {
      id: 'jerry-can',
      name: 'Spare Emergency Fuel Can',
      priceInr: 320,
      category: 'fuel',
      description: 'Stored in inventory; use anytime to add +35% fuel to a vehicle.',
      fuelLiters: 35,
      consumable: true,
    },
  ],
  garage: [
    {
      id: 'vehicle-repair',
      name: 'Full Body & Engine Repair',
      priceInr: 450,
      category: 'service',
      description: 'Restores active/nearby vehicle integrity to 100%.',
      repairAmount: 100,
      consumable: true,
    },
    {
      id: 'puncture-fix',
      name: 'Quick Tyre & Brake Service',
      priceInr: 150,
      category: 'service',
      description: 'Restores +40% vehicle integrity.',
      repairAmount: 40,
      consumable: true,
    },
  ],
  barber: [
    {
      id: 'haircut-groom',
      name: 'Classic Haircut & Grooming',
      priceInr: 120,
      category: 'service',
      description: 'Fresh look in Dehradun (+25 energy boost).',
      energyRestore: 25,
      consumable: true,
    },
  ],
  cinema: [
    {
      id: 'cinema-ticket',
      name: 'Valley Multiplex Ticket & Popcorn',
      priceInr: 320,
      category: 'ticket',
      description: 'Fictional mall cinema ticket & snack combo (+45 energy).',
      energyRestore: 45,
      consumable: true,
    },
  ],
  general: [
    {
      id: 'masala-chai',
      name: 'Local Chai & Biscuit',
      priceInr: 25,
      category: 'drink',
      description: 'Quick refresher (+20 energy & +30 stamina).',
      energyRestore: 20,
      staminaRestore: 30,
      consumable: true,
    },
    {
      id: 'water-bottle',
      name: 'Bottled Water',
      priceInr: 20,
      category: 'drink',
      description: 'Hydration (+18 energy & +40 stamina).',
      energyRestore: 18,
      staminaRestore: 40,
      consumable: true,
    },
  ],
};

function mapOsmPoiToShopCategory(poi: IndexedPoi): ShopCategory {
  const k = poi.kind.toLowerCase();
  const n = poi.name.toLowerCase();
  if (poi.mapCategory === 'fuel') return 'fuel';
  if (k === 'pharmacy' || n.includes('medical') || n.includes('chemist')) return 'pharmacy';
  if (poi.mapCategory === 'hospital') return 'hospital';
  if (poi.mapCategory === 'hotel') return 'hotel';
  if (k === 'cafe' || n.includes('cafe') || n.includes('coffee') || n.includes('chai')) return 'cafe';
  if (poi.mapCategory === 'restaurant') return 'restaurant';
  if (k === 'supermarket' || n.includes('mart') || n.includes('supermarket')) return 'supermarket';
  if (k === 'convenience' || k === 'greengrocer' || n.includes('grocery') || n.includes('kirana')) {
    return 'grocery';
  }
  if (k === 'clothes' || k === 'shoes' || k === 'fashion' || n.includes('garment') || n.includes('shoe')) {
    return 'clothing';
  }
  if (k === 'mobile_phone' || k === 'electronics' || n.includes('mobile') || n.includes('telecom')) {
    return 'mobile';
  }
  if (k === 'car_repair' || k === 'motorcycle_repair' || n.includes('garage') || n.includes('motor')) {
    return 'garage';
  }
  if (k === 'hairdresser' || k === 'beauty' || n.includes('salon') || n.includes('barber')) {
    return 'barber';
  }
  return 'general';
}

function defaultHoursForCategory(cat: ShopCategory): { open: number; close: number; is24?: boolean } {
  switch (cat) {
    case 'hospital':
    case 'fuel':
      return { open: 0, close: 24, is24: true };
    case 'hotel':
      return { open: 0, close: 24, is24: true };
    case 'cafe':
    case 'restaurant':
      return { open: 7, close: 23 };
    case 'cinema':
      return { open: 10, close: 23.5 };
    case 'pharmacy':
      return { open: 7.5, close: 22.5 };
    default:
      return { open: 8.5, close: 21.5 };
  }
}

export class EconomyManager {
  private state: EconomySaveState;
  private businesses: InteractiveBusiness[] = [];
  private lastTxMs = 0;
  private lastTxLabel = '';

  constructor() {
    this.state = this.loadState();
    this.seedFictionalFallbackBusinesses();
  }

  private createDefaultState(): EconomySaveState {
    return {
      version: 2,
      balanceInr: 4500,
      energy: 100,
      inventory: [
        {
          itemId: 'water-bottle',
          name: 'Mineral Water (1L)',
          category: 'drink',
          quantity: 2,
          energyRestore: 18,
          staminaRestore: 40,
          consumable: true,
        },
      ],
      transactions: [
        {
          id: 'tx-init',
          timestamp: '08:30',
          label: 'Starting Explorer Wallet',
          amount: 4500,
          balanceAfter: 4500,
        },
      ],
      completedCleanMissions: [],
      cleanedLitterCount: 0,
      properties: [],
      vehicleFuelById: {},
      wantedStars: 0,
    };
  }

  private loadState(): EconomySaveState {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return this.createDefaultState();
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return this.createDefaultState();
      const parsed = JSON.parse(raw) as Partial<EconomySaveState>;
      if (typeof parsed.balanceInr !== 'number' || !Number.isFinite(parsed.balanceInr)) {
        return this.createDefaultState();
      }
      return {
        ...this.createDefaultState(),
        ...parsed,
        balanceInr: Math.max(0, Math.round(parsed.balanceInr)),
        energy: Math.max(0, Math.min(100, parsed.energy ?? 100)),
        inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions.slice(0, 40) : [],
        completedCleanMissions: Array.isArray(parsed.completedCleanMissions)
          ? parsed.completedCleanMissions
          : [],
        properties: Array.isArray(parsed.properties) ? parsed.properties : [],
        vehicleFuelById: parsed.vehicleFuelById || {},
      };
    } catch {
      return this.createDefaultState();
    }
  }

  public save() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  public getState(): EconomySaveState {
    return {
      ...this.state,
      inventory: this.state.inventory.map((i) => ({ ...i })),
      transactions: this.state.transactions.map((t) => ({ ...t })),
      properties: this.state.properties.map((p) => ({ ...p, furniture: [...p.furniture] })),
      vehicleFuelById: { ...this.state.vehicleFuelById },
    };
  }

  public setEnergy(energy: number) {
    this.state.energy = Math.max(5, Math.min(100, energy));
  }

  public drainEnergy(amount: number) {
    this.state.energy = Math.max(5, this.state.energy - amount);
  }

  public setVehicleFuel(vehicleId: string, fuelPct: number) {
    this.state.vehicleFuelById[vehicleId] = Math.max(0, Math.min(100, Math.round(fuelPct)));
  }

  public getSavedVehicleFuel(vehicleId: string): number | undefined {
    return this.state.vehicleFuelById[vehicleId];
  }

  public setWantedStars(stars: number) {
    this.state.wantedStars = Math.max(0, Math.min(3, stars));
    this.save();
  }

  public recordCleanlinessReward(missionId: string | null, rewardInr: number, label: string, clockText: string) {
    if (missionId && this.state.completedCleanMissions.includes(missionId)) return;
    if (missionId) this.state.completedCleanMissions.push(missionId);
    this.state.cleanedLitterCount++;
    this.credit(rewardInr, label, clockText);
  }

  public credit(amount: number, label: string, clockText = '12:00'): { ok: boolean; message: string } {
    if (amount <= 0) return { ok: false, message: 'Invalid credit amount.' };
    this.state.balanceInr = Math.round(this.state.balanceInr + amount);
    this.state.transactions.unshift({
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: clockText.slice(0, 5),
      label,
      amount: Math.round(amount),
      balanceAfter: this.state.balanceInr,
    });
    if (this.state.transactions.length > 40) this.state.transactions.length = 40;
    this.save();
    return { ok: true, message: `+₹${Math.round(amount)} received (${label})` };
  }

  public debit(amount: number, label: string, clockText = '12:00'): { ok: boolean; message: string } {
    const now = Date.now();
    // Anti-double-click / rapid duplicate exploit guard (250ms cooldown on identical transaction)
    if (label === this.lastTxLabel && now - this.lastTxMs < 250) {
      return { ok: false, message: 'Duplicate transaction blocked — please wait a moment.' };
    }
    const cost = Math.round(amount);
    if (cost <= 0) return { ok: false, message: 'Invalid amount.' };
    if (this.state.balanceInr < cost) {
      return {
        ok: false,
        message: `Insufficient balance: need ₹${cost}, wallet has ₹${this.state.balanceInr}.`,
      };
    }
    this.lastTxMs = now;
    this.lastTxLabel = label;
    this.state.balanceInr -= cost;
    this.state.transactions.unshift({
      id: `tx-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: clockText.slice(0, 5),
      label,
      amount: -cost,
      balanceAfter: this.state.balanceInr,
    });
    if (this.state.transactions.length > 40) this.state.transactions.length = 40;
    this.save();
    return { ok: true, message: `Paid ₹${cost} for ${label}` };
  }

  public purchaseItem(
    business: InteractiveBusiness,
    item: ShopMenuItem,
    gameHour: number,
    clockText: string
  ): {
    ok: boolean;
    message: string;
    immediateEffect?: { fuelLiters?: number; repairAmount?: number; energyRestore?: number; staminaRestore?: number };
  } {
    if (!this.isBusinessOpen(business, gameHour)) {
      return {
        ok: false,
        message: `${business.name} is currently closed (game hours ${this.formatHours(business)}).`,
      };
    }

    const tx = this.debit(item.priceInr, `${item.name} @ ${business.name}`, clockText);
    if (!tx.ok) return tx;

    // Immediate services (fuel top-up at pump, garage repair, clinic/hotel/cinema service)
    if (item.repairAmount || (business.category === 'fuel' && item.id !== 'jerry-can')) {
      return {
        ok: true,
        message: `Completed: ${item.name} (-₹${item.priceInr})`,
        immediateEffect: {
          fuelLiters: item.fuelLiters,
          repairAmount: item.repairAmount,
        },
      };
    }

    if (item.category === 'service' || item.category === 'ticket') {
      if (item.energyRestore) {
        this.state.energy = Math.min(100, this.state.energy + item.energyRestore);
      }
      this.save();
      return {
        ok: true,
        message: `Enjoyed ${item.name} (-₹${item.priceInr})`,
        immediateEffect: {
          energyRestore: item.energyRestore,
          staminaRestore: item.staminaRestore,
        },
      };
    }

    // Add to persistent inventory
    const existing = this.state.inventory.find((i) => i.itemId === item.id);
    if (existing) {
      existing.quantity += 1;
    } else {
      this.state.inventory.push({
        itemId: item.id,
        name: item.name,
        category: item.category,
        quantity: 1,
        energyRestore: item.energyRestore,
        staminaRestore: item.staminaRestore,
        fuelLiters: item.fuelLiters,
        consumable: item.consumable,
      });
    }
    this.save();
    return {
      ok: true,
      message: `Purchased ${item.name} (-₹${item.priceInr}) — added to Inventory.`,
    };
  }

  public useInventoryItem(itemId: string): {
    ok: boolean;
    message: string;
    energyRestore?: number;
    staminaRestore?: number;
    fuelLiters?: number;
  } {
    const idx = this.state.inventory.findIndex((i) => i.itemId === itemId);
    if (idx === -1) return { ok: false, message: 'Item not in inventory.' };
    const item = this.state.inventory[idx];
    if (!item.consumable) {
      return { ok: true, message: `${item.name} is equipped in your gear.` };
    }

    item.quantity -= 1;
    if (item.quantity <= 0) {
      this.state.inventory.splice(idx, 1);
    }

    if (item.energyRestore) {
      this.state.energy = Math.min(100, this.state.energy + item.energyRestore);
    }
    this.save();
    return {
      ok: true,
      message: `Used ${item.name}.`,
      energyRestore: item.energyRestore,
      staminaRestore: item.staminaRestore,
      fuelLiters: item.fuelLiters,
    };
  }

  public savePropertyRecord(record: OwnedPropertyRecord) {
    const existing = this.state.properties.findIndex((p) => p.propertyId === record.propertyId);
    if (existing >= 0) {
      this.state.properties[existing] = record;
    } else {
      this.state.properties.push(record);
    }
    this.save();
  }

  public getPropertyRecord(propertyId: string): OwnedPropertyRecord | undefined {
    return this.state.properties.find((p) => p.propertyId === propertyId);
  }

  public isBusinessOpen(biz: InteractiveBusiness, gameHour: number): boolean {
    if (biz.is24Hours) return true;
    const h = ((gameHour % 24) + 24) % 24;
    return h >= biz.openHour && h <= biz.closeHour;
  }

  public formatHours(biz: InteractiveBusiness): string {
    if (biz.is24Hours) return '24 Hours (Game Time)';
    const fmt = (h: number) => {
      const hh = Math.floor(h);
      const mm = Math.round((h - hh) * 60);
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    };
    return `${fmt(biz.openHour)} – ${fmt(biz.closeHour)} (Game Hours)`;
  }

  private seedFictionalFallbackBusinesses() {
    const addFictional = (
      id: string,
      name: string,
      category: ShopCategory,
      lat: number,
      lon: number,
      regionId: string,
      sourceLabel = 'Simulated Fictional Business'
    ) => {
      const pt = latLonToWorld(lat, lon);
      const hrs = defaultHoursForCategory(category);
      this.businesses.push({
        id,
        name,
        category,
        x: pt.x,
        z: pt.z,
        regionId,
        isVerifiedOsm: false,
        sourceLabel,
        openHour: hrs.open,
        closeHour: hrs.close,
        is24Hours: hrs.is24,
        items: CATALOG_BY_CATEGORY[category],
      });
    };

    // Essential gameplay fuel pumps, garages & fictional stalls across all 6 regions
    addFictional('sim-fuel-ghanta', 'Doon Valley Fuel Station (Fictional)', 'fuel', 30.3232, 78.0432, 'dehradun');
    addFictional('sim-garage-ghanta', 'Clock Tower Auto Works (Fictional)', 'garage', 30.3228, 78.0402, 'dehradun');
    addFictional('sim-fuel-isbt', 'ISBT Highway Fuel Pump (Fictional)', 'fuel', 30.2886, 77.9998, 'dehradun');
    addFictional('sim-fuel-bhaniyawala', 'NH-7 Bhaniyawala Fuel Point (Fictional)', 'fuel', 30.1869, 78.1526, 'bhaniyawala');
    addFictional('sim-chai-bhaniyawala', 'Gramin Chai & Snacks (Fictional)', 'cafe', 30.1884, 78.1558, 'bhaniyawala');
    addFictional('sim-chai-doiwala', 'Doon Kisan Tea & Store (Fictional)', 'cafe', 30.1726, 78.1244, 'doiwala');
    addFictional('sim-fuel-rishikesh', 'Rishikesh Highway Fuel Station (Fictional)', 'fuel', 30.1144, 78.3048, 'rishikesh');
    addFictional('sim-cafe-mussoorie', 'Ridge Mist Tea House (Fictional)', 'cafe', 30.455, 78.0812, 'mussoorie');

    // Mall of Dehradun clearly fictional interior tenants (Step 13)
    const mallBase = latLonToWorld(30.26688, 78.08219);
    const addMallTenant = (
      id: string,
      name: string,
      category: ShopCategory,
      dx: number,
      dz: number
    ) => {
      const hrs = defaultHoursForCategory(category);
      this.businesses.push({
        id,
        name,
        category,
        x: mallBase.x + dx,
        z: mallBase.z + dz,
        regionId: 'dehradun',
        isVerifiedOsm: false,
        sourceLabel: 'Mall of Dehradun · Fictional Placeholder Tenant',
        openHour: hrs.open,
        closeHour: hrs.close,
        is24Hours: hrs.is24,
        items: CATALOG_BY_CATEGORY[category],
      });
    };

    addMallTenant('mall-fashion', 'Garhwal Fashion House (Fictional)', 'clothing', -18, -8);
    addMallTenant('mall-electronics', 'Summit Electronics (Fictional)', 'mobile', 18, -8);
    addMallTenant('mall-supermarket', 'Doon Hyper Mart (Fictional)', 'supermarket', -18, 2);
    addMallTenant('mall-foodcourt', 'Doon Spice Food Court (Fictional)', 'restaurant', 0, -14);
    addMallTenant('mall-cafe', 'Himalayan Brew Cafe (Fictional)', 'cafe', 18, 2);
    addMallTenant('mall-cinema', 'Valley Multiplex Cinema (Fictional)', 'cinema', 0, -2);
  }

  /**
   * Ingests verified named OSM POIs from loaded OSM datasets (never inventing real names!).
   */
  public syncVerifiedOsmBusinesses(pois: IndexedPoi[]) {
    // Keep fictional fallback/mall entries, replace OSM-sourced entries cleanly
    this.businesses = this.businesses.filter((b) => !b.isVerifiedOsm);

    for (const poi of pois) {
      if (!poi.hasVerifiedName) continue;
      if (
        poi.mapCategory !== 'shop' &&
        poi.mapCategory !== 'restaurant' &&
        poi.mapCategory !== 'hospital' &&
        poi.mapCategory !== 'fuel' &&
        poi.mapCategory !== 'hotel'
      ) {
        continue;
      }

      const cat = mapOsmPoiToShopCategory(poi);
      const hrs = defaultHoursForCategory(cat);
      this.businesses.push({
        id: `osm-${poi.id}`,
        name: poi.name,
        category: cat,
        x: poi.x,
        z: poi.z,
        regionId: poi.regionId,
        isVerifiedOsm: true,
        sourceLabel: `Verified OpenStreetMap (${poi.id})`,
        openHour: hrs.open,
        closeHour: hrs.close,
        is24Hours: hrs.is24,
        items: CATALOG_BY_CATEGORY[cat],
      });
    }
  }

  public getAllBusinesses(): InteractiveBusiness[] {
    return this.businesses;
  }

  public getNearbyBusiness(
    px: number,
    pz: number,
    maxDist = 16
  ): { business: InteractiveBusiness; distance: number } | null {
    let best: InteractiveBusiness | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < this.businesses.length; i++) {
      const b = this.businesses[i];
      const d = Math.hypot(px - b.x, pz - b.z);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best ? { business: best, distance: Math.round(bestDist) } : null;
  }

  public getNearbyFuelOrGarage(
    px: number,
    pz: number,
    maxDist = 24
  ): { business: InteractiveBusiness; distance: number } | null {
    let best: InteractiveBusiness | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < this.businesses.length; i++) {
      const b = this.businesses[i];
      if (b.category !== 'fuel' && b.category !== 'garage') continue;
      const d = Math.hypot(px - b.x, pz - b.z);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best ? { business: best, distance: Math.round(bestDist) } : null;
  }
}
