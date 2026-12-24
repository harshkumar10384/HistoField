// Native-pixel scan routines. A core owns its centres. The apron is read-only context.
const ScanCore=(()=>{
  'use strict';
  const round=v=>Math.round(v*100)/100;
  const clamp=(a,b,c)=>Math.max(b,Math.min(c,a));
  function route(rows,cols){
    if(![rows,cols].every(n=>Number.isInteger(n)&&n>=1&&n<=1024))throw RangeError('Bad grid');
    const steps=[];
    for(let row=0;row<rows;row++)for(let j=0;j<cols;j++){
      const col=row%2?cols-1-j:j;
      steps.push({row,col,n:steps.length+1});
    }
    return steps;
  }
  function plan(width,height,size=384,pad=96){
    if(![width,height,size,pad].every(Number.isInteger)||width<1||height<1||size<1||pad<0)
      throw RangeError('Bad dimensions');
    const cols=Math.ceil(width/size),rows=Math.ceil(height/size);
    return route(rows,cols).map(s=>{
      const x=Math.floor(s.col*width/cols),y=Math.floor(s.row*height/rows);
      const x1=Math.floor((s.col+1)*width/cols),y1=Math.floor((s.row+1)*height/rows);
      const left=Math.max(0,x-pad),top=Math.max(0,y-pad);
      return {...s,x,y,w:x1-x,h:y1-y,left,top,
        width:Math.min(width,x1+pad)-left,height:Math.min(height,y1+pad)-top};
    });
  }
  const owns=(tile,x,y)=>x>=tile.x&&x<tile.x+tile.w&&y>=tile.y&&y<tile.y+tile.h;
  function coverage(tiles){
    let area=0,done=0,scanned=0;
    for(const t of tiles){
      area+=t.w*t.h;
      if(t.done){done++;scanned+=t.w*t.h;}
    }
    return {done,total:tiles.length,scanned,area,percent:area?Math.floor(scanned*100/area):0};
  }
  function median(arr){
    if(!arr.length)return 0;
    const a=arr.slice().sort((a,b)=>a-b),lo=(a.length-1)>>1,hi=a.length>>1;
    return (a[lo]+a[hi])/2;
  }
  // Measure local edge energy across the core. A soft patch can hide inside a sharp tile.
  function quality(lum,t){
    const stride=t.width;
    let sum=0,sq=0,lap=0,nb=0,dark=0,bright=0,weak=null;
    const ny=Math.ceil(t.h/112),nx=Math.ceil(t.w/112);
    for(let row=0;row<ny;row++)for(let col=0;col<nx;col++){
      const x1=t.x-t.left+Math.floor(t.w*col/nx),y1=t.y-t.top+Math.floor(t.h*row/ny);
      const x2=t.x-t.left+Math.floor(t.w*(col+1)/nx),y2=t.y-t.top+Math.floor(t.h*(row+1)/ny);
      let a=0,b=0,e=0,n=0;
      for(let y=y1;y<y2;y++)for(let x=x1;x<x2;x++){
        const i=y*stride+x,v=lum[i];
        a+=v;b+=v*v;dark+=v<=9;bright+=v>=246;
        // A sharp seam beside this patch should not raise its local focus score.
        if(x>x1&&x<x2-1&&y>y1&&y<y2-1){
          const edge=4*v-lum[i-1]-lum[i+1]-lum[i-stride]-lum[i+stride];
          e+=edge*edge;
        }
        n++;
      }
      const sd=Math.sqrt(Math.max(0,b/n-(a/n)**2)),energy=e/n;
      const ratio=energy/(sd*sd+20);
      if(sd>=5&&energy<30&&ratio<.05&&(!weak||ratio<weak.ratio))
        weak={x:Math.floor((x1+x2)/2)+t.left,y:Math.floor((y1+y2)/2)+t.top,ratio};
      sum+=a;sq+=b;nb+=n;lap+=e;
    }
    const sd=Math.sqrt(Math.max(0,sq/nb-(sum/nb)**2));
    const issue=dark/nb>.65?'Dark field':bright/nb>.82?'Bright field':sd<5?'Low contrast':weak?'Possible blur':'';
    return {focus:round(lap/nb),contrast:round(sd),issue,
      x:weak?.x??Math.floor(t.x+t.w/2),y:weak?.y??Math.floor(t.y+t.h/2)};
  }
  // Remove isolated pixels and fill tiny breaks. Keep the border to report clipped objects.
  function smooth(a,w,h){
    const out=a.slice();
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      const n=a[i]+a[i-1]+a[i+1]+a[i-w-1]+a[i-w]+a[i-w+1]+a[i+w-1]+a[i+w]+a[i+w+1];
      out[i]=Number(n>=5);
    }
    return out;
  }
  function bend(indices,n,w,x,y,angle){
    const co=Math.cos(angle),si=Math.sin(angle);
    let lo=Infinity,hi=-Infinity;
    for(let i=0;i<n;i++){
      const j=indices[i],t=(j%w-x)*co+(Math.floor(j/w)-y)*si;
      lo=Math.min(lo,t);hi=Math.max(hi,t);
    }
    const span=hi-lo,ys=[0,0,0,0,0],counts=[0,0,0,0,0];
    if(span<8)return 0;
    for(let i=0;i<n;i++){
      const j=indices[i],dx=j%w-x,dy=Math.floor(j/w)-y;
      const k=clamp(Math.floor((dx*co+dy*si-lo)*5/span),0,4);
      ys[k]+=dy*co-dx*si;counts[k]++;
    }
    if(counts.some(c=>!c))return 0;
    const m=ys.map((s,i)=>s/counts[i]);
    return Math.abs((m[0]+m[4])/2-m[2])/span;
  }
  function components(a,t,kind,minArea){
    const w=t.width,h=t.height,q=new Int32Array(w*h),out=[];
    for(let seed=0;seed<a.length;seed++){
      if(!a[seed])continue;
      let n=1,loX=w,hiX=0,loY=h,hiY=0,sx=0,sy=0,sxx=0,syy=0,sxy=0;
      q[0]=seed;a[seed]=0;
      for(let j=0;j<n;j++){
        const i=q[j],x=i%w,y=Math.floor(i/w);
        sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;
        loX=Math.min(loX,x);hiX=Math.max(hiX,x);loY=Math.min(loY,y);hiY=Math.max(hiY,y);
        for(let b=Math.max(y-1,0);b<=Math.min(y+1,h-1);b++){
          const end=b*w+Math.min(w-1,x+1);
          for(let k=b*w+Math.max(0,x-1);k<=end;k++)if(a[k]){q[n++]=k;a[k]=0;}
        }
      }
      if(n<minArea)continue;
      const mx=sx/n,my=sy/n,x=round(mx+.5+t.left),y=round(my+.5+t.top);
      if(!owns(t,x,y))continue;
      const bw=hiX-loX+1,bh=hiY-loY+1,span=Math.max(bw,bh);
      const clipped=loX===0||loY===0||hiX===w-1||hiY===h-1;
      const u=sxx/n-mx*mx,v=syy/n-my*my,z=sxy/n-mx*my;
      const delta=Math.hypot(u-v,2*z);
      const aspect=Math.sqrt((u+v+delta)/Math.max(.5,u+v-delta));
      const curvature=kind==='red'&&aspect>1.45?bend(q,n,w,mx,my,.5*Math.atan2(2*z,u-v)):0;
      const fill=n/(bw*bh);
      if(kind==='red'&&(clipped||span<12||span>180||fill<.17||aspect>8))continue;
      out.push({x,y,area:n,span,aspect:round(aspect),bend:round(curvature),clipped,tile:t.n,kind});
    }
    return out;
  }
  // Estimate cell width from repeated, roughly round profiles. A log histogram
  // limits the influence of tiny stain specks and large, connected clumps.
  function typicalWidth(red){
    const bins=new Float64Array(42),eligible=[];
    for(const p of red){
      if(p.peak||p.aspect>1.8||p.area<70||p.area<.24*p.span*p.span)continue;
      const d=p.span/Math.sqrt(p.aspect),k=Math.round(5*Math.log2(d));
      eligible.push(d);
      for(let i=-2;i<=2;i++)bins[k+i]+=(3-Math.abs(i))*d;
    }
    if(eligible.length<4)return 0;
    const centre=2**(bins.indexOf(Math.max(...bins))/5);
    const cluster=eligible.filter(d=>d>centre*.74&&d<centre*1.35);
    return cluster.length>=3?round(median(cluster)):0;
  }
  // Bridge small pale centres, but leave the exterior glass and large gaps open.
  function fillRims(mask,w,h){
    const work=new Int32Array(mask.length);
    for(let i=0;i<mask.length;i++){
      if(mask[i])continue;
      let n=1,left=w,right=0,top=h,bottom=0;
      mask[i]=2;work[0]=i;
      for(let j=0;j<n;j++){
        const k=work[j],x=k%w,y=(k/w)|0;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        if(x&&mask[k-1]===0){mask[k-1]=2;work[n++]=k-1;}
        if(x+1<w&&mask[k+1]===0){mask[k+1]=2;work[n++]=k+1;}
        if(y&&mask[k-w]===0){mask[k-w]=2;work[n++]=k-w;}
        if(y+1<h&&mask[k+w]===0){mask[k+w]=2;work[n++]=k+w;}
      }
      if(left&&top&&right<w-1&&bottom<h-1&&right-left<=70&&bottom-top<=70)
        for(let j=0;j<n;j++)mask[work[j]]=1;
    }
    for(let i=0;i<mask.length;i++)if(mask[i]===2)mask[i]=0;
  }
  // A pair of touching cells can share one outline. Find wide interiors
  // separately, using orthogonal and diagonal costs of 3 and 4.
  function interiors(mask,t){
    const w=t.width,h=t.height,d=new Uint16Array(w*h),out=[];
    for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++){
      if(mask[i])d[i]=Math.min(d[i-1]+3,d[i-w]+3,d[i-w-1]+4,d[i-w+1]+4);
    }
    for(let y=h-2;y>0;y--)for(let i=(y+1)*w-2;i>y*w;i--){
      if(d[i])d[i]=Math.min(d[i],d[i+1]+3,d[i+w]+3,d[i+w-1]+4,d[i+w+1]+4);
    }
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x,k=d[i];
      if(k<15||k<=d[i-1]||k<d[i+1]||k<=d[i-w]||k<d[i+w]||
        k<=d[i-w-1]||k<=d[i-w+1]||k<d[i+w-1]||k<d[i+w+1])continue;
      const cx=x+.5+t.left,cy=y+.5+t.top;
      if(owns(t,cx,cy))out.push({x:cx,y:cy,tile:t.n,span:round(2*k/3),peak:true});
    }
    return out;
  }
  function redQueue(red,diameter){
    const result=[],bins=new Map(),gap=diameter*.66;
    const take=p=>{
      if(gap){
        const x=Math.floor(p.x/gap),y=Math.floor(p.y/gap);
        for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)
          if(bins.get(i+','+j)?.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<gap))return;
        const key=x+','+y;
        if(!bins.has(key))bins.set(key,[]);
        bins.get(key).push(p);
      }
      result.push(p);
    };
    const area=.7854*diameter**2;
    for(const p of red){
      if(p.peak)continue;
      if(area&&(p.area<area*.31||p.area>area*1.58||p.span>diameter*2.1))continue;
      const curved=p.aspect>=1.95&&p.bend>=.09,elongated=p.aspect>=2.45;
      if(curved||elongated)take({...p,reason:curved?'Curved outline':'Elongated outline'});
      else if(area&&p.aspect<=2.35)take({...p,kind:'centre',reason:'RBC candidate'});
    }
    if(diameter){
      const candidates=red.filter(p=>p.peak&&p.span>=diameter*.59&&p.span<=diameter*1.38);
      candidates.sort((a,b)=>b.span-a.span);
      for(const p of candidates)take({...p,kind:'centre',reason:'RBC candidate'});
    }
    return result;
  }
  function measure(data,t,mode){
    const w=t.width,h=t.height,n=w*h,film=mode==='film';
    if(data.length!==4*n||!['film','tissue'].includes(mode))throw Error('Invalid tile or preparation');
    const lum=new Uint8Array(n),blue=new Uint8Array(n),red=film?new Uint8Array(n):null;
    const hist=new Uint32Array(256);
    for(let i=0;i<n;i++){
      const k=4*i,r=data[k],g=data[k+1],b=data[k+2],v=(r*77+g*150+b*29)>>8;
      lum[i]=v;hist[film?g:v]++;
      blue[i]=film?Number(b-r>12&&b-g>20&&g<164&&b>37):
        Number(b-g>9&&b-r> -16&&g<157&&r<189&&b>36);
    }
    let bg=255,nb=hist[255];
    while(bg>1&&nb<n*.11)nb+=hist[--bg];
    if(film){
      let low=0,count=hist[0],r0=0,b0=0,num=0;
      while(low<bg&&count<n*.22)count+=hist[++low];
      for(let k=0;k<data.length;k+=4)if(data[k+1]>=bg){
        r0+=data[k]-data[k+1];b0+=data[k+2]-data[k+1];num++;
      }
      const limit=bg-clamp((bg-low)*.44,10,48);
      r0/=num||1;b0/=num||1;
      for(let i=0;i<n;i++){
        const k=4*i,r=data[k],g=data[k+1],b=data[k+2];
        if(blue[i]&&(b-r<=b0-r0+6||b-g<=b0+13))blue[i]=0;
        red[i]=Number(g<limit&&lum[i]>32&&(r-g>r0+4||g<bg-55)&&b-r<Math.max(18,b0-r0+15)&&!blue[i]);
      }
    }
    const q=quality(lum,t);
    const blueRegions=components(smooth(blue,w,h),t,film?'violet':'tissue',film?12:8);
    let reds=[];
    if(film){
      const mask=smooth(red,w,h);
      fillRims(mask,w,h);
      const peaks=interiors(mask,t);
      reds=components(mask,t,'red',40).concat(peaks);
    }
    return {q,blueRegions,reds};
  }
  function location(t){return {x:t.q.x,y:t.q.y,tile:t.n,span:Math.min(t.w,t.h),kind:'quality',reason:t.q.issue};}
  function unique(items){
    const cells=new Map(),out=[];
    for(const p of items){
      const ix=Math.floor(p.x/64),iy=Math.floor(p.y/64);
      let hit=false;
      for(let i=ix-1;i<=ix+1;i++)for(let j=iy-1;j<=iy+1;j++){
        const bucket=cells.get(i+','+j);
        if(bucket?.some(a=>a.kind===p.kind&&Math.hypot(p.x-a.x,p.y-a.y)<Math.min(64,Math.min(a.span,p.span)*.36)))hit=true;
      }
      if(hit)continue;
      const id=ix+','+iy;
      if(!cells.has(id))cells.set(id,[]);
      cells.get(id).push(p);out.push(p);
    }
    return out;
  }
  function select(tiles,mode,blue,red){
    const qualityFlags=tiles.filter(t=>t.done&&t.q.issue).map(location);
    const typical=median(blue.filter(p=>!p.clipped).map(p=>p.area));
    const film=mode==='film';
    const diameter=film?typicalWidth(red):0;
    const broad=blue.reduce((n,p)=>Math.max(n,p.area),0);
    const mainSize=Math.max(45,diameter**2*.34,Math.min(typical*8,broad*.17),broad*.10);
    const isLarge=p=>p.area>=Math.max(50,typical*6);
    const strong=[],small=[];
    for(const p of blue){
      if(!film&&!isLarge(p)&&!p.clipped)continue;
      const main=film?(p.span>=12&&p.area>=mainSize):isLarge(p);
      const reason=film?(main?'Violet profile':'Small violet mark'):
        p.clipped?'Edge or merged stain':'Large stained region';
      (main?strong:small).push({...p,reason});
    }
    const shapes=[],centres=[];
    if(film)for(const p of redQueue(red,diameter))(p.kind==='red'?shapes:centres).push(p);
    strong.sort((a,b)=>b.area-a.area);shapes.sort((a,b)=>b.bend-a.bend||b.aspect-a.aspect);
    centres.sort((a,b)=>a.tile-b.tile||a.y-b.y||a.x-b.x);
    const items=unique([...strong,...shapes,...small]);
    return {items:[...qualityFlags,...items,...centres],baseline:typical,diameter,
      redProfiles:red.filter(p=>!p.peak).length,violetProfiles:blue.length};
  }
  function tally(items){
    const count={suggestions:0,attention:0,pending:0,reviewed:0,labelled:0,dismissed:0,labels:{}};
    for(const p of items){
      if(p.kind==='quality')count.attention++;
      else if(p.kind!=='manual')count.suggestions++;
      if(!p.decision){count.pending++;continue;}
      count.reviewed++;
      if(p.decision==='Dismissed')count.dismissed++;
      if(!['Dismissed','Checked area','Unresolved'].includes(p.decision)){
        count.labelled++;
        count.labels[p.decision]=(count.labels[p.decision]||0)+1;
      }
    }
    return count;
  }
  function visual(tiles){
    const checked=tiles.filter(t=>t.checked===true).length;
    return {checked,total:tiles.length,remaining:tiles.length-checked};
  }
  function nextOpen(tiles,after=-1){
    for(let step=1;step<=tiles.length;step++){
      const i=(after+step)%tiles.length;
      if(!tiles[i].checked)return i;
    }
    return -1;
  }
  function revisit(p){
    return !!p.flagged||p.decision==='Unresolved'||(p.kind==='quality'&&!p.decision);
  }
  return {plan,route,owns,coverage,revisit,visual,nextOpen,quality,measure,components,select,unique,tally};
})();
