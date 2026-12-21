import * as T from '../../client/vendor/three.module.min.js';
export function porch(scene){
 const house=new T.Group(), cube=new T.BoxGeometry(), mats=new Map();
 scene.add(house);
 const group=(p,x,y,z)=>{const g=new T.Group();g.position.set(x,y,z);p.add(g);return g};
 function brick(p,c,x,y,z,w,h,d,lit=false){
   const key=c+'-'+lit;
   if(!mats.has(key))mats.set(key,lit?new T.MeshBasicMaterial({color:c}):new T.MeshLambertMaterial({color:c}));
   const b=new T.Mesh(cube,mats.get(key));b.position.set(x,y,z);b.scale.set(w,h,d);p.add(b);return b
 }
 const oak=0x64373b, dark=0x392437, honey=0xe2894e, gold=0xffbc44, brass=0xa95830;
 const B=(...a)=>brick(house,...a);
 // Warm light box behind the threshold. Leave enough depth for hair and tail.
 const cv=document.createElement('canvas');cv.width=128;cv.height=192;
 const g=cv.getContext('2d'),bg=g.createLinearGradient(0,0,0,192);
 for(const [i,c] of [[0,'#c46036'],[.19,'#ffb453'],[.51,'#fff1ae'],[.88,'#ffdb81'],[1,'#fe9735']])bg.addColorStop(i,c);
 g.fillStyle=bg;g.fillRect(0,0,128,192);
 const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
 const back=new T.Mesh(new T.PlaneGeometry(1.025,1.38),new T.MeshBasicMaterial({map:tex}));
 back.position.set(0,.76,-.66);house.add(back);
 for(const s of [-1,1]){
   B(s<0?0xe49453:0xffca6a,s*.482,.68,-.33,.045,1.31,.67,true);
   B(0xf2be83,s*.575,.68,-.065,.208,1.35,.18);
   B(oak,s*.638,.68,.024,.045,1.24,.048);
   B(dark,s*.498,.68,.03,.088,1.35,.17);
   B(0x9b4c36,s*.51,.68,.103,.074,1.30,.058);
   B(honey,s*.477,.68,.135,.012,1.19,.012);
   for(let k=0;k<3;k++){
    B([0x64526a,0x918198,0xc4ac9b][k],s*.562,.07+k*.079,.07,.233-k*.015,.079,.24-k*.02);
   }
   B(oak,s*.536,1.28,.09,.186,.122,.196);
   B(honey,s*.536,1.233,.096,.19,.021,.2);
 }
 B(0xe8a057,0,.005,-.33,.945,.052,.67);
 B(0x42354e,0,-.044,.08,1.51,.086,.53);
 for(let j=-3;j<=3;j++){
  B(j%2?0x927780:0xac8d8a,j*.213,.008,.077,.209,.049,.532);
  B(0xdbc0a1,j*.213,.025,.34,.209,.014,.015);
 }
 B(0x8d3935,0,.038,.197,.78,.016,.282);
 B(0xe57e40,0,.048,.195,.733,.012,.22);
 B(0xb84a2d,0,.056,.195,.65,.006,.17);
 for(let x=-4;x<=4;x++)B(0xffc36a,.066*x,.06,.194,.026,.006,.035);
 B(dark,0,1.34,0,1.41,.118,.28);
 B(0x9f5033,0,1.35,.148,1.38,.069,.034);
 B(honey,0,1.328,.165,1.39,.013,.014);
 // Stepped gable with overhanging glazed shingles and an inset star.
 for(let i=0;i<6;i++){
  const w=1.53-.234*i,y=1.431+.061*i;
  B(i%2?0x8e4635:0xa85939,0,y,-.008,w,.062,.28);
  for(let s of [-1,1]){
   let x=s*w/2;
   B(0x173551,x,y,.024,.204,.079,.51);
   B(0x26727c,x,y+.03,.029,.20,.046,.53);
   B(i%2?0x42b3a2:0x5ec1ad,x,y+.046,.285,.201,.022,.038);
   B(0xf8ad53,x,y-.025,.286,.207,.017,.02);
  }
 }
 B(0x18506a,0,1.79,.025,.34,.069,.525);
 B(0x51afa8,0,1.827,.026,.28,.026,.543);
 B(dark,0,1.527,.158,.187,.187,.04).rotation.z=Math.PI/4;
 B(gold,0,1.527,.186,.154,.154,.025).rotation.z=Math.PI/4;
 B(0x17424a,0,1.527,.205,.125,.125,.019).rotation.z=Math.PI/4;
 for(const [w,h] of [[.044,.129],[.119,.044],[.082,.078]])B(0xffe689,0,1.527,.23,w,h,.016,true);
 // Leaf: planks, iron straps, sunlit four-pane glass, brass latch.
 const pivot=group(house,-.456,.045,.111),D=(...a)=>brick(pivot,...a);
 D(dark,.456,.626,0,.912,1.261,.064);
 for(let j=0;j<7;j++){
   const x=(j+.5)*.13;
   D([0xa35536,0xb8653c,0xb05b38][j%3],x,.626,.005,.124,1.24,.08);
   D(0xe48a51,x-.055,.626,.05,.012,1.23,.008);
   for(let i=0;i<3;i++)D(0x954532,x+.014*Math.sin(j*17+i*7),.246+.324*i+.073*Math.sin(j+i*4),.047,.008,.083+.05*Math.cos(i*j),.006);
 }
 for(const y of [.12,1.165]){
   D(oak,.456,y,.066,.897,.085,.056);
   D(honey,.456,y+.04,.098,.89,.014,.018);
   D(dark,.10,y,.104,.257,.053,.027);
   for(const x of [.04,.19])D(gold,x,y,.131,.024,.024,.021);
 }
 D(oak,.456,.64,-.056,.884,1.236,.047);
 D(0xffd986,.456,.84,-.074,.479,.46,.034,true);
 for(const y of [.14,.55,.84,1.128])D(0x804433,.456,y,-.10,.871,.056,.056);
 for(const x of [.184,.456,.728])D(0x945133,x,.847,-.10,.045,.55,.056);
 D(gold,.8,.46,-.10,.064,.058,.065);
 D(oak,.456,.841,.068,.563,.538,.063);
 D(honey,.456,.841,.093,.521,.495,.046);
 D(dark,.456,.841,.12,.489,.458,.038);
 for(let x of [.341,.571])for(let y of [.732,.948]){
   D(0xffdd86,x,y,.14,.199,.187,.02,true);
   D(0xfff7b9,x,y-.03,.152,.198,.121,.005,true);
 }
 D(0x813c31,.456,.583,.123,.605,.057,.125);
 D(0xffaf54,.456,.607,.159,.61,.017,.064);
 D(dark,.797,.46,.067,.107,.181,.025);
 D(brass,.797,.46,.083,.079,.143,.014);
 const latch=group(pivot,.797,.479,.111);
 brick(latch,gold,-.028,0,.024,.125,.049,.078);
 brick(latch,0xffec8d,-.028,.014,.065,.125,.013,.008,true);
 // Lamp suspended from the beam, trailing plants and terracotta pots.
 B(dark,.61,1.226,.21,.038,.055,.29);
 const lamp=group(house,.61,1.218,.316),L=(...a)=>brick(lamp,...a);
 L(dark,0,-.063,0,.016,.137,.017);
 for(let k=0;k<3;k++)L(k===1?brass:dark,0,-.12-k*.023,0,.061+k*.059,.032,.061+k*.059);
 L(0xfff0a1,0,-.246,0,.13,.141,.13,true);
 for(let s of [-1,1])for(let v of [-1,1])L(oak,s*.065,-.246,v*.065,.014,.151,.014);
 L(dark,0,-.33,0,.164,.034,.164);L(gold,0,-.355,0,.06,.024,.06);
 const leaf=[0x23665b,0x3c8760,0x7fba62,0xb9dc5d];
 for(let j=0;j<26;j++){
  const u=j/25;
  B(leaf[(j*7)%4],-.68+.068*Math.sin(j*1.33)+.286*Math.max(0,1-3*u),1.564-.83*u,.223+.034*Math.sin(j*2),.096,.07,.092);
 }
 for(let s of [-1,1]){
   const p=group(house,s*.665,.029,.263),P=(...a)=>brick(p,...a);
   P(0x8a3a39,0,.106,0,.19,.202,.19);P(0xe47240,0,.123,.046,.191,.146,.129);
   P(0x7b3d33,0,.202,0,.236,.055,.238);P(0xffaa63,0,.221,0,.239,.029,.24);
   for(let j=0;j<12;j++)P(leaf[j%4],.112*Math.cos(j*7),.258+.036*Math.sin(4*j),.113*Math.sin(j*7),.094,.079,.085);
   for(let j=0;j<3;j++){
    const x=(j-1)*.092,y=.39+.054*Math.sin(3.9*j+s),z=.045*Math.cos(j*7);
    P(leaf[1],x,y-.063,z,.019,.135,.017);
    for(const [a,b] of [[0,1],[0,-1],[-1,0],[1,0]])P(s>0?0xffb821:0xffe8bc,x+a*.036,y+b*.036,z,.044,.044,.052);
    P(s>0?0x954533:0xffb821,x,y,z+.022,.043,.043,.032);
   }
 }
 // Batch rigid trim separately from the moving hinges and handle.
 for(const root of [house,pivot,latch]){
   const batches=new Map();
   function collect(node){
     for(const child of node.children){
       if(child===pivot||child===latch)continue;
       if(child.geometry===cube){
         const mat=child.material;
         if(!batches.has(mat))batches.set(mat,[]);
         batches.get(mat).push(child);
       }else collect(child);
     }
   }
   root.updateWorldMatrix(true,true);
   collect(root);
   const local=root.matrixWorld.clone().invert();
   for(const [mat,parts] of batches){
     if(parts.length<2)continue;
     const batch=new T.InstancedMesh(cube,mat,parts.length);
     parts.forEach((part,i)=>{
       batch.setMatrixAt(i,part.matrixWorld.clone().premultiply(local));
       part.removeFromParent();
     });
     root.add(batch);
   }
 }
 return {house,pivot,latch};
}
