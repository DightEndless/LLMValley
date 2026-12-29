import * as T from "../../vendor/three.module.min.js";
import type { RenderActionStep } from "./billboard.ts";

const timber = new Set(["outing_forest", "farm_tree", "fallen_timber", "pine_grove", "cedar_hollow"]);
export function isChopping(step:Pick<RenderActionStep,"type"|"target">){
  return step.type==="forage" && timber.has(step.target ?? "");
}

export const labels = {
  chop: "砍树", till: "开垦", plant: "播种", water: "浇水", harvest: "收获",
  forage: "采集", mine: "挖矿", fish: "钓鱼", craft: "制作", livestock: "照料畜牧",
};
export type WorkKind = keyof typeof labels;
export function workKind(activity: string): WorkKind | undefined {
  const key = activity.trim().toLowerCase();
  if (Object.hasOwn(labels, key)) return key as WorkKind;
  if (/砍树|砍伐|伐木/.test(activity)) return "chop";
  if (/采矿|挖矿/.test(activity)) return "mine";
  if (/采集|采摘/.test(activity)) return "forage";
  if (/开垦|锄地/.test(activity)) return "till";
  if (/播种|撒种/.test(activity)) return "plant";
  if (/收获|采收/.test(activity)) return "harvest";
  if (activity.includes("浇水")) return "water";
  if (activity.includes("钓鱼")) return "fish";
  if (activity === "制作") return "craft";
  if (activity === "照料畜牧") return "livestock";
}

const seconds = { chop: 1.55, till: 1.38, plant: 1.65, water: 2.4, harvest: 1.55, forage: 2.2,
  mine: 1.18, fish: 5.4, craft: 1.3, livestock: 2.1 };

// Individual field tiles provide their own window. Long actions can repeat,
// except fishing, which has exactly one cast and one retrieval per action.
export function workPhase(kind: WorkKind, elapsed: number, clock?: number,
  window?: Pick<RenderActionStep, "startedAt" | "until">) {
  if (!window || clock === undefined || window.until <= window.startedAt) return (elapsed / seconds[kind]) % 1;
  const duration = window.until - window.startedAt;
  const cycles = kind === "fish" ? 1 : Math.max(1, Math.round(duration / seconds[kind]));
  if (clock >= window.until) return 1;
  return (Math.max(0, clock - window.startedAt) / duration * cycles) % 1;
}

export interface WorkPose {
  power?: {wind:number;hit:number;chop:boolean;forward:number};
  assist?: number;
  lean: number; twist: number; crouch: number; look: number;
  arm: number; elbow: number; spread: number; pitch: number;
}

export function workPose(kind: WorkKind, p: number, target?:string): WorkPose {
  const ease = T.MathUtils.smoothstep;
  const pulse = (a: number, b: number, c: number, d: number) =>
    ease(p, a, b) * (1 - ease(p, c, d));
  const active = pulse(0,.2,.78,1);
  const q = { lean: 0, twist: 0, crouch: 0, look: .22*active,
    arm: -.24, elbow: -.2, spread: .06, pitch: .95 };
  switch (kind) {
    case "chop":
    case "till":
    case "mine": {
      const chop=kind==="chop", hoe=kind==="till";
      const trunk=chop&&target==="farm_tree", rock=kind==="mine"&&target==="farm_rock";
      const contact=chop?.42:.53;
      const wind=pulse(0,contact-.18,contact-.14,contact);
      const hit=pulse(contact-.15,contact,contact+.04,.98);
      const rebound=pulse(contact+.035,contact+.11,contact+.13,contact+.23);
      q.lean=(hoe?.52:trunk?.48:rock?.42:chop?.22:.33)*hit-.1*wind-.055*rebound;
      q.crouch=(hoe?.25:trunk?.28:rock?.2:chop?.10:.15)*hit+.04*wind;
      q.twist=(chop?.65:.28)*wind-(chop?.20:.16)*hit;
      q.arm-=1.34*wind+.48*hit;
      q.elbow-=.43*wind;
      q.pitch=1.02+(hoe?1.44:trunk?.95:rock?1.23:chop?.52:1.03)*hit-.58*wind-.19*rebound;
      return {...q,power:{wind,hit,chop,forward:trunk?.19:rock?.16:hoe?.074:.12}};
    }
    case "plant": {
      const scatter = pulse(.22,.58,.68,1);
      q.lean = .23*active;
      q.crouch = .08*active;
      q.twist = .22*scatter - .12*active;
      q.arm -= .52*active + .25*scatter;
      q.elbow -= .43*pulse(0,.22,.26,.53);
      q.spread += .42*scatter;
      q.pitch = .16 + 1.93*scatter;
      return {...q, assist:.6*active+.28*(active-scatter)};
    }
    case "water": {
      const pour = pulse(.18,.36,.73,.9);
      q.arm -= .67*active;
      q.lean = .26*pour;
      q.pitch = .05 + .86*pour;
      q.twist = .24*Math.sin(2*Math.PI*p)*pour;
      q.crouch = .08*pour;
      return {...q, assist:.72*active+.22*pour};
    }
    case "harvest":
    case "forage": {
      const gather = kind === "forage";
      const bend = pulse(.02,.36,.53,.86);
      const pull = pulse(.38,.65,.72,.97);
      q.crouch = (gather ? .31 : .21)*bend;
      q.lean = .57*bend;
      q.twist = .27*pull - .19*bend;
      q.arm -= .55*bend + .46*pull;
      q.elbow += .13*bend - .64*pull;
      q.spread += (gather ? .1 : .32)*bend - .15*pull;
      q.pitch = gather ? .04 : .95 + 1.39*bend - .37*pull;
      return gather ? q : {...q, assist:.9*bend+.48*pull};
    }
    case "fish": {
      const cast = pulse(.025,.12,.13,.22);
      const wait = pulse(.12,.23,.8,.91);
      const reel = pulse(.79,.89,.92,1);
      q.lean = -.11*cast + .14*wait - .15*reel;
      q.arm -= 1.03*cast + .61*wait + .94*reel;
      q.elbow -= .38*(reel+cast);
      q.pitch = .47 - 1.05*cast + (.67 + .035*Math.sin(p*32))*wait - .4*reel;
      const tug = pulse(.74,.78,.79,.83);
      q.look = .11*wait+.1*tug;
      q.pitch += .15*tug;
      q.twist = -.32*cast+.13*wait-.22*reel;
      q.crouch = .09*tug+.06*cast;
      return {...q, assist:.82*wait+.6*cast+.94*reel};
    }
    case "craft":
    case "livestock": {
      const care = kind === "livestock";
      const stroke = (.5 - .5*Math.cos(p*Math.PI*4))*active;
      q.crouch = (care ? .18 : .03)*active;
      q.lean = (care ? .37 : .17)*active;
      q.arm -= .61*active + .29*stroke;
      q.elbow -= (care ? .11 : .35)*stroke;
      q.spread += (care ? .25 : .06)*stroke;
      break;
    }
  }
  return q;
}

// Effects stay on the tool, never on the map or in the inventory.
export function toolEffect(tool: T.Group, kind: WorkKind) {
  const stream = kind === "water" || kind === "plant";
  if (!stream && kind !== "fish" && kind !== "mine" && kind !== "till" && kind !== "chop") return;
  const fx = new T.Group();
  const fish = kind === "fish", water = kind === "water";
  if (fish) fx.position.set(0, 12.5, .6);
  else if (water) fx.position.set(0, 2.4, 5.3);
  else if (stream) fx.position.set(0, 4, .6);
  else fx.position.set(0, kind==="chop"?6.2:kind==="till"?10:7, 3);
  tool.add(fx);
  const cube = (size: number, color: number) => {
    const m = new T.Mesh(new T.BoxGeometry(size,size,size), new T.MeshBasicMaterial({color}));
    fx.add(m);
    return m;
  };
  const line = fish ? cube(1,0x6b8b99) : null;
  const pieces = Array.from({ length: fish ? 2 : water ? 10 : 6 }, (_,i) =>
    cube(fish ? .91 : water ? .53 : .64, fish ? i ? 0xf05538 : 0xfffbf2
      : water ? i%2 ? 0x7eeaff : 0x269de8 : kind==="chop" ? i%2?0xd39654:0xffcf84 : kind === "till" ? 0x976131 : 0xe59c35));
  const rot = new T.Quaternion(), origin = new T.Vector3(), scale = new T.Vector3(), landing = new T.Vector3();
  return (p: number, active: boolean, actor: T.Group) => {
    fx.visible = active;
    if (!active) return;
    tool.getWorldQuaternion(rot);
    fx.quaternion.copy(rot).invert();
    fx.getWorldPosition(origin);
    const unit = tool.getWorldScale(scale).y;
    actor.getWorldPosition(landing);
    const height = Math.max(0, (origin.y - landing.y) / unit);
    // Field actors stand on the plot they are tending. Aim the stream back
    // inside that tile even for long arms or wide sleeves.
    landing.sub(origin).setY(0);
    landing.multiplyScalar(Math.max(0, 1 - .37 / Math.max(.37, landing.length())) / unit);
    if (line) {
      const length = Math.max(2, height * T.MathUtils.smoothstep(p,.14,.27) * (1-T.MathUtils.smoothstep(p,.81,.94)));
      line.scale.set(.18,length,.18);
      line.position.y = -length/2;
      pieces[0]!.position.y = -length;
      pieces[1]!.position.y = -length + .8;
    } else {
      pieces.forEach((m,i) => {
        const age = stream ? (p - .30 - .45*i/pieces.length)/.22 : (p-(kind==="chop"?.42:.53))/.24;
        m.visible = age >= 0 && age <= 1;
        if (!m.visible) return;
        const radius = age * (water ? 1 : 3);
        m.position.set(Math.cos(i*4)*radius, stream ? -height*age*age : 9*age*(1-age), Math.sin(i*4)*radius);
        if (stream) m.position.addScaledVector(landing, age*age);
        m.scale.y = water ? 1.7 : 1;
      });
    }
  };
}
