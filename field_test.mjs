// Offline location benchmark. Requires @napi-rs/canvas and two local dataset checkouts.
import {readFileSync as read, readdirSync as ls, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {runInThisContext} from 'node:vm';
const {loadImage,createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas');
const [base,split='dev',compare]=process.argv.slice(2);
if(!base||!['dev','test'].includes(split))throw Error('Usage: node field_test.mjs DATA_DIRECTORY dev|test [path-to-old-scanCore.js]');
const load=p=>runInThisContext('(()=>{'+read(p,'utf8')+'\nreturn ScanCore;})()');
const versions=[load(new URL('scanCore.js',import.meta.url))];
if(compare)versions.push(load(compare));
const txt=p=>read(p,'utf8').trim(), lines=p=>txt(p).split(/\r?\n/).filter(s=>s.trim());
const b=join(base,'BCCD_Dataset-master/BCCD'),c=join(base,'Chula-RBC-12-Dataset-main');
function records(kind){
  const list=[];
  if(kind==='WBC'){
    for(const key of ['train','val','test']){
      for(const id of lines(join(b,'ImageSets/Main',key+'.txt'))){
        const xml=txt(join(b,'Annotations',id+'.xml')),points=[];
        for(const obj of xml.matchAll(/<object>([\s\S]*?)<\/object>/g)){
          if(!/<name>\s*WBC\s*<\/name>/.test(obj[1]))continue;
          const [a,b,x,y]=['xmin','ymin','xmax','ymax'].map(k=>Number(obj[1].split('<'+k+'>')[1].split('<')[0]));
          points.push({x:(a+x)/2,y:(b+y)/2,r:.30*Math.min(x-a,y-b)});
        }
        list.push({id,test:key==='test',file:join(b,'JPEGImages',id+'.jpg'),points});
      }
    }
  }else{
    for(const id of ls(join(c,'Dataset')).filter(n=>n.endsWith('.jpg')).map(n=>Number(n.slice(0,-4))).sort((a,b)=>a-b)){
      const label=join(c,'Label',id+'.txt');
      if(!existsSync(label)||!txt(label))continue;
      const points=lines(label).map(s=>{
        const [x,y,type]=s.trim().split(/\s+/).map(Number);
        if(![x,y,type].every(Number.isFinite))throw Error('Invalid mark '+id);
        return {x,y,type,r:14};
      });
      list.push({id,file:join(c,'Dataset',id+'.jpg'),test:id%5===0,points});
    }
  }
  // Remove byte-identical copies, giving development precedence. Never mix labels.
  const seen=new Set(), unique=[];
  for(const f of list.sort((a,b)=>Number(a.test)-Number(b.test))){
    const sha=createHash('sha256').update(read(f.file)).digest('hex');
    if(!seen.has(sha)&&f.test===(split==='test'))unique.push(f);
    seen.add(sha);
  }
  return unique;
}
// Maximum-cardinality one-to-one assignment. A second point cannot claim the same mark.
function match(truth,pred){
  const edges=pred.map(p=>truth.map((t,j)=>({j,d:Math.hypot(p.x-t.x,p.y-t.y)/t.r})).filter(a=>a.d<=1).sort((a,b)=>a.d-b.d));
  const owner=new Map();
  function visit(i,seen){
    for(const {j} of edges[i]){
      if(seen.has(j))continue;
      seen.add(j);
      if(!owner.has(j)||visit(owner.get(j),seen)){owner.set(j,i);return true;}
    }
    return false;
  }
  for(let i=0;i<pred.length;i++)visit(i,new Set());
  return {owner,near:edges.filter(a=>a.length).length};
}
function predict(core,tiles,kind){
  const blue=[],red=[],ts=[];
  for(const {t,data} of tiles){
    const z=core.measure(data,t,'film');
    ts.push({...t,q:z.q,done:true});blue.push(...z.blueRegions);red.push(...z.reds);
  }
  const r=core.select(ts,'film',blue,red);
  return kind==='WBC'?r.items.filter(p=>p.reason==='Violet profile'):
    r.diameter!==undefined?r.items.filter(p=>p.kind==='red'||p.kind==='centre'):red;
}
const ctx=createCanvas(640,480).getContext('2d'),output={split};
for(const kind of ['WBC','RBC']){
  const files=records(kind);
  const agg=versions.map(()=>({fields:0,reference:0,proposed:0,matched:0,missed:0,extra:0,duplicates:0,fieldsWithMiss:0,byType:{}}));
  for(const f of files){
    const im=await loadImage(f.file);
    if(im.width!==640||im.height!==480)throw Error(f.file);
    ctx.drawImage(im,0,0);
    const tiles=versions[0].plan(640,480).map(t=>({t,data:ctx.getImageData(t.left,t.top,t.width,t.height).data}));
    versions.forEach((core,i)=>{
      const p=predict(core,tiles,kind),{owner,near}=match(f.points,p),a=agg[i];
      a.fields++;a.reference+=f.points.length;a.proposed+=p.length;a.matched+=owner.size;
      a.missed+=f.points.length-owner.size;a.extra+=p.length-owner.size;a.duplicates+=near-owner.size;
      a.fieldsWithMiss+=Number(f.points.length>owner.size);
      f.points.forEach(({type},j)=>{
        if(type===undefined)return;
        const s=a.byType[type]??={reference:0,matched:0};s.reference++;s.matched+=Number(owner.has(j));
      });
      if(kind==='RBC'){
        // Dense annotation is a sensitivity analysis, never a claim of complete labelling.
        if(f.points.length>=70){
          const dense=a.dense??={fields:0,reference:0,proposed:0,matched:0};
          dense.fields++;dense.reference+=f.points.length;dense.proposed+=p.length;dense.matched+=owner.size;
        }
        if(i===0){
          const outlines=a.geometry??={proposed:0,matched:0,elliptocyteMatches:0};
          const shapes=p.filter(q=>q.kind==='red'),links=match(f.points,shapes);
          outlines.proposed+=shapes.length;outlines.matched+=links.owner.size;
          for(const j of links.owner.keys())if(f.points[j].type===12)outlines.elliptocyteMatches++;
        }
      }
    });
  }
  output[kind]=Object.fromEntries(agg.map((a,i)=>[i?'baseline':'current',a]));
}
console.log(JSON.stringify(output,null,2));
