import * as THREE from 'three';
import { getElevationASL, getTerrainHeight, getTerrainSlopeDeg } from '../osm/geoProjection';
import { OsmWorldManager } from './osmWorldManager';
import { TerrainManager } from './terrainManager';
import { VillageZonePoint } from './villageManager';

export type WildlifeDensityPreset = 'low' | 'medium' | 'high';

export type AnimalSpecies =
  // Domestic (9)
  | 'cow'
  | 'buffalo'
  | 'goat'
  | 'sheep'
  | 'dog'
  | 'cat'
  | 'horse'
  | 'chicken'
  | 'duck'
  // Regional Wildlife & Himalayan/Foothill Birds (10)
  | 'macaque'
  | 'langur'
  | 'deer'
  | 'boar'
  | 'fox'
  | 'eagle'
  | 'owl'
  | 'pigeon'
  | 'crow'
  | 'parrot';

type AnimalBehavior = 'walk' | 'graze' | 'rest' | 'flee' | 'fly' | 'drink';

interface AnimalAgent {
  id: number;
  species: AnimalSpecies;
  isBird: boolean;
  group: THREE.Group;
  headGroup: THREE.Group;
  legs: THREE.Object3D[];
  wings: THREE.Object3D[];
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  heading: number;
  speed: number;
  flyAlt: number;
  behavior: AnimalBehavior;
  timer: number;
  phase: number;
}

export interface WildlifeStats {
  activeAnimals: number;
  activeBirds: number;
  speciesPresent: AnimalSpecies[];
  densityPreset: WildlifeDensityPreset;
}

interface SpeciesSpec {
  bodyColor: number;
  accentColor: number;
  bodySize: [number, number, number]; // w, h, l
  legH: number;
  speed: number;
  isBird?: boolean;
  hasHorns?: boolean;
  hasTail?: boolean;
}

const SPECIES_SPECS: Record<AnimalSpecies, SpeciesSpec> = {
  cow: { bodyColor: 0xe8dfd1, accentColor: 0x8f6b47, bodySize: [0.76, 0.72, 1.55], legH: 0.75, speed: 1.0, hasHorns: true, hasTail: true },
  buffalo: { bodyColor: 0x2a292b, accentColor: 0x1c1b1d, bodySize: [0.88, 0.82, 1.72], legH: 0.78, speed: 0.9, hasHorns: true, hasTail: true },
  goat: { bodyColor: 0xc2b29b, accentColor: 0x524234, bodySize: [0.38, 0.42, 0.82], legH: 0.46, speed: 1.45, hasHorns: true },
  sheep: { bodyColor: 0xf0ece1, accentColor: 0x3b3530, bodySize: [0.46, 0.46, 0.88], legH: 0.42, speed: 1.1 },
  dog: { bodyColor: 0xb37b46, accentColor: 0x4f351e, bodySize: [0.34, 0.34, 0.78], legH: 0.36, speed: 2.2, hasTail: true },
  cat: { bodyColor: 0xd19a5a, accentColor: 0x362a20, bodySize: [0.22, 0.22, 0.48], legH: 0.22, speed: 1.9, hasTail: true },
  horse: { bodyColor: 0x734427, accentColor: 0x24160e, bodySize: [0.74, 0.82, 1.75], legH: 1.02, speed: 2.6, hasTail: true },
  chicken: { bodyColor: 0xd9c7a3, accentColor: 0xc92a2a, bodySize: [0.22, 0.22, 0.32], legH: 0.16, speed: 1.1 },
  duck: { bodyColor: 0xf4f1ea, accentColor: 0xe68a2e, bodySize: [0.24, 0.2, 0.38], legH: 0.14, speed: 0.95 },
  macaque: { bodyColor: 0xa67c52, accentColor: 0xd98a6c, bodySize: [0.32, 0.36, 0.56], legH: 0.36, speed: 2.4, hasTail: true },
  langur: { bodyColor: 0xd8d6d0, accentColor: 0x1e1d1c, bodySize: [0.34, 0.42, 0.64], legH: 0.48, speed: 2.5, hasTail: true },
  deer: { bodyColor: 0xb57b42, accentColor: 0xf2e8d5, bodySize: [0.54, 0.62, 1.32], legH: 0.82, speed: 3.4, hasHorns: true },
  boar: { bodyColor: 0x453b34, accentColor: 0x26211d, bodySize: [0.52, 0.48, 1.05], legH: 0.34, speed: 2.4 },
  fox: { bodyColor: 0xc96228, accentColor: 0xf5efe6, bodySize: [0.3, 0.32, 0.74], legH: 0.34, speed: 2.9, hasTail: true },
  eagle: { bodyColor: 0x5c3e26, accentColor: 0xd9b372, bodySize: [0.32, 0.24, 0.62], legH: 0.12, speed: 7.5, isBird: true },
  owl: { bodyColor: 0x8c775c, accentColor: 0xf0e4ce, bodySize: [0.24, 0.32, 0.28], legH: 0.1, speed: 4.5, isBird: true },
  pigeon: { bodyColor: 0x8b95a1, accentColor: 0x4b5563, bodySize: [0.16, 0.16, 0.28], legH: 0.08, speed: 4.8, isBird: true },
  crow: { bodyColor: 0x1d2024, accentColor: 0x3b424c, bodySize: [0.18, 0.18, 0.34], legH: 0.1, speed: 5.4, isBird: true },
  parrot: { bodyColor: 0x3ba842, accentColor: 0xd93829, bodySize: [0.15, 0.16, 0.3], legH: 0.08, speed: 5.8, isBird: true },
};

const DENSITY_MAX: Record<WildlifeDensityPreset, number> = {
  low: 10,
  medium: 18,
  high: 26,
};

/**
 * Step 10: Domestic Animals, Birds & Regional Wildlife Manager.
 * Places animated 3D animals strictly by verified habitat context:
 * - Bhaniyawala / Doiwala rural farms: cows, buffaloes, goats, sheep, horses, chickens, ducks, dogs.
 * - Dehradun urban/green spaces: cows, dogs, cats, pigeons, crows, parrots.
 * - Rishikesh riverside/ashram zones: cows, rhesus macaques, ducks, pigeons, eagles.
 * - Mussoorie & mapped forest polygons: Himalayan langurs, macaques, deer, wild boars, foxes, eagles, owls.
 */
export class WildlifeManager {
  private readonly scene: THREE.Scene;
  private readonly osmWorld: OsmWorldManager;
  private readonly terrain: TerrainManager;
  private readonly villageZones: VillageZonePoint[];
  private readonly root = new THREE.Group();

  private readonly agents: AnimalAgent[] = [];
  private nextId = 1;
  private density: WildlifeDensityPreset = 'medium';
  private spawnTimer = 0;

  constructor(
    scene: THREE.Scene,
    osmWorld: OsmWorldManager,
    terrain: TerrainManager,
    villageZones: VillageZonePoint[]
  ) {
    this.scene = scene;
    this.osmWorld = osmWorld;
    this.terrain = terrain;
    this.villageZones = villageZones;
    this.scene.add(this.root);
  }

  public setDensity(preset: WildlifeDensityPreset) {
    this.density = preset;
  }

  public getDensity(): WildlifeDensityPreset {
    return this.density;
  }

  public getStats(): WildlifeStats {
    let birds = 0;
    const sp = new Set<AnimalSpecies>();
    for (const a of this.agents) {
      if (a.isBird) birds++;
      sp.add(a.species);
    }
    return {
      activeAnimals: this.agents.length - birds,
      activeBirds: birds,
      speciesPresent: Array.from(sp),
      densityPreset: this.density,
    };
  }

  public getGroundAnimalPositions(): Array<{ x: number; z: number }> {
    const out: Array<{ x: number; z: number }> = [];
    for (const a of this.agents) {
      if (!a.isBird) out.push({ x: a.x, z: a.z });
    }
    return out;
  }

  private chooseHabitatSpecies(
    wx: number,
    wz: number,
    regionId: string,
    gameHour: number
  ): AnimalSpecies {
    const isNight = gameHour < 5.5 || gameHour > 19.5;
    const inForest = this.terrain.isPointInMappedForest(wx, wz);
    const asl = getElevationASL(wx, wz);

    // Flying Himalayan/Valley bird chance (28%)
    if (Math.random() < 0.28) {
      if (isNight) return 'owl';
      if (asl > 1100 || inForest) return Math.random() < 0.55 ? 'eagle' : 'parrot';
      const birds: AnimalSpecies[] = ['pigeon', 'crow', 'parrot', 'eagle'];
      return birds[Math.floor(Math.random() * birds.length)];
    }

    // Forest / foothill wildlife ONLY inside mapped forest polygons or quiet high slopes (never crowded markets!)
    if (inForest && regionId !== 'bhaniyawala' && regionId !== 'doiwala') {
      const forestWildlife: AnimalSpecies[] =
        asl > 1050
          ? ['langur', 'macaque', 'deer', 'fox', 'boar']
          : ['deer', 'boar', 'fox', 'macaque'];
      return forestWildlife[Math.floor(Math.random() * forestWildlife.length)];
    }

    if (regionId === 'bhaniyawala' || regionId === 'doiwala') {
      const farmDomestic: AnimalSpecies[] = [
        'cow',
        'buffalo',
        'goat',
        'sheep',
        'chicken',
        'duck',
        'horse',
        'dog',
        'cat',
      ];
      return farmDomestic[Math.floor(Math.random() * farmDomestic.length)];
    }

    if (regionId === 'rishikesh') {
      const rishikeshPool: AnimalSpecies[] = ['cow', 'macaque', 'langur', 'dog', 'duck'];
      return rishikeshPool[Math.floor(Math.random() * rishikeshPool.length)];
    }

    if (regionId === 'mussoorie') {
      const mussooriePool: AnimalSpecies[] = ['langur', 'macaque', 'horse', 'dog', 'fox'];
      return mussooriePool[Math.floor(Math.random() * mussooriePool.length)];
    }

    // Dehradun / Jolly Grant residential & green areas
    const cityDomestic: AnimalSpecies[] = ['cow', 'dog', 'cat', 'goat', 'chicken'];
    return cityDomestic[Math.floor(Math.random() * cityDomestic.length)];
  }

  private buildAnimalMesh(species: AnimalSpecies): {
    group: THREE.Group;
    headGroup: THREE.Group;
    legs: THREE.Object3D[];
    wings: THREE.Object3D[];
  } {
    const spec = SPECIES_SPECS[species];
    const [w, h, l] = spec.bodySize;

    const bodyMat = new THREE.MeshStandardMaterial({ color: spec.bodyColor, roughness: 0.88 });
    const accentMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.82 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x191716, roughness: 0.65 });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb2, roughness: 0.55 });

    const group = new THREE.Group();
    const legs: THREE.Object3D[] = [];
    const wings: THREE.Object3D[] = [];

    const bodyY = spec.legH + h * 0.48;

    // 1. Organic sculpted torso (capsule/ellipsoid silhouette instead of rectangular box)
    if (spec.isBird || species === 'chicken' || species === 'duck') {
      const birdTorso = new THREE.Mesh(new THREE.SphereGeometry(w * 0.55, 10, 8), bodyMat);
      birdTorso.scale.set(0.95, (h / w) * 0.92, (l / w) * 0.95);
      birdTorso.position.set(0, bodyY, 0);
      birdTorso.castShadow = !spec.isBird;
      group.add(birdTorso);

      // Tail feathers fan
      const tailFan = new THREE.Mesh(new THREE.ConeGeometry(w * 0.42, l * 0.55, 5), accentMat);
      tailFan.rotation.x = -Math.PI * 0.42;
      tailFan.scale.set(1.2, 1.0, 0.32);
      tailFan.position.set(0, bodyY + h * 0.08, -l * 0.58);
      group.add(tailFan);
    } else {
      const capR = Math.min(w, h) * 0.48;
      const capLen = Math.max(0.08, l - capR * 1.9);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(capR, capLen, 5, 10), bodyMat);
      torso.rotation.x = Math.PI / 2;
      torso.scale.set(w / (capR * 2), 1.0, h / (capR * 2));
      torso.position.set(0, bodyY, 0);
      torso.castShadow = true;
      group.add(torso);

      // Species-distinctive body anatomy
      if (species === 'cow') {
        // Authentic Indian Zebu shoulder hump & dewlap
        const hump = new THREE.Mesh(new THREE.SphereGeometry(w * 0.28, 8, 8), bodyMat);
        hump.scale.set(0.85, 1.05, 1.15);
        hump.position.set(0, bodyY + h * 0.48, l * 0.24);
        group.add(hump);
      } else if (species === 'sheep') {
        // Woolly fleece clusters
        for (const [fx, fy, fz] of [
          [0, 0.14, 0.12],
          [0.14, 0.08, -0.08],
          [-0.14, 0.08, -0.08],
          [0, 0.1, -0.22],
        ]) {
          const wool = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.36, 0), bodyMat);
          wool.position.set(fx, bodyY + fy, fz);
          group.add(wool);
        }
      } else if (species === 'boar') {
        const crest = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h * 0.24, l * 0.64), accentMat);
        crest.position.set(0, bodyY + h * 0.52, 0.06);
        group.add(crest);
      }
    }

    // 2. Sculpted Neck + Head + Snout/Beak + Ears/Horns/Antlers
    const headGroup = new THREE.Group();
    const neckRise = species === 'horse' ? h * 0.72 : species === 'deer' ? h * 0.68 : species === 'duck' ? h * 0.55 : h * 0.34;
    headGroup.position.set(0, bodyY + neckRise, l * 0.44);

    if (!spec.isBird) {
      const neckH = species === 'horse' || species === 'deer' ? h * 0.78 : h * 0.42;
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.2, w * 0.28, neckH, 8),
        bodyMat
      );
      neck.position.set(0, -neckH * 0.32, -l * 0.08);
      neck.rotation.x = 0.38;
      headGroup.add(neck);

      if (species === 'horse') {
        const mane = new THREE.Mesh(new THREE.BoxGeometry(0.08, neckH * 0.9, 0.14), accentMat);
        mane.position.set(0, -neckH * 0.24, -l * 0.15);
        mane.rotation.x = 0.38;
        headGroup.add(mane);
      }
    }

    const headR = spec.isBird ? w * 0.36 : w * 0.31;
    const headMat = species === 'langur' || species === 'sheep' ? accentMat : bodyMat;
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(headR, 10, 8), headMat);
    cranium.position.set(0, headR * 0.35, headR * 0.6);
    headGroup.add(cranium);

    // Eyes
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.015, headR * 0.14), 6, 6), darkMat);
      eye.position.set(side * headR * 0.72, headR * 0.5, headR * 1.15);
      headGroup.add(eye);
    }

    if (spec.isBird || species === 'chicken' || species === 'duck') {
      const beakLen = species === 'duck' ? headR * 1.15 : headR * 0.95;
      const beakGeo = species === 'duck'
        ? new THREE.BoxGeometry(headR * 0.7, headR * 0.26, beakLen)
        : new THREE.ConeGeometry(headR * 0.3, beakLen, 6);
      if (species !== 'duck') beakGeo.rotateX(Math.PI / 2);
      const beak = new THREE.Mesh(beakGeo, accentMat);
      beak.position.set(0, headR * 0.28, headR * 1.45);
      headGroup.add(beak);

      if (species === 'chicken') {
        const comb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.1), accentMat);
        comb.position.set(0, headR * 1.25, headR * 0.65);
        headGroup.add(comb);
      }
    } else {
      // Mammalian muzzle / snout + ears
      const snoutLen = species === 'horse' || species === 'cow' || species === 'buffalo' ? headR * 1.45 : headR * 0.95;
      const snout = new THREE.Mesh(
        new THREE.CapsuleGeometry(headR * 0.52, snoutLen * 0.65, 4, 8),
        species === 'macaque' ? accentMat : headMat
      );
      snout.rotation.x = Math.PI / 2 + 0.18;
      snout.position.set(0, headR * 0.12, headR * 1.45);
      headGroup.add(snout);

      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(headR * 0.28, headR * 0.72, 5), accentMat);
        ear.position.set(side * headR * 0.74, headR * 0.95, headR * 0.45);
        ear.rotation.z = species === 'cow' || species === 'goat' || species === 'sheep' ? -side * 1.05 : -side * 0.22;
        headGroup.add(ear);
      }

      if (species === 'boar') {
        for (const side of [-1, 1]) {
          const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.16, 5), hornMat);
          tusk.position.set(side * headR * 0.55, headR * 0.1, headR * 1.9);
          tusk.rotation.x = -0.5;
          headGroup.add(tusk);
        }
      }
    }

    if (spec.hasHorns) {
      for (const side of [-1, 1]) {
        const hornH = species === 'deer' ? 0.46 : species === 'buffalo' ? 0.42 : 0.3;
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, hornH, 6), hornMat);
        horn.position.set(side * headR * 0.66, headR * 1.25, headR * 0.45);
        horn.rotation.z = -side * (species === 'buffalo' ? 0.85 : 0.42);
        horn.rotation.x = species === 'goat' ? -0.45 : 0.12;
        headGroup.add(horn);

        if (species === 'deer') {
          const tine = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.22, 5), hornMat);
          tine.position.set(side * headR * 0.96, headR * 1.48, headR * 0.56);
          tine.rotation.z = -side * 0.1;
          tine.rotation.x = 0.45;
          headGroup.add(tine);
        }
      }
    }
    group.add(headGroup);

    // 3. Feathered Wings (Birds) or Sculpted Legs + Hooves (Ground Animals)
    if (spec.isBird) {
      for (const side of [-1, 1]) {
        const wingPivot = new THREE.Group();
        wingPivot.position.set(side * w * 0.42, bodyY + h * 0.16, 0.02);

        const innerWing = new THREE.Mesh(new THREE.BoxGeometry(w * 1.35, 0.045, l * 0.58), bodyMat);
        innerWing.position.set(side * w * 0.65, 0, 0);
        wingPivot.add(innerWing);

        const outerWing = new THREE.Mesh(new THREE.BoxGeometry(w * 1.1, 0.032, l * 0.42), accentMat);
        outerWing.position.set(side * w * 1.72, -0.02, -l * 0.06);
        outerWing.rotation.y = -side * 0.18;
        wingPivot.add(outerWing);

        group.add(wingPivot);
        wings.push(wingPivot);
      }
    } else {
      const legCount = species === 'chicken' || species === 'duck' ? 2 : 4;
      const legR = Math.max(0.026, w * 0.11);
      const legLen = Math.max(0.06, spec.legH - legR * 1.6);
      const legGeo = new THREE.CapsuleGeometry(legR, legLen, 4, 7);
      legGeo.translate(0, -spec.legH * 0.48, 0);
      const hoofGeo = new THREE.CylinderGeometry(legR * 1.05, legR * 1.15, Math.min(0.08, spec.legH * 0.16), 7);

      const offsets: Array<[number, number]> =
        legCount === 2
          ? [
              [-w * 0.26, 0],
              [w * 0.26, 0],
            ]
          : [
              [-w * 0.34, l * 0.32],
              [w * 0.34, l * 0.32],
              [-w * 0.34, -l * 0.32],
              [w * 0.34, -l * 0.32],
            ];
      for (const [lx, lz] of offsets) {
        const legPivot = new THREE.Group();
        legPivot.position.set(lx, spec.legH, lz);
        const leg = new THREE.Mesh(legGeo, legCount === 2 ? accentMat : bodyMat);
        leg.castShadow = true;
        legPivot.add(leg);
        if (legCount === 4) {
          const hoof = new THREE.Mesh(hoofGeo, darkMat);
          hoof.position.y = -spec.legH + 0.04;
          legPivot.add(hoof);
        }
        group.add(legPivot);
        legs.push(legPivot);
      }
    }

    // 4. Organic Curved / Bushy Tails
    if (spec.hasTail) {
      const tailLen = species === 'langur' || species === 'macaque' ? l * 0.95 : species === 'fox' ? l * 0.65 : l * 0.52;
      const tailR = species === 'fox' || species === 'horse' ? 0.055 : 0.028;
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(tailR, tailLen, 4, 7), accentMat);
      tail.position.set(0, bodyY + (species === 'cat' || species === 'macaque' ? h * 0.26 : -h * 0.06), -l * 0.56);
      tail.rotation.x = species === 'cat' || species === 'macaque' || species === 'langur' ? 0.65 : -0.45;
      group.add(tail);
    }

    return { group, headGroup, legs, wings };
  }

  private trySpawnAgent(px: number, pz: number, regionId: string, gameHour: number) {
    let sx = px;
    let sz = pz;

    // Prefer spawning farm animals near simulated Bhaniyawala/Doiwala farm/cattle zones when nearby
    const nearbyZone = this.villageZones.find(
      (z) => (z.kind === 'farm' || z.kind === 'cattle-yard') && Math.hypot(px - z.x, pz - z.z) < 120
    );

    if (nearbyZone && Math.random() < 0.55) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * nearbyZone.radius * 0.7;
      sx = nearbyZone.x + Math.cos(a) * r;
      sz = nearbyZone.z + Math.sin(a) * r;
    } else {
      const angle = Math.random() * Math.PI * 2;
      const dist = 24 + Math.random() * 68;
      sx = px + Math.cos(angle) * dist;
      sz = pz + Math.sin(angle) * dist;
    }

    const species = this.chooseHabitatSpecies(sx, sz, regionId, gameHour);
    const spec = SPECIES_SPECS[species];

    if (!spec.isBird) {
      // Never spawn ground animals on roads, rivers, or inside buildings or cliffs
      if (getTerrainSlopeDeg(sx, sz, 4) > 30) return;
      if (this.osmWorld.isPointObstructedByRoadOrBuilding(sx, sz, 3.2)) return;
    }

    const rig = this.buildAnimalMesh(species);
    const gy = getTerrainHeight(sx, sz);
    const flyAlt = spec.isBird ? 9 + Math.random() * 18 : 0;
    rig.group.position.set(sx, gy + flyAlt, sz);
    this.root.add(rig.group);

    this.agents.push({
      id: this.nextId++,
      species,
      isBird: Boolean(spec.isBird),
      group: rig.group,
      headGroup: rig.headGroup,
      legs: rig.legs,
      wings: rig.wings,
      x: sx,
      y: gy + flyAlt,
      z: sz,
      homeX: sx,
      homeZ: sz,
      heading: Math.random() * Math.PI * 2,
      speed: spec.speed,
      flyAlt,
      behavior: spec.isBird ? 'fly' : Math.random() < 0.5 ? 'graze' : 'walk',
      timer: 3 + Math.random() * 7,
      phase: Math.random() * Math.PI * 2,
    });
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    regionId: string,
    gameHour: number,
    vehicleHazard?: { x: number; z: number; speed: number } | null
  ): boolean {
    const maxTotal = DENSITY_MAX[this.density];
    const isNight = gameHour >= 22 || gameHour < 5.2;

    // Despawn out-of-range animals
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (Math.hypot(a.x - playerX, a.z - playerZ) > 130 || this.agents.length > maxTotal + 2) {
        this.disposeAgent(a);
        this.agents.splice(i, 1);
      }
    }

    this.spawnTimer -= dt;
    if (this.agents.length < maxTotal && this.spawnTimer <= 0) {
      this.trySpawnAgent(playerX, playerZ, regionId, gameHour);
      this.spawnTimer = 0.45;
    }

    let anyNear = false;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      const distPlayer = Math.hypot(a.x - playerX, a.z - playerZ);
      if (distPlayer < 45) anyNear = true;

      if (a.isBird) {
        a.phase += dt * 8.5;
        a.heading += dt * (a.species === 'eagle' ? 0.35 : 0.65);
        a.x += Math.sin(a.heading) * a.speed * dt;
        a.z += Math.cos(a.heading) * a.speed * dt;
        // Gently circle back toward home radius
        const hDist = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
        if (hDist > 55) {
          a.heading = Math.atan2(a.homeX - a.x, a.homeZ - a.z);
        }
        a.y = getTerrainHeight(a.x, a.z) + a.flyAlt + Math.sin(a.phase * 0.4) * 1.1;
        a.group.position.set(a.x, a.y, a.z);
        a.group.rotation.y = a.heading;

        const flap = Math.sin(a.phase) * (a.species === 'eagle' ? 0.32 : 0.68);
        if (a.wings.length === 2) {
          a.wings[0].rotation.z = flap;
          a.wings[1].rotation.z = -flap;
        }
        continue;
      }

      // Ground animal AI: react to approaching vehicle or sprinting player
      let threatX: number | null = null;
      let threatZ: number | null = null;
      if (vehicleHazard && vehicleHazard.speed > 2 && Math.hypot(a.x - vehicleHazard.x, a.z - vehicleHazard.z) < 12) {
        threatX = vehicleHazard.x;
        threatZ = vehicleHazard.z;
      } else if (distPlayer < 5.5 && (a.species === 'deer' || a.species === 'fox' || a.species === 'boar' || a.species === 'cat' || a.species === 'chicken')) {
        threatX = playerX;
        threatZ = playerZ;
      }

      if (threatX !== null && threatZ !== null) {
        a.behavior = 'flee';
        a.heading = Math.atan2(a.x - threatX, a.z - threatZ);
        a.timer = 2.4;
      } else {
        a.timer -= dt;
        if (a.timer <= 0) {
          if (isNight && Math.random() < 0.65) {
            a.behavior = 'rest';
            a.timer = 8 + Math.random() * 8;
          } else {
            const r = Math.random();
            a.behavior = r < 0.45 ? 'walk' : r < 0.8 ? 'graze' : 'rest';
            a.timer = 4 + Math.random() * 7;
            if (a.behavior === 'walk') {
              // Steer softly back toward home zone if wandered far
              if (Math.hypot(a.x - a.homeX, a.z - a.homeZ) > 26) {
                a.heading = Math.atan2(a.homeX - a.x, a.homeZ - a.z) + (Math.random() - 0.5) * 0.6;
              } else {
                a.heading += (Math.random() - 0.5) * 1.8;
              }
            }
          }
        }
      }

      const moveSpeed = a.behavior === 'flee' ? a.speed * 1.55 : a.behavior === 'walk' ? a.speed : 0;
      if (moveSpeed > 0.05) {
        const nx = a.x + Math.sin(a.heading) * moveSpeed * dt;
        const nz = a.z + Math.cos(a.heading) * moveSpeed * dt;
        if (!this.osmWorld.isPointObstructedByRoadOrBuilding(nx, nz, 2.2) && getTerrainSlopeDeg(nx, nz, 4) < 34) {
          a.x = nx;
          a.z = nz;
        } else {
          a.heading += Math.PI * 0.72;
        }
      }

      const gy = getTerrainHeight(a.x, a.z);
      a.y = a.behavior === 'rest' ? gy - 0.14 : gy;
      a.group.position.set(a.x, a.y, a.z);
      a.group.rotation.y = a.heading;

      // Animate legs & grazing head within 65m
      if (distPlayer < 65) {
        if (moveSpeed > 0.05) {
          a.phase += dt * (a.behavior === 'flee' ? 11 : 6.5);
          const s = Math.sin(a.phase) * 0.45;
          for (let l = 0; l < a.legs.length; l++) {
            a.legs[l].rotation.x = l % 2 === 0 ? s : -s;
          }
          a.headGroup.rotation.x = THREE.MathUtils.lerp(a.headGroup.rotation.x, 0, 0.12);
        } else {
          for (let l = 0; l < a.legs.length; l++) {
            a.legs[l].rotation.x *= 0.85;
          }
          const targetHeadPitch = a.behavior === 'graze' ? 0.55 + Math.sin(a.phase * 0.8) * 0.12 : 0.12;
          a.phase += dt * 2.5;
          a.headGroup.rotation.x = THREE.MathUtils.lerp(a.headGroup.rotation.x, targetHeadPitch, 0.1);
        }
      }
    }

    return anyNear;
  }

  private disposeAgent(a: AnimalAgent) {
    this.root.remove(a.group);
    a.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
  }

  public dispose() {
    for (const a of this.agents) this.disposeAgent(a);
    this.agents.length = 0;
    this.scene.remove(this.root);
  }
}
