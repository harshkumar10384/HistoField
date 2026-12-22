// HistoField image measurements. Pure functions, no DOM or network.
// The original geometry and seven-feature baseline are defined in index.html.
const HF = (() => {
  'use strict';
  const roi = .425;
  const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
  const valid=x=>Number.isFinite(x)&&x>0;
  function mask(n) {
    const m=new Uint8Array(n*n), c=(n-1)/2;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)
      if((x-c)**2+(y-c)**2 <= (n*roi)**2)m[y*n+x]=1;
    return m;
  }
  function validate(data,n){
    if(!Number.isInteger(n)||n<16||n>4096||data.length!==4*n*n)
      throw new RangeError('Expected square RGBA data.');
  }
  function check(lum,n,m,sourceSide){
    // Relative sharpness only. Noise or a thick tissue fold can increase it.
    let count=0,sum=0,sq=0,lap=0,lap2=0,nearBlack=0,nearWhite=0;
    let xx=0,xy=0,yy=0,pairs=0,contrast=0,homogeneity=0;
    const hist=new Uint32Array(16),quadrants=new Float64Array(4),sizes=new Uint32Array(4);
    for(let i=0;i<m.length;i++){
      if(!m[i])continue;
      const v=lum[i],bin=v>>4,quad=Number(i%n>=n/2)+2*Number(i>=n*n/2);
      count++;sum+=v;sq+=v*v;hist[bin]++;quadrants[quad]+=v;sizes[quad]++;
      nearBlack+=Number(v<=8);nearWhite+=Number(v>=247);
      const l=lum[i-1]+lum[i+1]+lum[i-n]+lum[i+n]-4*v;
      lap+=l;lap2+=l*l;
      const dx=lum[i+1]-lum[i-1],dy=lum[i+n]-lum[i-n];
      xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;
      // The following sums are equivalent to pooling a 16-bin co-occurrence
      // matrix over four directions and taking two symmetric statistics.
      for(const d of [1,n,n+1,n-1])if(m[i+d]){
        const diff=bin-(lum[i+d]>>4);
        contrast+=diff*diff;homogeneity+=1/(1+diff*diff);pairs++;
      }
    }
    const mean=sum/count,sd=Math.sqrt(Math.max(0,sq/count-mean*mean));
    const focus=Math.max(0,lap2/count-(lap/count)**2);
    let entropy=0;
    for(const v of hist)if(v)entropy-=(v/count)*Math.log2(v/count);
    const coherence=Math.hypot(xx-yy,2*xy)/(xx+yy||1);
    const angle=coherence<.12?null:(.5*Math.atan2(2*xy,xx-yy)*180/Math.PI+270)%180;
    const q=quadrants.map((v,i)=>v/sizes[i]);
    const spread=Math.max(...q)-Math.min(...q);
    const black=nearBlack/count,white=nearWhite/count,stop=[],warn=[];
    if(sd<6)stop.push('Very low contrast. Refocus or move to a field with tissue.');
    if(black>.30||mean<22)stop.push('Very dark centre. Adjust illumination or crop out the rim.');
    if(white>.82||mean>246)stop.push('Mostly bright background. Check exposure and the position of the tissue.');
    if(focus<3&&sd>=6)stop.push('Very little fine detail. Refocus or reduce digital zoom.');
    if(sourceSide<96)stop.push('Fewer than 96 original pixels across this crop. Zoom out.');
    if(black>.04&&black<=.30)warn.push('Dark pixels may include the eyepiece rim.');
    if(white>.25&&white<=.82)warn.push('Check bright areas for glare or blank glass.');
    if(spread>42)warn.push('Brightness varies across the field. Check the light and tissue distribution.');
    if(focus>=3&&focus<25)warn.push('Low fine detail. Compare focus with another shot of this same view.');
    if(sourceSide>=96&&sourceSide<n)warn.push('This crop enlarges source pixels. Small features may merge.');
    return {count,mean,sd,focus,black,white,spread,entropy,coherence,angle,
      contrast:contrast/pairs,homogeneity:homogeneity/pairs,stop,warn};
  }

  // Nominal H and E directions from PMC4658330. Fit nonnegative coefficients
  // by least squares in RGB optical density. Real stains and cameras vary.
  const H=[.65,.704,.285],E=[.072,.990,.105];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const hh=dot(H,H),ee=dot(E,E),he=dot(H,E),det=hh*ee-he*he;
  const od=Float32Array.from({length:256},(_,i)=>Math.log(256/(1+i)));
  const shade=Uint8ClampedArray.from({length:4097},(_,i)=>255*(1-Math.exp(-i/1024)));
  function analyse(data,n,prep,sourceSide=n){
    validate(data,n);
    const m=mask(n),len=n*n,lum=new Uint8ClampedArray(len),h=new Uint8Array(len),
      e=new Uint8Array(len),strength=new Uint8Array(len);
    let totalH=0,totalE=0;
    for(let i=0;i<len;i++){
      const j=i*4,r=data[j],g=data[j+1],b=data[j+2];
      lum[i]=.2126*r+.7152*g+.0722*b;
      if(prep==='he'){
        const u=od[r]*H[0]+od[g]*H[1]+od[b]*H[2];
        const v=od[r]*E[0]+od[g]*E[1]+od[b]*E[2];
        let a=(u*ee-v*he)/det,f=(v*hh-u*he)/det;
        if(a<0){a=0;f=v/ee;}
        if(f<0){f=0;a=u/hh;}
        h[i]=shade[Math.min(4096,Math.round(a*1024))];
        e[i]=shade[Math.min(4096,Math.round(f*1024))];
        if(m[i]){totalH+=h[i];totalE+=e[i];}
        // Suppress black rims and neutral shadows, which absorb every colour.
        strength[i]=Math.round(h[i]*clamp((b-Math.min(r,g)-2)/22,0,1)*clamp((b-r+38)/16,0,1));
      }else if(prep==='film'){
        // A violet signal in a film can also be platelets or precipitate.
        strength[i]=Math.round(clamp((b-g)*2.2,0,255)*clamp((b-r+20)/20,0,1)*clamp((220-g)/90,0,1));
      }
    }
    const q=check(lum,n,m,sourceSide);
    return {q,n,m,lum,h,e,strength,prep,shares:pixelShares(data,n),
      meanH:prep==='he'?totalH/(255*q.count):null,meanE:prep==='he'?totalE/(255*q.count):null};
  }
  function layer(a,kind){
    const {h,e,lum,n}=a;
    if(!['h','e','edge'].includes(kind)||kind!=='edge'&&a.prep!=='he')return null;
    const out=new Uint8ClampedArray(n*n*4);
    const tint=kind==='h'?[66,36,120]:[193,37,94];
    for(let i=0;i<lum.length;i++){
      const j=4*i;
      if(kind==='edge'){
        const v=i<n||i>=lum.length-n||i%n===0||i%n===n-1?0:
          2*Math.hypot(lum[i-1]-lum[i+1],lum[i-n]-lum[i+n]);
        out[j]=out[j+1]=out[j+2]=v;
      }else{
        const t=(kind==='h'?h[i]:e[i])/255;
        for(let k=0;k<3;k++)out[j+k]=255-t*(255-tint[k]);
      }
      out[j+3]=255;
    }
    return out;
  }
  function whitePoint(data,n,x,y){
    validate(data,n);
    if(!Number.isFinite(x+y)||x<3||y<3||x>n-4||y>n-4)return null;
    const rgb=[0,0,0];
    for(let v=-3;v<=3;v++)for(let u=-3;u<=3;u++){
      const offset=4*((Math.round(y)+v)*n+Math.round(x)+u);
      for(let k=0;k<3;k++)rgb[k]+=data[offset+k]/49;
    }
    const lo=Math.min(...rgb),hi=Math.max(...rgb);
    if(lo<155||hi-lo>50)return null;
    return rgb.map(v=>hi/v);
  }
  function balance(data,gains){
    const out=new Uint8ClampedArray(data);
    if(gains)for(let i=0;i<out.length;i+=4)for(let k=0;k<3;k++)out[i+k]*=gains[k];
    return out;
  }
  function bestShot(scores){
    // Reject unusable images first. Do not recommend a winner when all fail.
    let picked=-1;
    scores.forEach((q,i)=>{
      if(q&&!q.stop.length && (picked===-1||q.focus>scores[picked].focus))picked=i;
    });
    return picked;
  }
// A single pass of binomial smoothing followed by Otsu thresholding within
  // the visible analysis circle. Distinct from the optional display layer.
  function threshold(signal,m){
    const hist=new Uint32Array(256);
    let sum=0,count=0;
    for(let i=0;i<m.length;i++)if(m[i]){hist[signal[i]]++;sum+=signal[i];count++;}
    let sum0=0,k=0,score=-1,level=255;
    for(let j=0;j<255;j++){
      sum0+=hist[j]*j;k+=hist[j];
      if(!k||k===count)continue;
      const b=(sum0*count-sum*k)**2/(k*(count-k));
      if(b>score){score=b;level=j;}
    }
    return level;
  }
  function axes(xx,yy,xy){
    const d=Math.hypot(xx-yy,2*xy),s=xx+yy;
    if(s<=0||s<=d)return {aspect:null,eccentricity:null,orientation:null};
    return {aspect:Math.sqrt((s+d)/(s-d)),eccentricity:Math.sqrt(2*d/(s+d)),
      orientation:d/s<.03?null:(Math.atan2(2*xy,xx-yy)*90/Math.PI+180)%180};
  }
  function segment(a,offset=0,minArea=10){
    const {n,m,strength:s,q}=a;
    const empty={points:[],cut:null,dropped:0,truncated:false};
    if(q.stop.length||!['he','film'].includes(a.prep))return empty;
    const mid=new Uint8Array(s.length),labels=new Uint8Array(s.length);
    for(let i=n+1;i<s.length-n-1;i++)if(m[i])
      mid[i]=(4*s[i]+2*(s[i-1]+s[i+1]+s[i+n]+s[i-n])+s[i-n-1]+s[i-n+1]+s[i+n-1]+s[i+n+1]+8)>>4;
    // When the first split mainly separates glass from a large, tinted
    // sheet of tissue, make a second split inside the foreground.
    let base=threshold(mid,m),positive=0;
    for(let i=0;i<m.length;i++)positive+=Number(m[i]&&mid[i]>base);
    if(positive>q.count*.22){
      const foreground=m.map((v,i)=>Number(v&&mid[i]>base));
      const next=threshold(mid,foreground);
      if(next<255)base=next;
    }
    const cut=clamp(base+offset,30,245);
    for(let i=0;i<s.length;i++)if(m[i]&&mid[i]>cut)labels[i]=1;
    const stack=new Int32Array(s.length),points=[];
    let dropped=0;
    for(let start=0;start<labels.length;start++){
      if(!labels[start])continue;
      let head=0,end=1,sx=0,sy=0,xx=0,yy=0,xy=0,edge=false,value=0;
      stack[0]=start;labels[start]=0;
      while(head<end){
        const at=stack[head++],x=at%n+.5,y=Math.floor(at/n)+.5;
        sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;value+=s[at];
        for(let dy=-n;dy<=n;dy+=n)for(let dx=-1;dx<=1;dx++){
          const j=at+dy+dx;
          if(!m[j])edge=true;
          if(labels[j]){stack[end++]=j;labels[j]=0;}
        }
      }
      if(edge||end<minArea||end>q.count*.12){dropped++;continue;}
      const x=sx/end,y=sy/end;
      const ax=axes(xx/end-x*x,yy/end-y*y,xy/end-x*y);
      if(ax.aspect===null||ax.aspect>6){dropped++;continue;}
      points.push({x,y,area:end,signal:value/end,...ax});
    }
    return {points:points.slice(0,500),cut,dropped,truncated:points.length>500};
  }
  function median(xs){
    if(!xs.length)return null;
    const v=[...xs].sort((a,b)=>a-b),k=v.length>>1;
    return v.length%2?v[k]:(v[k-1]+v[k])/2;
  }
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function spacing(points,count,step){
    if(!valid(step)||!valid(count))return null;
    const nearest=[];
    if(points.length>1)for(const p of points){
      let best=Infinity;
      for(const v of points)if(p!==v)best=Math.min(best,(v.x-p.x)**2+(v.y-p.y)**2);
      nearest.push(Math.sqrt(best)*step);
    }
    const known=points.filter(p=>p.area>0);
    return {count:points.length,manual:points.length-known.length,fieldArea:count*step*step,
      medianSpacing:median(nearest),medianDiameter:median(known.map(p=>2*Math.sqrt(p.area/Math.PI)*step)),
      medianAspect:median(known.map(p=>p.aspect)),medianEccentricity:median(known.map(p=>p.eccentricity))};
  }
  // Scale is always stored per pixel in the originally decoded image. A crop
  // or a preview resize changes the step, never the saved calibration.
  function unitsPerPixel(side,zoom,grid,umPerSourcePixel=null){
    if(!valid(side)||!valid(zoom)||!valid(grid)||(umPerSourcePixel!==null&&!valid(umPerSourcePixel)))return null;
    return side/zoom/grid*(umPerSourcePixel??1);
  }
  function calibrate(line,known,side,zoom,grid){
    const step=unitsPerPixel(side,zoom,grid);
    if(!valid(known)||!step||line.length!==2)return null;
    const px=distance(...line)*step;
    const scale=known/px;
    return px>=20 && valid(scale) && scale>=1e-6 && scale<=1e5 ? scale:null;
  }
  function reusable(scale,meta){
    return !!(scale&&meta&&meta.kind==='photo'&&meta.objective!=='unknown'&&
      scale.objective===meta.objective&&scale.width===meta.width&&scale.height===meta.height&&valid(scale.value));
  }
  // Shoelace area, centroid and area moments of a uniform polygon. The
  // orientation is clockwise from the displayed horizontal, modulo 180°.
  function moments(poly,step){
    let mass=0,sx=0,sy=0,xx=0,yy=0,xy=0,perimeter=0,span=0;
    for(const [p,q] of edges(poly)){
      const [x,y]=p,[u,v]=q,k=x*v-u*y;
      mass+=k;sx+=(x+u)*k;sy+=(y+v)*k;
      xx+=(x*x+x*u+u*u)*k;yy+=(y*y+y*v+v*v)*k;
      xy+=(2*x*y+x*v+u*y+2*u*v)*k;
      perimeter+=distance(p,q);
      for(const pt of poly)span=Math.max(span,distance(pt,p));
    }
    const x=sx/(3*mass),y=sy/(3*mass),a=Math.abs(mass/2);
    const sorted=[...poly].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    function chain(pts){
      const h=[];
      for(const p of pts){
        while(h.length>=2&&turn(h[h.length-2],h[h.length-1],p)<=0)h.pop();
        h.push(p);
      }
      return h.slice(0,-1);
    }
    const hull=chain(sorted).concat(chain([...sorted].reverse()));
    const hullArea=Math.abs(edges(hull).reduce((s,[a,b])=>s+a[0]*b[1]-b[0]*a[1],0))/2;
    return {area:a*step*step,perimeter:perimeter*step,span:span*step,equivalentDiameter:2*Math.sqrt(a/Math.PI)*step,
      solidity:Math.min(1,a/hullArea),circularity:4*Math.PI*a/(perimeter**2),centroid:[x*step,y*step],
      ...axes(xx/(6*mass)-x*x,yy/(6*mass)-y*y,xy/(12*mass)-x*y)};
  }
  function measure(cell,nucleus,step){
    const basic=traceStats(cell,nucleus);
    if(!basic||!valid(step))return null;
    const outer=moments(cell,step),inner=basic.nc===null?null:moments(nucleus,step);
    return {cell:outer,nucleus:inner,nc:basic.nc,relativeSpan:basic.span,
      offset:inner?distance(outer.centroid,inner.centroid):null};
  }
// Comparisons are limited to similar crops. Unknown objectives are an
  // explicitly unverified group, never mixed with a known objective.
  function comparable(x,y){
    if(x.prep!==y.prep||x.objective!==y.objective||x.balanced!==y.balanced)return false;
    if((x.fieldUm===null)!==(y.fieldUm===null))return false;
    const a=x.fieldUm??x.zoom,b=y.fieldUm??y.zoom;
    return valid(a)&&valid(b)&&Math.max(a,b)<=1.1*Math.min(a,b)+1e-10;
  }
  function descriptor(a,signature,setup,geometry){
    const {q,shares,meanH,meanE}=a;
    const colour=[...shares];
    if(meanH!==null)colour.push(meanH,meanE);
    const shape=geometry?[geometry.cell.circularity,geometry.cell.solidity,
      geometry.cell.eccentricity,1/(geometry.cell.aspect||1)]:null;
    return {...setup,signature,colour,shape,pattern:[q.entropy/4,q.homogeneity,
      Math.min(1,Math.sqrt(q.contrast)/5),q.coherence]};
  }
  function rms(a,b){
    return Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0)/a.length);
  }
  function match(query,bank,method='combined'){
    if(!query?.signature)return {reason:'quality',ranked:[]};
    const same=bank.filter(v=>v.signature&&comparable(v,query));
    if(same.length<2)return {reason:'references',ranked:[]};
    if(method==='shape'&&(!query.shape||same.some(r=>!r.shape)))return {reason:'traces',ranked:[]};
    const ranked=same.map(ref=>{
      const texture=rms(query.signature,ref.signature);
      const pattern=rms(query.pattern,ref.pattern);
      const colour=rms(query.colour,ref.colour);
      const shape=ref.shape&&query.shape?rms(query.shape,ref.shape):null;
      const blended=.5*texture+.25*pattern+.25*colour;
      const score=method==='texture' ? texture : method==='shape' ? .65*blended+.35*shape : blended;
      return {ref,score,texture,pattern,colour,shape};
    }).sort((a,b)=>a.score-b.score);
    const [best,second]=ranked;
    const gap=(second.score-best.score)/Math.max(second.score,1e-8);
    // Conservative exercise defaults. No diagnostic probability is produced.
    const conflict=method!=='texture' && (best.colour>.21 || best.pattern>.25 ||
      ranked.some(r=>r.colour+.08<best.colour||r.texture+.12<best.texture) ||
      (method==='shape' && best.shape>.23));
    const reason=best.score>.28?'distant':gap<.1?'close':conflict?'conflict':null;
    return {ranked,reason,gap};
  }
  // Rank only user-supplied observations. Never pass image features here.
  function clues(set,choices){
    const ranked=set.items.map(([id,answers])=>{
      const agree=[],disagree=[];
      choices.forEach((choice,i)=>{
        if(!choice||!answers[i])return;
        (answers[i].includes(choice)?agree:disagree).push(set.questions[i][0]);
      });
      return {id,agree,disagree,score:agree.length-2*disagree.length};
    }).sort((a,b)=>b.score-a.score);
    const best=ranked[0];
    return {ranked,open:best.agree.length<2||!!best.disagree.length||best.score<=ranked[1].score};
  }
// Integrate pixel centres in a hand-traced outline. All colour measurements
  // use the visible, optionally balanced RGB crop before the display overlay.
  function profile(lum,n,cell,nucleus,grid,sourceSide,prep){
    if(lum.length!==n*n||!valid(grid)||!valid(sourceSide))return null;
    const ratio=n/grid,geo=measure(cell,nucleus,ratio);
    if(!geo||geo.cell.equivalentDiameter*sourceSide/n<12)return null;
    const map=new Uint8Array(n*n);
    function fill(poly,value){
      const border=edges(poly.map(([x,y])=>[x*ratio,y*ratio]));
      for(let j=0;j<n;j++){
        const y=j+.5,cut=[];
        for(const [[x1,y1],[x2,y2]] of border)
          if((y1>y)!==(y2>y))cut.push(x1+(x2-x1)*(y-y1)/(y2-y1));
        cut.sort((a,b)=>a-b);
        for(let k=0;k+1<cut.length;k+=2){
          const start=clamp(Math.ceil(cut[k]-.5),0,n),end=clamp(Math.ceil(cut[k+1]-.5),0,n);
          map.fill(value,j*n+start,j*n+end);
        }
      }
    }
    fill(cell,1);if(geo.nucleus)fill(nucleus,2);
    const [cx,cy]=geo.cell.centroid,r=geo.cell.equivalentDiameter/2;
    const round=prep==='film'&&!nucleus.length&&geo.cell.circularity>=.78&&geo.cell.aspect<=1.3;
    const areas=Array.from({length:5},()=>({n:0,sum:0,sq:0}));
    for(let i=0;i<map.length;i++){
      let k=map[i];
      if(!k)continue;
      if(round){
        const d=((i%n+.5-cx)**2+(Math.floor(i/n)+.5-cy)**2)/(r*r);
        if(d<=.25**2)k=3;
        else if(d>=.6**2&&d<=.85**2)k=4;
      }
      const bin=areas[k];bin.n++;bin.sum+=lum[i];bin.sq+=lum[i]**2;
    }
    const means=areas.map(b=>b.n>=8?b.sum/b.n:null);
    const nuclear=means[2]!==null&&means[1]!==null;
    return {nucleusMean:nuclear?means[2]:null,cytoplasmMean:nuclear?means[1]:null,
      nucleusSD:nuclear?Math.sqrt(Math.max(0,areas[2].sq/areas[2].n-means[2]**2)):null,
      centreMinusRim:means[3]!==null&&means[4]!==null?means[3]-means[4]:null};
  }
  return {profile,roi,analyse,layer,whitePoint,balance,bestShot,segment,spacing,unitsPerPixel,calibrate,
    reusable,measure,distance,comparable,descriptor,match,clues};
})();
