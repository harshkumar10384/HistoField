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
  function measure(data,t,mode){
    const w=t.width,h=t.height,n=w*h,film=mode==='film';
    if(data.length!==4*n||!['film','tissue'].includes(mode))throw Error('Invalid tile or preparation');
    const lum=new Uint8Array(n),blue=new Uint8Array(n),red=film?new Uint8Array(n):null;
    const hist=new Uint32Array(256);
    for(let i=0;i<n;i++){
      const k=4*i,r=data[k],g=data[k+1],b=data[k+2],v=(r*77+g*150+b*29)>>8;
      lum[i]=v;hist[v]++;
      blue[i]=film?Number(b-r>12&&b-g>20&&g<164&&b>37):
        Number(b-g>9&&b-r> -16&&g<157&&r<189&&b>36);
    }
    let bg=255,nb=hist[255];
    while(bg>1&&nb<n*.11)nb+=hist[--bg];
    if(film)for(let i=0;i<n;i++){
      const k=4*i,r=data[k],g=data[k+1],b=data[k+2],v=lum[i];
      red[i]=Number(v>36&&v<bg-23&&(b-g<22||r-b>20)&&b-r<18&&((r>g+7&&r>b-5)||v<bg-56));
    }
    const q=quality(lum,t);
    const blueRegions=components(smooth(blue,w,h),t,film?'violet':'tissue',film?12:8);
    const reds=film?components(smooth(red,w,h),t,'red',40):[];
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
    const broad=blue.reduce((n,p)=>p.clipped?n:Math.max(n,p.area),0);
    const mainSize=blue.length<8?45:Math.max(45,Math.min(typical*8,broad*.20));
    const redSize=red.length>=10?median(red.map(p=>p.area)):0;
    const isLarge=p=>p.area>=Math.max(50,typical*6);
    const strong=[],small=[],shapes=[];
    for(const p of blue){
      if(!film&&!isLarge(p)&&!p.clipped)continue;
      const main=film?(p.span>=12&&p.area>=mainSize):isLarge(p);
      const reason=p.clipped?'Edge or merged stain':film?(main?'Violet profile':'Small violet mark'):'Large stained region';
      (main?strong:small).push({...p,reason});
    }
    for(const p of red){
      if(redSize&&(p.area<redSize*.40||p.area>redSize*1.8))continue;
      if(p.aspect>=2.55 || (p.aspect>=1.95&&p.bend>=.09))
        shapes.push({...p,reason:p.bend>=.09?'Curved outline':'Elongated outline'});
    }
    strong.sort((a,b)=>b.area-a.area);shapes.sort((a,b)=>b.bend-a.bend||b.aspect-a.aspect);
    const items=unique([...strong,...shapes,...small]);
    return {items:[...qualityFlags,...items],baseline:typical,redProfiles:red.length,violetProfiles:blue.length};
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
  return {plan,route,owns,coverage,quality,measure,components,select,unique,tally};
})();
