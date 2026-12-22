// Run with "node --test test.mjs". No network or external dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext, Script } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script id="(\w+)">([\s\S]*?)<\/script>/g)];
const { describe, rankFields } = runInNewContext(
  scripts.find(m => m[1] === 'matcher')[2] + '\n({describe, rankFields})'
);
const n = 128;
const stripes = (x,y) => x % 18 < 9 ? 60 : 180;
const checks = (x,y) => (x+y)%2 ? 100 : 200;
function pixels(fn) {
  const data = new Uint8ClampedArray(n*n*4);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const v = fn(x,y);
    data.set([v,v,v,255],4*(x+n*y));
  }
  return data;
}
const signature = fn => describe(pixels(fn),n);
const bank = [checks,stripes].map(fn => ({ signature:signature(fn) }));

test('every script parses and the document includes the camera and connection restriction',()=>{
  assert.equal(scripts.length,6);
  scripts.forEach(m => new Script(m[2]));
  assert.match(html,/capture="environment"/);
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/\b(fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB)\b/);
});
test('rejects a malformed frame and ignores flat or low-contrast centres',()=>{
  assert.throws(()=>describe([1,2,3,4],n),/square RGBA/);
  assert.equal(signature(()=>255),null);
  assert.equal(signature((x,y)=>128+(x+y)%3),null);
});
test('will not rank an empty image or fewer than two references',()=>{
  assert.equal(rankFields(null,bank).length,0);
  assert.equal(rankFields(signature(stripes),bank.slice(0,1)).length,0);
});
test('returns a repeatable ranking and leaves references in place',()=>{
  const [a,b]=rankFields(signature(stripes),bank);
  assert.equal(a.index,1);
  assert.equal(a.distance,0);
  assert.ok(b.distance>0);
  assert.equal(rankFields(signature(checks),bank)[0].index,0);
});
test('preserves the nearest striped reference after rotation and a brightness shift',()=>{
  const query=signature((x,y)=>stripes(y,x)+30);
  assert.equal(rankFields(query,bank)[0].index,1);
});
test('corners outside the field cannot change the result',()=>{
  const outside=signature((x,y)=>Math.hypot(x-63.5,y-63.5)>58 ? 0 : stripes(x,y));
  assert.deepEqual(outside,signature(stripes));
});
test('equivalent saved descriptors produce equal distances',()=>{
  const [a,b]=rankFields(signature(checks),[bank[0],bank[0]]);
  assert.equal(a.distance,b.distance);
});
import { manual, credits, bundle, records, sources, cases, licences } from './build.mjs';
const geom=runInNewContext(scripts.find(m=>m[1]==='geometry')[2]+'\n({traceStats,pixelShares,filterEntries,compatible})');

test('HTML ids are unique and the scripts can load together',()=>{
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const [,id] of html.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),id);
  new Script(scripts.map(m=>m[2]).join('\n'));
});
test('every study entry has a unique key, three prompts and resolvable sources',()=>{
  const ids=new Set(records.map(r=>r.id));
  assert.equal(ids.size,records.length);
  assert.equal(new Set(records.map(r=>r.group)).size,6);
  for(const r of records){
    for(const k of ['look','place','name','trap'])assert.ok(r[k].trim(),r.id);
    assert.ok(r.refs.length && r.refs.every(k=>Object.hasOwn(sources,k)),r.id);
  }
  for(const [title,url] of Object.values(sources)) assert.ok(url.startsWith('https://')||title.includes('fig.'));
});
test('all teaching photographs, exercise keys, zoom targets, pairs and credits agree',()=>{
  assert.equal(cases.length,6);
  assert.equal(new Set(cases.map(s=>s.id)).size,cases.length);
  for(const s of cases){
    assert.ok(s.topics.every(id=>records.some(r=>r.id===id)));
    assert.equal(s.choices.length,3);
    assert.ok(s.choices[s.key] && s.why && s.trap);
    assert.ok(s.credit[1] && s.link.startsWith('https://commons.wikimedia.org/wiki/File:'));
    assert.ok(licences[s.credit[2]][1].startsWith('https://creativecommons.org/'));
    if(s.partner)assert.equal(cases.find(v=>v.id===s.partner).partner,s.id);
    for(const [,x,y] of s.spots)assert.ok(x>0&&y>0&&x<1&&y<1);
    const buf=readFileSync(new URL(s.file,import.meta.url));
    assert.equal(buf.readUInt16BE(0),0xffd8);
    assert.equal(buf.readUInt16BE(buf.length-2),0xffd9);
  }
});
test('the checked-in field guide and image credits are reproducible',()=>{
  assert.equal(manual(),readFileSync(new URL('./PATTERNS.md',import.meta.url),'utf8'));
  assert.equal(credits(),readFileSync(new URL('./CREDITS.md',import.meta.url),'utf8'));
});
test('portable HTML contains the unchanged JPEG bytes of every slide',()=>{
  const portable=bundle();
  const images=JSON.parse(portable.split('id="slideData">')[1].split('</script>')[0]).cases;
  for(const [i,s] of images.entries()){
    assert.ok(s.file.startsWith('data:image/jpeg;base64,'));
    assert.deepEqual(Buffer.from(s.file.split(',')[1],'base64'),readFileSync(new URL(cases[i].file,import.meta.url)));
  }
});
test('search prioritises names and supports spelling variants, filters and no results',()=>{
  const results=(q,g='All')=>geom.filterEntries(records,g,q);
  assert.equal(results('Basophil','Blood film')[0].id,'baso');
  assert.equal(results('teardrop')[0].id,'tear');
  assert.equal(results('hematoxylin')[0].id,'he');
  assert.equal(results('esophagus','Organs')[0].id,'oes');
  assert.ok(results('proximal brush').some(r=>r.id==='pct'));
  assert.equal(results('xqrv').length,0);
});
test('different preparations never enter one comparison',()=>{
  const refs=[{prep:'he'},{prep:'film'},{prep:'he'}];
  assert.equal(geom.compatible(refs,'he').length,2);
  assert.equal(geom.compatible(refs,'other').length,0);
  assert.equal(geom.compatible(refs,'film')[0],refs[1]);
});
test('circular colour sample handles four bins, corners, empty alpha and malformed input',()=>{
  for(const [i,rgb] of [[88,41,144],[226,114,145],[250,245,245],[22,22,22]].entries()){
    const d=pixels(()=>0);
    for(let j=0;j<d.length;j+=4)d.set(rgb,j);
    d.set([255,255,255,255],0);
    const s=geom.pixelShares(d,n);
    assert.equal(s[i],1);assert.equal(s.reduce((a,b)=>a+b),1);
  }
  assert.equal(geom.pixelShares(new Uint8Array(n*n*4),n),null);
  assert.throws(()=>geom.pixelShares([1,1],n),/pixels/);
});
const cellBox=[[0,0],[10,0],[10,10],[0,10]], innerBox=[[2,2],[7,2],[7,7],[2,7]];
test('N:C is nuclear area divided by the residual cytoplasmic area, independent of winding',()=>{
  const a=geom.traceStats(cellBox,innerBox);
  assert.equal(a.nc,1/3);
  assert.equal(geom.traceStats([...cellBox].reverse(),innerBox).nc,a.nc);
  assert.equal(geom.traceStats(cellBox,[]).nc,null);
  assert.equal(geom.traceStats(cellBox,innerBox.slice(0,3)).nc,null);
});
test('invalid or non-contained polygons cannot produce a ratio',()=>{
  assert.equal(geom.traceStats(cellBox.slice(0,3),innerBox),null);
  assert.equal(geom.traceStats([[0,0],[9,9],[0,10],[8,0]],innerBox),null);
  assert.equal(geom.traceStats(cellBox,cellBox).nc,null);
  assert.equal(geom.traceStats(cellBox,[[2,2],[8,1],[11,6],[4,8]]).nc,null);
  assert.equal(geom.traceStats([[0,0],[10,0],[10,10],[5,3],[0,10]],innerBox).nc,null);
});
test('a narrow rectangle has lower circularity and greater relative span than a square',()=>{
  const a=geom.traceStats(cellBox,[]), b=geom.traceStats([[0,0],[20,0],[20,5],[0,5]],[]);
  assert.ok(a.roundness>b.roundness && a.span<b.span);
  assert.ok(Math.abs(a.roundness-Math.PI/4)<1e-12);
});
