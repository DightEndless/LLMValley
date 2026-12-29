import * as THREE from "../../vendor/three.module.min.js";

export const shadowY = .085;
export const townShadowY = .126;
export const shadowScale = (height: number) => height / 1.55;

export function createGroundShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 5, 32, 32, 31);
  grad.addColorStop(0, "rgba(25, 22, 18, 0.68)");
  grad.addColorStop(.5, "rgba(25, 22, 18, 0.46)");
  grad.addColorStop(.8, "rgba(25, 22, 18, 0.13)");
  grad.addColorStop(1, "rgba(25, 22, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function groundShadow(map: THREE.CanvasTexture) {
  const material = new THREE.MeshBasicMaterial({map, transparent:true, depthWrite:false});
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, .95), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = shadowY;
  return mesh;
}
