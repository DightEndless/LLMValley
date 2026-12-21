import {VoxelBuilder} from "../../client/engine/voxel-builder.ts";

// One static mesh per vignette. The quilt and television turn independently.
const oak=0x955137, dark=0x582f32, gold=0xffb645, maple=0xde8951, ivory=0xffe6af;
const teal=0x267a79, sage=0x71c09b, berry=0xcf4943;

export function cottage(key:string){
  const v=new VoxelBuilder(), b=v.box.bind(v);
  function pot(x:number,y:number,z:number){
    b(x,y+.06,z,.13,.12,.13,0xb84e34);
    b(x,y+.112,z,.155,.038,.155,0xff9460);
    b(x,y+.14,z,.12,.024,.12,dark);
    for(let i=0;i<7;i++){
      const a=i*2.4;
      b(x+.071*Math.cos(a),y+.191+i*.015,z+.067*Math.sin(a),.088,.091,.078,
        [0x438752,0x85bd42,0xaed858][i%3]!);
    }
    b(x,y+.321,z,.065,.06,.065,gold);
  }
  if(key==="sleep"){
    for(const x of [-.61,.61])for(const z of [-.323,.323]){
      b(x,.167,z,.082,.45,.082,oak);
      b(x,.393,z,.102,.05,.102,maple);
      b(x,.438,z,.055,.045,.055,gold);
    }
    b(0,.089,.341,1.17,.125,.046,oak);
    b(0,.15,.346,1.18,.027,.056,maple);
    b(-.63,.296,0,.071,.38,.64,oak);
    b(-.63,.508,0,.086,.062,.71,maple);
    b(-.63,.551,0,.08,.039,.38,gold);
    b(-.411,.246,0,.343,.126,.59,ivory);
    b(-.411,.312,0,.278,.042,.51,0xfff7db);
    b(-.53,.242,-.45,.26,.49,.239,oak);
    b(-.53,.494,-.45,.29,.056,.28,maple);
    return v.toMesh();
  }
  // Bound rug, stitched border and the end grain of the platform.
  b(0,-.055,.07,1.245,.075,.94,dark);
  b(0,-.023,.07,1.25,.024,.95,maple);
  const fabric=key==="cook"?0xb84837:key==="tv"?0x33678c:teal;
  b(0,.007,.119,1.095,.02,.72,fabric);
  b(0,.019,.119,1.026,.009,.661,ivory);
  b(0,.025,.119,.996,.008,.621,fabric);
  for(let j=-5;j<=5;j++){
    b(j*.085,.031,.396,.042,.011,.025,gold);
    b(j*.091,.012,.488,.036,.014,.048,ivory);
  }
  for(const x of [-.59,.59])b(x,-.05,.542,.041,.033,.013,gold);
  if(key==="cook"){
    // Checkerboard splashback, spice shelf and hanging copper utensils.
    for(let j=0;j<6;j++)for(let k=0;k<4;k++)
      b(.066+j*.086,.36+k*.083,-.085,.085,.082,.045,(j+k)%2?0x6bbab1:ivory);
    b(.28,.673,-.069,.57,.047,.145,oak);
    for(let i=0;i<4;i++){
      const x=.12+.109*i;
      b(x,.746,-.061,.074,.097,.071,[berry,gold,sage,ivory][i]!);
      b(x,.801,-.061,.081,.022,.081,dark);
      b(x,.744,-.021,.047,.041,.012,ivory);
    }
    for(const x of [.348,.448]){
      b(x,.572,-.018,.023,.16,.024,dark);
      b(x,.505,-.018,.074,.079,.039,maple);
    }
    b(.30,.076,.40,.455,.042,.035,dark);
    b(.24,.143,.409,.175,.074,.017,0x974028);
    b(.24,.14,.421,.116,.029,.01,0xff882c);
    for(const x of [.17,.24,.31])b(x,.279,.402,.041,.04,.026,gold);
    b(.42,.205,.415,.057,.024,.021,gold);
    for(let i=0;i<5;i++)b(.549,.222,.132+i*.04,.026,.195,.04,i%2?ivory:berry);
    b(.553,.318,.217,.041,.036,.231,oak);
    pot(-.496,0,.301);
  }else{
    pot(.47,0,-.217);
    // Curved silhouette of an upholstered chair behind the seated rig.
    for(const x of [-.54,-.31])b(x,.226,-.07,.041,.416,.046,oak);
    b(-.425,.404,-.07,.278,.115,.052,maple);
    b(-.425,.428,-.07,.215,.042,.058,gold);
    if(key==="tv"){
      // A stack of books and a little radio beside the set.
      for(let j=0;j<3;j++) {
        b(-.187,.056+j*.05,.396,.19,.05,.137,[berry,ivory,oak][j]!);
        b(-.187,.057+j*.05,.467,.154,.024,.011,ivory);
      }
      b(-.185,.223,.395,.152,.113,.096,gold);
      b(-.185,.223,.446,.109,.064,.01,dark);
      b(-.185,.223,.454,.021,.045,.012,ivory);
    }else{
      b(.25,.265,.451,.592,.069,.036,oak);
      b(.25,.267,.474,.071,.022,.024,gold);
      b(.25,.307,.24,.657,.03,.48,maple);
      if(key==="eat"){
        b(.203,.332,.24,.426,.014,.435,ivory);
        for(let j=0;j<6;j++)for(let k=0;k<6;k++)
          if((j+k)%2===0)b(.028+.07*j,.342,.059+k*.072,.07,.009,.072,0xf47558);
        b(.163,.36,.233,.228,.03,.209,0x75bfbd);
        b(.163,.378,.233,.19,.019,.176,ivory);
        for(let j=0;j<3;j++){
          b(.117+j*.047,.405,.223,.051,.049,.114,0xd28439);
          b(.117+j*.047,.432,.223,.045,.016,.078,gold);
        }
        b(.403,.353,.267,.157,.018,.15,ivory);
        b(.454,.4,.26,.051,.054,.028,teal);
        for(const z of [.376,.405])b(.16,.356,z,.206,.012,.014,dark);
      }else{
        for(let j=0;j<4;j++)b(.286,.37,.192+.033*j,.095-j*.009,.006,.009,0xb48559);
        b(.257,.36,.35,.029,.012,.094,berry);
        b(.45,.352,.357,.144,.05,.108,teal);
        b(.45,.39,.357,.134,.03,.098,ivory);
        b(.45,.416,.357,.149,.025,.112,berry);
      }
    }
  }
  return v.toMesh();
}

export function quilt(){
  const v=new VoxelBuilder(), b=v.box.bind(v);
  b(.294,.28,0,.624,.283,.656,0x305690);
  b(.294,.422,0,.596,.052,.602,0x4586ba);
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const x=.142+i*.127,z=-.219+j*.146;
    b(x,.449,z,.126,.026,.145,(i+j)%2?0x3974a7:0x559cce);
    if((i+j)%3===1){
      b(x,.465,z,.082,.009,.029,gold);
      b(x,.466,z,.031,.009,.094,ivory);
    }
  }
  for(let j=0;j<4;j++)b(.14+j*.128,.294,.329,.121,.236,.012,j%2?0x346fa7:0x498ac3);
  b(.29,.201,.339,.61,.026,.013,gold);
  b(.021,.298,0,.131,.341,.681,0xabeee5);
  b(.083,.303,0,.023,.338,.687,ivory);
  return v.toMesh();
}

