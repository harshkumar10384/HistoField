// Measure the new close-up check alone, using untouched held-out 28 x 28 RGB.
// python3 -c "from train import load; import numpy as np; x,y=load('bloodmnist.npz')['test']; np.column_stack((y,x.reshape(len(y),-1))).astype('uint8').tofile('test.bin')"
// node cell_crop_test.mjs < test.bin
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const code=['weights','network','fieldWeights','pearlWeights','patterns'].map(k=>readFileSync(new URL(k+'.js',import.meta.url),'utf8')).join('\n');
const {engine,names}=runInNewContext(code+'\n({engine:PatternEngine,names:cellWeights.names})',{atob,Math,Float32Array,Uint8Array,DataView});
const bytes=readFileSync(0);
if(bytes.length!==3421*2353)throw Error('Expected exactly 3421 labelled RGB crops');
const records=Object.fromEntries(names.map(k=>[k,{n:0,centred:0,shown:0,correct:0,errors:{}}]));
for(let i=0;i<bytes.length;i+=2353){
  const label=names[bytes[i]],rec=records[label];
  rec.n++;
  const cell=engine.centralCell(bytes.subarray(i+1,i+2353),28,1);
  if(!cell)continue;
  rec.centred++;
  if(!cell.label)continue;
  rec.shown++;
  if(cell.label===label)rec.correct++;
  else rec.errors[cell.label]=(rec.errors[cell.label]||0)+1;
}
console.log(JSON.stringify(records,null,2));
