import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {groups,looks,initial} from './collection.js';
import {OUTFIT_CHOICES} from '../client/modules/ui/title-appearance.ts';
import {validate} from './parts.js';
import {paint} from '../client/modules/character/atelier.ts';
const dir=new URL('./parts/',import.meta.url);
for(const file of readdirSync(dir).filter(f=>f.endsWith('.json')))test(file,()=>{
  const text=readFileSync(new URL(file,dir),'utf8');
  assert.ok(Buffer.byteLength(text)<=65536);
  const pack=validate(JSON.parse(text));
  const part={box(...args){assert.ok(args.every(Number.isFinite))}};
  paint(part,pack,pack.color);
  for(const rows of [pack.sleeves,pack.drape])if(rows)paint(part,{boxes:rows},'#ff8800');
});
test('all official residents have distinct hair and clothing in the main groups',()=>{
  const ids=groups.slice(0,4).flatMap(g=>g.slice(1));
  assert.deepEqual([...ids].sort(),Object.keys(OUTFIT_CHOICES).filter(k=>k!=='basic_tee').sort());
  const packs=readdirSync(dir).filter(n=>n.endsWith('.json')).map(f=>validate(JSON.parse(readFileSync(new URL(f,dir),'utf8'))));
  const states=ids.map(id=>initial(id,packs));
  for(const key of ['hair','layer'])assert.equal(new Set(states.map(s=>s[key])).size,16);
  assert.equal(initial('dragon_f',packs).prop,'cloud');
  assert.equal(looks.dragon_m[0],'白龙骑士');
  assert.ok(packs[initial('dragon_f',packs).layer].drape.length);
});
test('mirroring and dye',()=>{
  const boxes=[];
  paint({box(...v){boxes.push(v)}},{boxes:[['base',2,0,0,1,1,1,'mirror'],['#ffffff',0,0,0,1,1,1]]},'#123456');
  assert.deepEqual(boxes.map(v=>[v[0],v[6]]),[[2,0x123456],[-2,0x123456],[0,0xffffff]]);
});
test('reject malformed packs before drawing',()=>{
  const row=['base',2,0,0,1,1,1];
  const p={name:'test',slot:'hair',color:'#aabbcc',boxes:[row]};
  for(const invalid of [{slot:'unknown'},{sleeves:[row]},{drape:[row]},{boxes:Array(241).fill(row)},
    {boxes:[['base',Infinity,0,0,1,1,1]]},{boxes:[row.concat('bad')]},{boxes:[['base',0,0,0,1,-1,2]]}]){
    assert.throws(()=>validate({...p,...invalid}));
  }
});
