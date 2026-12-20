import { Resvg } from "@resvg/resvg-js";
import { writeFileSync } from "node:fs";

// Standalone sprout from the valley wordmark. Remove bevels at notification sizes.
function sprout(size) {
  const tiny = size <= 24;
  const shape = "M116 112L110 78 66 78 37 57 37 23 93 24 Q125 33 128 65 Q131 32 164 22 L222 14 222 52 193 80 146 81 143 112Z";
  const face = "M16 124 Q16 112 28 102 L44 90 Q49 86 61 86 L204 79 Q214 79 222 87 L235 101 Q241 107 241 121 L241 179 Q241 205 217 207 L121 212 82 242 Q74 248 74 234 L74 214 54 215 Q43 215 34 207 L22 197 Q16 191 16 180Z";
  const paths = '<path d="'+shape+'"/><path d="'+face+'"/>';
  const eyes = [78,162].map(x => '<rect x="'+x+'" y="131" width="36" height="46" rx="6" fill="#053e3d"/><rect x="'+(x+16)+'" y="136" width="13" height="14" fill="#f9fff2"/>').join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <defs><linearGradient id="mint" x2=".35" y2="1"><stop stop-color="#cdffbb"/><stop offset="1" stop-color="#79ebac"/></linearGradient></defs>
    <g stroke-linejoin="round">
      <g stroke="#fffce1" stroke-width="23">${paths}</g>
      <path d="${shape}" fill="#9bd52e" stroke="#043f3b" stroke-width="14"/>
      ${tiny ? "" : '<path fill="#e1f76a" d="M44 30L90 31 108 44 65 46ZM150 45L167 29 213 22 195 41Z"/><path fill="#6db115" d="M44 30L65 46 67 71 44 53ZM195 41L215 23 215 49 192 73Z"/>'}
      <path d="${face}" fill="url(#mint)" stroke="#043f3b" stroke-width="${tiny?18:13}"/>
      ${tiny ? "" : '<path fill="#54c790" d="M23 120L49 136 49 207 24 187Z"/><path fill="#eeffdd" d="M24 118L53 93 205 86 228 106 70 111 49 136Z"/><path fill="#a3f3b7" d="M49 136L70 111 70 208 49 208Z"/>'}
      <g transform="rotate(-3 128 150)">${eyes}</g>
    </g></svg>`;
  return new Resvg(svg, {fitTo:{mode:"width",value:size}}).render().asPng();
}

export function buildIcon(dir) {
  const sizes = [16,20,24,32,40,48,64,128,256];
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(sizes.length,4);
  let offset = header.length;
  const images = sizes.map((size,i) => {
    const png = sprout(size);
    const at = 6 + i*16;
    header[at] = header[at+1] = size % 256;
    header.writeUInt16LE(1,at+4);
    header.writeUInt16LE(32,at+6);
    header.writeUInt32LE(png.length,at+8);
    header.writeUInt32LE(offset,at+12);
    offset += png.length;
    return png;
  });
  writeFileSync(dir+"/valley.ico",Buffer.concat([header,...images]));
  writeFileSync(dir+"/sprout.png",images.at(-1));
}
