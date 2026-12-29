// ============================================================
// 动态氛围粒子系统：烟囱炊烟 + 夜间萤火虫 + 雨雪天气
// ============================================================

import * as THREE from "../vendor/three.module.min.js";

interface SmokePuff {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  baseSize: number;
  vx: number;
  vz: number;
}

export interface SeasonalParticleStyle {
  active: boolean;
  color: number;
  size: number;
  opacity: number;
  fallSpeed: number;
  driftAmp: number;
  fireflyBoost: number;
}

export function seasonalParticleStyle(
  season: string,
  weatherType: string,
  nightGlow: number,
): SeasonalParticleStyle {
  const s = (season || "spring").toLowerCase();
  const rainy = weatherType === "rain" || weatherType === "storm" || weatherType === "snow";
  const fireflyBoost = s === "summer" ? 1.35 : s === "winter" ? 0.0 : 0.85;
  if (rainy) {
    return { active: false, color: 0xffffff, size: 0.25, opacity: 0, fallSpeed: 1.5, driftAmp: 0.8, fireflyBoost: 0 };
  }
  switch (s) {
    case "spring":
      return { active: nightGlow < 0.75, color: 0xffb7cc, size: 0.30, opacity: 0.72 * (1 - nightGlow * 0.6), fallSpeed: 1.15, driftAmp: 1.35, fireflyBoost };
    case "autumn":
      return { active: nightGlow < 0.8, color: 0xe87e35, size: 0.34, opacity: 0.76 * (1 - nightGlow * 0.5), fallSpeed: 1.45, driftAmp: 1.85, fireflyBoost };
    case "winter":
      return { active: true, color: 0xeef7ff, size: 0.26, opacity: 0.45, fallSpeed: 0.95, driftAmp: 0.9, fireflyBoost: 0 };
    case "summer":
    default:
      return { active: nightGlow < 0.45, color: 0xfcf4d9, size: 0.20, opacity: 0.38 * (1 - nightGlow), fallSpeed: 0.55, driftAmp: 0.75, fireflyBoost };
  }
}

export class WeatherAndParticles {
  readonly group = new THREE.Group();

  private chimneyOrigin: THREE.Vector3 | null = null;
  private smokePuffs: SmokePuff[] = [];
  private smokeGeom = new THREE.BoxGeometry(1, 1, 1);
  private smokeTimer = 0;

  private fireflyPoints: THREE.Points;
  private fireflySeeds: Float32Array;

  private seasonalPoints: THREE.Points;
  private seasonalPositions: Float32Array;
  private seasonalCount = 120;

  private precipPoints: THREE.Points;
  private precipPositions: Float32Array;
  private precipCount = 650;
  private currentWeather = "sunny";

  constructor() {
    this.group.name = "module:weather-particles";

    // 1. 夜间萤火虫（围绕池塘、草地与路灯轻盈飞舞）
    const ffCount = 48;
    const ffPos = new Float32Array(ffCount * 3);
    this.fireflySeeds = new Float32Array(ffCount * 3);
    for (let i = 0; i < ffCount; i++) {
      // 一半聚在池塘附近，一半散落在草地
      const nearPond = i < 20;
      const bx = nearPond ? 34 + Math.random() * 12 : 8 + Math.random() * 34;
      const bz = nearPond ? 27 + Math.random() * 11 : 8 + Math.random() * 28;
      const by = 0.6 + Math.random() * 1.8;
      ffPos[i * 3] = bx;
      ffPos[i * 3 + 1] = by;
      ffPos[i * 3 + 2] = bz;
      this.fireflySeeds[i * 3] = bx;
      this.fireflySeeds[i * 3 + 1] = by;
      this.fireflySeeds[i * 3 + 2] = bz;
    }
    const ffGeom = new THREE.BufferGeometry();
    ffGeom.setAttribute("position", new THREE.BufferAttribute(ffPos, 3));
    const ffMat = new THREE.PointsMaterial({
      color: 0xffe97d,
      size: 0.28,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.fireflyPoints = new THREE.Points(ffGeom, ffMat);
    this.group.add(this.fireflyPoints);

    // 2. 雨雪粒子池
    this.precipPositions = new Float32Array(this.precipCount * 3);
    for (let i = 0; i < this.precipCount; i++) {
      this.precipPositions[i * 3] = Math.random() * 58 - 4;
      this.precipPositions[i * 3 + 1] = Math.random() * 26;
      this.precipPositions[i * 3 + 2] = Math.random() * 48 - 4;
    }
    const pGeom = new THREE.BufferGeometry();
    pGeom.setAttribute("position", new THREE.BufferAttribute(this.precipPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xcbe4f5,
      size: 0.24,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.precipPoints = new THREE.Points(pGeom, pMat);
    this.group.add(this.precipPoints);

    // 3. 四季氛围飘落粒子（春花瓣 / 夏浮絮 / 秋枫叶 / 冬微雪）
    this.seasonalPositions = new Float32Array(this.seasonalCount * 3);
    for (let i = 0; i < this.seasonalCount; i++) {
      this.seasonalPositions[i * 3] = Math.random() * 54 - 2;
      this.seasonalPositions[i * 3 + 1] = 0.8 + Math.random() * 18;
      this.seasonalPositions[i * 3 + 2] = Math.random() * 44 - 2;
    }
    const sGeom = new THREE.BufferGeometry();
    sGeom.setAttribute("position", new THREE.BufferAttribute(this.seasonalPositions, 3));
    const sMat = new THREE.PointsMaterial({
      color: 0xffb7cc,
      size: 0.30,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.seasonalPoints = new THREE.Points(sGeom, sMat);
    this.group.add(this.seasonalPoints);
  }

  setChimneyOrigin(pos?: THREE.Vector3): void {
    this.chimneyOrigin = pos ? pos.clone() : null;
  }

  // Stretch only precipitation: chimney smoke must stay attached to its roof.
  setPrecipitationBounds(width:number,height:number,north=0){
    const sx=(width+8)/58,sz=(height+8)/48;
    this.precipPoints.scale.set(sx,1,sz);
    this.precipPoints.position.set(4*(sx-1),0,4*(sz-1)-north);
  }

  update(dt: number, elapsedSec: number, weatherType: string, nightGlow: number, season = "spring"): void {
    this.currentWeather = weatherType;

    // 1. 农舍体素炊烟（复用共享几何体，温暖生活感）
    if (this.chimneyOrigin) {
      this.smokeTimer += dt;
      if (this.smokeTimer >= 0.72) {
        this.smokeTimer = 0;
        const baseSize = 0.28 + Math.random() * 0.14;
        const mat = new THREE.MeshStandardMaterial({
          color: 0xf4f2ed,
          roughness: 1,
          transparent: true,
          opacity: 0.68,
        });
        const mesh = new THREE.Mesh(this.smokeGeom, mat);
        mesh.scale.setScalar(baseSize);
        mesh.position.copy(this.chimneyOrigin);
        this.group.add(mesh);
        this.smokePuffs.push({
          mesh,
          age: 0,
          life: 4.2 + Math.random() * 1.2,
          baseSize,
          vx: 0.35 + Math.random() * 0.25,
          vz: -0.15 + (Math.random() - 0.5) * 0.2,
        });
      }
    }

    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const p = this.smokePuffs[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.smokePuffs.splice(i, 1);
        continue;
      }
      const prog = p.age / p.life;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += (0.85 - prog * 0.25) * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(p.baseSize * (1 + prog * 1.9));
      (p.mesh.material as THREE.MeshStandardMaterial).opacity = (1 - prog) * 0.58;
    }

    const sStyle = seasonalParticleStyle(season, weatherType, nightGlow);

    // 2. 萤火虫（夏夜最盛，冬夜与雨雪天躲起来）
    const ffMat = this.fireflyPoints.material as THREE.PointsMaterial;
    const showFF = nightGlow > 0.2 && sStyle.fireflyBoost > 0 && weatherType !== "rain" && weatherType !== "storm" && weatherType !== "snow";
    ffMat.opacity = showFF ? Math.min(1, nightGlow * sStyle.fireflyBoost * (0.65 + 0.3 * Math.sin(elapsedSec * 2.5))) : 0;
    if (showFF) {
      const attr = this.fireflyPoints.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const bx = this.fireflySeeds[i * 3]!;
        const by = this.fireflySeeds[i * 3 + 1]!;
        const bz = this.fireflySeeds[i * 3 + 2]!;
        attr.setXYZ(
          i,
          bx + Math.sin(elapsedSec * 0.9 + i * 1.7) * 0.9,
          by + Math.sin(elapsedSec * 1.8 + i * 2.3) * 0.35,
          bz + Math.cos(elapsedSec * 0.8 + i * 1.3) * 0.9,
        );
      }
      attr.needsUpdate = true;
    }

    // 3. 四季飘落粒子
    const sMat = this.seasonalPoints.material as THREE.PointsMaterial;
    if (sStyle.active) {
      sMat.color.setHex(sStyle.color);
      sMat.size = sStyle.size;
      sMat.opacity = sStyle.opacity;
      const sAttr = this.seasonalPoints.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < this.seasonalCount; i++) {
        let x = this.seasonalPositions[i * 3]! + Math.sin(elapsedSec * 0.7 + i * 1.1) * sStyle.driftAmp * dt;
        let y = this.seasonalPositions[i * 3 + 1]! - sStyle.fallSpeed * dt;
        let z = this.seasonalPositions[i * 3 + 2]! + Math.cos(elapsedSec * 0.5 + i * 0.9) * (sStyle.driftAmp * 0.5) * dt;
        if (y < 0.3) {
          y = 16 + Math.random() * 4;
          x = Math.random() * 54 - 2;
          z = Math.random() * 44 - 2;
        }
        this.seasonalPositions[i * 3] = x;
        this.seasonalPositions[i * 3 + 1] = y;
        this.seasonalPositions[i * 3 + 2] = z;
      }
      sAttr.needsUpdate = true;
    } else {
      sMat.opacity = 0;
    }

    // 3. 雨雪粒子
    const pMat = this.precipPoints.material as THREE.PointsMaterial;
    const isRain = this.currentWeather === "rain" || this.currentWeather === "storm";
    const isSnow = this.currentWeather === "snow";
    if (!isRain && !isSnow) {
      pMat.opacity = 0;
      return;
    }

    pMat.color.setHex(isSnow ? 0xffffff : 0xbddcf2);
    pMat.size = isSnow ? 0.32 : 0.22;
    pMat.opacity = this.currentWeather === "storm" ? 0.78 : 0.62;

    const fallSpeed = isSnow ? 3.2 : this.currentWeather === "storm" ? 26 : 18;
    const driftX = isSnow ? Math.sin(elapsedSec) * 1.2 : this.currentWeather === "storm" ? 5.5 : 1.5;

    const attr = this.precipPoints.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < this.precipCount; i++) {
      let x = this.precipPositions[i * 3]! + driftX * dt;
      let y = this.precipPositions[i * 3 + 1]! - fallSpeed * dt;
      let z = this.precipPositions[i * 3 + 2]!;
      if (y < 0) {
        y = 24 + Math.random() * 4;
        x = Math.random() * 58 - 4;
        z = Math.random() * 48 - 4;
      }
      if(x>54)x-=58;
      if(x< -4)x+=58;
      this.precipPositions[i * 3] = x;
      this.precipPositions[i * 3 + 1] = y;
      this.precipPositions[i * 3 + 2] = z;
    }
    attr.needsUpdate = true;
  }
}
