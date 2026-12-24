import * as THREE from 'three';
import { WorldLightingRefs } from './world';

interface SkyKeyframe {
  hour: number;
  topColor: number;
  horizonColor: number;
  sunColor: number;
  sunIntensity: number;
  moonIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogDensity: number;
  starsOpacity: number;
  nightFactor: number;
  exposure: number;
}

const KEYFRAMES: SkyKeyframe[] = [
  {
    hour: 0.0,
    topColor: 0x050914,
    horizonColor: 0x0d172a,
    sunColor: 0xff7040,
    sunIntensity: 0.0,
    moonIntensity: 0.48,
    hemiSky: 0x1e2f52,
    hemiGround: 0x0b0f18,
    hemiIntensity: 0.42,
    fogDensity: 0.0056,
    starsOpacity: 0.96,
    nightFactor: 1.0,
    exposure: 0.95,
  },
  {
    hour: 4.8,
    topColor: 0x0a1328,
    horizonColor: 0x1e2845,
    sunColor: 0xff7040,
    sunIntensity: 0.0,
    moonIntensity: 0.36,
    hemiSky: 0x26385e,
    hemiGround: 0x101522,
    hemiIntensity: 0.44,
    fogDensity: 0.0058,
    starsOpacity: 0.78,
    nightFactor: 0.95,
    exposure: 0.96,
  },
  {
    hour: 5.8,
    topColor: 0x2d4875,
    horizonColor: 0xe37c46,
    sunColor: 0xff8340,
    sunIntensity: 0.65,
    moonIntensity: 0.06,
    hemiSky: 0xd98a6c,
    hemiGround: 0x3b2d24,
    hemiIntensity: 0.56,
    fogDensity: 0.0062,
    starsOpacity: 0.16,
    nightFactor: 0.55,
    exposure: 1.0,
  },
  {
    hour: 6.7,
    topColor: 0x4575ad,
    horizonColor: 0xf7a860,
    sunColor: 0xffab5c,
    sunIntensity: 1.48,
    moonIntensity: 0.0,
    hemiSky: 0xffcda3,
    hemiGround: 0x594a36,
    hemiIntensity: 0.68,
    fogDensity: 0.0056,
    starsOpacity: 0.0,
    nightFactor: 0.08,
    exposure: 1.05,
  },
  {
    hour: 8.5,
    topColor: 0x3a7ec2,
    horizonColor: 0xa6cfec,
    sunColor: 0xfff1d6,
    sunIntensity: 2.15,
    moonIntensity: 0.0,
    hemiSky: 0xcbe6ff,
    hemiGround: 0x5c5342,
    hemiIntensity: 0.74,
    fogDensity: 0.0048,
    starsOpacity: 0.0,
    nightFactor: 0.0,
    exposure: 1.08,
  },
  {
    hour: 12.5,
    topColor: 0x2771ba,
    horizonColor: 0xb6ddf5,
    sunColor: 0xfff8ea,
    sunIntensity: 2.45,
    moonIntensity: 0.0,
    hemiSky: 0xdbf0ff,
    hemiGround: 0x695f4a,
    hemiIntensity: 0.82,
    fogDensity: 0.0042,
    starsOpacity: 0.0,
    nightFactor: 0.0,
    exposure: 1.1,
  },
  {
    hour: 16.2,
    topColor: 0x3b78b5,
    horizonColor: 0xc9d9e8,
    sunColor: 0xffe6ba,
    sunIntensity: 1.98,
    moonIntensity: 0.0,
    hemiSky: 0xcce0f5,
    hemiGround: 0x5c513e,
    hemiIntensity: 0.72,
    fogDensity: 0.0046,
    starsOpacity: 0.0,
    nightFactor: 0.0,
    exposure: 1.06,
  },
  {
    hour: 17.8,
    topColor: 0x3d477a,
    horizonColor: 0xf27966,
    sunColor: 0xff7647,
    sunIntensity: 1.18,
    moonIntensity: 0.0,
    hemiSky: 0xf59482,
    hemiGround: 0x45322e,
    hemiIntensity: 0.62,
    fogDensity: 0.0058,
    starsOpacity: 0.06,
    nightFactor: 0.35,
    exposure: 1.02,
  },
  {
    hour: 18.8,
    topColor: 0x1b2347,
    horizonColor: 0xb8506b,
    sunColor: 0xff5436,
    sunIntensity: 0.22,
    moonIntensity: 0.16,
    hemiSky: 0x6b4f78,
    hemiGround: 0x211a26,
    hemiIntensity: 0.48,
    fogDensity: 0.006,
    starsOpacity: 0.52,
    nightFactor: 0.85,
    exposure: 0.96,
  },
  {
    hour: 20.0,
    topColor: 0x070f21,
    horizonColor: 0x101c34,
    sunColor: 0xff6633,
    sunIntensity: 0.0,
    moonIntensity: 0.44,
    hemiSky: 0x223357,
    hemiGround: 0x0d111c,
    hemiIntensity: 0.42,
    fogDensity: 0.0056,
    starsOpacity: 0.92,
    nightFactor: 1.0,
    exposure: 0.95,
  },
  {
    hour: 24.0,
    topColor: 0x050914,
    horizonColor: 0x0d172a,
    sunColor: 0xff7040,
    sunIntensity: 0.0,
    moonIntensity: 0.48,
    hemiSky: 0x1e2f52,
    hemiGround: 0x0b0f18,
    hemiIntensity: 0.42,
    fogDensity: 0.0056,
    starsOpacity: 0.96,
    nightFactor: 1.0,
    exposure: 0.95,
  },
];

// Pre-allocated color & vector helpers (zero GC in loop)
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _sunDir = new THREE.Vector3();
const _moonDir = new THREE.Vector3();

export function getPhaseLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5.2 && h < 7.5) return 'Sunrise';
  if (h >= 7.5 && h < 12.0) return 'Morning';
  if (h >= 12.0 && h < 17.0) return 'Afternoon';
  if (h >= 17.0 && h < 19.3) return 'Sunset';
  return 'Night';
}

export function formatDigitalClock(hour: number): string {
  const hNorm = ((hour % 24) + 24) % 24;
  const totalSeconds = Math.floor(hNorm * 3600 + 1e-6) % 86400;
  const hh = Math.floor(totalSeconds / 3600);
  const mm = Math.floor((totalSeconds % 3600) / 60);
  const ss = totalSeconds % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export type WeatherMode = 'clear' | 'cloudy' | 'rain' | 'fog' | 'hill-mist';

const _weatherTint = new THREE.Color();
const _cloudDay = new THREE.Color(0xf8fbff);
const _cloudWarm = new THREE.Color(0xffb584);
const _cloudNight = new THREE.Color(0x1f2d47);
const _cloudRain = new THREE.Color(0x6c7c8f);

export class DayNightController {
  private readonly refs: WorldLightingRefs;
  private readonly scene: THREE.Scene;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;
  private readonly renderer: THREE.WebGLRenderer;
  private weather: WeatherMode = 'clear';
  private qualityFogScale = 1.0;
  private cloudCoverSmooth = 0.34;
  private cloudTime = 0;

  constructor(
    refs: WorldLightingRefs,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    moonLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    fog: THREE.FogExp2,
    renderer: THREE.WebGLRenderer
  ) {
    this.refs = refs;
    this.scene = scene;
    this.sunLight = sunLight;
    this.moonLight = moonLight;
    this.hemiLight = hemiLight;
    this.fog = fog;
    this.renderer = renderer;
  }

  public setWeather(mode: WeatherMode) {
    this.weather = mode;
  }

  public getWeather(): WeatherMode {
    return this.weather;
  }

  public setQualityFogScale(scale: number) {
    this.qualityFogScale = THREE.MathUtils.clamp(scale, 0.75, 1.4);
  }

  public update(hour: number, focusPos: THREE.Vector3, elevationASL = 676, dt = 0.016) {
    const h = ((hour % 24) + 24) % 24;
    this.cloudTime += Math.min(Math.max(dt, 0), 0.1);

    // Locate surrounding keyframes
    let prev = KEYFRAMES[0];
    let next = KEYFRAMES[KEYFRAMES.length - 1];
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (h >= KEYFRAMES[i].hour && h <= KEYFRAMES[i + 1].hour) {
        prev = KEYFRAMES[i];
        next = KEYFRAMES[i + 1];
        break;
      }
    }

    const span = Math.max(0.0001, next.hour - prev.hour);
    const t = THREE.MathUtils.smoothstep((h - prev.hour) / span, 0, 1);

    const nightFactor = THREE.MathUtils.lerp(prev.nightFactor, next.nightFactor, t);

    // Weather atmospheric coefficients (strictly bounded so visibility & controls never break)
    let sunMult = 1.0;
    let hemiMult = 1.0;
    let fogMult = 0.36;
    let skyDesatBlend = 0.0;
    let starsMult = 1.0;

    if (this.weather === 'cloudy') {
      sunMult = 0.62;
      hemiMult = 1.08;
      fogMult = 0.56;
      skyDesatBlend = 0.38;
      starsMult = 0.25;
      _weatherTint.setHex(nightFactor > 0.5 ? 0x1e293b : 0x9aa8b8);
    } else if (this.weather === 'rain') {
      sunMult = 0.42;
      hemiMult = 0.96;
      fogMult = 0.78;
      skyDesatBlend = 0.55;
      starsMult = 0.05;
      _weatherTint.setHex(nightFactor > 0.5 ? 0x152030 : 0x738599);
    } else if (this.weather === 'fog') {
      sunMult = 0.55;
      hemiMult = 1.12;
      fogMult = 1.18; // Safe navigable valley fog (~180m visibility, never blinding)
      skyDesatBlend = 0.64;
      starsMult = 0.12;
      _weatherTint.setHex(nightFactor > 0.5 ? 0x1e2c3d : 0xc5d2de);
    } else if (this.weather === 'hill-mist') {
      const hillFactor = THREE.MathUtils.clamp((elevationASL - 950) / 800, 0.25, 1.0);
      sunMult = THREE.MathUtils.lerp(0.84, 0.58, hillFactor);
      hemiMult = 1.08;
      fogMult = THREE.MathUtils.lerp(0.55, 1.12, hillFactor);
      skyDesatBlend = THREE.MathUtils.lerp(0.22, 0.56, hillFactor);
      starsMult = 0.35;
      _weatherTint.setHex(nightFactor > 0.5 ? 0x203147 : 0xcbe0eb);
    }

    // 1. Sky Dome & Fog
    _cA.setHex(prev.topColor);
    _cB.setHex(next.topColor);
    this.refs.skyUniforms.uTopColor.value.copy(_cA).lerp(_cB, t);
    if (skyDesatBlend > 0) {
      this.refs.skyUniforms.uTopColor.value.lerp(_weatherTint, skyDesatBlend);
    }

    _cA.setHex(prev.horizonColor);
    _cB.setHex(next.horizonColor);
    this.refs.skyUniforms.uHorizonColor.value.copy(_cA).lerp(_cB, t);
    if (skyDesatBlend > 0) {
      this.refs.skyUniforms.uHorizonColor.value.lerp(_weatherTint, skyDesatBlend * 0.85);
    }
    this.fog.color.copy(this.refs.skyUniforms.uHorizonColor.value);
    this.fog.density = Math.min(
      0.0068,
      THREE.MathUtils.lerp(prev.fogDensity, next.fogDensity, t) * fogMult * this.qualityFogScale
    );

    // 2. Sun & Moon Arc (6 AM East rise -> 12 PM zenith -> 6 PM West set), centered on focusPos
    const sunAngle = ((h - 6.0) / 24.0) * Math.PI * 2;
    _sunDir.set(Math.cos(sunAngle), Math.sin(sunAngle), -0.36 * Math.sin(sunAngle) - 0.25);
    _sunDir.normalize();

    const skyOrbitRadius = 820;
    this.refs.sunMesh.position.copy(focusPos).addScaledVector(_sunDir, skyOrbitRadius);
    this.refs.sunMesh.visible = _sunDir.y > -0.15 && this.weather !== 'rain' && this.weather !== 'fog';

    _moonDir.copy(_sunDir).negate();
    this.refs.moonMesh.position.copy(focusPos).addScaledVector(_moonDir, skyOrbitRadius);
    this.refs.moonMesh.visible = _moonDir.y > -0.15 && this.weather !== 'rain';

    // 3. Directional Sun Light & Shadows (offset cleanly from focusPos elevation)
    _cA.setHex(prev.sunColor);
    _cB.setHex(next.sunColor);
    this.sunLight.color.copy(_cA).lerp(_cB, t);
    (this.refs.sunMesh.material as THREE.MeshBasicMaterial).color.copy(this.sunLight.color);

    const sunIntensity = THREE.MathUtils.lerp(prev.sunIntensity, next.sunIntensity, t) * sunMult;
    this.sunLight.intensity = sunIntensity;

    const sunElev = Math.max(0.08, _sunDir.y);
    this.sunLight.position.set(
      focusPos.x + _sunDir.x * 80,
      focusPos.y + Math.max(12, sunElev * 95),
      focusPos.z + _sunDir.z * 80
    );
    this.sunLight.target.position.copy(focusPos);

    // 4. Directional Moon Light (soft silver-blue fill at night)
    this.moonLight.intensity = THREE.MathUtils.lerp(prev.moonIntensity, next.moonIntensity, t) * (this.weather === 'rain' ? 0.6 : 1.0);
    this.moonLight.position.set(
      focusPos.x + _moonDir.x * 75,
      focusPos.y + Math.max(20, _moonDir.y * 80),
      focusPos.z + _moonDir.z * 75
    );
    this.moonLight.target.position.copy(focusPos);

    // 5. Hemisphere Fill & Tone Mapping Exposure
    _cA.setHex(prev.hemiSky);
    _cB.setHex(next.hemiSky);
    this.hemiLight.color.copy(_cA).lerp(_cB, t);

    _cA.setHex(prev.hemiGround);
    _cB.setHex(next.hemiGround);
    this.hemiLight.groundColor.copy(_cA).lerp(_cB, t);

    this.hemiLight.intensity = THREE.MathUtils.lerp(prev.hemiIntensity, next.hemiIntensity, t) * hemiMult;
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(prev.exposure, next.exposure, t);

    // 5b. Volumetric Sky Shader Uniforms (Mie sun halo + drifting FBM clouds)
    const targetCloudCover =
      this.weather === 'rain'
        ? 0.9
        : this.weather === 'cloudy'
          ? 0.72
          : this.weather === 'fog'
            ? 0.68
            : this.weather === 'hill-mist'
              ? 0.62
              : 0.34;
    this.cloudCoverSmooth = THREE.MathUtils.lerp(
      this.cloudCoverSmooth,
      targetCloudCover,
      1 - Math.exp(-Math.max(dt, 0.016) * 2.5)
    );

    const sunWarmth = THREE.MathUtils.clamp(1.0 - Math.abs(_sunDir.y - 0.14) / 0.28, 0, 1) * (1 - nightFactor);
    const cloudCol = this.refs.skyUniforms.uCloudColor.value;
    cloudCol.copy(_cloudDay).lerp(_cloudWarm, sunWarmth * 0.72);
    if (this.weather === 'rain' || this.weather === 'cloudy') {
      cloudCol.lerp(_cloudRain, this.weather === 'rain' ? 0.65 : 0.32);
    }
    cloudCol.lerp(_cloudNight, nightFactor * 0.88);

    this.refs.skyUniforms.uSunDir.value.copy(_sunDir);
    this.refs.skyUniforms.uSunColor.value.copy(this.sunLight.color);
    this.refs.skyUniforms.uCloudCover.value = this.cloudCoverSmooth;
    this.refs.skyUniforms.uTime.value = this.cloudTime;

    // 6. Stars (anchored to focusPos)
    const starsOpacity = THREE.MathUtils.lerp(prev.starsOpacity, next.starsOpacity, t) * starsMult;
    this.refs.starsMat.opacity = starsOpacity;
    this.refs.starsPoints.visible = starsOpacity > 0.01;
    this.refs.starsPoints.position.copy(focusPos);
    this.refs.starsPoints.rotation.y = h * 0.04;

    // 7. Nighttime Streetlights, Ghanta Ghar Clock Dial & Building Windows (extra glow in rain/fog)
    const lampBoost = this.weather === 'rain' || this.weather === 'fog' ? Math.max(nightFactor, 0.45) : nightFactor;

    this.scene.environmentIntensity = (0.28 + (1 - nightFactor) * 0.72) * (this.weather === 'rain' ? 0.82 : 1.0);
    this.refs.lampMat.emissiveIntensity = 0.08 + lampBoost * 2.4;
    this.refs.clockMat.emissiveIntensity = 0.16 + lampBoost * 1.15;

    for (const mat of this.refs.buildingMaterials) {
      mat.emissiveIntensity = lampBoost * 1.05;
    }

    for (let i = 0; i < this.refs.nightPointLights.length; i++) {
      const pl = this.refs.nightPointLights[i];
      // Index 0 is the Ghanta Ghar monument light; others are street pools
      pl.intensity = i === 0 ? lampBoost * 28 : lampBoost * 18;
    }
  }
}
