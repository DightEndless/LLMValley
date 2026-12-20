import * as T from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import type { VoxelHumanRig } from "./voxel-human.ts";
import type { Appearance } from "./skeleton.ts";

type Call = { progress: number; speaking: boolean };
const phones = new WeakMap<VoxelHumanRig, T.Mesh>();

// Bind to the wrist, not the tool slot. The normal motion pass resets joint
// rotations each frame; interrupting a call only needs to hide the handset.
function handset(rig: VoxelHumanRig, whale: boolean) {
  const wrist = rig.armRGroup.getObjectByName("wrist");
  if (!wrist) return;
  const b = new VoxelBuilder();
  b.box(0,0,0,2.95,5.4,.58,0x133139);
  b.box(0,0,.28,2.78,5.18,.39,whale ? 0x37efc6 : 0xff914c);
  b.box(0,0,-.30,2.53,4.72,.07,0x98f2ff);
  b.box(-.45,1.81,.53,1.39,.87,.18,0x18313c);
  for (const x of [-.78,-.13]) b.box(x,1.83,.66,.38,.38,.12,0x9fcade);
  b.box(0,-.1,.5,.83,.61,.05,0xffffff);
  for (const x of [-.2,.2]) b.box(x,-.07,.53,.13,.18,.06,0x12445e);
  const phone = b.toMesh({roughness:.65});
  phone.name = "resident:phone";
  wrist.add(phone);
  phones.set(rig,phone);
  return phone;
}

export function phonePose(rig: VoxelHumanRig, call: Call | undefined, app: Appearance) {
  const existing = phones.get(rig);
  if (!call) {
    if (existing) existing.visible = false;
    return;
  }
  const whale = app.outfit.hairStyle === "atelier_whale_f";
  const phone = existing ?? handset(rig,whale);
  const wrist = phone?.parent, elbow = wrist?.parent;
  if (!phone || !wrist || !elbow) return;
  const p = call.progress, arm = rig.armRGroup;
  const phase = Math.min(p - (call.speaking ? 0 : .045), 1-p);
  const up = T.MathUtils.smoothstep(phase,0,.235);
  const nod = Math.sin(p*Math.PI*(call.speaking ? 6 : 3));
  phone.visible = phase > 0;
  phone.scale.setScalar(T.MathUtils.smoothstep(phase,0,.07));
  rig.headGroup.rotation.x += up*(.09 + .075*nod);
  rig.headGroup.rotation.y *= 1-up;
  rig.headGroup.rotation.z -= up*.075;
  // Short arms need a little more lift; clear the whale's ear fins.
  const length = -elbow.position.y - wrist.position.y;
  const lift = T.MathUtils.clamp((7.5-length)*.1,-.16,.24);
  const q = new T.Quaternion().setFromEuler(new T.Euler(-1.58-lift,whale ? .92 : .76,.1,"YXZ"));
  arm.quaternion.slerp(q,up);
  elbow.rotation.x = T.MathUtils.lerp(elbow.rotation.x,-1.64,up);
  wrist.rotation.x = T.MathUtils.lerp(wrist.rotation.x,.1,up);
  const local = wrist.getWorldQuaternion(q).invert().multiply(rig.torsoGroup.getWorldQuaternion(new T.Quaternion()));
  phone.quaternion.setFromEuler(new T.Euler(0,.86+.31*up,-.19,"YXZ")).premultiply(local);
  phone.position.set(whale ? .41 : -.22,1.94,whale ? 2.18 : .05).applyQuaternion(local);
}
