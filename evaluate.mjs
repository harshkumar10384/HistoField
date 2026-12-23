// Check the actual browser inference implementation on the official test split.
// Usage: python3 train.py official/bloodmnist.npz --evaluate-only (after training).
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const files=['weights.js','network.js'];
const code=files.map(k=>readFileSync(new URL(k,import.meta.url),'utf8')).join('\n');
const {net,data}=runInNewContext(code+'\n({net:CellNet,data:cellWeights})',{atob,Math,Float32Array,Uint8Array,DataView});
const bytes=readFileSync(0);
if(bytes.length!==3421*2353)throw Error('Expected 3421 labelled RGB crops');
const stats={total:3421,eligible:0,suggestions:0,correct:0,wrongClass:0,outsideFive:0,
  withoutCropCheck:{suggestions:0,correct:0},reasons:{},perClass:{}};
for(const label of data.names)stats.perClass[label]={total:0,shown:0,correct:0};
for(let i=0;i<stats.total;i++){
  const idx=bytes[2353*i],label=data.names[idx],x=bytes.subarray(2353*i+1,2353*(i+1));
  const r=net.classify(x),why=net.gate(x,'unknown',28,false),row=stats.perClass[label];
  row.total++;
  if(r.label){
    stats.withoutCropCheck.suggestions++;
    if(r.label===label)stats.withoutCropCheck.correct++;
  }
  if(why){stats.reasons[why]=(stats.reasons[why]||0)+1;continue;}
  stats.eligible++;
  if(!r.label)continue;
  stats.suggestions++;row.shown++;
  if(r.label===label){stats.correct++;row.correct++;}
  else if(data.target.includes(idx))stats.wrongClass++;
  else stats.outsideFive++;
}
console.log(JSON.stringify(stats,null,2));
