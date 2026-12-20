// Android uses the same resvg release in WebAssembly to avoid 4 KiB-only native bindings.
import {readFileSync,existsSync} from 'node:fs';
import {initWasm,Resvg as Renderer} from './index.mjs';
await initWasm(readFileSync(new URL('./index_bg.wasm',import.meta.url)));
const fonts=['/system/fonts/NotoSansCJK-Regular.ttc','/system/fonts/Roboto-Regular.ttf'].filter(existsSync);
export class Resvg {
  constructor(svg,options){this.svg=svg;this.options=options;}
  render(){
    const font={fontBuffers:fonts.map(path=>readFileSync(path)),defaultFontFamily:'Noto Sans CJK SC'};
    const svg=new Renderer(this.svg,{...this.options,font});
    try{
      const image=svg.render();
      try{
        const data=Buffer.from(image.asPng());
        return {asPng:()=>data};
      }finally{image.free();}
    }finally{svg.free();}
  }
}
