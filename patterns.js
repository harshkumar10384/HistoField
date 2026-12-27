// HistoField · local field recognition. No metadata, labels or saved answers are inputs.
const PatternEngine=(()=>{
  'use strict';
  const groups=['film','scc','steat','liver','fat','kidney','gut','gland','skin','other'];
  const bound=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const rounded=x=>Math.round(1000*x)/1000;
  const floats=s=>new Float32Array(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer);
  const unpack=a=>a.map(l=>({...l,w:floats(l.w),b:floats(l.b)}));
  const tissue=unpack(FieldWeights),pearls=unpack(PearlWeights);
  function tensor(d,w,h,pad=0){
    const sw=w+pad*2,sh=h+pad*2,x=new Float32Array(sw*sh*3);
    const reflect=(i,n)=>i<0?-i:i>=n?2*n-2-i:i;
    let n=0;
    for(let j=-pad;j<h+pad;j++){
      const row=reflect(j,h)*w;
      for(let i=-pad;i<w+pad;i++){
        const p=(row+reflect(i,w))*4,r=d[p],g=d[p+1],b=d[p+2];
        x[n++]=((r+b+2*g)*.25-162)/54;
        x[n++]=(r-b)/55;
        x[n++]=((r+b)*.5-g-30)/37;
      }
    }
    return {x,w:sw,h:sh,c:3};
  }
  function conv({x,w,h,c},{n,k,s,w:weights,b:bias},last){
    const width=Math.floor((w-k)/s)+1,height=Math.floor((h-k)/s)+1;
    const out=new Float32Array(width*height*n),row=new Float32Array(n);
    let index=0;
    for(let y=0;y<height;y++)for(let j=0;j<width;j++){
      row.set(bias);
      let t=0;
      for(let p=0;p<k;p++){
        for(let a=((y*s+p)*w+j*s)*c,end=a+k*c;a<end;a++){
          const v=x[a];
          if(v===0){t+=n;continue;}
          let z=0;
          for(;z<=n-4;z+=4){
            row[z]+=v*weights[t++];row[z+1]+=v*weights[t++];
            row[z+2]+=v*weights[t++];row[z+3]+=v*weights[t++];
          }
          for(;z<n;z++)row[z]+=v*weights[t++];
        }
      }
      for(let z=0;z<n;z++)out[index++]=last?row[z]:Math.max(0,row[z]);
    }
    return {x:out,w:width,h:height,c:n};
  }
  const network=(x,net)=>net.reduce((t,l,i)=>conv(t,l,i===net.length-1),x);
  function classify(data){
    const {x,w,h,c}=network(tensor(data,127,127),tissue);
    const a=groups.map(()=>0);
    for(let j=0;j<x.length;j++)a[j%c]+=x[j]/(w*h);
    return a;
  }
  // Optical density fit with nonnegative proportions. Only plausibly stained pixels contribute.
  const od=Float32Array.from({length:256},(_,i)=>Math.log(256/(1+i)));
  function inspect(data,w,h,withImages=false){
    const n=w*h,lum=new Uint8Array(n),valid=new Uint8Array(n),clear=new Uint8Array(n),
      hemat=new Uint8Array(n),eosin=new Uint8Array(n),edges=new Uint8Array(n),hist=new Uint32Array(256);
    let count=0,pink=0,blue=0,he=0,ee=0,stained=0,other=0,mu=0,sq=0;
    const hh=.65**2+.704**2+.285**2,ec=.072**2+.990**2+.105**2,hec=.65*.072+.704*.99+.285*.105;
    const det=hh*ec-hec*hec;
    for(let i=0;i<n;i++){
      const p=i*4,r=data[p],g=data[p+1],b=data[p+2],v=(r+g*2+b)>>2;
      lum[i]=v;
      if(v<32)continue;
      valid[i]=1;count++;hist[v]++;mu+=v;sq+=v*v;
      const dye=(r+b)/2-g;
      if(dye<5||b<g-23||r<g-40){
        if(Math.max(r,g,b)-Math.min(r,g,b)>32)other++;
        continue;
      }
      stained++;
      if(r>b+12)pink++;
      if(b>r+8)blue++;
      const u=od[r]*.65+od[g]*.704+od[b]*.285,vv=od[r]*.072+od[g]*.99+od[b]*.105;
      let a=(u*ec-vv*hec)/det,f=(vv*hh-u*hec)/det;
      if(a<0){a=0;f=vv/ec;}
      if(f<0){f=0;a=u/hh;}
      he+=a;ee+=f;
      hemat[i]=Math.round(255*(1-Math.exp(-a)));
      eosin[i]=Math.round(255*(1-Math.exp(-f)));
    }
    const m=Math.max(count,1),sd=Math.sqrt(Math.max(0,sq/m-(mu/m)**2));
    function quantile(q){let num=0;for(let i=0;i<256;i++){num+=hist[i];if(num>=q*m)return i;}return 255;}
    const white=quantile(.965),lo=quantile(.15),cut=Math.max(170,white-bound((white-lo)*.20,7,26));
    let edgeCount=0,all=0,open=0,contrast=0;
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(!valid[i]||!valid[i-1]||!valid[i+1]||!valid[i-w]||!valid[i+w])continue;
      const dx=lum[i+1]-lum[i-1],dy=lum[i+w]-lum[i-w],amp=Math.sqrt(dx*dx+dy*dy);
      all++;contrast+=amp;edges[i]=Math.min(255,amp*3);if(amp>=34)edgeCount++;
      if(lum[i]>cut&&data[4*i+1]>=cut-18){clear[i]=1;open++;}
    }
    const spaces=[];
    const q=new Int32Array(n);
    for(let seed=0;seed<n;seed++){
      if(!clear[seed])continue;
      let size=1,sx=0,sy=0,left=w,top=h,right=0,bottom=0,perimeter=0,border=false;
      q[0]=seed;clear[seed]=0;
      for(let head=0;head<size;head++){
        const j=q[head],x=j%w,y=(j/w)|0;
        sx+=x;sy+=y;
        if(x<left)left=x;if(x>right)right=x;if(y<top)top=y;if(y>bottom)bottom=y;
        if(x<2||x>=w-2||y<2||y>=h-2)border=true;
        for(const b of [j-1,j+1,j-w,j+w]){
          if(clear[b]===1){clear[b]=2;q[size++]=b;}
          else if(!clear[b]&&b!==seed)perimeter++;
        }
      }
      for(let j=0;j<size;j++)clear[q[j]]=0;
      const a=right-left+1,b=bottom-top+1,fill=size/(a*b),aspect=Math.min(a/b,b/a);
      if(border||size<12||size>.045*m||aspect<.52||fill<.51||perimeter>6.3*Math.sqrt(size))continue;
      spaces.push({x:rounded(sx/size/w),y:rounded(sy/size/h),r:rounded(Math.sqrt(size/Math.PI)/Math.max(w,h)),area:size});
    }
    spaces.sort((a,b)=>b.area-a.area);
    const total=spaces.reduce((a,b)=>a+b.area,0),fraction=total/m;
    const avg=total/Math.max(1,spaces.length);
    const spread=Math.sqrt(spaces.reduce((s,c)=>s+(c.area-avg)**2,0)/Math.max(1,spaces.length))/Math.max(1,avg);
    const hShare=he+ee>0?he/(he+ee):0,ratio=stained/m;
    const reason=(count<.15*n||mu/m<52||mu/m>248||sd<6)?'Too little visible detail. Use a brighter, focused field with tissue in view.':
      contrast/Math.max(1,all)<2.7?'Very soft edges. Refocus and try a closer field.':'';
    const summary={hShare:rounded(hShare),stain:rounded(ratio),other:rounded(other/m),blue:rounded(blue/m),pink:rounded(pink/m),
      light:rounded(mu/m/255),deviation:rounded(sd/100),edges:rounded(edgeCount/Math.max(1,all)),
      clear:rounded(open/Math.max(1,all)),round:spaces.length,fraction:rounded(fraction),variation:rounded(spread),reason};
    return {summary,spaces:spaces.slice(0,45),layers:withImages?{hemat,eosin,edges}:null};
  }
  function pearlMap(d,w,h){
    if(Math.min(w,h)<34)return [];
    const a=network(tensor(d,w,h,32),pearls);
    const candidates=[];
    for(let j=0;j<a.h;j++)for(let i=0;i<a.w;i++){
      const x=i*8,y=j*8,logit=a.x[j*a.w+i];
      if(logit<-.7||Math.min(x,y,w-x,h-y)<8)continue;
      candidates.push({x:rounded(x/w),y:rounded(y/h),r:rounded(16/Math.max(w,h)),logit:rounded(logit)});
    }
    return candidates.sort((a,b)=>b.logit-a.logit).slice(0,24);
  }
  // A whorl has curved, approximately tangential edges around a common centre.
  // Compare gradients to the radius in several sectors so a single edge is insufficient.
  function whorls(d,w,h,candidates){
    const n=w*h,dx=new Float32Array(n),dy=new Float32Array(n),mag=new Float32Array(n);
    const lum=new Float32Array(n);
    for(let i=0;i<n;i++)lum[i]=(d[i*4]+2*d[i*4+1]+d[i*4+2])/4;
    for(let i=w+1;i<n-w-1;i++){
      dx[i]=lum[i+1]-lum[i-1];dy[i]=lum[i+w]-lum[i-w];
      mag[i]=Math.hypot(dx[i],dy[i]);
    }
    const found=[];
    for(const c of candidates){
      const r=c.r*Math.max(w,h),rad=Math.round(r);
      let best=null;
      for(const shiftX of [-.19,0,.19])for(const shiftY of [-.19,0,.19]){
        const cx=Math.round(c.x*w+shiftX*r),cy=Math.round(c.y*h+shiftY*r);
        if(Math.min(cx,cy,w-cx,h-cy)<r*.5)continue;
        let norm=0,sum=0,center=0,pink=0,white=0,total=0;
        const step=Math.max(1,Math.floor(r/18));
        for(let j=-rad;j<=rad;j+=step)for(let i=-rad;i<=rad;i+=step){
          const ds=i*i+j*j;
          if(ds>r*r||cx+i<2||cx+i>=w-2||cy+j<2||cy+j>=h-2)continue;
          const k=(cy+j)*w+cx+i;
          total++;
          if(ds<r*r*.30){
            center++;
            if(lum[k]>228)white++;
            if(d[4*k]>d[4*k+1]+15&&d[4*k]>d[4*k+2]-4)pink++;
          }
          if(ds<r*r*.045||mag[k]<6)continue;
          const m=Math.min(48,mag[k]);
          sum+=m*(2*(dx[k]*i+dy[k]*j)**2/(ds*mag[k]**2)-1);
          norm+=m;
        }
        if(norm<total*2||!center)continue;
        const ring=sum/norm,rose=pink/center,pale=white/center;
        const value=bound(c.logit,-1,8)+ring*9+rose*1.55-4*pale;
        if(!best||value>best.value)best={...c,x:rounded(cx/w),y:rounded(cy/h),ring:rounded(ring),rose:rounded(rose),pale:rounded(pale),value:rounded(value)};
      }
      if(best)found.push(best);
    }
    const keep=[];
    for(const p of found.sort((a,b)=>b.value-a.value)){
      if(!keep.some(q=>Math.hypot((p.x-q.x)*w,(p.y-q.y)*h)<Math.max(p.r,q.r)*Math.max(w,h)))keep.push(p);
      if(keep.length>=6)break;
    }
    return keep;
  }
  function resize(im,w,h){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
    ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,w,h);
    return ctx.getImageData(0,0,w,h).data;
  }
  function fit(im,side){
    const scale=side/Math.max(im.width,im.height);
    const w=Math.max(1,Math.round(im.width*scale)),h=Math.max(1,Math.round(im.height*scale));
    return {d:resize(im,w,h),w,h};
  }
  function fingerprint({d,w,h},s){
    const v=[s.hShare,s.light,s.blue,s.pink,s.stain,s.deviation,s.edges,s.clear,
        Math.log1p(s.round)*.14,s.fraction,Math.min(2,s.variation)*.25];
    // How often do nearby pixels change across short and long distances?
    for(const gap of [2,5,11,23,47]){
      let a=0,t=0,n=0;
      for(let y=0;y<h-gap;y+=3)for(let x=0;x<w-gap;x+=3){
        const i=4*(y*w+x);
        for(const j of [i+gap*4,i+gap*w*4]){
          if(d[i]+d[i+1]+d[i+2]<105||d[j]+d[j+1]+d[j+2]<105)continue;
          const delta=Math.abs(d[i+1]-d[j+1]);
          a+=Math.min(delta,110);if(delta>32)t++;n++;
        }
      }
      v.push(a/Math.max(1,n)/65,t/Math.max(1,n));
    }
    return v.map(rounded);
  }
  function compare(desc,ref){
    const weights=[1,.9,.6,.6,.55,.4,.8,.7,1.4,1.5,.28];
    let delta=0;
    desc.forEach((v,i)=>{delta+=(weights[i]??.25)*(v-ref[i])**2;});
    return Math.sqrt(delta);
  }
  function route(scores,field,matches,marks){
    const s=field.summary,raw=Object.fromEntries(groups.map((k,i)=>[k,scores[i]]));
    const sort=obj=>Object.keys(obj).sort((a,b)=>obj[b]-obj[a]);
    const power={...raw};
    for(const k of groups){
      const m=matches.find(q=>q.group===k);
      if(m)power[k]+=Math.max(0,2.4-m.dist*5)+(m.dist<.08?3.6:0);
    }
    // Only name a possibility for a pattern supported by its visual cues.
    const spaced=s.round>=5&&s.fraction>.012&&s.stain>.24&&s.clear<.58;
    if(spaced)power.steat+=Math.min(2.5,s.fraction*14)+Math.min(.85,s.variation*.55);
    else power.steat-=3.4;
    const top=marks[0];
    const whorl=marks.find(p=>p.ring>.12&&p.rose>.23&&p.pale<.28&&p.value>4.2);
    if(whorl)power.scc+=Math.min(2.6,whorl.ring*6);
    if(s.stain<.18||s.clear>.6)power.scc-=4;
    if(!whorl&&(!top||top.value<5.7))power.scc-=1.9;
    if(s.clear>.52&&s.round>=3&&s.stain<.52)power.fat+=1;
    const sorted=sort(power);
    const leader=sorted[0],gap=power[leader]-power[sorted[1]];
    const closest=matches.find(m=>m.group===leader);
    const direct=closest&&closest.dist<.09;
    const film=leader==='film';
    let note=s.reason;
    if(!note&&!film&&(s.stain<.08||s.other>.42)&&!direct)note='The colours do not resemble a supported H&E field. Check the stain or lighting.';
    if(!note&&leader==='other')note='This field does not have a close supported pattern.';
    if(!note&&leader==='scc'&&!whorl&&!direct)note='The section has no clear pearl-like centre. Review the visual comparisons below.';
    if(!note&&leader==='steat'&&!spaced&&!direct)note='Too few clear, rounded profiles to suggest fatty change.';
    if(!note&&!direct&&(gap<.35||closest?.dist>.88))note='Two or more patterns overlap or a reference is too distant.';
    const hits=sorted.filter(k=>k!=='other').slice(0,3).map(key=>matches.find(a=>a.group===key));
    return {leader,workflow:s.reason?'unknown':film?'film':'tissue',note,direct,group:note?'other':leader,
        near:hits,summary:s,marks:whorl?[whorl,...marks.filter(a=>a!==whorl)]:marks,spaces:field.spaces};
  }
  function scoresFor(im){
    const x=resize(im,127,127);
    const base=classify(x),flip=new Uint8ClampedArray(x.length);
    for(let p=0;p<127*127;p++)for(let c=0;c<4;c++)flip[4*p+c]=x[4*(127*(p%127)+126-((p/127)|0))+c];
    const second=classify(flip);
    return base.map((v,i)=>(v+second[i])*.5);
  }
  function reference(im){
    const a=fit(im,480);
    return fingerprint(a,inspect(a.d,a.w,a.h).summary);
  }
  // Work only with pixels. Test the full crop before letting the tissue router
  // interpret a single large, purple cell as a piece of epithelium.
  function toRgb(rgba){
    const x=new Uint8Array(28*28*3);
    for(let i=0;i<784;i++)for(let k=0;k<3;k++)x[i*3+k]=rgba[i*4+k];
    return x;
  }
  function consistentCell(rgb){
    let x=rgb;
    const votes={};
    for(let turn=0;turn<4;turn++){
      const p=CellNet.classify(x);
      if(p.label)votes[p.label]=(votes[p.label]||0)+1;
      if(turn===3)break;
      const next=new Uint8Array(2352);
      for(let i=0;i<784;i++)for(let c=0;c<3;c++)
        next[3*i+c]=x[3*(28*(i%28)+27-Math.floor(i/28))+c];
      x=next;
    }
    const labels=Object.keys(votes),winner=labels.length===1?labels[0]:null;
    if(winner&&votes[winner]>=3)return {label:winner,reason:'',agreement:votes[winner]};
    return {label:null,reason:labels.length>1?'The suggested cell type changes after rotation.':'No consistent white-cell match.',agreement:0};
  }
  function centralCell(rgb,side,aspect){
    if(aspect<.7||CellNet.gate(rgb,'unknown',side,false))return null;
    let inner=0,outer=0,ni=0,no=0,gi=0,go=0,gb=0;
    for(let i=0;i<784;i++){
      const r=rgb[i*3],g=rgb[i*3+1],b=rgb[i*3+2];
      const violet=b>r+10&&b>g+20&&g<176?1:0;
      const radius2=(i%28-13.5)**2+(Math.floor(i/28)-13.5)**2;
      if(radius2<8.5**2){inner+=violet;ni++;gi+=g;}
      if(radius2>=11**2){outer+=violet;no++;go+=g;gb+=g-b;}
    }
    // Look for a dense, central violet profile isolated from its surroundings.
    // This is a check on framing and colour, not a tissue cell detector.
    if(inner/ni<.25||outer/no>.09||go/no-gi/ni<52||gb/no< -9)return null;
    return {x:.5,y:.5,r:.325,...consistentCell(rgb)};
  }
  // Find a nearly circular, illuminated field in a dark eyepiece surround.
  // The location is retained for overlay and export in full-photo coordinates.
  function aperture({d,w,h}){
    if(Math.min(w,h)<72)return null;
    const rows=new Uint32Array(h),cols=new Uint32Array(w);
    let total=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=4*(y*w+x);
      if(d[i]+d[i+1]*2+d[i+2]>208){rows[y]++;cols[x]++;total++;}
    }
    if(total>w*h*.837||total<w*h*.055)return null;
    const limits=(a,min)=>{
      let start=0,end=a.length;
      while(start<end&&a[start]<min)start++;
      while(end>start&&a[end-1]<min)end--;
      return [start,end];
    };
    const [l,r]=limits(cols,Math.min(w,h)*.064),[t,b]=limits(rows,Math.min(w,h)*.064);
    const width=r-l,height=b-t,diam=Math.min(width,height);
    if(diam<74||diam/Math.max(width,height)<.87)return null;
    if(total/(width*height)<.66||total/(width*height)>.87)return null;
    const cx=(l+r)*.5,cy=(t+b)*.5;
    let outside=0,leaks=0,inside=0,dim=0;
    for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
      const dist=((x-cx)/(width/2))**2+((y-cy)/(height/2))**2;
      const i=4*(y*w+x),v=d[i]+2*d[i+1]+d[i+2];
      if(dist>1.12){outside++;if(v>208)leaks++;}
      if(dist<.84){inside++;if(v<=208)dim++;}
    }
    if(!outside||leaks/outside>.045||dim/inside>.12)return null;
    const side=diam*.66;
    return {x:(cx-side/2)/w,y:(cy-side/2)/h,width:side/w,height:side/h};
  }
  function innerImage(im,rect){
    const c=document.createElement('canvas');
    c.width=c.height=Math.min(1400,Math.round(rect.width*im.width));
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(im,rect.x*im.width,rect.y*im.height,rect.width*im.width,rect.height*im.height,0,0,c.width,c.height);
    return c;
  }
  // Cast votes along the inward normal of each strong edge. Repeated dark discs
  // favour the same radius in different areas, even under a strong colour cast.
  function discs({d,w,h}){
    const n=w*h,lum=new Float32Array(n),smooth=new Float32Array(n);
    let total=0,stain=0,fine=0;
    for(let i=0;i<n;i++){
      const r=d[4*i],g=d[4*i+1],b=d[4*i+2];
      lum[i]=(r+g*2+b)/4;
      if(lum[i]>30){total++;stain+=r+b-2*g;}
    }
    for(let i=w+1;i<n-w-1;i++){
      smooth[i]=(4*lum[i]+lum[i-w]+lum[i+w]+lum[i+1]+lum[i-1])/8;
      if(Math.abs(lum[i+1]-lum[i-1])+Math.abs(lum[i+w]-lum[i-w])>11)fine++;
    }
    // Preserve the ordinary tissue comparison in pink-purple fields.
    if(total<.15*n||stain/total>=12||fine/n<.12)return {fine:fine/n};
    const dirs=new Float32Array(n*5);
    let count=0;
    for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
      const i=y*w+x,dx=smooth[i+1]-smooth[i-1],dy=smooth[i+w]-smooth[i-w];
      const mag=Math.sqrt(dx*dx+dy*dy);
      if(mag<7)continue;
      let t=5*count++;
      dirs[t++]=x;dirs[t++]=y;dirs[t++]=dx/mag;dirs[t++]=dy/mag;dirs[t]=Math.min(1,mag/18);
    }
    const bins=new Float32Array(n);
    let best=null;
    for(const r of [3,4,5,6,7,8,9,10,12,14,16,19,22,26]){
      bins.fill(0);
      for(let k=0;k<count*5;k+=5){
        const a=dirs[k]-r*dirs[k+2],b=dirs[k+1]-r*dirs[k+3];
        if(a<1||a>=w-2||b<1||b>=h-2)continue;
        const x=a|0,y=b|0,fx=a-x,fy=b-y,i=y*w+x,z=dirs[k+4];
        bins[i]+=(1-fx)*(1-fy)*z;bins[i+1]+=fx*(1-fy)*z;
        bins[i+w]+=(1-fx)*fy*z;bins[i+w+1]+=fx*fy*z;
      }
      const margin=Math.ceil(1.34*r)+1;
      const picks=[];
      for(let y=margin;y<h-margin;y++)for(let x=margin;x<w-margin;x++){
        const i=y*w+x,s=bins[i];
        if(s<1.95||s<bins[i-1]||s<bins[i+1]||s<bins[i-w]||s<bins[i+w])continue;
        const density=s+bins[i-1]+bins[i+1]+bins[i-w]+bins[i+w]+bins[i+w+1]+bins[i-w-1]+bins[i+w-1]+bins[i-w+1];
        if(density<Math.max(8.8,4+.8*r))continue;
        let inside=0,outside=0,arc=0;
        for(let j=0;j<16;j++){
          const dx=Math.cos(j*Math.PI/8)*r,dy=Math.sin(j*Math.PI/8)*r;
          const a=smooth[i+Math.round(dx*.72)+w*Math.round(dy*.72)],b=smooth[i+Math.round(dx*1.23)+w*Math.round(dy*1.23)];
          if(b-a>=7)arc++;
          inside+=a;outside+=b;
        }
        const delta=(outside-inside)/16;
        if(arc>=10&&delta>8)picks.push({x,y,arc,density,centre:smooth[i]-inside/16});
      }
      const keep=[];
      for(const pt of picks.sort((a,b)=>b.arc-a.arc||b.density-a.density)){
        if(!keep.some(q=>Math.abs(pt.x-q.x)<1.35*r&&Math.abs(pt.y-q.y)<1.35*r))keep.push(pt);
        if(keep.length>=200)break;
      }
      const m=keep.length;
      const score=m*r*r/n;
      if(m>0&&(!best||score>best.score)){
        const mean=k=>keep.reduce((s,p)=>s+p[k],0)/m;
        best={score,r,m,arc:mean('arc'),centre:mean('centre'),density:mean('density'),keep};
      }
    }
    const found=best&&best.score>=.072&&best.m>=14&&best.arc>=11&&
      (best.centre>=14||best.density>=Math.max(19,best.r*2));
    if(!found)return {fine:fine/n};
    const examples=best.keep.slice(0,32).map(p=>({
      x:rounded(p.x/w),y:rounded(p.y/h),r:rounded(best.r/Math.max(w,h))
    }));
    return {fine:fine/n,examples};
  }
  function preliminary(input){
    const original=fit(input,480),rect=aperture(original);
    const im=rect?innerImage(input,rect):input;
    const a=rect?fit(im,480):original,field=inspect(a.d,a.w,a.h,true);
    const desc=fingerprint(a,field.summary);
    const matches=TissueBank.map(({id,group})=>({id,group,dist:rounded(compare(desc,FieldDescriptors[id]))})).sort((u,v)=>u.dist-v.dist);
    const dim=Math.min(im.width,im.height),aspect=dim/Math.max(im.width,im.height);
    const cell=!field.summary.reason&&aspect>=.7?centralCell(toRgb(resize(im,28,28)),dim,aspect):null;
    const scores=cell?groups.map(k=>k==='film'?1:0):scoresFor(im);
    const early=route(scores,field,matches,[]);
    if(cell){
      Object.assign(early,{leader:'film',workflow:'film',group:'film',note:'',direct:false,
        single:true,cells:[cell],near:matches.filter(m=>m.group==='film').slice(0,2)});
    }else if(!field.summary.reason){
      const s=field.summary;
      const check=early.workflow!=='film'&&!early.direct?discs(fit(im,320)):{};
      if(check.examples){
        Object.assign(early,{leader:'film',workflow:'film',group:'film',note:'',direct:false,
          discs:check.examples,cells:[],near:matches.filter(m=>m.group==='film').slice(0,2)});
      }else if(s.stain<.025&&s.other<.08){
        Object.assign(early,{workflow:'unknown',group:'other',note:'Too little stain colour. Try the original colour photograph.'});
      }else if(check.fine<.22&&s.light>.66&&s.stain>.38&&s.edges<.1){
        Object.assign(early,{workflow:'unknown',group:'other',note:'Too little microscopic texture. Use a closer view of the field.'});
      }
    }
    return {a,field,scores,matches,early,im,rect,original};
  }
  function whiteCells(im){
    const {d,w,h}=fit(im,Math.min(1400,Math.max(im.width,im.height)));
    const tile={...ScanCore.plan(w,h,16000,0)[0]};
    const r=ScanCore.measure(d,tile,'film');tile.q=r.q;tile.done=true;
    const regions=ScanCore.select([tile],'film',r.blueRegions,r.reds);
    const cells=[];
    for(const p of regions.items.filter(p=>p.reason==='Violet profile').slice(0,10)){
      const n=Math.round(p.span*2.45),left=Math.round(p.x-n/2),top=Math.round(p.y-n/2);
      const rgb=new Uint8Array(2352);
      const partial=left<0||top<0||left+n>w||top+n>h||p.clipped;
      if(!partial){
        const crop=document.createElement('canvas');crop.width=crop.height=28;
        const ctx=crop.getContext('2d');ctx.imageSmoothingQuality='high';
        ctx.drawImage(im,left*im.width/w,top*im.height/h,n*im.width/w,n*im.height/h,0,0,28,28);
        const frame=ctx.getImageData(0,0,28,28).data;
        for(let i=0;i<784;i++)for(let c=0;c<3;c++)rgb[i*3+c]=frame[i*4+c];
      }
      const why=CellNet.gate(rgb,'unknown',n,partial);
      const model=why?{label:null,reason:why}:consistentCell(rgb);
      cells.push({x:rounded(p.x/w),y:rounded(p.y/h),r:rounded(.7*p.span/Math.max(w,h)),label:model.label,reason:model.reason,agreement:model.agreement||0});
    }
    return cells;
  }
  async function identify(input,current=()=>true,progress=()=>{}){
    const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
    const {a,field,scores,matches,early,im,rect,original}=preliminary(input);
    progress(early);
    let result=early;
    if(early.workflow==='film'&&!early.single&&!early.discs){
      await pause();if(!current())return;
      result.cells=whiteCells(im);
    }else if(early.workflow==='tissue'&&field.summary.stain>=.08){
      const candidates=[];
      for(const scale of [72,144,272,448]){
        await pause();if(!current())return;
        const {d,w,h}=fit(im,scale);
        candidates.push(...pearlMap(d,w,h));
      }
      const marks=whorls(a.d,a.w,a.h,candidates);
      result=route(scores,field,matches,marks);
    }
    if(rect)result.region=rect;
    return {result,a,layers:field.layers,original:rect?original:null};
  }
  return {centralCell,consistentCell,aperture,discs,inspect,fingerprint,compare,pearlMap,whorls,classify,route,identify,reference,preliminary,groups,fit,scoresFor};
})();
