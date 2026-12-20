import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

// Local units are 1/40 tile. +Z is the nose. Head and tail rotate at their roots.
const ink = 0x272334, milk = 0xfffaf0, gold = 0xf39a32;
const sides = [-1, 1];

function part(parent: THREE.Group, name: string, v: VoxelBuilder, y = 0, z = 0) {
  const m = v.toMesh({ castShadow: true, receiveShadow: true, roughness: .87 });
  m.name = name;
  m.position.set(0, y, z);
  parent.add(m);
  return m;
}

function eyes(v: VoxelBuilder, x: number, y: number, z: number, size: number) {
  for (const s of sides) {
    v.box(s*x, y, z, size, size*1.16, .86, 0x211e29);
    v.box(s*x-.22*size, y+.26*size, z+.46, size*.36, size*.36, .18, 0xffffff);
  }
}

function bird(root: THREE.Group, goose: boolean, adult: boolean) {
  const body = new VoxelBuilder(), head = new VoxelBuilder(), tail = new VoxelBuilder();
  const down = adult ? goose ? 0xa2afc3 : milk : goose ? 0xffe8a5 : 0xffda54;
  const wing = adult ? goose ? 0x77849d : 0xe9d8be : goose ? 0xc1ae76 : 0xf3ae39;
  const chest = adult ? 0xfff7e7 : 0xffed9c;
  const len = goose ? 20 : 15;
  body.box(0, 11, -1, 14, 10, len, down);
  body.box(0, 16, -1, 11, 3, len-4, down);
  body.box(0, 8, len/2-2, 11, 5, 6, chest);
  body.box(0, 12, len/2, 10, 6, 3, chest);
  for (const s of sides) {
    body.box(s*7, 12, -1, 3, 7, len-4, wing);
    body.box(s*7.7, 13.7, 0, 2, 3, len-7, down);
    for (let i = 0; i < 3; i++) {
      body.box(s*(8.3-i*.15), 9.7+i*1.6, -len/2+4-i, 1.5, 2, 5, i === 1 ? wing : down);
    }
  }
  for (const s of [-1, 0, 1]) {
    const high = !goose && adult;
    tail.box(s*3, high ? 3-Math.abs(s) : 1, -2, 3.2, high ? 9 : 4, 6, s ? wing : down);
    tail.box(s*3, high ? 7-Math.abs(s) : 2, -4, 2.9, 3, 4, s ? down : chest);
  }
  const h = goose ? adult ? 17 : 11 : 6;
  const coat = goose && adult ? 0xedf1f6 : down;
  if (goose) {
    head.box(0, h*.2, 0, 7, h*.5, 7, coat);
    head.box(0, h*.56, 1, 5.8, h*.5, 5.8, coat);
    head.box(0, h*.82, 2, 5, h*.32, 5, coat);
    head.box(0, h*.57, -1.5, 3, h*.65, 2, down);
  } else head.box(0, 2, 0, 10, 7, 8, chest);
  const w = adult ? goose ? 10 : 11 : 13;
  head.box(0, h, 3, w, w*.84, w*.86, coat);
  head.box(0, h+w*.44, 3, w-3, 1.7, w*.62, down);
  const front = 3+w*.43;
  eyes(head, w*.39, h+.35, front, adult ? 2.2 : 2.55);
  for (const s of sides) {
    head.box(s*(w/2-.22), h+.35, front-.52, .76, adult ? 2.5 : 2.9, 1.8, 0x211e29);
    head.box(s*w*.33, h-1.55, front, 2, .85, .35, 0xf5b38c);
  }
  head.box(0, h-1.2, front+1, goose ? 5.4 : 3.7, 2.3, goose ? 6 : 3.1, gold);
  head.box(0, h-2.34, front+1.4, goose ? 5 : 3, 1, goose ? 5.4 : 2.3, 0xd96927);
  if (adult && !goose) {
    for (let i = -1; i <= 1; i++) head.box(0, h+5.6, 3+i*2.4, 2.5, i ? 4 : 6, 2.45, 0xe23935);
    head.box(0, h-3.7, front, 2.45, 3.1, 2, 0xca3032);
  } else if (!adult) {
    head.box(-1, h+6.7, 2, 3, 2.6, 3, down);
    head.box(1, h+6.1, 4, 2.5, 2, 3, down);
  }
  part(root, "body", body);
  return { head: part(root, "head", head, 13, len/2-1), tail: part(root, "tail", tail, 12, -len/2) };
}

function grazer(root: THREE.Group, sheep: boolean, adult: boolean) {
  const body = new VoxelBuilder(), head = new VoxelBuilder(), tail = new VoxelBuilder();
  const fur = sheep ? adult ? 0x68514c : 0x98786a : milk;
  const wool = [0xfffbec, 0xf2e4cb, 0xfff2d8];
  const w = adult ? 16 : 19;
  if (sheep) {
    body.box(0, 18, 0, 21, 17, 24, 0xe6d7bf);
    for (const s of sides) body.box(0, 17, s*12, 19, 12, 4, wool[2]!);
    for (let i = -1; i <= 1; i++) {
      for (const s of sides) {
        body.box(s*(i ? 9 : 10), 18, i*8, 6, i ? 11 : 14, 8.6, wool[i+1]!);
        body.box(s*6, i ? 24 : 25, i*8, i ? 8.7 : 9, 6, 8.8, wool[1-i]!);
        body.box(s*(i ? 9.5 : 10.5), i ? 20 : 18, i*7.3, 6.4, i ? 7 : 9, 6.6, wool[1-i]!);
      }
      body.box(0, i ? 26 : 27, i*8, 7, 5, 8.2, wool[0]!);
      head.box(i*5, i ? 6 : 7, 5, 6, 5, 10.5, wool[i+1]!);
      head.box(i*5, i ? 6.5 : 6, 10, 5.3, i ? 4 : 5, 4.4, wool[1-i]!);
    }
    tail.box(0, -2, -2, 5, 7, 5, milk);
  } else {
    body.box(0, 22, 0, 22, 18, 30, milk);
    body.box(0, 23, 14, 17, 12, 5, milk);
    body.box(0, 31, 0, 18, 2, 26, 0xf4ede0);
    body.box(0, 13, 0, 18, 3, 25, 0xe2d7cb);
    for (const s of sides) {
      body.box(s*11, 24, s*7, 1, 12, 11, ink);
      body.box(s*11, 26, s*1, 1.2, 7, 6, ink);
      body.box(s*11, 17, -s*9, .9, 8, 7, ink);
      body.box(s*6, 31.3, s*7, 9, 2.1, 10, ink);
    }
    body.box(0, 31.6, 1, 10, 1.7, 7, ink);
    body.box(0, 22, -15, 13, 13, 1, ink);
    tail.box(0, -7, -1, 2, 16, 2, 0xf3e5cf);
    tail.box(0, -16, -1.5, 3.5, 6, 3.5, ink);
    head.box(-w*.28, 2.1, 5.1, w*.45, 10, 12.4, ink);
    head.box(w*.36, 4.5, 4, w*.3, 6, 12, ink);
    if (adult) for (const s of sides) {
      head.box(s*6, 8, 3, 3, 4, 3, 0xe9c485);
      head.box(s*7, 10.5, 3, 2, 2, 2, 0xffedbf);
    }
  }
  head.box(0, 0, 5, w, 14, 12, fur);
  const muzzle = sheep ? 0xa47c6a : 0xffb4ac;
  head.box(0, -4.6, 11, sheep ? 10 : 14, sheep ? 5 : 6, 6, muzzle);
  for (const s of sides) {
    head.box(s*(w/2+2), adult ? 3 : 4.6, 4, 6, 3.6, 4, sheep ? fur : ink);
    head.box(s*(w/2+2.6), adult ? 2.8 : 4.4, 6, 4, 1.7, .6, 0xed9c94);
    head.box(s*(sheep ? 1 : 3.6), -4, 14, sheep ? 2 : 2.4, 1.6, .7, sheep ? 0x402d32 : 0x9b5354);
    if (!sheep) head.box(s*w*.29, 1.3, 11.34, 3.9, 4.1, .55, 0xfff4dc);
  }
  eyes(head, w*.29, 1.25, 11.7, adult ? 2.7 : 3.3);
  part(root, "body", body);
  return { head: part(root, "head", head, sheep ? 19 : 25, sheep ? 11 : 13),
    tail: part(root, "tail", tail, sheep ? 21 : 28, sheep ? -13 : -15) };
}

export function buildAnimalRig(kind: string, adult: boolean, ready: boolean) {
  const group = new THREE.Group();
  group.name = "animal:" + kind;
  const root = new THREE.Group();
  group.add(root);
  const goose = kind === "goose", poultry = goose || kind === "chicken", sheep = kind === "sheep";
  root.scale.setScalar((adult ? 1 : poultry ? .72 : .68) / 40);
  const { head, tail } = poultry ? bird(root, goose, adult) : grazer(root, sheep, adult);
  // Diagonal pairs share a mesh and translate together; the planted feet stay on the ground.
  const legs = sides.map(s => {
    const v = new VoxelBuilder();
    if (poultry) {
      v.box(s*3, 4, 0, 2, 8, 2, gold);
      v.box(s*3, .85, 1.4, 4, 1.7, goose ? 6 : 4.8, 0xe67c28);
    } else {
      const h = sheep ? 11 : 14;
      for (const f of sides) {
        const x = s*f*7.4, z = f*(sheep ? 8 : 10);
        v.box(x, h/2+1, z, 4.6, h, 4.7, sheep ? 0x67534c : milk);
        v.box(x, 1.7, z, 5, 3.4, 5, ink);
      }
    }
    return part(root, "step:"+s, v);
  });
  const badge = ready ? new THREE.Mesh(new THREE.OctahedronGeometry(3.6),
    new THREE.MeshStandardMaterial({ color: 0xffdf6b, emissive: 0xd99b26, emissiveIntensity: .65 })) : null;
  if (badge) {
    badge.name = "ready_badge";
    badge.position.y = poultry ? goose ? 44 : 36 : sheep ? 39 : 46;
    root.add(badge);
  }
  const neckY = head.position.y, neckZ = head.position.z;
  function pose(t: number, walk: number, feed: number) {
    const stride = t * (poultry ? 10 : 6);
    const swing = Math.sin(stride) * walk;
    legs.forEach((leg, i) => {
      const sign = i ? 1 : -1;
      leg.position.z = sign * swing * (poultry ? 1.4 : 2);
      leg.position.y = Math.max(0, sign * Math.cos(stride)) * walk * 1.35;
    });
    head.rotation.y = Math.sin(t*1.7)*.24*(1-feed);
    head.rotation.x = -.14 + Math.sin(t*2.3)*.05 + swing*.07 +
      feed * (goose ? 1.64 : poultry ? 1.34 : 1.14);
    const dip = goose ? (adult ? 1 : 0) : poultry ? (adult ? 4 : 3.1) : sheep ? 3 : 8.8;
    head.position.y = neckY - feed * dip;
    head.position.z = neckZ + feed * (goose ? -6 : poultry ? 0 : 3);
    root.rotation.z = swing * (goose ? .085 : poultry ? .044 : .018);
    tail.rotation.z = Math.sin(t*3.3) * (poultry ? .12 : sheep ? .32 : .49);
    tail.rotation.x = poultry ? -.22 + Math.sin(t*4)*.13 : -.12;
    if (badge) badge.rotation.y = t*2.2;
  }
  pose(0, 0, 0);
  return { group, pose };
}
