import {VoxelBuilder} from "../../client/engine/voxel-builder.ts";

const oak=0x96502b, maple=0xd88a43, walnut=0x552e2b, straw=0xffc347,
  linen=0xffedbf, red=0xd94935, iron=0x344059, moss=0x47834b;

// One mesh in resident-height units; leave the centre clear for tool swings.
export function landscape(key:string){
  const v=new VoxelBuilder(), b=v.box.bind(v);
  function tuft(x:number,y:number,z:number){
    for(let i=-1;i<=1;i++){
      const h=i===0?.091:.053;
      b(x+i*.033,y+h/2,z+.015*i,.033,h,.044,i===0?0x72af39:moss);
    }
  }
  function crate(x:number,y:number,z:number,fruit:number){
    b(x,y+.06,z,.204,.119,.162,oak);
    for(const side of [-1,1])for(const dy of [.041,.102]){
      b(x,y+dy,z+side*.087,.222,.044,.018,maple);
      b(x+side*.107,y+dy,z,.019,.044,.174,maple);
    }
    for(let i=-1;i<=1;i++)for(const k of [-1,1]){
      const a=x+i*.062,c=z+k*.034,h=y+.142+.011*Math.cos(i+2*k);
      b(a,h,c,.06,.061,.061,fruit);
      b(a+.012,h+.035,c,.027,.016,.019,moss);
    }
  }
  function lantern(x:number,y:number,z:number){
    b(x,y+.068,z,.085,.125,.082,0xffbc34);
    b(x,y+.077,z+.042,.054,.086,.01,0xfffcb0);
    for(const h of [.01,.134])b(x,y+h,z,.118,.027,.114,iron);
    b(x,y+.16,z,.054,.04,.05,maple);
  }
  if(key==="mine"){
    const rock=[0x504765,0x716384,0x93839a,0x44425d];
    for(let i=0;i<10;i++){
      const x=-.54+.12*i;
      const z=.29+.027*Math.sin(i*3.72);
      b(x,-.064,0,.121,.127,z*2,rock[i%4]!);
      b(x,-.091,z,.12,.02,.018,0x343246);
      b(x,-.018,z,.114,.022,.017,0x98869b);
      const h=[2,2,1,1,2,4,6,5,4,3][i]!;
      for(let j=0;j<h;j++)b(x,.041+j*.084,-.26-j*.009,.124,.086,.15+.033*Math.sin(i+j),rock[(i+j)%4]!);
    }
    for(const x of [.036,.52]){
      b(x,.31,-.196,.074,.61,.085,oak);
      for(const y of [.092,.507])b(x,y,-.195,.084,.043,.092,iron);
    }
    b(.28,.6,-.19,.65,.081,.104,maple);
    b(.28,.56,-.134,.62,.021,.021,walnut);
    lantern(.429,.38,-.085);
    for(let i=0;i<8;i++){
      const x=.03+.073*i,z=.247+.028*Math.sin(5*i);
      b(x,.038,z,.08,.083+i%3*.02,.086,rock[i%4]!);
      if(i%3===1)b(x,.112,z,.047,.074,.049,0x64eaff);
    }
    for(const x of [-.52,-.39,-.26,-.13])b(x,.004,.189,.069,.015,.182,oak);
    for(const z of [.138,.242])b(-.324,.023,z,.57,.023,.021,0x8890a1);
  }else if(key==="craft"){
    // Firebrick forge with a stepped chimney.
    for(let j=0;j<7;j++)for(let i=0;i<4;i++){
      if(i>0&&i<3&&j>=2&&j<=4)continue;
      b(.124+i*.122,.045+j*.089,-.207,.118,.086,.232,
        [0xa34831,0xb75c39,0x864236][(i+j)%3]!);
    }
    b(.31,.31,-.242,.259,.274,.075,walnut);
    for(let i=0;i<5;i++)b(.21+.05*i,.24,-.16,.048,.12+.13*Math.sin(i*1.6)**2,.078,i%2?straw:0xff591c);
    b(.31,.62,-.206,.55,.066,.274,iron);
    b(.31,.73,-.206,.246,.176,.202,0x7a5351);
    b(.31,.82,-.206,.28,.056,.238,iron);
    for(let j=0;j<3;j++)b(.48,.053+j*.064,.354,.18-j*.034,.062,.117,j===2?straw:0x7f94ae);
    lantern(-.51,.01,.401);
  }else if(key==="shop"){
    for(let i=0;i<11;i++)for(let k=0;k<6;k++)
      b(-.595+i*.119,.001,-.32+k*.128,.114,.018,.123,[0xcb9262,0xd69e72,0xe5b581][(i+2*k)%3]!);
    b(0,-.055,.387,1.317,.03,.022,oak);
    crate(.506,.013,.279,0xff9822);
    crate(.051,.013,.277,red);
    for(let i=0;i<4;i++){
      b(.08+i*.114,.364,-.192,.073,.125,.073,[0xb22c42,moss,0xf9a313,0x52998b][i]!);
      b(.08+i*.114,.44,-.192,.046,.037,.046,linen);
    }
    b(.25,.29,-.194,.51,.043,.128,maple);
    b(.301,.153,.276,.185,.098,.036,walnut);
    for(const s of [-1,1])b(.301+s*.042,.154,.302,.039,.032,.018,straw);
    for(let i=0;i<3;i++)tuft(-.572+.053*i,.01,.27+.03*Math.sin(3*i));
    for(const s of [-1,1])b(-.515+s*.031,.105,.27,.056,.049,.051,s<0?linen:straw);
  }else if(key==="fish"){
    // Stay clear of both float positions and the optional bridge at the back.
    for(let i=0;i<8;i++){
      b(-.613+i*.174,-.182,.468,.152,.018,.015,i%2?0x47acce:0x3796b8);
    }
    for(const [x,z] of [[.519,-.112],[.36,-.167],[-.067,.337]]){
      b(x,-.049,z,.142,.018,.087,0x469852);
      b(x,-.047,z,.093,.02,.134,0x85c743);
      if(x<.4)continue;
      for(let j=0;j<5;j++)b(x+.038*Math.cos(j*1.257),-.018,z+.038*Math.sin(j*1.257),.046,.048,.044,0xff93ae);
      b(x,.006,z,.044,.038,.044,straw);
    }
    lantern(.036,.102,-.31);
    for(const x of [-.38,-.31,-.24])b(x,-.065,.367,.068,.081,.07,0x748696);
  }else{
    for(let i=0;i<10;i++){
      const x=-.55+i*.122;
      b(x,-.072,.31,.119,.063,.023,i%2?0x995235:0xb87140);
      b(x,-.036,.317,.119,.029+(i%3)*.013,.019,i%2?0x659533:0x7eb644);
    }
    for(const x of [-.54,.05,.55]){
      b(x,.263,-.249,.094,.039,.09,oak);
      b(x,.295,-.249,.056,.033,.052,maple);
    }
    tuft(-.43,.011,.25);tuft(-.55,.011,-.147);
    if(key==="livestock"){
      // Nest under the red shingle roof, feed scattered near the peck target.
      b(.373,.159,-.192,.338,.29,.176,maple);
      b(.36,.127,-.097,.139,.195,.02,walnut);
      for(let j=0;j<4;j++)for(const s of [-1,1]){
        b(.371+s*(.03+j*.055),.433-j*.041,-.193,.079,.053,.281,j%2?0xba3326:red);
        b(.371,.395-j*.041,-.19,.06+j*.096,.05,.169,oak);
      }
      b(.37,.301,-.095,.068,.066,.02,linen);
      for(let j=0;j<9;j++)b(.066+.025*(j%3),.024,.087+.065*Math.sin(4*j),.021,.019,.024,straw);
      b(.49,.06,.227,.174,.095,.115,0xbf8136);
      b(.49,.11,.227,.182,.033,.123,straw);
      for(const x of [.459,.523])b(x,.15,.227,.054,.068,.055,linen);
    }else if(key==="forage"){
      for(const x of [.12,.31,.49]){
        tuft(x,.015,-.095);
        const h=x===.31?.23:x===.12?.093:.136;
        b(x,h/2,.115,.06,h,.066,linen);
        b(x,h,.115,.143,.062,.13,x===.31?red:oak);
        b(x,h+.042,.115,.091,.04,.087,x===.31?0xff6433:maple);
        b(x+.022,h+.065,.115,.034,.012,.026,linen);
      }
    }else{
      for(const z of [-.166,.276])b(.30,.056,z,.564,.074,.031,maple);
      for(const x of [.033,.569])b(x,.06,.056,.032,.084,.46,oak);
      for(const x of [.038,.56])b(x,.105,.276,.055,.024,.06,straw);
      b(.445,.267,-.212,.164,.109,.034,walnut);
      b(.445,.194,-.225,.031,.184,.032,maple);
      b(.445,.26,-.19,.059,.048,.016,0xff8728);
      b(.457,.291,-.19,.051,.023,.017,0x8ad541);
    }
  }
  return v.toMesh();
}
