import * as T from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

type Part="head"|"neck"|"tail"|"jaw"|"wing"|"fan"|"blade"|"arm"|"leg"|"shell"|"claw"|"crest"|"stem"|"tendril"|"segment"|"orb";
const S=T.MathUtils.smoothstep, sin=Math.sin;
const flights=new Set(["bend_wild","falls_wild","prism_butterfly","sun_hawk","spore_moth","cloud_falcon","boss_canopy_spirit"]);
const soft=new Set(["camp_wild","cave_slime","bog_mossling","lantern_cap"]);
const floating=new Set(["mirror_wild","azure_jelly","lumen_wisp","magma_wisp"]);
const anchored=new Set(["boss_core_wyrm","boss_crystal_golem","obsidian_guard","lantern_cap"]);
const reach:Record<string,number>={
  boss_ancient_stag:.35,boss_frost_crab:.65,boss_canopy_spirit:.48,cloud_wool:.67,
  twig_mantis:.64,chimney_wild:.25,rock_beetle:.85,ice_wild:.85,tide_wild:.69,
  arch_wild:.91,reef_wild:.96,hollow_doll:.74,geode_wild:.91
};

// Build one mesh per moving unit. Coordinates stay in the source model's units.
export class MonsterRig {
  private parts=new Map<string,{kind:Part,pivot:T.Vector3,v:VoxelBuilder}>();
  private body:T.Group;
  constructor(body:T.Group){this.body=body;}
  part(kind:Part,x:number,y:number,z:number){
    const key=[kind,x,y,z].join(":");
    let part=this.parts.get(key);
    if(!part){
      part={kind,pivot:new T.Vector3(x,y,z),v:new VoxelBuilder()};
      this.parts.set(key,part);
    }
    return part.v;
  }
  bind(root:T.Group,id:string){
    const body=this.body, unit=body.scale.x;
    const joints=Array.from(this.parts.values(),({kind,pivot,v})=>{
      const mesh=v.toMesh({roughness:.78});
      mesh.geometry.translate(-pivot.x,-pivot.y,-pivot.z);
      mesh.position.copy(pivot);
      mesh.name=kind;
      body.add(mesh);
      return {kind,pivot,mesh};
    });
    const wyrm=body.getObjectByName("wyrm-head");
    if(wyrm){
      body.getObjectByName("neck")!.attach(wyrm);
      const y=wyrm.position.y;
      root.userData.pose=(t:number)=>{
        wyrm.position.y=y+.42*sin(t*2);
        wyrm.rotation.y=.12*sin(t*1.7);
      };
    }
    const wings=body.children.filter(m=>/^(wing|fin)-?1$/.test(m.name));
    const air=flights.has(id),blob=soft.has(id),hover=floating.has(id);
    const tree=id==="boss_canopy_spirit",stag=id==="boss_ancient_stag";
    const heavy=id.startsWith("boss_")||id==="cloud_wool";
    const shell=["rock_beetle","obsidian_beetle","frost_spider","geode_wild","boss_frost_crab","arch_wild"].includes(id);
    const speed=tree?3:air?11:heavy?2.5:4;
    const idle=root.userData.pose;
    // t=0 is contact. All transforms are sampled, not integrated: replay can seek.
    root.userData.attack=(t:number,hit:number,reduced:boolean,death=0)=>{
      idle?.(t+2.7);
      const k=reduced?.32:1;
      const prep=heavy?-.94:-.64,launch=heavy?-.35:-.23;
      const load=S(t,prep,launch)*(1-S(t,launch,0));
      const bite=S(t,launch,0)*(1-S(t,.06,heavy?.77:.54));
      const jump=S(t,launch,.01)*(1-S(t,.04,.39));
      const beat=sin(speed*t)*(1-death);
      const swing=(.52*beat+.33*load-.64*bite)*(1-death);
      const close=.18*hit+.83*death;
      const leap=blob||id==="frost_spider"||id==="reef_wild"||id==="copper_wild";
      const forward=anchored.has(id)?0:(reach[id]??1.12)*bite-.16*load;
      const lift=air?(.48+.09*beat+.38*load-.34*bite)*(1-death):
        hover?(.46+.11*beat+.15*load-.22*bite)*(1-death):
        leap&&id!=="lantern_cap"?.51*jump:stag?.13*jump:0;
      body.position.set(0,lift*(.55+.45*k),k*(forward-(anchored.has(id)?0:.17*hit)));
      const collapse=shell?.06:air||hover?.13:heavy?.22:.29;
      const compress=blob?.42*load-.21*jump+.28*hit+.86*death-.08*beat:
        .13*load+.09*hit+collapse*death-.024*beat;
      const wide=1+(blob?.37:.08)*compress;
      body.scale.set(unit*wide,unit*(1-compress),unit*wide);
      body.rotation.set(k*((air?.43:.12)*bite-.14*load-.19*hit)+(stag?.16:0)*death,
        id==="boss_frost_crab"?.48*(load-bite):.041*beat,
        air?.18*beat+1.07*death:hover?.14*beat+.88*death:blob?0:(shell?1.87:.41)*death);
      if(air||hover)body.position.y+=(tree?.73:.38)*death;
      if(shell)body.position.y+=(id==="boss_frost_crab"?1.13:.49)*sin(1.88*death);
      if(id==="reef_wild")body.rotation.x+=.49*death;
      if(id==="boss_crystal_golem")body.rotation.x+=.53*death;
      for(const wing of wings){
        const s=Math.sign(wing.position.x);
        if(id==="falls_wild")wing.rotation.y=s*(swing-.97*death);
        else wing.rotation.z=s*(swing-.64*death);
      }
      for(const {kind,pivot,mesh} of joints){
        const {x,z}=pivot,s=Math.sign(x)||1;
        const r=mesh.rotation;
        mesh.position.copy(pivot);
        switch(kind){
          case "wing":
            r.z=s*(tree?.17*beat+.73*load-.46*bite-close:swing-.67*close);
            r.y=s*(.48*bite+.92*death);
            break;
          case "fan":
            r.y=s*(swing+.82*death);
            r.z=s*(tree?-.24*beat-.61*load+.38*bite-close:-close);
            break;
          case "head":
            r.x=.09*beat+(stag?1.03:tree?.41:.32)*load+(stag?.71:.21)*bite-.34*hit+.55*death;
            r.y=.13*sin(2*t)*(1-bite);
            break;
          case "arm":
            r.x=.16*s*beat-(s>0?2.4:.88)*load-(s>0?1.39:.27)*bite+.45*hit;
            r.z=s*(.16+.33*load-.42*bite+.65*death);
            break;
          case "blade":
            r.x=.1*beat-.61*load+1.49*bite+.7*death;
            r.y=-s*.56*bite;
            break;
          case "claw":
            r.y=-s*(.11*beat-.38*load+1.04*bite+.47*death);
            r.z=s*(.11*beat+.62*load-.3*bite-.41*death);
            break;
          case "leg":
            r.x=s*(z>0?1:-1)*(.065*beat+.59*sin(t*17)*bite)+.55*load+(shell?1.41:.96)*death;
            r.z=s*(.16*hit+.44*death);
            break;
          case "jaw":
            if(id==="chimney_wild")r.x=.54*load+.11*beat+.37*death;
            else r.y=s*(.11*beat+.63*load-.47*bite+.66*death);
            break;
          case "tail":r.y=.28*beat+.56*load-.5*bite;break;
          case "shell":
            if(x)r.z=s*(.08*beat+.47*load+.44*hit+.81*death);
            else r.x=.08*beat-.24*load+.27*bite-.4*hit;
            break;
          case "neck":
            r.x=.06*beat-.36*load+1.02*bite-.23*hit+.97*death;
            mesh.scale.y=1+.26*bite;
            if(wyrm)wyrm.rotation.x=-.72*r.x;
            break;
          case "segment":
            mesh.position.y+=sin(t*6-z*.39)*.39-(5-z)*(.32*load-.17*bite-.32*death);
            r.x=.14*beat+.24*bite;
            break;
          case "stem":
            r.x=.11*sin(t*4+x)-.49*load+.96*bite-.38*hit+.95*death;
            r.z=.12*sin(t*3+x)-s*.41*death;
            mesh.scale.y=1+.35*bite;
            break;
          case "orb":{
            const a=t*2.4+2*load;
            mesh.position.set(x*Math.cos(a)*(1+.46*load),pivot.y+Math.sin(a)*x*.38,x*Math.sin(a)+Math.abs(x)*bite);
            mesh.scale.setScalar(1-death*.93);
            break;
          }
          case "crest":r.z=.13*beat-.44*hit;r.x=-.47*load+.54*bite+.71*death;break;
          case "tendril":
            r.z=.21*sin(t*5+x)-s*.55*load;
            r.x=.22*beat-1.65*bite+.51*load-.62*death;
            break;
        }
      }
    };
    return root;
  }
}
