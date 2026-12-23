// Inference for the folded, little-endian float32 parameters exported by train.py.
// Channels are contiguous. Each 3 x 3 operation uses a single zero-padding pixel.
const CellNet=(()=>{
  'use strict';
  const model=cellWeights;
  function bytes(s){
    const raw=atob(s);
    return Uint8Array.from(raw,c=>c.charCodeAt(0));
  }
  const packed=bytes(model.params);
  const view=new DataView(packed.buffer);
  const values=Float32Array.from({length:packed.length/4},(_,i)=>view.getFloat32(4*i,true));
  let offset=0;
  function take(n){
    const a=values.subarray(offset,offset+n);offset+=n;
    if(a.length!==n)throw Error('Incomplete cell network');
    return a;
  }
  const layers=[];
  for(let i=1;i<model.channels.length;i++){
    const c=model.channels[i-1],k=model.channels[i];
    layers.push({c,k,weights:take(9*c*k),bias:take(k),pool:i<=2});
  }
  const dense=take(40*8),bias=take(8);
  if(offset!==values.length)throw Error('Incorrect cell network shape');
  function block(a,h,{weights,bias,c,k,pool}){
    const side=pool?h/2:h;
    const b=new Float32Array(side*side*k),row=new Float32Array(k);
    for(let y=0;y<h;y++)for(let x=0;x<h;x++){
      row.set(bias);
      for(let py=Math.max(0,y-1);py<=Math.min(h-1,y+1);py++){
        const left=Math.max(0,x-1),right=Math.min(h-1,x+1);
        let m=((py-y+1)*3+(left-x+1))*c*k;
        for(let j=(py*h+left)*c,end=(py*h+right+1)*c;j<end;j++){
          const v=a[j];if(!v){m+=k;continue;}
          for(let z=0;z<k;z++)row[z]+=v*weights[m++];
        }
      }
      const idx=(pool?((y>>1)*side+(x>>1)):y*h+x)*k;
      for(let z=0;z<k;z++)if(row[z]>b[idx+z])b[idx+z]=row[z];
    }
    return b;
  }
  function logits(rgb){
    if(rgb.length!==28*28*3)throw RangeError('Expected 28 × 28 RGB');
    let a=Float32Array.from(rgb,(v,i)=>(v-model.mean[i%3])/model.scale[i%3]),h=28;
    for(const layer of layers){a=block(a,h,layer);if(layer.pool)h/=2;}
    const scores=Array.from(bias);
    for(let i=0;i<a.length;i++)for(let j=0;j<8;j++)scores[j]+=a[i]/49*dense[i%40*8+j];
    return scores;
  }
  function classify(rgb){
    const scores=logits(rgb),max=Math.max(...scores),index=scores.indexOf(max);
    const conf=1/scores.reduce((s,z)=>s+Math.exp((z-max)/model.temperature),0);
    const suggest=model.target.includes(index)&&conf>=model.cut;
    return {label:suggest?model.names[index]:null,reason:suggest?'':model.target.includes(index)?'Mixed model scores':'Outside the five groups',
      score:Math.round(conf*1000)/1000};
  }
  function gate(rgb,objective,side,edge){
    if(edge)return 'The crop meets the image edge.';
    if(Number(objective)>0&&Number(objective)<40)return 'Low power. Link a closer photo to compare a white cell.';
    if(side<28)return 'Too few source pixels. Take a closer photo.';
    let n=0,sum=0,sq=0,central=0,blue=0,outerR=0,outerG=0,outer=0;
    for(let i=0;i<784;i++){
      const r=rgb[3*i],g=rgb[3*i+1],b=rgb[3*i+2];
      const v=(r+2*g+b)/4;
      sum+=v;sq+=v*v;n++;
      if((i%28-13.5)**2+(Math.floor(i/28)-13.5)**2>=121){outerR+=r;outerG+=g;outer++;}
      if(b>r+10&&b>g+20&&g<176){
        blue++;
        if(Math.hypot(i%28-13.5,Math.floor(i/28)-13.5)<6)central++;
      }
    }
    if(Math.sqrt(sq/n-(sum/n)**2)<14||sum/n<55||sum/n>236)return 'Check exposure and contrast.';
    if(blue<32||blue>550||central<8)return 'Centre one stained cell and adjust the crop.';
    // Rounded from the 0.5th and 99.5th training percentiles outside a radius of 11.
    const tint=(outerR-outerG)/outer,red=outerR/outer;
    if(tint<11||tint>41||red<190||red>249)
      return 'The crop colours differ from the training images. Use the guide and review manually.';
    return '';
  }
  return {classify,gate,logits,bytes};
})();
