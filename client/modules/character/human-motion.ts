import type { Leisure } from "./leisure-motion.ts";
import type { Appearance } from "./skeleton.ts";
import { bindFollow } from "./follow-motion.ts";
import * as T from "../../vendor/three.module.min.js";
import { updateAtelierPose, updateDrapes } from "./atelier-pose.ts";
import { updateVoxelHumanAmbientFx, type VoxelHumanRig } from "./voxel-human.ts";
import type { SocialPose } from "./social-motion.ts";
import type { WorkPose } from "./work-motion.ts";
import type { Snack } from "./life-motion.ts";
import { createDuty, type Duty } from "./npc-motion.ts";

// A trouser panel can span an entire leg. Give its vertical quads the same
// bend lines as the skin underneath, without adding internal faces.
function splitPanels(geo: T.BufferGeometry, cuts: number[]) {
  const pos = geo.getAttribute("position"), normal = geo.getAttribute("normal"), color = geo.getAttribute("color");
  const points: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i = 0; i < pos.count; i += 4) {
    const ys = [pos.getY(i), pos.getY(i+1), pos.getY(i+2), pos.getY(i+3)];
    const low = Math.min(...ys), high = Math.max(...ys);
    const levels = [low, ...cuts.filter(y => y > low && y < high), high];
    for (let j = 1; j < levels.length; j++) {
      const start = points.length / 3;
      for (let n = i; n < i+4; n++) {
        points.push(pos.getX(n), levels[pos.getY(n) === low ? j-1 : j]!, pos.getZ(n));
        normals.push(normal.getX(n), normal.getY(n), normal.getZ(n));
        colors.push(color.getX(n), color.getY(n), color.getZ(n));
      }
      indices.push(start, start+1, start+2, start, start+2, start+3);
    }
  }
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
}

// Dress first, then bind the sleeve/trouser, trim and outline to the same chain.
// The mesh may be stretched, so weights are measured in the shoulder/hip frame.
function jointChain(parent: T.Group, length: number, arm: boolean) {
  const upper = new T.Bone(), bend = new T.Bone(), end = new T.Bone();
  bend.name = arm ? "elbow" : "knee";
  end.name = arm ? "wrist" : "ankle";
  // Short shins need a higher hinge: keep the entire toe box below the
  // hinge rather than folding the shoe into the floor when crouching.
  const middle = arm ? .52 : .48, distal = arm ? .86 : ankleHeight(length);
  bend.position.y = -middle * length;
  end.position.y = -(distal - middle) * length;
  parent.add(upper);
  upper.add(bend);
  bend.add(end);
  parent.updateWorldMatrix(true, true);
  const frame = parent.matrixWorld.clone().invert();
  const skeleton = new T.Skeleton([upper, bend, end]);
  const pieces: T.Mesh[] = [];
  // Child zero is the dressed limb. Props, tools and hanging panels are rigid.
  parent.children[0]!.traverse(o => { if (o instanceof T.Mesh) pieces.push(o); });
  const v = new T.Vector3();
  for (const mesh of pieces) {
    const local = frame.clone().multiply(mesh.matrixWorld);
    const geo = mesh.geometry;
    const cuts = [middle, distal].flatMap(d => [-.085, 0, .085].map(offset =>
      (-(d + offset) * length - local.elements[13]) / local.elements[5]));
    splitPanels(geo, cuts.sort((a,b) => a-b));
    const pos = geo.getAttribute("position");
    const indices = new Uint16Array(pos.count * 4);
    const weights = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const depth = -v.fromBufferAttribute(pos, i).applyMatrix4(local).y / length;
      const joint = depth < (middle + distal) / 2 ? 0 : 1;
      const mix = T.MathUtils.smoothstep(depth - (joint ? distal : middle), -.085, .085);
      indices[4*i] = joint;
      indices[4*i+1] = joint + 1;
      weights[4*i] = 1 - mix;
      weights[4*i+1] = mix;
    }
    geo.setAttribute("skinIndex", new T.Uint16BufferAttribute(indices, 4));
    geo.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
    const skin = new T.SkinnedMesh(geo, mesh.material);
    T.Mesh.prototype.copy.call(skin, mesh, false);
    skin.bind(skeleton, mesh.matrixWorld);
    skin.frustumCulled = false;
    mesh.parent!.add(skin);
    mesh.removeFromParent();
  }
  return { bend, end, skeleton };
}

export type Gait = "light" | "measured" | "skip" | "steady";
export function gaitFor(app:Appearance, rig:VoxelHumanRig, elder=false):Gait {
  return app.proportion==="chibi25" || app.worldHeight<1.55 ? "skip"
    : rig.longSkirt || elder ? "measured" : app.gender==="male" ? "steady" : "light";
}
const styles = {
  // Duration of one crossing, steps, foot lift, lateral shift, arm arc, rest tempo.
  light:    { duration: 2.28, steps: 5, lift: .064, shift: .021, arm: .32, tempo: 2.3 },
  measured: { duration: 3.22, steps: 6, lift: .055, shift: .015, arm: .17, tempo: 1.7 },
  skip:     { duration: 1.94, steps: 6, lift: .098, shift: .03, arm: .45, tempo: 3.1 },
  steady:   { duration: 2.55, steps: 5, lift: .052, shift: .024, arm: .25, tempo: 1.95 },
};

type Chain = ReturnType<typeof jointChain>;

function ankleHeight(h: number) {
  return .89 - Math.max(0, 9 - h) * .04;
}

// Solve hip and knee from a planted ankle; counter-rotate the boot at contact.
function step(leg: T.Group, chain: Chain, h: number, drop: number, reach: number, lift: number, toe: number) {
  const a = .48*h, b = (ankleHeight(h)-.48)*h;
  const down = a + b - drop - lift;
  const knee = Math.acos(T.MathUtils.clamp((down*down + reach*reach - a*a - b*b) / (2*a*b), -1, 1));
  const thigh = -Math.atan2(reach, down) - Math.atan2(b*Math.sin(knee), a + b*Math.cos(knee));
  leg.rotation.x = thigh;
  chain.bend.rotation.x = knee;
  chain.end.rotation.x = toe - thigh - knee;
}

export function bindLocomotion(rig: VoxelHumanRig, gait: Gait) {
  const style = styles[gait], h = rig.hipY;
  const armLength = .6 - rig.toolAnchor.position.y;
  const left = jointChain(rig.armLGroup, armLength, true);
  const right = jointChain(rig.armRGroup, armLength, true);
  const legL = jointChain(rig.legLGroup, h, false);
  const legR = jointChain(rig.legRGroup, h, false);
  left.end.attach(rig.leftPropAnchor);
  right.end.attach(rig.toolAnchor);
  for (const panel of rig.drapes??[]) {
    const chain = panel.parent === rig.armLGroup ? left : right;
    chain.bend.attach(panel);
  }
  const follow = bindFollow(rig);
  const carried = rig.leftPropAnchor.children.length > 0 || Boolean(rig.cloud);
  const shoulders = [rig.armLGroup, rig.armRGroup];
  // The duvet replaces the silhouette below the neck, including rigid apron
  // panels, wings and long accessories which would cut through its surface.
  const covered = [rig.legLGroup, rig.legRGroup, ...rig.torsoGroup.children.filter(c => c !== rig.headGroup && c.visible)];
  const lowCarry = carried && new T.Box3().setFromObject(rig.leftPropAnchor, true).min.y < h*.3;
  let twoHanded = false;
  const baseY = rig.torsoGroup.position.y;
  const quiet = rig.longSkirt ? .72 : 1;

  // Distance in steps. Each support foot stays at one fixed footprint while
  // the other passes it. The opening and closing steps start/end feet together.
  function pose(t: number, distance: number, pace: number, turn: number, glance: number, stride: number,
    live = false, night = .3, work?: WorkPose, social?: SocialPose) {
    twoHanded = !!work?.power || work?.assist !== undefined;
    rig.leftPropAnchor.visible = !twoHanded;
    const keepProp = carried && !twoHanded;
    const kneeRoom = rig.longSkirt ? .1 : lowCarry && keepProp ? .46 : Math.min(.87, h / 11);
    rig.armRGroup.rotation.set(0,0,0);
    rig.armLGroup.rotation.set(0,0,0);
    const phase = distance * Math.PI;
    const support = Math.round(distance);
    const from = live ? support-1 : Math.max(0, support - 1);
    const to = live ? support+1 : Math.min(style.steps, support + 1);
    const u = T.MathUtils.clamp((distance - (from + support)/2) * 2/(to - from), 0, 1);
    const flight = Math.sin(Math.PI*u)**2;
    const passing = T.MathUtils.lerp(from, to, u*u*(3 - 2*u));
    const swing = Math.sin(phase) * pace;
    const breathe = Math.sin(t * style.tempo);
    const shift = Math.cos(phase) * pace;
    const idle = 1 - pace;
    const length = ankleHeight(h)*h;
    // Follow the support leg's arc rather than bending both knees to a beat.
    // Round off the crest at weight transfer so the hips don't jerk upwards.
    const arc = (reach: number) => length - Math.sqrt(length*length - reach*reach);
    const offset = Math.abs(support - distance);
    const transfer = .055;
    const rounded = Math.max(0, offset - (.5 - transfer)) ** 2 / (2 * transfer);
    const flex = arc(.5 * stride) - arc((.5 - transfer/2) * stride) + .002*h;
    const drop = arc((offset - rounded) * stride)
      + flex * (live ? pace : T.MathUtils.smoothstep(Math.min(distance, style.steps - distance), 0, .5))
      + .006*h*Math.abs(turn) + h * (work?.crouch ?? 0) * kneeRoom;
    rig.bodyPivot.position.set(h * (style.shift*shift + idle*.015*Math.sin(t*1.47) + turn*.018), -drop, 0);
    rig.torsoGroup.position.y = baseY + idle * .105*breathe;
    rig.torsoGroup.rotation.set(.035*pace + idle*.014*breathe,
      .072*swing + .14*turn + .055*glance, -.012*shift - .024*turn + .009*idle*breathe);
    rig.headGroup.rotation.set(-.085 + .006*Math.cos(phase*2)*pace + idle*.024*Math.sin(t*1.8),
      -.065*swing + turn*.28 + glance*.29, .011*shift + .024*turn - .03*glance);
    if (work) {
      rig.torsoGroup.rotation.y += work.twist;
      rig.headGroup.rotation.x += work.look;
      rig.headGroup.rotation.y -= work.twist * .65;
    }
    for (const [i, arm] of shoulders.entries()) {
      const sign = i ? -1 : 1;
      const chain = i ? right : left;
      const holding = !i && keepProp;
      const bend = i && work ? work.elbow : holding ? -.115 : -.12 - pace*.12 + swing*sign*.115 - .035*breathe;
      arm.rotation.x = holding ? -.52 + .055*swing : .055 + sign*swing*style.arm;
      arm.rotation.z = -sign*(.14 + .03*breathe + .055*pace);
      chain.bend.rotation.x = bend;
      chain.end.rotation.x = holding ? -bend : -.4*bend;
    }
    if (work) rig.armRGroup.rotation.x = work.arm;
    if (social) {
      rig.torsoGroup.rotation.x += social.lean;
      rig.torsoGroup.rotation.y += social.twist;
      rig.headGroup.rotation.x += social.pitch - social.lean*.6;
      rig.headGroup.rotation.y -= social.twist;
      rig.headGroup.rotation.z += social.tilt;
      rig.armRGroup.rotation.x += social.arm;
      right.bend.rotation.x += social.elbow;
      right.end.rotation.x -= social.elbow*.24;
    }
    rig.leftPropAnchor.rotation.set(0, 0, 0);
    if (keepProp) rig.leftPropAnchor.quaternion.copy(rig.armLGroup.quaternion).invert();
    updateAtelierPose(rig, -swing);
    if (social) rig.armRGroup.rotation.z += social.spread;
    rig.toolAnchor.rotation.set(0,0,0);
    if (work) {
      const lean = work.lean * (rig.longSkirt ? .47 : 1);
      rig.torsoGroup.rotation.x += lean;
      // Counter the work lean after fitting the grip. The off hand keeps
      // its load upright and draws it up as the knees bend.
      if (keepProp) {
        rig.armLGroup.rotation.x -= lean + work.crouch*.95;
        rig.leftPropAnchor.rotateX(work.crouch*.95);
      }
      rig.armRGroup.rotation.z += work.spread;
      // Set the tool pitch in actor space instead of amplifying the elbow bend.
      rig.toolAnchor.rotation.x = work.pitch - rig.torsoGroup.rotation.x - work.arm - work.elbow*.6;
      if (work.assist !== undefined) {
        rig.armLGroup.rotation.x -= .92*work.assist;
        rig.armLGroup.rotation.z += .24*work.assist;
        left.bend.rotation.x -= .46*work.assist;
      }
      if(work.power){
        const {wind,hit,chop}=work.power;
        rig.bodyPivot.position.z=h*(work.power.forward*hit-.05*wind);
        // Solve both wrists along a single shaft in shoulder space.
        const size=armLength/9;
        reach.set(1.1+.75*wind,-4.3+4.25*wind-.55*hit,5.2+.85*wind+.65*hit);
        grip(rig.armRGroup,right,reach,size);
        shaft.setFromEuler(tilt.set(work.pitch-rig.torsoGroup.rotation.x,
          chop?.28*wind+.26*hit:0,.27-.74*wind-.23*hit,"YXZ"));
        rig.toolAnchor.quaternion.copy(rig.armRGroup.quaternion)
          .multiply(right.bend.quaternion).multiply(right.end.quaternion).invert().multiply(shaft);
        reach.add(offsetGrip.set(0,2.65,0).applyQuaternion(shaft));
        grip(rig.armLGroup,left,reach,size);
      }
    }
    // Long skirts use a shorter step. Apply the leg solution after atelier limits.
    for (const sign of [1, -1]) {
      const moving = sign === (support % 2 ? -1 : 1);
      const air = moving ? flight * quiet * (live ? pace : 1) : 0;
      const reach = ((moving ? passing : support) - distance) * stride;
      // The travelling foot rolls off the floor before reaching full extension.
      const clearance = moving ? Math.max(0, arc(reach) - drop + .002*h*pace) : 0;
      const lift = clearance + h * (style.lift * air + .032 * Math.max(0, turn*sign));
      step(sign > 0 ? rig.legLGroup : rig.legRGroup, sign > 0 ? legL : legR, h, drop,
        reach, lift, .10*air*Math.cos(Math.PI*u));
    }
    if (!live && rig.eyelidGroup) {
      const blink = Math.max(0, 1 - Math.abs((t + style.tempo) % 3.83 - .09) / .09);
      rig.eyelidGroup.visible = blink > 0;
      rig.eyelidGroup.scale.y = Math.max(.01, blink);
    }
    if (work || social) updateDrapes(rig);
    follow.sample(t,swing,pace,turn,drop);
    updateVoxelHumanAmbientFx(rig, t, night);
  }
  let distance = 0, pace = 0;
  const stride = h * (rig.longSkirt ? .4 : .56);
  function advance(dt: number, t: number, moved: number, turn: number, glance: number, night: number, work?: WorkPose, social?: SocialPose) {
    // Only integrate on-map travel. Do not replay missed steps after a teleport
    // or high-speed clock jump. Ease the last planted foot back to neutral.
    const steps = Math.min(moved / stride, dt * (gait === "skip" ? 4.3 : 3.4));
    const target = work || dt <= 0 ? 0 : Math.min(1, steps / (dt * .85));
    pace += (target - pace) * (1 - Math.exp(-dt * (target > pace ? 24 : 16)));
    if (!target && pace < .01) { pace = 0; distance = 0; }
    distance = (distance + steps) % 2;
    pose(t, distance, pace, turn, glance, stride * pace, true, night, work, social);
  }
  function life(t: number, seat: number, sleep: boolean, food?: Snack, bite = 0) {
    for (const part of covered) part.visible = !sleep;
    if (sleep) {
      rig.torsoGroup.rotation.set(.02*Math.sin(t*1.6),0,0);
      rig.headGroup.rotation.set(.14, .17 + .025*Math.sin(t*1.6), .04);
      return;
    }
    if (seat) {
      follow.sit(seat);
      rig.bodyPivot.position.y -= h*.43*seat;
      rig.torsoGroup.rotation.x += .15*Math.sin(Math.PI*seat);
      for (const [leg, chain] of [[rig.legLGroup,legL],[rig.legRGroup,legR]] as const) {
        leg.rotation.x -= 1.48*seat;
        chain.bend.rotation.x += (1.35 + .06*Math.sin(t*2))*seat;
      }
      rig.armRGroup.rotation.x -= .46*seat;
      if (!carried) rig.armLGroup.rotation.x -= .46*seat;
    }
    if (!food) {
      if (seat) updateDrapes(rig);
      return;
    }
    const sip = food === "cup", bowl = food === "bowl", plate = food === "plate";
    if (food === "medicine") bite = Math.max(0, (bite - .48) / .52);
    rig.headGroup.rotation.x += (sip ? -.08 : plate ? .28 : bowl ? .10 : food === "medicine" ? 0 : .16)*bite + .035*bite*Math.sin(t*18);
    rig.headGroup.rotation.y += .11*bite;
    // Solve in the shoulder plane. The hand stays just below the rim, even
    // for a small chibi with a large head and short forearms.
    const arm = rig.armRGroup;
    const mouth = new T.Vector3(.6,1.82,4.64).multiplyScalar(rig.headGroup.children[0]!.scale.x)
      .applyQuaternion(rig.headGroup.quaternion).add(rig.headGroup.position).sub(arm.position);
    mouth.z += 1.12;
    mouth.y -= sip ? 1.18 : plate ? 2.15 : bowl ? 1.38 : 1.04;
    if (plate || bowl) mouth.z += .55;
    const a = armLength*.52, b = armLength*.48-.6;
    const reach = Math.hypot(mouth.x,mouth.z);
    const bend = Math.acos(T.MathUtils.clamp((mouth.y**2+reach**2-a*a-b*b)/(2*a*b),-.99,.99));
    const lift = Math.atan2(reach,-mouth.y)-Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend));
    const pitch = -.42 + (-lift+.42)*bite;
    const elbow = -1.05 + (1.05-bend)*bite;
    arm.rotation.set(pitch,0,0);
    arm.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),
      -.18+(Math.atan2(mouth.x,mouth.z)+.18)*bite));
    right.bend.rotation.x = elbow;
    right.end.rotation.x = -pitch-elbow;
    rig.toolAnchor.rotation.x = (sip ? -.43 : bowl ? -.34 : food === "medicine" ? -.18 : 0)*bite;
    updateDrapes(rig);
  }
  // The two hands share a workpiece. Solve from shoulder to grip, rather
  // than animating two independent swings and hoping they meet.
  const shaft=new T.Quaternion(), tilt=new T.Euler(), offsetGrip=new T.Vector3();
  const target = new T.Vector3(), axis = new T.Vector3(0,1,0);
  const rotation = new T.Quaternion();
  function grip(arm:T.Group, chain:typeof left, point:T.Vector3, scale:number) {
    target.copy(point).multiplyScalar(scale);
    target.x -= arm.position.x;
    const a = armLength*.52, b = armLength*.41;
    const bend = Math.acos(T.MathUtils.clamp((target.lengthSq()-a*a-b*b)/(2*a*b),-.98,1));
    const lift = Math.atan2(Math.hypot(target.x,target.z),-target.y)
      - Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend));
    arm.rotation.set(-lift,0,0);
    arm.quaternion.premultiply(rotation.setFromAxisAngle(axis,Math.atan2(target.x,target.z)));
    chain.bend.rotation.x = -bend;
    chain.end.rotation.x = .35*bend;
  }
  let duty: ReturnType<typeof createDuty> | undefined;
  const dutyCache = new Map<Duty,ReturnType<typeof createDuty>>();
  function profession(id:Duty|undefined,t:number) {
    if (!id) {
      if (duty) duty.root.visible = false;
      rig.leftPropAnchor.visible = !twoHanded;
      return;
    }
    if (duty) duty.root.visible=false;
    duty=dutyCache.get(id);
    if (!duty) {
      duty = createDuty(id);
      dutyCache.set(id,duty);
      rig.torsoGroup.add(duty.root);
      duty.root.position.y = rig.armRGroup.position.y;
      duty.root.scale.setScalar(armLength/9);
    }
    duty.root.visible = true;
    rig.leftPropAnchor.visible = false;
    const task = duty.sample(t);
    rig.torsoGroup.rotation.x += task.lean;
    rig.torsoGroup.rotation.y += task.turn*.5;
    rig.headGroup.rotation.x += task.look;
    rig.headGroup.rotation.y += task.turn;
    grip(rig.armLGroup,left,task.l.position,task.root.scale.x);
    grip(rig.armRGroup,right,task.r.position,task.root.scale.x);
  }
  const reach = new T.Vector3();
  function leisure(kind: Leisure, t:number, seat:number) {
    const smooth = T.MathUtils.smoothstep;
    const p = (t % 9.6)/9.6;
    const hold = (a:number,b:number,c:number,d:number) =>
      smooth(p,a,b) - smooth(p,c,d);
    const glance = hold(.07,.22,.36,.51) - .7*hold(.58,.69,.83,.99);
    const head = rig.headGroup.rotation, body = rig.torsoGroup.rotation;
    head.y *= .18;
    switch (kind) {
      case "read":
        // Dwell on the spread before the librarian's page turn.
        profession("npc_07",3.6*(.28*smooth(p,0,.65)+.72*smooth(p,.65,1)));
        head.y += .07*Math.sin(t*2.8);
        break;
      case "sea": {
        const shade = hold(.03,.15,.47,.59);
        head.y += .34*glance;
        body.y += .13*glance;
        head.x -= .08*shade;
        rig.armRGroup.rotation.x -= 2.08*shade;
        rig.armRGroup.rotation.z += .12*shade;
        right.bend.rotation.x -= .69*shade;
        break;
      }
      case "sun":
        head.x -= .22;
        body.x -= .08;
        rig.armRGroup.rotation.z += .42+.17*Math.sin(t*.9);
        if (!carried) rig.armLGroup.rotation.z -= .42+.17*Math.sin(t*.9);
        return hold(.03,.08,.77,.82);
      case "rain": {
        const hand = hold(.12,.26,.54,.68);
        head.z += .16;
        head.x += .29*hand;
        head.y += .21*hand;
        grip(rig.armRGroup,right,reach.set(5,-7.9+4.6*hand,2+5.5*hand),armLength/9);
        return hold(.7,.75,.94,.99);
      }
      case "stroll":
        head.y += .39*glance;
        head.x -= .09*Math.abs(glance);
        break;
      case "stars":
        head.x -= .38+.1*glance;
        head.y += .34*glance;
        body.x -= .075;
        rig.armRGroup.rotation.x += .32;
        if (!carried) rig.armLGroup.rotation.x += .32;
        break;
      case "idle":
      case "window":
      case "sunset": {
        const swing = seat*Math.sin(t*2.5)*(.11+.2*hold(.1,.23,.51,.72));
        legL.bend.rotation.x += swing;
        legR.bend.rotation.x -= swing;
        head.y += kind === "window" ? .43+.17*glance : .1*glance;
        head.x += kind === "idle" ? .19 : -.12;
        head.z += kind === "idle" ? .16+.04*glance : -.045;
        body.x += kind === "idle" ? .1 : -.06;
        break;
      }
    }
    return 0;
  }
  function supportHand(point:T.Vector3){
    grip(rig.armLGroup,left,point,1);
  }
  return { pose, advance, life, profession, leisure, supportHand, dispose() {
    follow.dispose();
    for (const c of [left, right, legL, legR]) c.skeleton.dispose();
  }};
}

// A short out-and-back for the model gallery only. No changes to town routing or clocks.
export function motionSample(rig: VoxelHumanRig, height: number, gait: Gait) {
  const { duration, steps } = styles[gait];
  const scale = height / rig.totalHeightVoxels;
  const motion = bindLocomotion(rig, gait);
  const stage = new T.Group(), actor = rig.root;
  stage.add(actor);
  actor.scale.setScalar(scale);
  const span = Math.min(1.68, rig.hipY * scale * steps * (rig.longSkirt ? .4 : .59));
  const smooth = T.MathUtils.smoothstep;
  const period = duration + 2.55;
  function sample(t: number) {
    const time = t % period;
    const dir = Math.floor(t / period) % 2 ? -1 : 1;
    const p = T.MathUtils.clamp((time - .86) / duration, 0, 1);
    // Ramp at each end, cruise at constant speed in the middle.
    const ramp = .14;
    const edge = Math.min(p, 1-p);
    const first = edge < ramp ? edge*edge / (2*ramp) : edge - ramp/2;
    const progress = p < .5 ? first/(1-ramp) : 1-first/(1-ramp);
    const pace = smooth(edge, 0, ramp);
    const start = smooth(time, .28, .86), stop = smooth(time, duration+.86, duration+1.5);
    const turn = dir * (Math.sin(Math.PI*start) - Math.sin(Math.PI*stop));
    const glance = dir * (smooth(time, .02, .4) - smooth(time, .5, 1.03)
      - .55*Math.sin(Math.PI*smooth(time, duration+1.74, period)));
    actor.position.x = dir * (progress - .5) * span;
    actor.rotation.y = dir * (start - stop) * Math.PI/2;
    motion.pose(t, progress*steps, pace, turn, glance, span/(steps*scale));
  }
  // Frame the neutral, centred pose before the first gallery tick.
  motion.pose(0, 0, 0, 0, 0, 0);
  let clock = 0;
  return { object: stage, sample, update(dt: number) { clock += dt; sample(clock); }, dispose: motion.dispose };
}
