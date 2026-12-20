// ============================================================
// 昼夜大气光影系统（晨曦 / 正午 / 夕照 / 月夜）
//
// 借鉴《方寸营造》的大气远山雾化 + 星露谷温暖田园色温，
// 支持自动跟随后端游戏时间，也支持手动预览四个时刻。
// ============================================================

import * as THREE from "../vendor/three.module.min.js";

export interface SkySample {
  hour: number;
  sunIntensity: number;
  nightGlow: number;
  fogDensity: number;
  sunElev: number;
}

/** 按 0..24 小时插值采样昼夜光影关键参数（供渲染与自动化校验复用） */
export function sampleSkyAtHour(rawHour: number): SkySample {
  const hour = ((rawHour % 24) + 24) % 24;
  let a = KEYFRAMES[0]!;
  let b = KEYFRAMES[KEYFRAMES.length - 1]!;
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const k0 = KEYFRAMES[i]!;
    const k1 = KEYFRAMES[i + 1]!;
    if (hour >= k0.hour && hour <= k1.hour) {
      a = k0;
      b = k1;
      break;
    }
  }
  const span = Math.max(0.001, b.hour - a.hour);
  const t = Math.max(0, Math.min(1, (hour - a.hour) / span));
  return {
    hour,
    sunIntensity: a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t,
    nightGlow: a.nightGlow + (b.nightGlow - a.nightGlow) * t,
    fogDensity: a.fogDensity + (b.fogDensity - a.fogDensity) * t,
    sunElev: a.sunElev + (b.sunElev - a.sunElev) * t,
  };
}

export type LightingPreset = "auto" | "dawn" | "noon" | "dusk" | "night";

interface SkyKeyframe {
  hour: number;
  skyTop: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunElev: number; // 太阳高度角（度）
  sunAzim: number; // 太阳方位角（度，负=东，正=西）
  nightGlow: number; // 0=熄灯, 1=满暖灯
}

const KEYFRAMES: SkyKeyframe[] = [
  {
    // 00:00 深夜月色
    hour: 0,
    skyTop: 0x101a30,
    skyHorizon: 0x223354,
    fogColor: 0x1d2b47,
    fogDensity: 0.0052,
    sunColor: 0x8bb0e8,
    sunIntensity: 0.55,
    hemiSky: 0x415b8c,
    hemiGround: 0x1a2030,
    hemiIntensity: 0.62,
    sunElev: 42,
    sunAzim: -30,
    nightGlow: 1.0,
  },
  {
    // 05:30 破晓微光
    hour: 5.5,
    skyTop: 0x3f5885,
    skyHorizon: 0xe6a78c,
    fogColor: 0xc29e97,
    fogDensity: 0.0056,
    sunColor: 0xffc499,
    sunIntensity: 1.05,
    hemiSky: 0xd9b3a3,
    hemiGround: 0x5c5349,
    hemiIntensity: 0.78,
    sunElev: 18,
    sunAzim: -68,
    nightGlow: 0.45,
  },
  {
    // 07:00 清晨薄雾（星露谷开局 06:00~08:00 黄金晨曦）
    hour: 7.0,
    skyTop: 0x6ba7d6,
    skyHorizon: 0xf7dfc0,
    fogColor: 0xdde0d2,
    fogDensity: 0.0044,
    sunColor: 0xffe4b8,
    sunIntensity: 1.65,
    hemiSky: 0xd6ecff,
    hemiGround: 0x7c8c64,
    hemiIntensity: 0.92,
    sunElev: 30,
    sunAzim: -52,
    nightGlow: 0.0,
  },
  {
    // 12:30 明朗正午
    hour: 12.5,
    skyTop: 0x5ea5e0,
    skyHorizon: 0xd8eef7,
    fogColor: 0xd0e6ec,
    fogDensity: 0.0032,
    sunColor: 0xfff8e8,
    sunIntensity: 1.95,
    hemiSky: 0xdff2ff,
    hemiGround: 0x8a9c6e,
    hemiIntensity: 1.02,
    sunElev: 58,
    sunAzim: -8,
    nightGlow: 0.0,
  },
  {
    // 17:45 夕照霞光（类《方寸营造》夕照暖金）
    hour: 17.75,
    skyTop: 0x6e7ca1,
    skyHorizon: 0xf2a772,
    fogColor: 0xd9ab8b,
    fogDensity: 0.0050,
    sunColor: 0xffa75e,
    sunIntensity: 1.75,
    hemiSky: 0xf5c396,
    hemiGround: 0x705749,
    hemiIntensity: 0.85,
    sunElev: 22,
    sunAzim: 58,
    nightGlow: 0.45,
  },
  {
    // 19:30 暮色蓝调
    hour: 19.5,
    skyTop: 0x243359,
    skyHorizon: 0x7a5c78,
    fogColor: 0x454463,
    fogDensity: 0.0056,
    sunColor: 0xb0a3d4,
    sunIntensity: 0.72,
    hemiSky: 0x6976a6,
    hemiGround: 0x2c2e3d,
    hemiIntensity: 0.68,
    sunElev: 28,
    sunAzim: 40,
    nightGlow: 0.92,
  },
  {
    // 21:30 静谧月夜
    hour: 21.5,
    skyTop: 0x121d36,
    skyHorizon: 0x24385c,
    fogColor: 0x1e2e4d,
    fogDensity: 0.0052,
    sunColor: 0x91b6ed,
    sunIntensity: 0.58,
    hemiSky: 0x445f94,
    hemiGround: 0x1b2233,
    hemiIntensity: 0.64,
    sunElev: 44,
    sunAzim: 25,
    nightGlow: 1.0,
  },
  {
    // 24:00 循环回 00:00
    hour: 24,
    skyTop: 0x101a30,
    skyHorizon: 0x223354,
    fogColor: 0x1d2b47,
    fogDensity: 0.0052,
    sunColor: 0x8bb0e8,
    sunIntensity: 0.55,
    hemiSky: 0x415b8c,
    hemiGround: 0x1a2030,
    hemiIntensity: 0.62,
    sunElev: 42,
    sunAzim: -30,
    nightGlow: 1.0,
  },
];

const PRESET_HOURS: Record<Exclude<LightingPreset, "auto">, number> = {
  dawn: 6.75,
  noon: 12.5,
  dusk: 17.75,
  night: 21.5,
};

export interface NightLightTarget {
  pointLight?: THREE.PointLight;
  emissiveMaterial?: THREE.MeshStandardMaterial;
  baseIntensity: number;
}

export class AtmosphereSystem {
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;
  readonly skyMesh: THREE.Mesh;

  private readonly skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };

  private nightTargets: NightLightTarget[] = [];
  private currentNightGlow = 0;

  private readonly cA = new THREE.Color();
  private readonly cB = new THREE.Color();

  constructor(scene: THREE.Scene) {
    // 1. 柔和指数雾（让远山自然融进晨雾/夕照/夜色）
    this.fog = new THREE.FogExp2(0xdde0d2, 0.004);
    scene.fog = this.fog;

    // 2. 半球环境光（天空补光 + 草地暖反光）
    this.hemiLight = new THREE.HemisphereLight(0xd6ecff, 0x7c8c64, 0.92);
    scene.add(this.hemiLight);

    // 3. 主太阳/月亮方向光（开启实时柔光阴影）
    this.sunLight = new THREE.DirectionalLight(0xffe4b8, 1.65);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 160;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.target.position.set(25, 0, 20);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 4. 渐变天空穹顶（带柔和太阳/月亮光晕）
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x6ba7d6) },
      uHorizonColor: { value: new THREE.Color(0xf7dfc0) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.4, -0.8).normalize() },
      uSunColor: { value: new THREE.Color(0xffe4b8) },
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y * 1.9, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));
          float sunAmt = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 24.0) * 0.35;
          col += uSunColor * smoothstep(0.996, 0.9992, sunAmt) * 0.6;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(210, 24, 16), skyMat);
    this.skyMesh.position.set(25, 0, 20);
    scene.add(this.skyMesh);
  }

  /** 注册夜间自动点亮的灯光或发光窗户材质 */
  registerNightTarget(target: NightLightTarget): void {
    this.nightTargets.push(target);
  }

  get nightGlow(): number {
    return this.currentNightGlow;
  }

  /** 根据游戏分钟数或手动预设刷新整套氛围光影 */
  update(gameTimeMinutes: number, preset: LightingPreset, weatherType: string): void {
    const hour =
      preset === "auto"
        ? (((gameTimeMinutes % 1440) + 1440) % 1440) / 60
        : PRESET_HOURS[preset];

    // 找相邻两个关键帧插值
    let k0 = KEYFRAMES[0]!;
    let k1 = KEYFRAMES[KEYFRAMES.length - 1]!;
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (hour >= KEYFRAMES[i]!.hour && hour <= KEYFRAMES[i + 1]!.hour) {
        k0 = KEYFRAMES[i]!;
        k1 = KEYFRAMES[i + 1]!;
        break;
      }
    }
    const span = Math.max(0.001, k1.hour - k0.hour);
    const t = THREE.MathUtils.smoothstep((hour - k0.hour) / span, 0, 1);

    // 阴雨天适当降低饱和度与太阳直射
    const overcast =
      weatherType === "storm" ? 0.55 : weatherType === "rain" ? 0.38 : weatherType === "cloudy" ? 0.2 : 0;

    this.lerpColorInto(this.skyUniforms.uTopColor.value, k0.skyTop, k1.skyTop, t);
    this.lerpColorInto(this.skyUniforms.uHorizonColor.value, k0.skyHorizon, k1.skyHorizon, t);
    this.lerpColorInto(this.fog.color, k0.fogColor, k1.fogColor, t);
    this.lerpColorInto(this.sunLight.color, k0.sunColor, k1.sunColor, t);
    this.lerpColorInto(this.hemiLight.color, k0.hemiSky, k1.hemiSky, t);
    this.lerpColorInto(this.hemiLight.groundColor, k0.hemiGround, k1.hemiGround, t);

    if (overcast > 0) {
      const gray = new THREE.Color(0x8c9aa8);
      this.skyUniforms.uTopColor.value.lerp(gray, overcast * 0.65);
      this.skyUniforms.uHorizonColor.value.lerp(gray, overcast * 0.55);
      this.fog.color.lerp(gray, overcast * 0.5);
    }

    this.fog.density =
      THREE.MathUtils.lerp(k0.fogDensity, k1.fogDensity, t) * (1 + overcast * 0.55);
    this.sunLight.intensity =
      THREE.MathUtils.lerp(k0.sunIntensity, k1.sunIntensity, t) * (1 - overcast * 0.45);
    this.hemiLight.intensity = THREE.MathUtils.lerp(k0.hemiIntensity, k1.hemiIntensity, t);

    // 计算太阳方向并移动光源（让阴影随时间流转）
    const elevRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(k0.sunElev, k1.sunElev, t));
    const azimRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(k0.sunAzim, k1.sunAzim, t));
    const radius = 64;
    const sx = Math.sin(azimRad) * Math.cos(elevRad) * radius;
    const sy = Math.sin(elevRad) * radius;
    const sz = Math.cos(azimRad) * Math.cos(elevRad) * radius * 0.45;
    this.sunLight.position.set(25 + sx, Math.max(10, sy), 20 + sz);

    // 天空太阳圆盘放在北边地平线方向（方便 3/4 镜头看到落日/晨曦）
    this.skyUniforms.uSunDir.value
      .set(Math.sin(azimRad) * 0.65, Math.sin(elevRad) * 0.42 + 0.08, -1)
      .normalize();
    this.skyUniforms.uSunColor.value.copy(this.sunLight.color);

    // 夜晚窗户与路灯渐亮
    this.currentNightGlow = THREE.MathUtils.lerp(k0.nightGlow, k1.nightGlow, t);
    for (const nt of this.nightTargets) {
      if (nt.pointLight) {
        nt.pointLight.intensity = nt.baseIntensity * this.currentNightGlow;
        nt.pointLight.visible = this.currentNightGlow > 0.02;
      }
      if (nt.emissiveMaterial) {
        nt.emissiveMaterial.emissiveIntensity = nt.baseIntensity * this.currentNightGlow;
      }
    }
  }

  private lerpColorInto(out: THREE.Color, hexA: number, hexB: number, t: number): void {
    this.cA.setHex(hexA);
    this.cB.setHex(hexB);
    out.copy(this.cA).lerp(this.cB, t);
  }
}
