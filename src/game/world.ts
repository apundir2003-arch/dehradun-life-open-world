import * as THREE from 'three';
import { ProceduralTextures } from './textures';
import { WorldColliders } from './player';

export interface WorldLightingRefs {
  clockMat: THREE.MeshStandardMaterial;
  lampMat: THREE.MeshStandardMaterial;
  buildingMaterials: THREE.MeshStandardMaterial[];
  nightPointLights: THREE.PointLight[];
  skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uCloudColor: { value: THREE.Color };
    uCloudCover: { value: number };
    uTime: { value: number };
  };
  sunMesh: THREE.Mesh;
  moonMesh: THREE.Mesh;
  starsMat: THREE.PointsMaterial;
  starsPoints: THREE.Points;
}

export interface WorldBackdropRefs {
  ground: THREE.Mesh;
  mountainRing: THREE.Group;
  skyDome: THREE.Mesh;
  roundaboutRoadMat: THREE.MeshStandardMaterial;
}

export function buildDehradunWorld(
  scene: THREE.Scene,
  textures: ProceduralTextures
): {
  colliders: WorldColliders;
  lightingRefs: WorldLightingRefs;
  backdropRefs: WorldBackdropRefs;
} {
  // Regional Uttarakhand bounds covering Mussoorie (N), Rishikesh (SE), FRI (W), Jolly Grant (E)
  const colliders: WorldColliders = {
    boxes: [],
    circles: [],
    polygons: [],
    boundsMinX: -12000,
    boundsMaxX: 34000,
    boundsMinZ: -22000,
    boundsMaxZ: 28000,
  };

  // 1. Distant Horizon Floor Skirt (far below chunk-streamed 3D DEM terrain so no void edge ever shows)
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    color: 0x5c7548,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6400, 6400), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -48;
  ground.receiveShadow = false;
  scene.add(ground);

  // 2. Ghanta Ghar Roundabout Asphalt & Interlocking Cobble Apron at exact real-world anchor (0, 0, 0)
  const roundaboutRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.92,
    metalness: 0.03,
  });
  const roundaboutAsphalt = new THREE.Mesh(
    new THREE.CylinderGeometry(18.8, 18.8, 0.06, 56),
    roundaboutRoadMat
  );
  roundaboutAsphalt.position.y = 0.04;
  roundaboutAsphalt.receiveShadow = true;
  scene.add(roundaboutAsphalt);

  // Subtle painted roundabout lane ring
  const ringLineMat = new THREE.MeshStandardMaterial({
    color: 0xe6e1d3,
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const laneRing = new THREE.Mesh(new THREE.RingGeometry(13.2, 13.45, 56), ringLineMat);
  laneRing.rotation.x = -Math.PI / 2;
  laneRing.position.y = 0.075;
  laneRing.receiveShadow = true;
  scene.add(laneRing);

  // Outer pedestrian sidewalk apron around roundabout
  const apronMat = new THREE.MeshStandardMaterial({
    map: textures.cobble,
    normalMap: textures.cobbleNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.9,
    metalness: 0.02,
  });
  const innerApron = new THREE.Mesh(new THREE.RingGeometry(8.6, 10.1, 48), apronMat);
  innerApron.rotation.x = -Math.PI / 2;
  innerApron.position.y = 0.078;
  innerApron.receiveShadow = true;
  scene.add(innerApron);

  // 3. GHANTA GHAR (DEHRADUN CLOCK TOWER) LANDMARK at (0, 0, 0) — high-detail PBR architecture
  const clockMat = buildGhantaGhar(scene, textures, colliders);

  // 4. Clock Tower Plaza Heritage Streetlights & Detailed Multi-Crown Trees
  const { lampMat, nightPointLights } = buildPlazaTreesAndLights(scene, textures, colliders);

  // 5. Sculpted Himalayan / Mussoorie Foothills Horizon Ring (ridged elevation mesh, zero primitive cones)
  const mountainRing = buildHimalayanFoothills(scene, textures);

  // 6. Atmospheric Sky Dome with Procedural Drifting Clouds, Sun, Moon & Starfield
  const { skyDome, ...skyRefs } = buildSkyCelestials(scene);

  return {
    colliders,
    lightingRefs: {
      clockMat,
      lampMat,
      buildingMaterials: [],
      nightPointLights,
      ...skyRefs,
    },
    backdropRefs: {
      ground,
      mountainRing,
      skyDome,
      roundaboutRoadMat,
    },
  };
}

export function updateWorldBackdrop(
  backdrop: WorldBackdropRefs,
  playerX: number,
  groundY: number,
  playerZ: number
) {
  const snapX = Math.round(playerX / 120) * 120;
  const snapZ = Math.round(playerZ / 120) * 120;
  backdrop.ground.position.set(snapX, groundY - 95, snapZ);

  backdrop.mountainRing.position.set(playerX, groundY - 110, playerZ);
  backdrop.skyDome.position.set(playerX, groundY, playerZ);
}

function buildGhantaGhar(
  scene: THREE.Scene,
  textures: ProceduralTextures,
  colliders: WorldColliders
): THREE.MeshStandardMaterial {
  const tower = new THREE.Group();

  const brickMat = new THREE.MeshStandardMaterial({
    map: textures.brick,
    normalMap: textures.brickNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: textures.brickRoughness,
    roughness: 0.92,
    metalness: 0.02,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    map: textures.plaster,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.plasterRoughness,
    roughness: 0.86,
    metalness: 0.02,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x575049,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.9,
    metalness: 0.03,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.48,
    metalness: 0.72,
  });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xc99c3c,
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.45,
    clearcoatRoughness: 0.2,
  });
  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x223242,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const gardenMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: 0x4b783c,
    roughness: 0.94,
  });
  const clockMat = new THREE.MeshStandardMaterial({
    map: textures.clockFace,
    roughness: 0.32,
    metalness: 0.05,
    emissive: 0xffe0a3,
    emissiveMap: textures.clockFace,
    emissiveIntensity: 0.25,
  });

  // Roundabout landscaped island with authentic alternating black-and-white Indian kerbstone blocks
  const kerbCount = 36;
  const kerbWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.88 });
  const kerbBlackMat = new THREE.MeshStandardMaterial({ color: 0x2a2d32, roughness: 0.88 });
  const kerbGeo = new THREE.BoxGeometry(1.48, 0.38, 0.42);
  for (let i = 0; i < kerbCount; i++) {
    const a = (i / kerbCount) * Math.PI * 2;
    const kb = new THREE.Mesh(kerbGeo, i % 2 === 0 ? kerbWhiteMat : kerbBlackMat);
    kb.position.set(Math.sin(a) * 8.55, 0.19, Math.cos(a) * 8.55);
    kb.rotation.y = a;
    kb.castShadow = true;
    kb.receiveShadow = true;
    tower.add(kb);
  }

  const lawn = new THREE.Mesh(new THREE.CylinderGeometry(8.35, 8.45, 0.36, 40), gardenMat);
  lawn.position.y = 0.18;
  lawn.receiveShadow = true;
  tower.add(lawn);

  // Ornamental marigold flower ring bordering the plinth
  const flowerRingMat = new THREE.MeshStandardMaterial({ color: 0xd97724, roughness: 0.88 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), flowerRingMat);
    bush.position.set(Math.sin(a) * 6.55, 0.46, Math.cos(a) * 6.55);
    bush.scale.set(1.2, 0.72, 1.2);
    tower.add(bush);
  }

  // Stepped Hexagonal Plinth with chamfered sandstone base
  const plinth1 = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.05, 0.72, 6), creamMat);
  plinth1.position.y = 0.66;
  plinth1.castShadow = true;
  plinth1.receiveShadow = true;
  tower.add(plinth1);

  const plinth2 = new THREE.Mesh(new THREE.CylinderGeometry(4.75, 5.15, 0.68, 6), darkStoneMat);
  plinth2.position.y = 1.36;
  plinth2.castShadow = true;
  plinth2.receiveShadow = true;
  tower.add(plinth2);

  // Lower Brick Base Chamber (6-sided)
  const lowerBody = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 4.2, 5.6, 6), brickMat);
  lowerBody.position.y = 4.5;
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  tower.add(lowerBody);

  // Corner pilasters, recessed arched portals & mid-shaft arched windows on all 6 faces
  for (let i = 0; i < 6; i++) {
    const cornerAngle = (i * Math.PI) / 3;
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.56, 5.85, 0.56), creamMat);
    pilaster.position.set(Math.sin(cornerAngle) * 3.96, 4.5, Math.cos(cornerAngle) * 3.96);
    pilaster.rotation.y = cornerAngle;
    pilaster.castShadow = true;
    tower.add(pilaster);

    const midPilaster = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.5, 0.42), creamMat);
    midPilaster.position.set(Math.sin(cornerAngle) * 3.3, 11.1, Math.cos(cornerAngle) * 3.3);
    midPilaster.rotation.y = cornerAngle;
    midPilaster.castShadow = true;
    tower.add(midPilaster);

    const faceAngle = cornerAngle + Math.PI / 6;
    const sinF = Math.sin(faceAngle);
    const cosF = Math.cos(faceAngle);

    // Lower arched doorway/alcove frame
    const archFrame = new THREE.Mesh(new THREE.BoxGeometry(1.65, 3.1, 0.24), creamMat);
    archFrame.position.set(sinF * 3.56, 3.35, cosF * 3.56);
    archFrame.rotation.y = faceAngle;
    tower.add(archFrame);

    const archRecess = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.55, 0.28), windowGlassMat);
    archRecess.position.set(sinF * 3.58, 3.22, cosF * 3.58);
    archRecess.rotation.y = faceAngle;
    tower.add(archRecess);

    // Mid-shaft heritage tall mullioned window
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.8, 0.2), creamMat);
    winFrame.position.set(sinF * 2.94, 11.1, cosF * 2.94);
    winFrame.rotation.y = faceAngle;
    tower.add(winFrame);

    const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.84, 2.38, 0.24), windowGlassMat);
    winPane.position.set(sinF * 2.96, 11.1, cosF * 2.96);
    winPane.rotation.y = faceAngle;
    tower.add(winPane);

    // Balcony corbel brackets & wrought-iron balustrade posts
    for (const side of [-0.75, 0, 0.75]) {
      const tx = cosF * side;
      const tz = -sinF * side;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 6), ironMat);
      post.position.set(sinF * 3.85 + tx, 8.38, cosF * 3.85 + tz);
      tower.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.08, 0.08), ironMat);
    rail.position.set(sinF * 3.85, 8.85, cosF * 3.85);
    rail.rotation.y = faceAngle;
    tower.add(rail);
  }

  // Balcony Cornice Ledge
  const balcony = new THREE.Mesh(new THREE.CylinderGeometry(4.55, 4.1, 0.65, 6), creamMat);
  balcony.position.y = 7.6;
  balcony.castShadow = true;
  balcony.receiveShadow = true;
  tower.add(balcony);

  // Middle Brick Shaft
  const midBody = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.45, 6.4, 6), brickMat);
  midBody.position.y = 11.1;
  midBody.castShadow = true;
  midBody.receiveShadow = true;
  tower.add(midBody);

  // Upper Cornice & Clock Section
  const upperCornice = new THREE.Mesh(new THREE.CylinderGeometry(3.82, 3.35, 0.58, 6), creamMat);
  upperCornice.position.y = 14.55;
  upperCornice.castShadow = true;
  tower.add(upperCornice);

  const clockTier = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.2, 3.4, 6), creamMat);
  clockTier.position.y = 16.5;
  clockTier.castShadow = true;
  clockTier.receiveShadow = true;
  tower.add(clockTier);

  // 6 Iconic Clock Faces with brushed brass bezels & protective glass cover
  const faceDist = 2.75;
  for (let i = 0; i < 6; i++) {
    const faceAngle = (i * Math.PI) / 3 + Math.PI / 6;
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.09, 10, 28), goldMat);
    bezel.position.set(Math.sin(faceAngle) * (faceDist + 0.07), 16.55, Math.cos(faceAngle) * (faceDist + 0.07));
    bezel.rotation.y = faceAngle;
    tower.add(bezel);

    const dial = new THREE.Mesh(new THREE.CircleGeometry(1.02, 28), clockMat);
    dial.position.set(
      Math.sin(faceAngle) * (faceDist + 0.06),
      16.55,
      Math.cos(faceAngle) * (faceDist + 0.06)
    );
    dial.rotation.y = faceAngle;
    tower.add(dial);
  }

  // Cupola Roof, Colonnaded Lantern & Gilded Finial Spire
  const roofCornice = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.15, 0.48, 6), brickMat);
  roofCornice.position.y = 18.4;
  roofCornice.castShadow = true;
  tower.add(roofCornice);

  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 1.8, 6), creamMat);
  cupola.position.y = 19.5;
  cupola.castShadow = true;
  tower.add(cupola);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.08, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    brickMat
  );
  dome.position.y = 20.35;
  dome.castShadow = true;
  tower.add(dome);

  // Brass kalash orb & tapered finial spire
  const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), goldMat);
  finialOrb.position.y = 22.5;
  tower.add(finialOrb);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.24, 3.0, 12), goldMat);
  spire.position.y = 24.1;
  spire.castShadow = true;
  tower.add(spire);

  scene.add(tower);

  colliders.circles.push({ x: 0, z: 0, radius: 8.6, label: 'Ghanta Ghar Roundabout Curb' });

  return clockMat;
}

function buildPlazaTreesAndLights(
  scene: THREE.Scene,
  textures: ProceduralTextures,
  _colliders: WorldColliders
): {
  lampMat: THREE.MeshStandardMaterial;
  nightPointLights: THREE.PointLight[];
} {
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.94,
  });
  const canopyMatA = new THREE.MeshStandardMaterial({
    color: 0x386634,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.88,
  });
  const canopyMatB = new THREE.MeshStandardMaterial({
    color: 0x47773c,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.88,
  });

  // Detailed multi-branch ornamental Neem/Sal trees inside the roundabout island
  const treeCoords: Array<[number, number, number]> = [
    [-5.4, -4.6, 0.78],
    [5.4, -4.6, 0.82],
    [-5.4, 4.6, 0.74],
    [5.4, 4.6, 0.8],
  ];

  for (let i = 0; i < treeCoords.length; i++) {
    const [x, z, s] = treeCoords[i];
    const tree = new THREE.Group();
    tree.position.set(x, 0.36, z);

    // Flared root base & tapered trunk
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.38 * s, 3.1 * s, 10), trunkMat);
    trunk.position.y = 1.55 * s;
    trunk.castShadow = true;
    tree.add(trunk);

    // 3 diverging main limbs
    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + i * 0.7;
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.15 * s, 1.8 * s, 7), trunkMat);
      branch.position.set(Math.cos(ba) * 0.48 * s, 3.15 * s, Math.sin(ba) * 0.48 * s);
      branch.rotation.z = -Math.cos(ba) * 0.55;
      branch.rotation.x = Math.sin(ba) * 0.55;
      branch.castShadow = true;
      tree.add(branch);
    }

    // Layered multi-cluster leaf crown (5 overlapping organic sub-crowns)
    const mat = i % 2 === 0 ? canopyMatA : canopyMatB;
    const crownSpecs: Array<[number, number, number, number]> = [
      [0, 3.85, 0, 1.45],
      [0.85, 3.55, 0.5, 1.1],
      [-0.82, 3.6, 0.45, 1.05],
      [0.2, 3.65, -0.88, 1.15],
      [0.15, 4.75, -0.1, 1.08],
    ];
    for (const [cx, cy, cz, cr] of crownSpecs) {
      const sub = new THREE.Mesh(new THREE.IcosahedronGeometry(cr * s, 1), mat);
      sub.position.set(cx * s, cy * s, cz * s);
      sub.scale.set(1.12, 0.82, 1.08);
      sub.castShadow = true;
      sub.receiveShadow = true;
      tree.add(sub);
    }

    scene.add(tree);
  }

  // Ornate Heritage Cast-Iron Streetlights ringing Clock Tower roundabout
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x262c32,
    roughness: 0.42,
    metalness: 0.72,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff3cc,
    emissive: 0xffc864,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });

  const lightCount = 6;
  for (let i = 0; i < lightCount; i++) {
    const a = (i / lightCount) * Math.PI * 2 + Math.PI / 6;
    const lx = Math.cos(a) * 19.5;
    const lz = Math.sin(a) * 19.5;
    const lamp = new THREE.Group();
    lamp.position.set(lx, 0.04, lz);
    lamp.rotation.y = Math.atan2(-lx, -lz) - Math.PI / 2;

    // Cast-iron fluted pedestal base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.9, 10), poleMat);
    base.position.y = 0.45;
    base.castShadow = true;
    lamp.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.13, 5.2, 10), poleMat);
    pole.position.y = 3.4;
    pole.castShadow = true;
    lamp.add(pole);

    // Curved heritage bracket arm
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 5.65, 0),
      new THREE.Vector3(0.65, 6.25, 0),
      new THREE.Vector3(1.18, 5.88, 0)
    );
    const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.045, 7, false), poleMat);
    lamp.add(arm);

    // Lantern hood + warm frosted luminaire globe
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.2, 8), poleMat);
    hood.position.set(1.18, 5.82, 0);
    lamp.add(hood);

    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), lampMat);
    globe.position.set(1.18, 5.64, 0);
    globe.scale.set(1, 1.15, 1);
    lamp.add(globe);

    scene.add(lamp);
  }

  // Strategic warm PointLights for nighttime Ghanta Ghar & street pools (balanced, not washed-out)
  const nightPointLights: THREE.PointLight[] = [];

  const towerLight = new THREE.PointLight(0xffb85c, 0, 62, 1.35);
  towerLight.position.set(0, 14, 0);
  scene.add(towerLight);
  nightPointLights.push(towerLight);

  const poolCoords: Array<[number, number]> = [
    [-16, -16],
    [16, -16],
    [-16, 16],
    [16, 16],
  ];
  for (const [px, pz] of poolCoords) {
    const pLight = new THREE.PointLight(0xffc978, 0, 38, 1.45);
    pLight.position.set(px, 5.8, pz);
    scene.add(pLight);
    nightPointLights.push(pLight);
  }

  return { lampMat, nightPointLights };
}

/**
 * Continuous ridged Himalayan & Mussoorie mountain panorama ring surrounding the playable valley.
 * Uses smooth multi-octave ridge displacement + elevation-driven alpine/rock/snow vertex colors.
 */
function buildHimalayanFoothills(scene: THREE.Scene, textures: ProceduralTextures): THREE.Group {
  const ring = new THREE.Group();

  const radSegs = 96;
  const ringDepth = 380;
  const innerR = 1380;
  const outerR = innerR + ringDepth;
  const rings = 5;

  const vertCount = (radSegs + 1) * (rings + 1);
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const cForest = new THREE.Color(0x3a5244);
  const cRidge = new THREE.Color(0x586875);
  const cRock = new THREE.Color(0x706c66);
  const cSnow = new THREE.Color(0xe6edf4);
  const tmp = new THREE.Color();

  let vi = 0;
  for (let r = 0; r <= rings; r++) {
    const rf = r / rings; // 0 = inner foot, 0.55 = peak crest, 1.0 = outer skirt
    const rad = innerR + rf * ringDepth;
    const envelope = Math.sin(rf * Math.PI); // smooth rise from valley floor to crest and back

    for (let s = 0; s <= radSegs; s++) {
      const theta = (s / radSegs) * Math.PI * 2;
      const isNorth = Math.sin(theta) < 0.05; // Mussoorie & Greater Himalayan skyline to North (-Z)
      const northWeight = THREE.MathUtils.clamp((-Math.sin(theta) + 0.35) / 1.35, 0.25, 1.0);

      // Ridged multi-octave harmonic profile (natural serrated Himalayan skyline)
      const ridge1 = Math.abs(Math.sin(theta * 5.0 + 0.4));
      const ridge2 = Math.abs(Math.cos(theta * 11.0 - 1.2)) * 0.55;
      const ridge3 = Math.abs(Math.sin(theta * 23.0 + 2.1)) * 0.25;
      const peakNoise = 1.0 - Math.abs(ridge1 - 0.5) * 1.15 + ridge2 + ridge3;

      const maxH = THREE.MathUtils.lerp(135, 440, northWeight);
      const y = -28 + envelope * maxH * (0.45 + 0.55 * peakNoise);

      positions[vi * 3] = Math.cos(theta) * rad;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = Math.sin(theta) * rad;

      uvs[vi * 2] = (s / radSegs) * 24;
      uvs[vi * 2 + 1] = rf * 4;

      if (y > 265 && isNorth) {
        tmp.copy(cRock).lerp(cSnow, THREE.MathUtils.clamp((y - 265) / 110, 0, 1));
      } else if (y > 140) {
        tmp.copy(cForest).lerp(cRidge, THREE.MathUtils.clamp((y - 140) / 140, 0, 1));
      } else {
        tmp.copy(cForest);
      }

      colors[vi * 3] = tmp.r;
      colors[vi * 3 + 1] = tmp.g;
      colors[vi * 3 + 2] = tmp.b;
      vi++;
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < radSegs; s++) {
      const a = r * (radSegs + 1) + s;
      const b = a + 1;
      const c = a + (radSegs + 1);
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  ring.add(mesh);
  scene.add(ring);
  return ring;
}

function buildSkyCelestials(scene: THREE.Scene) {
  // Atmospheric sky dome with Rayleigh/Mie sun halo + drifting procedural FBM cumulus clouds
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x2d74bc) },
    uHorizonColor: { value: new THREE.Color(0xa6cfec) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.5, -0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uCloudColor: { value: new THREE.Color(0xf7f9fc) },
    uCloudCover: { value: 0.35 },
    uTime: { value: 0 },
  };
  const skyGeo = new THREE.SphereGeometry(2200, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uCloudColor;
      uniform float uCloudCover;
      uniform float uTime;
      varying vec3 vLocalPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 4; i++) {
          v += amp * vnoise(p);
          p = p * 2.04 + vec2(17.1, 9.2);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalPos);
        float h = clamp(dir.y, 0.0, 1.0);

        // Smooth atmospheric gradient
        float gradFactor = pow(h, 0.54);
        vec3 col = mix(uHorizonColor, uTopColor, gradFactor);

        // Mie forward scattering glow around the sun
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunDot, 12.0) * 0.28 + pow(sunDot, 96.0) * 0.45;
        float sunAbove = smoothstep(-0.08, 0.14, uSunDir.y);
        col += uSunColor * sunGlow * sunAbove * (1.0 - uCloudCover * 0.65);

        // Soft volumetric cloud layer projected onto sky dome above horizon
        if (dir.y > 0.03 && uCloudCover > 0.02) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.45;
          vec2 drift = vec2(uTime * 0.008, uTime * 0.003);
          float n1 = fbm(cloudUv + drift);
          float n2 = fbm(cloudUv * 2.1 - drift * 1.3);
          float cloudVal = n1 * 0.72 + n2 * 0.28;

          float thresh = mix(0.68, 0.26, clamp(uCloudCover, 0.0, 1.0));
          float density = smoothstep(thresh, thresh + 0.24, cloudVal);
          float horizonFade = smoothstep(0.03, 0.22, dir.y);
          // Subtle cloud bottom shadow vs sunlit top
          vec3 cloudShade = mix(uCloudColor * 0.72, uCloudColor, smoothstep(0.35, 0.85, n1));
          col = mix(col, cloudShade, density * horizonFade * (0.45 + uCloudCover * 0.48));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // Glowing Sun Disc
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(38, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff2c2, fog: false })
  );
  scene.add(sunMesh);

  // Silver Moon Disc
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(26, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0xdce8ff, fog: false })
  );
  scene.add(moonMesh);

  // Night Starfield
  const starCount = 620;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.12 + Math.random() * 0.88);
    const r = 1880;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi);
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starsMat = new THREE.PointsMaterial({
    color: 0xf4f7ff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const starsPoints = new THREE.Points(starsGeo, starsMat);
  starsPoints.frustumCulled = false;
  scene.add(starsPoints);

  return {
    skyDome,
    skyUniforms,
    sunMesh,
    moonMesh,
    starsMat,
    starsPoints,
  };
}
