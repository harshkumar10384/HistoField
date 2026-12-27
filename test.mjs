// Run with "node --test test.mjs". No network or external dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext, Script } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script id="(\w+)">([\s\S]*?)<\/script>/g)];
for(const [,file] of html.matchAll(/<script src="(\w+)\.js"><\/script>/g)){
  scripts.push([null,file,readFileSync(new URL('./'+file+'.js',import.meta.url),'utf8')]);
}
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
  assert.equal(scripts.length,17);
  scripts.forEach(m => new Script(m[2]));
  assert.match(html,/capture="environment"/);
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html+scripts.map(s=>s[2]).join(" "),/\b(fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB)\b/);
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

// 0.3. The fixtures below are geometric and photometric controls, not patient images.
const pure=scripts.filter(s=>['geometry','matcher','analysis'].includes(s[1])).map(s=>s[2]).join('\n');
const hf=runInNewContext(pure+'\nHF');
const near=(value,want,eps=1e-7)=>assert.ok(Number.isFinite(value)&&Math.abs(value-want)<=eps,value+' vs '+want);
const raster=(fn,size=128)=>{
  const data=new Uint8ClampedArray(4*size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)data.set([...fn(x,y),255],4*(y*size+x));
  return data;
};
const circle=(cx,cy,r,k=32)=>Array.from({length:k},(_,i)=>[cx+r*Math.cos(i*2*Math.PI/k),cy+r*Math.sin(i*2*Math.PI/k)]);

test('portable version includes lab modules and permits no remote API requests',()=>{
  const file=bundle();
  assert.doesNotMatch(file,/<script src=|<link rel="stylesheet"/i);
  assert.match(html,/style-src 'self'/);
  assert.match(file,/connect-src 'none'/);
  assert.match(file,/navigator\.mediaDevices\.getUserMedia\(\{audio:false/);
  assert.match(file,/window.addEventListener\('pagehide'/);
  assert.doesNotMatch(file,/\b(localStorage|sessionStorage|indexedDB|XMLHttpRequest|sendBeacon)\b/);
  const embedded=[...file.matchAll(/<script(?: id="\w+")?>([\s\S]*?)<\/script>/g)];
  assert.equal(embedded.length,scripts.length);
  new Script(embedded.map(m=>m[1]).join('\n'));
});
test('source markup includes every statically referenced element and tool panel',()=>{
  const ids=new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]));
  const js=scripts.map(s=>s[2]).join('\n');
  for(const [,key] of js.matchAll(/\b(?:stats|text|jump|block)\('([^']+)'/g))assert.ok(ids.has(key),key);
  for(const [,key] of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.has(key),key);
  for(const [,key] of html.matchAll(/\b(?:for|data-pane|data-tab)="([^"]+)"/g))assert.ok(ids.has(key),key);
});
test('all guided paths only reference real guide entries and valid choices',()=>{
  const code=scripts.find(s=>s[1]==='lab')[2];
  const sets=runInNewContext('('+code.split('const sets=')[1].split(';\n  let decisions')[0]+')');
  assert.equal(Object.keys(sets).length,5);
  for(const set of Object.values(sets)){
    assert.equal(hf.clues(set,[]).open,true);
    for(const [id,answers] of set.items){
      assert.ok(records.some(r=>r.id===id),id);
      assert.equal(answers.length,set.questions.length);
      answers.forEach((s,i)=>{for(const k of s)assert.ok(Number(k)>0&&set.questions[i][k]);});
      const choices=answers.map(s=>Number(s[0]||0));
      assert.equal(hf.clues(set,choices).ranked[0].id,id);
    }
  }
  assert.equal(hf.clues(sets.space,[1,1,0,0]).open,true);
  assert.equal(hf.clues(sets.space,[2,2,2,1]).open,true);
  assert.equal(hf.clues(sets.space,[2,2,2,2]).ranked[0].id,'vessel');
});
test('focus compares the same pattern, rejects blank shots and abstains when all fail',()=>{
  const sharp=hf.analyse(pixels(stripes),n,'other').q;
  const soft=hf.analyse(pixels((x,y)=>[0,1,2,3,4].reduce((s,i)=>s+stripes(x+i,y),0)/5),n,'other').q;
  const white=hf.analyse(pixels(()=>255),n,'other').q;
  const black=hf.analyse(pixels(()=>0),n,'other').q;
  const lowRes=hf.analyse(pixels(stripes),n,'other',64).q;
  assert.equal(sharp.stop.length,0);
  assert.ok(sharp.focus>soft.focus);
  assert.equal(hf.bestShot([soft,white,sharp,null,black]),2);
  assert.equal(hf.bestShot([lowRes,null,white,black]),-1);
  assert.equal(hf.bestShot([sharp,sharp]),0);
  assert.throws(()=>hf.analyse([1,2],n,'he'),/square/);
});
test('texture statistics respond to stripes, uniform fields and rotation',()=>{
  const v=hf.analyse(pixels(stripes),n,'film').q,h=hf.analyse(pixels((x,y)=>stripes(y,x)),n,'film').q;
  const flat=hf.analyse(pixels(()=>94),n,'he').q;
  near(v.angle,90);near(h.angle,0);
  assert.ok(v.entropy>.9&&v.homogeneity<1);
  near(flat.homogeneity,1);near(flat.entropy,0);
  assert.equal(flat.angle,null);
});
test('a bright neutral patch can balance a cast without mutating input',()=>{
  const image=raster(()=>[210,190,220]);
  const w=hf.whitePoint(image,n,32,32);
  const corrected=hf.balance(image,w);
  assert.deepEqual(Array.from(corrected.slice(0,4)),[220,220,220,255]);
  assert.equal(image[0],210);
  assert.equal(hf.whitePoint(image,n,0,50),null);
  assert.equal(hf.whitePoint(pixels(()=>90),n,64,64),null);
});
test('each nominal stain dominates its own simulated signal and never appears on a film',()=>{
  for(const [key,vector] of [['h',[.65,.704,.285]],['e',[.072,.99,.105]]]){
    const image=raster(()=>vector.map(a=>256*Math.exp(-a)-1));
    const a=hf.analyse(image,n,'he');
    assert.ok(a[key][1]>145&&a[key==='h'?'e':'h'][1]<5);
    assert.equal(hf.layer(a,key).length,4*n*n);
    assert.equal(hf.layer(hf.analyse(image,n,'film'),key),null);
  }
  const white=hf.analyse(pixels(()=>255),n,'he');
  assert.equal(white.meanH,0);assert.equal(white.meanE,0);
});
test('isolated synthetic stain islands survive while a border fragment and a tiny dot do not',()=>{
  const image=raster((x,y)=>[[43,64,7],[82,64,6],[10,64,5],[64,80,.6]].some(([cx,cy,r])=>
    Math.hypot(x-cx,y-cy)<=r)?[55,28,115]:[226,157,172]);
  const a=hf.analyse(image,n,'he');
  const detected=hf.segment(a);
  assert.equal(detected.points.length,2);
  assert.ok(detected.dropped>0);
  const r=hf.spacing(detected.points,a.q.count,.25);
  near(r.medianSpacing,39*.25,.2);
  assert.ok(r.medianAspect<=1.1&&r.manual===0);
  assert.equal(hf.segment(hf.analyse(image,n,'other')).points.length,0);
  assert.equal(hf.segment(hf.analyse(pixels(()=>50),n,'he')).points.length,0);
});
test('film detector uses a violet signal and ignores neutral regions',()=>{
  const image=raster((x,y)=>Math.hypot(x-40,y-54)<7?[70,24,126]:Math.hypot(x-75,y-60)<6?[10,10,10]:[203,192,191]);
  const a=hf.analyse(image,n,'film');
  assert.equal(hf.segment(a).points.length,1);
  assert.equal(a.meanH,null);
});
test('manually placed points affect spacing but cannot invent object areas',()=>{
  const r=hf.spacing([{x:0,y:0},{x:3,y:4},{x:9,y:12}],100,2);
  assert.equal(r.manual,3);near(r.medianSpacing,10);near(r.fieldArea,400);
  assert.equal(r.medianDiameter,null);assert.equal(hf.spacing([],10,1).medianSpacing,null);
});
test('calibration survives resize and zoom without leaking into a different setup',()=>{
  const scale=hf.calibrate([[108,215],[468,215]],100,1152,2,576);
  near(hf.unitsPerPixel(1152,2,576,scale)*72,20);
  near(hf.unitsPerPixel(1152,4,256,scale)*64,20);
  assert.equal(hf.calibrate([[1,1],[2,2]],10,1152,2,576),null);
  assert.equal(hf.calibrate([[0,1],[42,4]],-10,1152,2,576),null);
  assert.equal(hf.unitsPerPixel(100,0,100),null);
  const setup={value:scale,objective:'40',width:1920,height:1080},meta={...setup,kind:'photo'};
  assert.ok(hf.reusable(setup,meta));
  for(const variation of [{objective:'10'},{width:1080},{kind:'demo'},{objective:'unknown'}])
    assert.ok(!hf.reusable(setup,{...meta,...variation}));
});
test('ellipse moments, areas and offsets respect scale, winding and rotation',()=>{
  const outer=[[0,0],[20,0],[20,10],[0,10]],inner=[[10,3],[14,3],[14,7],[10,7]];
  const r=hf.measure(outer,inner,.5);
  near(r.cell.area,50);near(r.cell.perimeter,30);near(r.cell.aspect,2);
  near(r.cell.orientation,0);near(r.cell.eccentricity,Math.sqrt(.75));
  near(r.offset,1);near(r.nucleus.area,4);near(r.nc,4/46);near(r.cell.solidity,1);
  const v=hf.measure(outer.map(([x,y])=>[y,x]),[],1);
  near(v.cell.orientation,90);near(v.cell.aspect,2);
  const concave=hf.measure([[0,0],[10,0],[10,10],[5,5],[0,10]],[],1);
  near(concave.cell.solidity,.75);
  assert.equal(hf.measure([[0,0],[10,0],[3,0],[3,5],[0,5]],[],1),null);
});
test('centre brightness is limited to near-round film outlines without a nucleus',()=>{
  const c=circle(64,64,30),inner=circle(64,64,9,16);
  const lum=Uint8Array.from({length:n*n},(_,i)=>Math.hypot(i%n+.5-64,Math.floor(i/n)+.5-64)<10?210:90);
  near(hf.profile(lum,n,c,[],n,n,'film').centreMinusRim,120);
  assert.equal(hf.profile(lum,n,c,[],n,n,'he').centreMinusRim,null);
  assert.equal(hf.profile(lum,n,c,[],n,10,'film'),null);
  const v=hf.profile(lum,n,c,inner,n,n,'film');
  assert.equal(v.centreMinusRim,null);near(v.nucleusMean,210);near(v.nucleusSD,0);
  assert.ok(v.cytoplasmMean<100);
});
const baseSetup={prep:'he',objective:'40',fieldUm:null,zoom:1,balanced:false};
test('reference matching respects preparation, balance, objective and physical width',()=>{
  const a=baseSetup;
  for(const v of [{prep:'film'},{balanced:true},{objective:'unknown'},{fieldUm:100},{zoom:1.2}])
    assert.equal(hf.comparable(a,{...a,...v}),false);
  assert.ok(hf.comparable({...a,fieldUm:100},{...a,fieldUm:109,zoom:2}));
  assert.ok(!hf.comparable({...a,fieldUm:100},{...a,fieldUm:115}));
});
test('matching handles ties, missing traces, conflicting cues and distant fields',()=>{
  const ref=x=>({...baseSetup,signature:[x],colour:[x],pattern:[x],shape:[x]});
  const a=ref(0),b=ref(.4);
  assert.equal(hf.match(a,[a,b]).ranked[0].ref,a);
  assert.equal(hf.match(a,[a,b],'shape').reason,null);
  assert.equal(hf.match(a,[a,b],'texture').reason,null);
  assert.equal(hf.match(a,[a,{...b,prep:'film'}]).reason,'references');
  assert.equal(hf.match(a,[a,a]).reason,'close');
  assert.equal(hf.match(a,[b,ref(.6)]).reason,'distant');
  assert.equal(hf.match(a,[{...a,colour:[.25]},b]).reason,'conflict');
  assert.equal(hf.match(a,[a,{...b,shape:null}],'shape').reason,'traces');
  assert.equal(hf.match(null,[a,b]).reason,'quality');
});

// 0.4. The scan route and detection fixtures are deliberately independent of the model.
const scan=runInNewContext(scripts.find(s=>s[1]==='scanCore')[2]+'\nScanCore',{Math});
const net=runInNewContext(scripts.filter(s=>['weights','network'].includes(s[1])).map(s=>s[2]).join('\n')+
  '\n({model:cellWeights,api:CellNet})',{Math,atob});
test('a stage sweep reverses only on a vertical step',()=>{
  const sequence=scan.route(3,4);
  assert.equal(sequence.map(a=>a.row+','+a.col).join(' '),'0,0 0,1 0,2 0,3 1,3 1,2 1,1 1,0 2,0 2,1 2,2 2,3');
  assert.deepEqual(Array.from(sequence,t=>t.n),Array.from({length:12},(_,i)=>i+1));
  assert.throws(()=>scan.route(0,2));assert.throws(()=>scan.plan(1,3,0));
});
test('each pixel has one core owner even for odd sizes, thin borders and a single tile',()=>{
  for(const [w,h,step] of [[3,19,5],[777,421,384],[256,256,256],[388,769,384],[129,128,512]]){
    const owner=new Uint8Array(w*h),path=scan.plan(w,h,step);
    for(const t of path){
      assert.ok(t.left>=0&&t.top>=0&&t.width+t.left<=w&&t.height+t.top<=h);
      assert.ok(t.left<=t.x&&t.top<=t.y&&t.left+t.width>=t.x+t.w&&t.top+t.height>=t.y+t.h);
      for(let y=t.y;y<t.y+t.h;y++)for(let x=t.x;x<t.x+t.w;x++)owner[y*w+x]++;
    }
    assert.ok(owner.every(a=>a===1));
  }
});
test('coverage counts core area only and stays incomplete if one tile is missed',()=>{
  const ts=scan.plan(901,440);
  ts.forEach(t=>t.done=true);
  assert.equal(scan.coverage(ts).percent,100);
  ts[2].done=false;
  assert.equal(scan.coverage(ts).scanned,901*440-ts[2].w*ts[2].h);
  assert.ok(scan.coverage(ts).percent<100);
  assert.equal(scan.coverage([]).percent,0);
});
function survey(w,h,step,paint,mode='film'){
  const ts=scan.plan(w,h,step),b=[],r=[];
  for(const t of ts){
    const a=new Uint8ClampedArray(t.width*t.height*4);
    for(let y=0;y<t.height;y++)for(let x=0;x<t.width;x++)
      a.set([...paint(x+t.left,y+t.top),255],4*(x+y*t.width));
    const m=scan.measure(a,t,mode);
    t.q=m.q;t.done=true;b.push(...m.blueRegions);r.push(...m.reds);
  }
  return {ts,b,r,...scan.select(ts,mode,b,r)};
}
const paper=[244,239,234],violet=[77,27,130],rose=[184,75,100];
test('a simulated violet mark on a four-way seam is found once',()=>{
  const z=survey(256,256,128,(x,y)=>Math.hypot(x-127.5,y-127.5)<21?violet:paper);
  assert.equal(z.b.length,1);
  assert.equal(z.b[0].x,128);assert.equal(z.b[0].y,128);assert.equal(z.b[0].tile,3);
});
test('twelve isolated synthetic targets survive the route including turns and seams',()=>{
  const points=[[9,9],[65,63],[127,63],[179,64],[140,91],[89,87],[31,82],[11,126],[85,128],[126,133],[143,151],[181,181]];
  const z=survey(192,192,64,(x,y)=>points.some(([cx,cy])=>Math.hypot(cx-x,cy-y)<6)?violet:paper);
  assert.equal(z.b.length,12);
  for(const [cx,cy] of points)assert.ok(z.b.some(p=>Math.hypot(p.x-cx,p.y-cy)<1));
});
test('a blank slide gets a quality warning and zero cell labels',()=>{
  const z=survey(136,159,384,()=>paper);
  assert.equal(z.items[0].kind,'quality');assert.equal(scan.tally(z.items).labelled,0);
  assert.equal(z.b.length+z.r.length,0);
});
test('a soft patch in an otherwise sharp tile is queued with its own coordinates',()=>{
  const z=survey(224,224,384,(x,y)=>{
    const v=x>=112&&y<112?80+Math.floor((x-112)*1.2):((x>>2)%2?80:200);
    return [v,v,v];
  });
  const issue=z.items.find(p=>p.kind==='quality');
  assert.equal(issue.reason,'Possible blur');assert.ok(issue.x>=112&&issue.y<112);
});
test('straight and curved silhouettes are geometry prompts, with no disease labels',()=>{
  const z=survey(190,164,384,(x,y)=>{
    if((x-46)**2/31**2+(y-38)**2/7**2<1)return rose;
    if(Math.abs(x-117)<34&&Math.abs(y-(88+.019*(x-117)**2))<6)return rose;
    return paper;
  });
  const shapes=z.items.filter(p=>p.kind==='red');
  assert.equal(shapes.length,2);
  assert.ok(shapes.some(p=>p.reason==='Elongated outline'));
  assert.ok(shapes.some(p=>p.reason==='Curved outline'));
  assert.ok(shapes.every(p=>!p.model&&!p.decision));
});
test('tissue mode can queue an area outlier without applying the white-cell network',()=>{
  const z=survey(192,180,128,(x,y)=>Math.hypot(x-120,y-108)<18||
    (y<58&&Math.hypot((x%27)-12,(y%30)-14)<4)?violet:paper,'tissue');
  assert.ok(z.items.some(p=>p.kind==='tissue'&&p.span>30));
  assert.ok(z.items.every(p=>p.kind!=='red'&&!p.model));
});
test('a suppressed near-duplicate does not suppress two separate neighbours',()=>{
  const a=[1,2,20].map(x=>({x,y:30,span:15,kind:'violet'}));
  assert.equal(scan.unique(a).length,2);
});
test('only human observations count, including after a correction',()=>{
  const a=[{kind:'quality',decision:'Checked area'},{kind:'manual',decision:'Unresolved'},
    {kind:'violet',model:{label:'Monocyte'}},{kind:'red',decision:'Dismissed'},{kind:'manual',decision:'Lymphocyte'}];
  const r=scan.tally(a);
  assert.equal(r.suggestions,2);assert.equal(r.attention,1);assert.equal(r.pending,1);
  assert.equal(r.labelled,1);assert.equal(r.labels.Lymphocyte,1);assert.equal(r.labels.Monocyte,undefined);
  a[4].decision='Neutrophil';assert.equal(scan.tally(a).labels.Lymphocyte,undefined);
});
test('cropped, low-power, colour-shifted and incomplete inputs trigger guards',()=>{
  const api=net.api,example=api.bytes(net.model.examples[0].rgb);
  assert.match(api.gate(example,'4',50,false),/Low power/);
  assert.match(api.gate(example,'10',100,false),/Low power/);
  assert.match(api.gate(example,'40',20,false),/few/);
  assert.match(api.gate(example,'100',70,true),/edge/);
  assert.match(api.gate(new Uint8Array(2352),'100',80,false),/exposure/);
  assert.throws(()=>api.logits([0,1,2]),/RGB/);
  const shifted=example.slice();
  for(let i=0;i<784;i++)if(Math.hypot(i%28-13.5,Math.floor(i/28)-13.5)>=11)shifted.set([190,190,190],3*i);
  assert.match(api.gate(shifted,'100',100,false),/colours/);
});
test('inference matches the exported network on fixed validation examples, including a mistake',()=>{
  const outputs=Array.from(net.model.examples,p=>net.api.classify(net.api.bytes(p.rgb)).label);
  assert.deepEqual(outputs,['Basophil','Eosinophil','Lymphocyte','Monocyte','Monocyte']);
  assert.equal(net.model.examples[4].label,'Neutrophil');
  assert.equal(net.model.target.length,5);assert.equal(net.model.names.length,8);
});
test('published held-out browser counts reconcile with the raw network and class rows',()=>{
  const results=JSON.parse(readFileSync(new URL('browser-metrics.json',import.meta.url),'utf8'));
  const raw=JSON.parse(readFileSync(new URL('metrics.json',import.meta.url),'utf8'));
  const rows=Object.values(results.perClass);
  for(const [k,v] of [['total','total'],['shown','suggestions'],['correct','correct']])
    assert.equal(rows.reduce((s,r)=>s+r[k],0),results[v]);
  assert.equal(results.total,3421);
  assert.equal(results.wrongClass+results.outsideFive+results.correct,results.suggestions);
  assert.equal(results.withoutCropCheck.correct,raw.test.correct_shown);
  assert.equal(results.withoutCropCheck.suggestions,raw.test.shown_wbc+raw.test.shown_other);
});

// 0.5. Independently track image processing, manual review and follow-up.
test('a completed scan leaves every tile unchecked until reviewed by hand',()=>{
  const tiles=scan.plan(768,768);
  for(const t of tiles)t.done=true;
  assert.equal(scan.coverage(tiles).percent,100);
  assert.equal(scan.visual(tiles).remaining,4);
  tiles[0].checked=tiles[2].checked=true;
  assert.equal(scan.nextOpen(tiles,2),3);
  assert.equal(scan.nextOpen(tiles,3),1);
  tiles[1].checked=tiles[3].checked=true;
  assert.equal(scan.nextOpen(tiles),-1);
  tiles[0].checked=false;
  assert.equal(scan.nextOpen(tiles),0);
});
test('revisits include quality checks, unresolved decisions and explicit flags only',()=>{
  const examples=[{kind:'quality'},{kind:'quality',decision:'Checked area'},{kind:'red'},
    {kind:'manual',decision:'Unresolved'},{kind:'centre',flagged:true},{kind:'violet',decision:'Dismissed'}];
  assert.deepEqual(examples.map(scan.revisit),[true,false,false,true,true,false]);
  assert.equal(scan.tally(examples).labelled,0);
});
test('prominent partial stain stays on the map for manual follow-up',()=>{
  const z=survey(256,256,128,(x,y)=>Math.hypot(x-90,y-5)<32?violet:paper);
  const p=z.items.find(p=>p.reason==='Violet profile');
  assert.ok(p?.clipped);assert.equal(p.model,undefined);
});
test('small adjacent flecks stay available but outside the main violet queue',()=>{
  const z=survey(256,256,128,(x,y)=>Math.hypot(x-72,y-112)<38||Math.hypot(x-156,y-112)<8?violet:paper);
  assert.equal(z.items.filter(p=>p.reason==='Violet profile').length,1);
  assert.equal(z.items.filter(p=>p.reason==='Small violet mark').length,1);
});
test('pale centres and touching discs produce separate locations across a four-way seam',()=>{
  const cells=[[34,35],[96,35],[164,35],[222,36],[110,128],[146,128],[96,212],[185,201]];
  const z=survey(256,256,128,(x,y)=>cells.some(([cx,cy])=>{
    const d=Math.hypot(x-cx,y-cy);return d>6&&d<20;
  })?rose:paper);
  const red=z.items.filter(p=>['red','centre'].includes(p.kind));
  assert.ok(z.diameter>36&&z.diameter<42);
  assert.equal(red.length,cells.length);
  for(const [x,y] of cells)assert.equal(red.filter(p=>Math.hypot(p.x-x,p.y-y)<4).length,1);
  assert.equal(scan.tally(red).labelled,0);
});
test('a single round mask cannot establish a field-wide scale',()=>{
  const z=survey(190,190,384,(x,y)=>Math.hypot(x-95,y-95)<18?rose:paper);
  assert.equal(z.diameter,0);assert.ok(z.items.every(p=>p.kind!=='centre'));
});
test('field benchmark totals and one-to-one constraints reconcile',()=>{
  const r=JSON.parse(readFileSync(new URL('field-results.json',import.meta.url)));
  for(const key of ['WBC','RBC']){
    assert.equal(r[key].baseline.reference,r[key].current.reference);
    for(const a of Object.values(r[key])){
      assert.equal(a.matched+a.missed,a.reference);
      assert.equal(a.matched+a.extra,a.proposed);
      assert.ok(a.duplicates<=a.extra);
      if(key==='RBC')for(const n of ['matched','reference'])
        assert.equal(Object.values(a.byType).reduce((total,b)=>total+b[n],0),a[n]);
    }
  }
});

const patternCode=['fieldWeights','pearlWeights','tissueBank','fieldDescriptors','patterns'].map(id=>scripts.find(s=>s[1]===id)[2]).join('\n');
const {pe,teachingBank,descs}=runInNewContext(patternCode+'\n({pe:PatternEngine,teachingBank:TissueBank,descs:FieldDescriptors})',{atob});
test('all 35 teaching pictures are local, credited and have finite descriptors',()=>{
  assert.equal(teachingBank.length,35);assert.equal(new Set(teachingBank.map(r=>r.id)).size,35);
  for(const r of teachingBank){
    assert.match(r.image,/^data:image\/jpeg;base64,/);
    assert.ok(r.author&&r.source.startsWith('https://')&&r.license);
    assert.equal(descs[r.id].length,21);assert.ok(descs[r.id].every(Number.isFinite));
  }
});
test('neutral blank image produces no usable stain signal or comparison',()=>{
  const a=pe.inspect(raster(()=>[255,255,255]),128,128);
  assert.ok(a.summary.reason);assert.equal(a.summary.round,0);assert.equal(a.summary.stain,0);
});
test('round pale regions are proposals, and do not include the outer border',()=>{
  const img=raster((x,y)=>Math.hypot(x-64,y-65)<12||x<12?[251,250,251]:[190,100,156]);
  const a=pe.inspect(img,128,128,true);
  assert.equal(a.summary.round,1);assert.ok(Math.abs(a.spaces[0].x-.5)<.02);
  assert.ok(a.summary.hShare>0&&a.summary.hShare<1);assert.equal(a.layers.edges.length,128**2);
});
test('the two networks run in pure JS with finite scores and no dependencies',()=>{
  const rgb=raster((x,y)=>[140+x%60,50+y%100,142],127);
  const scores=pe.classify(rgb);
  assert.equal(scores.length,10);assert.ok(scores.every(Number.isFinite));
  assert.ok(pe.pearlMap(rgb,127,127).every(x=>Number.isFinite(x.logit)));
});
test('off-centre eyepiece gets a central crop with coordinates in the original photo',()=>{
  const d=raster((x,y)=>Math.hypot(x-59,y-69)<45?[196,121,165]:[9,7,8]);
  const rect=pe.aperture({d,w:128,h:128});
  assert.ok(rect);
  assert.ok(Math.abs((rect.x+rect.width/2)*128-59)<2);
  assert.ok(Math.abs((rect.y+rect.height/2)*128-69)<2);
  assert.ok(rect.width>.42&&rect.width<.49);
  assert.equal(rect.width,rect.height);
});
test('aperture check ignores letterboxing, blank frames and normal bright backgrounds',()=>{
  for(const d of [raster((x,y)=>x>16&&x<111&&y>16&&y<111?[180,100,170]:[0,0,0]),
    raster(()=>[1,1,1]),raster(()=>[240,199,210])]){
    assert.equal(pe.aperture({d,w:128,h:128}),null);
  }
});
const closeUpCode=['weights','network','fieldWeights','pearlWeights','patterns'].map(id=>scripts.find(s=>s[1]===id)[2]).join('\n');
const cropTools=runInNewContext(closeUpCode+'\n({pe:PatternEngine,model:cellWeights,net:CellNet})',{atob,Math,Float32Array,Uint8Array,DataView});
test('both granule examples go through the pixel-only close-up path',()=>{
  for(const name of ['Eosinophil','Basophil']){
    const x=cropTools.net.bytes(cropTools.model.examples.find(e=>e.label===name).rgb);
    const cell=cropTools.pe.centralCell(x,28,1);
    assert.equal(cell.label,name);assert.ok(cell.agreement>=3);
    assert.equal(cropTools.pe.centralCell(x,28,.45),null);
    assert.equal(cropTools.pe.centralCell(x,22,1),null);
  }
});
test('a pale crop or an off-centre violet profile cannot trigger the single-cell route',()=>{
  const x=new Uint8Array(2352).fill(220);
  assert.equal(cropTools.pe.centralCell(x,128,1),null);
  for(let i=0;i<784;i++)x.set(i%28<7?[80,43,123]:[230,201,194],i*3);
  assert.equal(cropTools.pe.centralCell(x,128,1),null);
});
test('repeated discs can support a blood film even with a colour cast',()=>{
  const d=raster((x,y)=>{
    const r=Math.hypot(x%27-13,y%27-13);
    return r>10||r<4?[126,160,72]:[66,99,36];
  },320);
  const found=pe.discs({d,w:320,h:320});
  assert.ok(found.examples?.length>=14);
  assert.ok(found.examples.every(p=>p.x>0&&p.x<1&&p.y>0&&p.y<1&&p.r>0));
});
test('repeated pink stained profiles are left to the tissue model',()=>{
  const d=raster((x,y)=>Math.hypot(x%27-13,y%27-13)>10?[255,230,246]:[194,128,170],320);
  assert.equal(pe.discs({d,w:320,h:320}).examples,undefined);
});
