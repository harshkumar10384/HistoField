// The teaching gallery and drawings keep their existing controls.
// The photo lab owns its images, measurements and session-only notebook.
const photoLab=(()=>{
  'use strict';
  const N=256,W=field.width,pen=$('marks').getContext('2d');
  function canvas(w,h=w){const c=el('canvas');c.width=w;c.height=h;return c;}
  const work=canvas(W),workCtx=work.getContext('2d',{willReadFrequently:true});
  const grid=canvas(N),g=grid.getContext('2d',{willReadFrequently:true});
  const fmt=(v,d=1)=>Number.isFinite(v)?Number(v.toFixed(d)).toString():'—';
  const exact=(v,d=3)=>Number.isFinite(v)?Number(v.toPrecision(d)).toString():'—';
  const pct=v=>fmt(100*v)+'%';
  const prepName={he:'H&E',film:'Blood film',other:'Unspecified'};
  const prep=()=>$('prepType').value;
  const objective=()=>$('objective').value;
  const lens=v=>v==='unknown'?'Unknown objective':v+'× objective';
  const zoom=()=>Number($('zoom').value);
  const jump=e=>e.scrollIntoView({block:'nearest'});
  const text=(id,t)=>{$(id).textContent=t;};
  function notice(t=''){text('message',t);$('message').hidden=!t;}
  function stats(id,rows){
    const cards=rows.map(([name,value])=>{
      const div=el('div');div.append(el('span',name),el('b',value));return div;
    });
    $(id).replaceChildren(...cards);
  }
  const refs=[],book=[],calibrations=new Map();
  let current=null,raw=null,frame=null,signature=null,fieldScale=null,white=null,whiteAt=null;
  let fx=.5,fy=.5,job=0,sequence=0,first=true,pane='inspect',layer='rgb',tool='centre';
  let shots=[],shotIndex=-1,region=null,edits=[],marksVisible=true,keyboard=null;
  let lastPrep='other',lastObjective='unknown',pending=false;
  const traces={ruler:[],cell:[],nucleus:[]};
  const step=n=>HF.unitsPerPixel(current.side,zoom(),n,fieldScale);
  const unit=()=>fieldScale===null?'px':'µm';
  const geometry=()=>current?HF.measure(traces.cell,traces.nucleus,step(W)):null;
  const intensity=()=>HF.profile(frame.lum,N,traces.cell,traces.nucleus,W,current.side/zoom(),prep());
  const scaleKey=()=>[objective(),current.width,current.height].join('/');
  function setup(){
    return {prep:prep(),objective:objective(),balanced:!!white,zoom:zoom(),
      fieldUm:fieldScale===null?null:step(W)*W};
  }
  function describeField(){
    if(!current||!signature||frame.q.stop.length||current.kind==='demo')return null;
    return HF.descriptor(frame,signature,setup(),geometry());
  }
  function cleanTraces(){
    for(const points of Object.values(traces))points.length=0;
    text('scaleResponse','');
    keyboard=null;
  }
  function resetCrop(){
    $('zoom').value='1';fx=fy=.5;
  }
  function resetSpotSettings(){
    $('cut').value='0';$('minimum').value='10';marksVisible=true;
  }
  function forget(){
    PatternView.clear($('labPattern'));
    current=raw=frame=signature=fieldScale=white=whiteAt=region=null;
    edits=[];layer='rgb';tool='centre';
    resetCrop();cleanTraces();resetSpotSettings();
    $('label').value='';$('known').value='';$('calibration').open=false;
    $('sampleSource').replaceChildren();
    $('prepType').value=lastPrep;$('objective').value=lastObjective;
    $('prepType').disabled=$('objective').disabled=false;
    $('scale').value='1.0×';
    for(const c of [ctx,pen,workCtx,g,sampler,$('previewH').getContext('2d'),$('previewE').getContext('2d')])
      c.clearRect(0,0,c.canvas.width,c.canvas.height);
    for(const id of ['whiteInfo','spotDetail','metricHint','spotStats','metrics','quality','qualityAdvice','texture','values','stack','qualityHint','refNote','results'])
      $(id).replaceChildren();
  }
  function initField(image,meta){
    if(!meta.liveFrame)stopLive();
    forget();
    current={...meta,image,side:Math.min(meta.width,meta.height)};
    if(meta.kind==='example'){
      const s=meta.slide;
      credit($('sampleSource'),s);
      $('prepType').value=s.id==='blood'?'film':s.prep.startsWith('H&E')?'he':'other';
      // A printed magnification is not a calibration or a verified objective.
      $('objective').value='unknown';
      if(s.id==='blood'){fx=.70;fy=.86;$('zoom').value='5';}
    }else if(meta.kind==='demo'){
      $('prepType').value='other';$('objective').value='unknown';
      $('prepType').disabled=$('objective').disabled=true;
      text('sampleSource','Synthetic ruler · The end ticks span 100 µm. The circle below is 20 µm wide.');
      $('known').value='100';
    }
    setTopic(prep()==='film'?'white':'space');
    pane=meta.kind==='demo'?'measure':'inspect';
    rerender();
    if(meta.kind==='demo'){$('calibration').open=true;selectTool('ruler');}
    if(meta.kind!=='demo'){
      const active=current;
      let overridden=false;
      const control=$('prepType');
      const original=control.value;
      control.addEventListener('change',()=>{overridden=true;},{once:true});
      PatternView.start($('labPattern'),image,r=>{
        if(active!==current)return;
        current.automatic=r;
        if(overridden||control.value!==original||meta.kind==='example'||tool!=='centre'||pane!=='inspect')return;
        control.value=r.workflow==='film'?'film':r.workflow==='tissue'&&r.summary.stain>.08&&r.summary.other<.42?'he':'other';
        setTopic(prep()==='film'?'white':'space');
        rerender();
      });
    }
    if(!$('lab').hidden)$(meta.kind==='demo'?'setup':'labPattern').scrollIntoView({block:'start'});
  }
  function decode(url){
    return new Promise((resolve,reject)=>{
      const img=new Image();
      img.onload=()=>resolve(img);
      img.onerror=()=>reject(new Error('Cannot open this image. Try a JPEG, PNG or WebP.'));
      img.src=url;
    });
  }
  async function fromFile(file){
    if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)
      throw new Error('Use JPEG, PNG or WebP files up to 20 MB each.');
    const url=URL.createObjectURL(file);
    try{return await decode(url);}finally{URL.revokeObjectURL(url);}
  }
  function sizes(img){
    const width=img.naturalWidth,height=img.naturalHeight;
    if(Math.min(width,height)<128)throw new Error('Each side must be at least 128 pixels.');
    return {width,height};
  }
  function place(img,slide=null){
    const {width,height}=sizes(img);
    const shrink=Math.min(1,3072/Math.max(width,height));
    const image=canvas(Math.round(width*shrink),Math.round(height*shrink));
    const c=image.getContext('2d');
    c.fillStyle='white';c.fillRect(0,0,image.width,image.height);
    c.drawImage(img,0,0,image.width,image.height);
    // Test local origin access before drawing on any shared measurement surface.
    try{c.getImageData(0,0,1,1);}catch{
      throw new Error('This browser separates local files. Select the JPEG through Open photos or use the portable copy.');
    }
    initField(image,{width,height,kind:slide?'example':'photo',slide});
  }
  function start(message){
    stopLive();
    const ticket=++job;pending=true;notice(message);
    $('clear').hidden=false;
    return ticket;
  }
  function end(ticket,message=''){
    if(ticket!==job)return;
    pending=false;notice(message);
  }
  function dropShots(){shots=[];shotIndex=-1;$('burst').replaceChildren();$('burst').hidden=true;}
  async function sample(id){
    const s=slideFor(id);
    if(!s)return;
    const ticket=start('Opening a teaching field…');
    try{
      const img=await decode(s.file);
      if(ticket!==job)return;
      dropShots();place(img,s);end(ticket);
    }catch(e){end(ticket,e.message);}
  }
  function rulerDemo(){
    stopLive();
    job++;pending=false;dropShots();notice();
    const image=canvas(W),c=image.getContext('2d');
    c.fillStyle='#f5f0e5';c.fillRect(0,0,W,W);
    c.strokeStyle='#173b33';c.lineWidth=3;
    c.font='bold 22px sans-serif';c.textAlign='center';c.fillStyle='#173b33';
    c.fillText('100 µm',288,132);
    c.beginPath();c.moveTo(108,215);c.lineTo(468,215);c.stroke();
    for(let i=0;i<=10;i++){
      const x=108+i*36;
      c.beginPath();c.moveTo(x,i%5?184:161);c.lineTo(x,230);c.stroke();
      if(i%5===0)c.fillText(String(i*10),x,262);
    }
    c.fillStyle='#8a5c87';c.beginPath();c.arc(288,361,36,0,2*Math.PI);c.fill();
    c.fillStyle='#173b33';c.fillText('20 µm',288,442);
    initField(image,{width:W,height:W,kind:'demo'});
  }
  // Compare repeated full-field shots at a fixed sampling scale. Only the
  // selected frame is kept decoded. The original file names are never used.
  function showShots(){
    const root=$('burst');root.replaceChildren();root.hidden=shots.length<2;
    if(root.hidden)return;
    const picked=HF.bestShot(shots.map(v=>v.q));
    root.append(el('p',picked<0?'All shots need review. No automatic pick.':
      'Highest eligible focus score · Shot '+(picked+1)+'. Confirm by eye. Scores below use the full centre crop.','small'));
    const bar=el('div',undefined,'chips');
    shots.forEach((s,i)=>{
      const btn=action('Shot '+(i+1)+' · '+(s.q?fmt(s.q.focus,0)+(s.q.stop.length?' !':''):'Unreadable'),()=>chooseShot(i));
      btn.disabled=!s.q;pressed(btn,shotIndex===i);bar.append(btn);
    });
    root.append(bar);
  }
  async function chooseShot(i){
    if(!shots[i]?.q||i===shotIndex)return;
    const ticket=start('Opening selected shot…');
    try{
      const img=await fromFile(shots[i].file);
      if(ticket!==job)return;
      place(img);shotIndex=i;showShots();end(ticket);
    }catch(e){end(ticket,e.message);}
  }
  async function openFiles(event){
    const files=Array.from(event.target.files);event.target.value='';
    if(!files.length)return;
    if(files.length>6){notice('Select at most six exposures of one field.');return;}
    const ticket=start('Checking photos…');
    try{
      if(files.length===1){
        const img=await fromFile(files[0]);
        if(ticket!==job)return;
        place(img);dropShots();end(ticket);return;
      }
      const candidates=[],preview=canvas(N).getContext('2d',{willReadFrequently:true});
      let dims='';
      for(const file of files){
        let img;
        try{img=await fromFile(file);sizes(img);}catch{candidates.push({file,q:null});continue;}
        if(ticket!==job)return;
        const {width:w,height:h}=sizes(img),side=Math.min(w,h);
        if(dims&&dims!==w+'x'+h)throw new Error('Use shots of the same size and orientation, or open a single photo.');
        dims=w+'x'+h;
        preview.fillStyle='white';preview.fillRect(0,0,N,N);
        preview.drawImage(img,(w-side)/2,(h-side)/2,side,side,0,0,N,N);
        candidates.push({file,q:HF.analyse(preview.getImageData(0,0,N,N).data,N,'other',side).q});
      }
      if(ticket!==job)return;
      const best=HF.bestShot(candidates.map(v=>v.q));
      const i=best<0?candidates.findIndex(v=>v.q):best;
      if(i<0)throw new Error('No usable image. Choose JPEG, PNG or WebP, at least 128 pixels per side and up to 20 MB.');
      const img=await fromFile(candidates[i].file);
      if(ticket!==job)return;
      place(img);shots=candidates;shotIndex=i;showShots();end(ticket);
    }catch(e){end(ticket,e.message);}
  }
  $('camera').onchange=$('picker').onchange=openFiles;
  $('samplehe').onclick=()=>sample('steat');
  $('samplefilm').onclick=()=>sample('blood');
  $('simulation').onclick=rulerDemo;
// Crop in source coordinates. Channels and annotations never enter the raw
  // image or texture calculation. All recomputation starts from decoded pixels.
  function refreshImage(){
    const {image,width:w,height:h,side}=current;
    const d=side/zoom();
    fx=bound(fx,d/(2*w),1-d/(2*w));fy=bound(fy,d/(2*h),1-d/(2*h));
    const sx=image.width/w,sy=image.height/h;
    workCtx.drawImage(image,(fx*w-d/2)*sx,(fy*h-d/2)*sy,d*sx,d*sy,0,0,W,W);
    raw=workCtx.getImageData(0,0,W,W);
    if(white)workCtx.putImageData(new ImageData(HF.balance(raw.data,white),W,W),0,0);
    g.drawImage(work,0,0,N,N);
    frame=HF.analyse(g.getImageData(0,0,N,N).data,N,prep(),d);
    signature=features(work);
    if(!signature&&!frame.q.stop.length)frame.q.stop.push('Insufficient contrast at the texture sampling scale.');
    if(current.kind==='demo'){frame.q.stop=[];frame.q.warn=[];}
    $('scale').value=zoom().toFixed(2)+'×';
    const long=Math.max(w,h),v=w>=h?fx:fy;
    $('positionControls').hidden=long===d;
    text('panLabel',w>=h?'Pan left / right':'Pan up / down');
    $('pan').value=long===d?500:Math.round(1000*(v*long-d/2)/(long-d));
    if(prep()!=='he'&&['e','h'].includes(layer))layer='rgb';
    displayLayer(layer);
    report();
  }
  function displayLayer(kind){
    if(!current)return;
    layer=kind;
    for(const b of $('layers').children){
      b.hidden=prep()!=='he'&&['e','h'].includes(b.dataset.view);
      pressed(b,kind===b.dataset.view);
    }
    if(kind==='rgb')ctx.drawImage(work,0,0);
    else{
      const data=HF.layer(frame,kind);
      if(!data)return displayLayer('rgb');
      g.putImageData(new ImageData(data,N,N),0,0);ctx.drawImage(grid,0,0,W,W);
    }
    text('counter',({rgb:white?'Balanced':'Colour',h:'Haematoxylin',e:'Eosin',edge:'Edges'})[layer]);
  }
  for(const btn of $('layers').children)btn.onclick=()=>displayLayer(btn.dataset.view);
  for(const kind of ['H','E'])$('view'+kind).onclick=()=>{
    displayLayer(kind.toLowerCase());jump(field);
  };
  function report(){
    const {q,shares}=frame,isDemo=current.kind==='demo';
    const list=[...q.stop,...q.warn];
    const status=isDemo?'Practice grid':q.stop.length?'Recapture or reframe':q.warn.length?'Check before measuring':'No warning triggered';
    text('qualityTitle',status);
    text('qualityHint',isDemo?'Simulation · No optical scale implied.':status+' · '+(list[0]||'Confirm focus and stain by eye.'));
    $('qualityHint').className=list.length&&!isDemo?'care':'';
    text('qualityAdvice',isDemo?'Use the Measure panel to practise with this known scale.':list.join(' ')||'Check the sampled circle for a clear boundary and even light.');
    stats('quality',[['Focus score',fmt(q.focus)],['Contrast · SD',fmt(q.sd)],['Near black',pct(q.black)],['Near white',pct(q.white)]]);
    stats('texture',[['Entropy',fmt(q.entropy,2)+' bits'],['Local contrast',fmt(q.contrast,2)],['Homogeneity',fmt(q.homogeneity,2)],
      ['Alignment',fmt(q.coherence,2)],['Line direction',q.angle===null?'Mixed':fmt(q.angle)+'°'],['Quadrant spread',fmt(q.spread)]]);
    $('heInfo').hidden=prep()!=='he';
    if(prep()==='he')for(const k of ['H','E'])
      $('preview'+k).getContext('2d').putImageData(new ImageData(HF.layer(frame,k.toLowerCase()),N,N),0,0);
    $('values').replaceChildren();$('stack').replaceChildren();
    shares.forEach((v,i)=>{
      const swatch=el('i'),bar=el('span'),value=el('div');
      swatch.style.background=bar.style.background=['#684387','#da7797','#faf5ee','#8a9e97'][i];
      bar.style.width=v*100+'%';
      value.append(swatch,['Blue / violet','Pink / red','Pale','Other'][i]+' '+pct(v));
      $('stack').append(bar);$('values').append(value);
    });
    $('whiteReset').hidden=!white;
    text('whiteInfo',white?'Neutral balance active. Undo to return to the original colours.':
      'Optional. Pick clear glass only if you know it should be neutral. This changes the displayed colours, signal detections and matching.');
    $('findSpots').disabled=!!q.stop.length||isDemo;
  }
  function rerender(){
    cleanTraces();region=null;edits=[];marksVisible=true;
    if(decisions.some(Boolean))setTopic($('topic').value);
    if(current)refreshImage();
    showTools(pane,false);
  }
  function setToolCopy(){
    if(!current)return;
    const notes={centre:'Tap to centre and zoom. Changing the crop resets marks and traces.',
      white:'Tap a bright, neutral area of clear glass. Tap the tool again to cancel.',
      ruler:'Tap both ends of a known interval or a feature. A third tap starts a new line.',
      cell:'Tap the cell boundary in order. The white line closes automatically.',
      nucleus:'Tap inside the cell along the nuclear border. The yellow line closes automatically.',
      edit:'Tap inside the dashed circle to add a point or remove the nearest mark.',
      view:'Crop changes reset annotations. Use Inspect to centre a new view.'};
    text('note',notes[tool]);
    $('marks').setAttribute('aria-label',notes[tool]+' Arrow keys move the cursor. Enter places a point.');
    for(const btn of $('drawModes').children)pressed(btn,tool===btn.id);
    pressed($('editSpot'),tool==='edit');pressed($('whitePick'),tool==='white');
    text('editSpot',tool==='edit'?'Finish editing':'Add or remove');
  }
  function selectTool(next,scroll=false){
    if(!current)return;
    tool=next;keyboard=null;setToolCopy();
    if(pane==='measure')showMeasurement();
    paint();
    if(scroll)jump(field);
  }
  function showTools(next,scroll=true){
    pane=next;
    const needs=!current&&!['identify','library'].includes(pane);
    $('welcome').hidden=!needs;
    for(const b of $('views').children){
      $(b.dataset.pane).hidden=needs||b.dataset.pane!==pane;
      pressed(b,b.dataset.pane===pane);
    }
    $('empty').hidden=!!current;
    $('controls').hidden=$('marks').hidden=$('belowField').hidden=!current;
    text('source',current?.slide?.name||(current?.kind==='demo'?'Scale practice':current?'Your field':'Field of view'));
    if(!current){text('counter','No photo');text('note','Choose a photo or try a teaching field.');}
    if(current){
      if(next==='spots'&&!region)detect();
      if(next==='spots')spotReport();
      const target=next==='spots'||next==='identify'||next==='library'?'view':
        next==='measure'?(traces.ruler.length||!traces.cell.length?'ruler':'cell'):'centre';
      selectTool(target);
    }
    renderRefs();
    if(scroll){
      if(current&&['measure','spots'].includes(next))jump(field);
      else jump($('views'));
    }
  }
  for(const b of $('views').children)b.onclick=()=>showTools(b.dataset.pane);
  $('findSpots').onclick=()=>showTools('spots');
  $('zoom').oninput=()=>{if(current)rerender();};
  $('recentre').onclick=()=>{if(current){resetCrop();rerender();}};
  $('pan').oninput=()=>{
    if(!current)return;
    const {width:w,height:h,side}=current;
    const d=side/zoom(),long=Math.max(w,h),v=(d/2+(long-d)*Number($('pan').value)/1000)/long;
    if(w>=h)fx=v;else fy=v;
    rerender();
  };
  $('prepType').onchange=()=>{
    lastPrep=prep();
    resetSpotSettings();setTopic(prep()==='film'?'white':'space');
    layer='rgb';rerender();
  };
  $('objective').onchange=()=>{
    lastObjective=objective();
    fieldScale=null;$('known').value='';text('scaleResponse','');
    if(current){showMeasurement();if(region)spotReport();paint();}
    renderRefs();
  };
  $('whitePick').onclick=()=>{
    if(!current)return;
    displayLayer('rgb');selectTool(tool==='white'?'centre':'white',true);
  };
  function setBalance(values,at){
    white=values;whiteAt=at;region=null;edits=[];layer='rgb';
    refreshImage();showTools('inspect',false);
  }
  $('whiteReset').onclick=()=>setBalance(null,null);
// Overlay in 576-pixel canvas coordinates. No annotation is fed back to
  // feature extraction. Keyboard placement is independent of CSS dimensions.
  function outline(colour,w=3){
    pen.strokeStyle='#122e31';pen.lineWidth=w+2;pen.stroke();
    pen.strokeStyle=colour;pen.lineWidth=w;pen.stroke();
  }
  function circle(x,y,r){pen.beginPath();pen.arc(x,y,r,0,Math.PI*2);}
  function cross(x,y,r){
    pen.beginPath();pen.moveTo(x-r,y);pen.lineTo(x+r,y);pen.moveTo(x,y-r);pen.lineTo(x,y+r);
  }
  function paint(){
    pen.clearRect(0,0,W,W);
    if(!current)return;
    pen.save();
    if(pane!=='measure'){
      pen.setLineDash([7,8]);circle(W/2,W/2,W*HF.roi);outline('#fff',1.3);pen.setLineDash([]);
    }
    if(pane==='spots'&&region&&marksVisible){
      for(const p of region.points){
        const x=p.x*W/N,y=p.y*W/N;
        if(p.area){circle(x,y,Math.max(4,Math.sqrt(p.area/Math.PI)*W/N));outline('#7dfbf2',1.7);}
        else{cross(x,y,8);outline('#ffed60',3);}
      }
    }
    if(pane==='measure'){
      for(const [k,c] of [['ruler','#72feff'],['cell','#fff'],['nucleus','#ffde49']]){
        const pts=traces[k];
        if(!pts.length)continue;
        pen.beginPath();pen.moveTo(...pts[0]);
        for(const p of pts.slice(1))pen.lineTo(...p);
        if(k!=='ruler'&&pts.length>2)pen.closePath();
        outline(c);
        for(const p of pts){circle(...p,5);pen.fillStyle=c;pen.fill();pen.strokeStyle='#173935';pen.lineWidth=1.7;pen.stroke();}
      }
    }
    if(fieldScale){
      const target=step(W)*W*.20,decade=10**Math.floor(Math.log10(target));
      const length=decade*(target>=5*decade?5:target>=2*decade?2:1),half=length/step(W)/2;
      pen.beginPath();pen.moveTo(W/2-half,505);pen.lineTo(W/2+half,505);outline('white',5);
      pen.font='bold 21px sans-serif';pen.textAlign='center';pen.fillStyle='white';
      pen.strokeStyle='#102e29';pen.lineWidth=4;
      const label=exact(length)+' µm';
      pen.strokeText(label,W/2,534);pen.fillText(label,W/2,534);
    }
    if(keyboard){cross(...keyboard,11);outline('#ffbb53');}
    pen.restore();
  }
  function placeAt(x,y){
    if(!current||Math.hypot(x-W/2,y-W/2)>W/2)return;
    if(tool==='centre'){
      const side=current.side/zoom();
      fx+=(x/W-.5)*side/current.width;fy+=(y/W-.5)*side/current.height;
      $('zoom').value=String(Math.max(3,zoom()));rerender();
    }else if(tool==='white'){
      const gains=HF.whitePoint(raw.data,W,x,y);
      if(!gains){text('note','That area is too dark, saturated or close to the edge. Pick clear glass or cancel.');return;}
      setBalance(gains,{x:fx*current.width+(x/W-.5)*current.side/zoom(),y:fy*current.height+(y/W-.5)*current.side/zoom()});
    }else if(tool==='edit'){
      changeSpot(x*N/W,y*N/W);
    }else if(Object.hasOwn(traces,tool)){
      const points=traces[tool];
      if(tool==='ruler'&&points.length===2)points.length=0;
      if(points.length>=100){text('note','100-point limit. Undo or clear this outline.');return;}
      points.push([x,y]);text('scaleResponse','');showMeasurement();paint();
    }
  }
  $('marks').onclick=e=>{
    const rect=$('marks').getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    keyboard=null;
    placeAt((e.clientX-rect.left)/rect.width*W,(e.clientY-rect.top)/rect.height*W);
  };
  $('marks').onkeydown=e=>{
    if(!current)return;
    if(e.key==='Escape'){keyboard=null;paint();return;}
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta&&e.key!=='Enter')return;
    e.preventDefault();keyboard??=[W/2,W/2];
    if(e.key==='Enter')placeAt(...keyboard);
    else{
      const next=keyboard.map((x,i)=>x+delta[i]*(e.shiftKey?10:1));
      if(Math.hypot(next[0]-W/2,next[1]-W/2)<=W/2)keyboard=next;
    }
    paint();
  };
  $('marks').onblur=()=>{keyboard=null;paint();};
  function showMeasurement(){
    if(!current)return;
    const scale=fieldScale?exact(fieldScale,4)+' µm per source pixel':'Source pixels only';
    text('unitStatus',scale+' · '+(current.kind==='demo'?'Practice ruler':lens(objective())));
    const m=geometry(),u=unit(),rows=[],line=traces.ruler;
    const value=(v,suffix='')=>exact(v,4)+suffix;
    if(line.length===2)rows.push(['Ruler length',value(HF.distance(...line)*step(W),' '+u)]);
    if(m){
      const c=m.cell;
      rows.push(['Cell area',value(c.area,' '+u+'²')],['Perimeter',value(c.perimeter,' '+u)],
        ['Maximum span',value(c.span,' '+u)],['Equal-area diameter',value(c.equivalentDiameter,' '+u)],
        ['Circularity',fmt(c.circularity,3)],['Relative span',fmt(m.relativeSpan,3)],
        ['Aspect ratio',fmt(c.aspect,2)],['Eccentricity',fmt(c.eccentricity,3)],
        ['Solidity',fmt(c.solidity,3)],['Major axis',c.orientation===null?'Unclear':fmt(c.orientation)+'°']);
      if(m.nucleus)rows.unshift(['N:C area ratio',value(m.nc)+' to 1'],['Nuclear area',value(m.nucleus.area,' '+u+'²')],
        ['Centre offset',value(m.offset,' '+u)],['Nuclear eccentricity',fmt(m.nucleus.eccentricity,3)]);
    }
    const signals=m?intensity():null;
    if(signals?.nucleusMean!=null)rows.push(['Nuclear brightness',fmt(signals.nucleusMean)],
      ['Cytoplasm brightness',fmt(signals.cytoplasmMean)],['Nuclear brightness SD',fmt(signals.nucleusSD)]);
    if(signals?.centreMinusRim!=null)rows.push(['Centre minus rim',fmt(signals.centreMinusRim)]);
    stats('metrics',rows);
    $('nucleus').disabled=!m;$('undo').disabled=!traces[tool]?.length;
    $('erase').disabled=!Object.values(traces).some(arr=>arr.length);
    let info='Select a tool and place points on the image.';
    if(tool==='ruler')info=line.length===2?'Tap again to start a new line. Only calibrate from a known length.':
      'Place two points on the image. You can use a stage micrometer to set the scale.';
    if(tool==='cell')info=m?'Cell outline closed. Add more points or choose Nucleus.':'Cell · '+traces.cell.length+' / 4 points minimum.';
    if(tool==='nucleus')info=m?.nucleus?'N:C uses the cell area minus the nuclear area as its denominator.':
      'Nucleus · '+traces.nucleus.length+' / 4 points minimum.';
    if(traces.cell.length>=4&&!m)info='Invalid cell outline. Undo a point or redraw without crossing or repeated points.';
    else if(traces.nucleus.length>=4&&!m?.nucleus)info='Invalid nucleus. Use one simple outline strictly inside the cell.';
    if(signals?.centreMinusRim!=null)info+=' A positive difference means a brighter centre. Use only on a well-spread, face-on red cell.';
    if(signals?.nucleusMean!=null)info+=' Brightness runs from 0 to 255. Compare within one preparation.';
    text('metricHint',info);
    $('applyScale').disabled=line.length!==2;
    $('removeScale').hidden=!fieldScale;
    const stored=calibrations.get(scaleKey());
    $('reuseScale').hidden=!!fieldScale||!HF.reusable(stored,{...current,objective:objective()});
    text('scaleHelp',current.kind==='demo'?'Choose Ruler. Mark the left and right end ticks labelled 0 and 100, then calibrate with 100 µm. Measure the width of the circle to check your work.':
      'Mark two ticks at least 20 original pixels apart. Enter their real separation. A known objective alone does not determine scale. To reuse a stage micrometer photo, set the objective before calibration. Only reuse if adapter, orientation, camera zoom, resolution and optics are unchanged.');
  }
  for(const b of $('drawModes').children)b.onclick=()=>selectTool(b.id,true);
  $('undo').onclick=()=>{traces[tool]?.pop();text('scaleResponse','');showMeasurement();paint();};
  $('erase').onclick=()=>{cleanTraces();selectTool('ruler');};
  function applyScale(v,message){
    fieldScale=v;text('scaleResponse',message);showMeasurement();paint();
    if(region)spotReport();
    renderRefs();
  }
  $('applyScale').onclick=()=>{
    if(!current)return;
    const known=Number($('known').value);
    const value=HF.calibrate(traces.ruler,known,current.side,zoom(),W);
    if(!value){text('scaleResponse','Check the positive length and choose ticks at least 20 original pixels apart.');return;}
    const reuse=current.kind==='photo'&&objective()!=='unknown';
    if(reuse)calibrations.set(scaleKey(),{width:current.width,height:current.height,objective:objective(),value});
    applyScale(value,reuse?'Scale set. Reuse on another field requires confirmation.':'Scale applies to this image only.');
  };
  $('reuseScale').onclick=()=>{
    const s=calibrations.get(scaleKey());
    if(!HF.reusable(s,{...current,objective:objective()}))return;
    if(confirm('Apply '+exact(s.value,4)+' µm per source pixel? Only continue for the same optical setup, phone zoom and resolution.'))
      applyScale(s.value,'Scale reused from this session.');
  };
  $('removeScale').onclick=()=>{
    if(current.kind==='photo')calibrations.delete(scaleKey());
    applyScale(null,'Scale removed. Measurements use source pixels.');
  };
function detect(manual=false){
    const delta=Number($('cut').value),minimum=Number($('minimum').value);
    const result=manual?{points:[],cut:null,dropped:0,truncated:false}:HF.segment(frame,delta,minimum);
    region={...result,delta,minimum,manual:manual||prep()==='other',initial:result.points.length};
    edits=[];marksVisible=true;
  }
  function spotReport(){
    const locked=frame.q.stop.length||current.kind==='demo';
    $('spotTools').hidden=!!locked;
    if(locked){
      text('spotInfo',current.kind==='demo'?'Use Measure for this simulated scale.':'Resolve the image quality warning in Inspect before marking.');
      return;
    }
    const name=prep()==='he'?'Haematoxylin-rich regions':'Violet regions in a blood film';
    text('spotInfo',region.manual?'Manual marking. Place points of the same type inside the dashed ring.':
      name+' · Cyan rings are candidate regions. Debris, merged cells and other structures can fool this estimate. Check each mark.');
    $('autoOptions').hidden=region.manual;
    text('cutValue',region.cut===null?'':region.cut+' / 255');
    text('hideSpot',marksVisible?'Hide marks':'Show marks');
    $('undoSpot').disabled=!edits.length;
    $('manualOnly').hidden=region.manual&&!region.points.length;
    const r=HF.spacing(region.points,frame.q.count,step(N)),u=unit();
    const rows=[['Marks in ring',r.count],['Median nearest neighbour',r.medianSpacing===null?'Need 2 marks':exact(r.medianSpacing)+' '+u]];
    if(r.medianDiameter!==null)rows.push(['Median equivalent diameter',exact(r.medianDiameter)+' '+u],
        ['Median aspect ratio',fmt(r.medianAspect,2)]);
    if(fieldScale)rows.push(['Sample area',exact(r.fieldArea/1e6)+' mm²'],['Marks / mm²',exact(1e6*r.count/r.fieldArea)]);
    stats('spotStats',region.truncated?[['Mark limit','500'],['Summary','Reframe']]:rows);
    text('spotDetail',(region.truncated?'Limit reached. Results cover the first 500 detected regions only. ':'')+
      (region.manual?'':region.initial+' initial marks. '+region.dropped+' regions excluded by size, shape or edge contact. ')+
      r.manual+' manually added. Manual points contribute to counts and spacing only. The sampled area includes blank space. These are not verified cell counts.');
  }
  function changeSpot(x,y){
    if(!region||frame.q.stop.length||Math.hypot(x-N/2,y-N/2)>N*HF.roi)return;
    const pts=region.points;
    let d=Infinity,near=-1;
    pts.forEach((p,i)=>{
      const dist=Math.hypot(x-p.x,y-p.y);
      if(dist<d&&dist<=Math.max(5,Math.sqrt((p.area||0)/Math.PI))){near=i;d=dist;}
    });
    if(near>=0)edits.push({i:near,removed:pts.splice(near,1)[0]});
    else if(pts.length<500){edits.push({i:pts.length});pts.push({x,y,area:null});}
    else{text('note','500 marks reached. Remove one before adding more.');return;}
    marksVisible=true;spotReport();paint();
  }
  $('undoSpot').onclick=()=>{
    const op=edits.pop();if(!op)return;
    if(op.removed)region.points.splice(op.i,0,op.removed);
    else region.points.splice(op.i,1);
    marksVisible=true;spotReport();paint();
  };
  $('editSpot').onclick=()=>{
    marksVisible=true;spotReport();selectTool(tool==='edit'?'view':'edit',true);
  };
  $('hideSpot').onclick=()=>{
    marksVisible=!marksVisible;spotReport();selectTool('view');jump(field);
  };
  function redetect(manual=false){
    if(!current)return;
    detect(manual);spotReport();selectTool(manual?'edit':'view',manual);
  }
  $('cut').oninput=$('minimum').onchange=()=>redetect();
  $('rerun').onclick=()=>{resetSpotSettings();redetect();};
  $('manualOnly').onclick=()=>redetect(true);

  // Literal prompts point back to guide IDs. Codes start at 1. Each string
  // lists compatible answers to a prompt. Empty strings give no evidence.
  const sets={
    space:{name:'Pale spaces in tissue',questions:[
      ['Boundary','Shared epithelial ring','Thin, flattened lining','Rim of one large cell','No continuous lining'],
      ['Nuclei','Several round nuclei around a lumen','Flattened along a border','One compressed to the edge','No consistent relationship'],
      ['Neighbourhood','Secretory acini','Companion artery or vein','Honeycomb lobules','Packed tubules near a glomerulus','Hepatic plates and sinusoids','Irregular gaps between fragments'],
      ['Contents or surface','Fuzzy brush border','Red cells','Even, open lumen','Single clear vacuole','Jagged cut edge']
    ],items:[['duct',['1','1','1','3']],['vessel',['2','2','2','23']],['adip',['3','3','3','4']],
      ['pct',['1','1','4','1']],['dct',['1','1','4','3']],['steat',['3','3','5','4']],['planes',['4','4','6','5']]]},
    white:{name:'White cells on a film',questions:[
      ['Nucleus','Several connected lobes','Usually two lobes','Mainly round, dense','Fold or kidney shape','Obscured by granules'],
      ['Cytoplasm','Very narrow rim','Broad grey-blue cuff','Pale with fine granules','Filled with coarse granules'],
      ['Most obvious clue','Deep violet granules','Red-orange granules','Clumped round chromatin','Fine chromatin with vacuoles','Thin bridges between lobes']
    ],items:[['lym',['3','1','3']],['mono',['4','2','4']],['neut',['12','3','5']],['eos',['2','4','2']],['baso',['25','4','1']]]},
    red:{name:'Red cell shapes',questions:[
      ['Contour','Round','Oval to elongated','Curved crescent','Fragment or helmet','One end tapers','Spiked'],
      ['Pallor or centre','Usual pale centre','Wider pallor','Dense throughout','Central island of colour'],
      ['Outline detail','Smooth, round outline','Two rounded ends','Long parallel sides','One rounded tip and a broad end','Two pointed ends','Irregular sharp edges','Short, even projections','Unequal, uneven projections']
    ],items:[['rbc',['1','1','1']],['sphere',['1','3','1']],['hypo',['1','2','1']],['target',['1','4','1']],
      ['ell',['2','','2']],['pencil',['2','2','3']],['tear',['5','','4']],['sickle',['3','3','5']],
      ['schisto',['4','','6']],['burr',['6','','7']],['acan',['6','','8']]]},
    gut:{name:'Digestive tract architecture',questions:[
      ['Mucosal surface','Stratified squamous','Pits above gastric glands','Villi with crypts','Flat with abundant crypts'],
      ['Deep landmark','Brunner glands','Peyer patches','Tall plicae and villi','Parietal and chief cells','Follicles around most of the wall','Parallel goblet-rich crypts','Squamous lining over layered muscle'],
      ['Additional clue','Small irregular lumen','Submucosal mucous glands','Prominent folds','Short villi','Long, straight crypts','Deep fundic glands']
    ],items:[['oes',['1','7','2']],['stomach',['2','4','6']],['duo',['3','1','2']],['jej',['3','3','3']],['ile',['3','2','4']],['colon',['4','6','5']],['appendix',['4','5','1']]]},
    organ:{name:'Organ at low power',questions:[
      ['Repeating unit','Tubular profiles','Air spaces','Follicles with homogeneous contents','Plates or cords','Acini','Lymphoid islands'],
      ['Second landmark','Glomerular tuft','Bronchiole','Pink colloid','Portal tract','Pale endocrine islets','Striated ducts','Red pulp','Subcapsular sinus'],
      ['Background','Closely packed tubules','Very thin shared septa','Cuboidal lining','Sinusoids','Secretory lobules','Blood-filled cords and sinuses','Cortex and medulla with a capsule']
    ],items:[['kidney',['1','1','1']],['lung',['2','2','2']],['thyroid',['3','3','3']],['liver',['4','4','4']],
      ['pancreas',['5','5','5']],['parotid',['5','6','5']],['spleen',['6','7','6']],['node',['6','8','7']]]}
  };
  let decisions=[];
  const selectedSet=()=>sets[$('topic').value];
  function renderClues(){
    const set=selectedSet(),out=$('suggestions'),result=HF.clues(set,decisions);
    const answered=decisions.filter(Boolean).length;
    out.replaceChildren(el('b',!answered?'Choose visible features above.':result.open?'Inconclusive · Check another feature':'Start with this guide entry'));
    if(!answered)return;
    const top=result.ranked.filter(x=>x.agree.length).slice(0,3);
    for(const v of top){
      const r=byId[v.id],card=el('div',undefined,'box');
      card.append(el('strong',r.name),el('p','Fits · '+v.agree.join(', ')));
      if(v.disagree.length)card.append(el('p','Recheck · '+v.disagree.join(', ')));
      card.append(el('p',r.trap),action('Read entry',()=>openGuide([v.id])));
      out.append(card);
    }
    if(top.length>1)out.append(action('Compare first two',()=>compare(top[0].id,top[1].id),'wide'));
    out.append(el('p','Based only on your answers. Other possibilities may be missing. Confirm on another field.','small'));
  }
  function setTopic(key){
    $('topic').value=key;const set=sets[key];
    decisions=set.questions.map(()=>0);$('questions').replaceChildren();
    set.questions.forEach(([title,...options],i)=>{
      const label=el('label',title),select=el('select');
      select.id='prompt'+i;label.htmlFor=select.id;
      ['Unsure',...options].forEach((s,k)=>{const o=el('option',s);o.value=String(k);select.append(o);});
      select.onchange=()=>{decisions[i]=Number(select.value);renderClues();};
      $('questions').append(label,select);
    });
    renderClues();
  }
  for(const [key,set] of Object.entries(sets)){
    const opt=el('option',set.name);opt.value=key;$('topic').append(opt);
  }
  $('topic').onchange=$('resetClues').onclick=()=>setTopic($('topic').value);
  setTopic('space');
function renderRefs(){
    const available=current?refs.filter(r=>HF.comparable(setup(),r)):[];
    const ready=!!describeField();
    $('clear').hidden=!current&&!pending&&!book.length&&!refs.length&&!shots.length&&!calibrations.size;
    $('record').disabled=!current||book.length>=60;
    text('count',refs.length+' / 6 references');
    text('step',!current?'Your references':available.length<2?'Build a reference set':'Compare a new field');
    text('hint',!current?'Open two or more teaching fields at matching magnification.':
      available.length+' comparable. Use the same preparation, objective and balance setting. Match the calibrated field width or use a similar digital crop if both are uncalibrated.');
    $('saveArea').hidden=!current||refs.length>=6;
    $('compareArea').hidden=!current||available.length<2;
    $('save').disabled=$('compare').disabled=!ready;
    $('references').replaceChildren();$('results').replaceChildren();
    refs.forEach((r,i)=>{
      const item=el('div',undefined,'ref'+(current&&!available.includes(r)?' noMatch':''));
      const remove=action('Remove',()=>{refs.splice(i,1);renderRefs();},'ghost');
      remove.setAttribute('aria-label','Remove '+r.name);
      item.append(r.thumb,el('span',r.name),el('small',prepName[r.prep]+' · '+lens(r.objective)),
        el('small',(r.fieldUm?exact(r.fieldUm)+' µm':fmt(r.zoom,2)+'× crop')+(r.balanced?' · Balanced':'')),remove);
      $('references').append(item);
    });
    let info='References last until reload or Clear lab. Saving a reference clears the active field. Log observations first.';
    if(current&&!ready)info=current.kind==='demo'?'The ruler simulation cannot be used for matching.':'Resolve the quality warning before matching.';
    else if(current&&(objective()==='unknown'||fieldScale===null||prep()==='other'))info='Scale or preparation unverified. Check the same lens, framing and stain by eye. '+info;
    if(refs.length>=6)info='All slots full. Remove an example to add another. '+info;
    text('refNote',info);
  }
  $('save').onclick=()=>{
    const desc=describeField();if(!desc||refs.length>=6)return;
    if(refs.some(r=>HF.comparable(r,desc)&&r.signature.every((v,k)=>v===desc.signature[k]))){
      text('refNote','This exact texture is already saved. Choose a different field.');return;
    }
    const name=$('label').value.trim()||'Field '+(sequence+1);
    if(refs.some(r=>r.name.toLowerCase()===name.toLowerCase())){text('refNote','Choose a distinct name.');return;}
    refs.push({...desc,name,thumb:snapshot(work,name)});
    stopLive();sequence++;job++;pending=false;dropShots();notice();forget();setTopic('space');showTools('library',false);
    text('refNote','Saved '+name+'. Open the next photo with the same settings.');jump($('media'));
  };
  $('method').onchange=renderRefs;
  $('compare').onclick=()=>{
    const query=describeField();if(!query)return;
    const method=$('method').value,{ranked,reason}=HF.match(query,refs,method);
    renderRefs();
    const out=$('results'),result=el('div',undefined,'box');
    if(reason==='traces')block(result,'Cell outlines needed','Use an intact traced cell on the query and every compatible reference, or choose a different comparison.');
    else if(reason==='close')block(result,'Inconclusive · close scores','The best two distances differ by less than 10% of the second. Check another field.');
    else if(reason==='conflict')block(result,'Inconclusive · features disagree','A feature differs substantially or the closest references change between texture and colour. Recheck the preparation, camera settings and tissue arrangement.');
    else if(reason==='distant')block(result,'Inconclusive · weak similarity','The smallest distance exceeds the study threshold. Add a closer reference.');
    else if(reason)block(result,'Comparison unavailable','Check the field and reference set.');
    else{
      const best=ranked[0].ref;
      $('references').children[refs.indexOf(best)].classList.add('closest');
      block(result,'Closest visual reference · '+best.name,'Unrelated tissues may share these features. Compare the actual lining, arrangement and scale before naming a tissue.');
    }
    out.append(result);
    if(ranked.length){
      const list=el('ol',undefined,'distances');
      for(const m of ranked){
        const line=el('li');
        line.append(el('b',m.ref.name+' · '+fmt(m.score,3)));
        if(method!=='texture')line.append(el('div','Texture '+fmt(m.texture,3)+' · Pattern '+fmt(m.pattern,3)+' · Colour '+fmt(m.colour,3)+
          (method==='shape'?' · Shape '+fmt(m.shape,3):''),'small'));
        list.append(line);
      }
      out.append(list,el('p','Lower distances mean closer visual features. These scores are not probabilities or diagnoses.','small'));
    }
    jump(out);
  };

  // Logged rows hold an independent numeric snapshot and a local-only thumbnail.
  // No file name, free text, image data, EXIF or timestamps in the download.
  let setCount=0,serial=0;
  function newSet(){
    const opt=el('option','Set '+(++setCount));opt.value=String(setCount);
    $('studySet').append(opt);$('studySet').value=String(setCount);
  }
  function capture(){
    const s=setup(),set=selectedSet(),z=zoom(),u=unit(),side=current.side/z;
    const coords=p=>[(fx*current.width-side/2)+p[0]*side/W,(fy*current.height-side/2)+p[1]*side/W];
    const a=frame,spots=region&&!a.q.stop.length&&current.kind!=='demo'?{
      grid:N,initial:region.initial,threshold:region.cut,minimum:region.minimum,truncated:region.truncated,
      manualOnly:region.manual,summary:region.truncated?{count:region.points.length,medianSpacing:null}:HF.spacing(region.points,a.q.count,step(N)),
      marks:region.points.map(p=>({sourceXY:coords([p.x*W/N,p.y*W/N]),manual:!p.area,
        area:p.area?p.area*step(N)**2:null,aspect:p.aspect,eccentricity:p.eccentricity,orientation:p.orientation}))
    }:null;
    return {number:++serial,set:Number($('studySet').value),origin:current.kind,example:current.slide?.id??null,
      width:current.width,height:current.height,...s,crop:[...coords([0,0]),side],shot:shotIndex<0?null:shotIndex+1,liveFrame:current.liveFrame??null,
      unit:u,micrometresPerSourcePixel:fieldScale,whiteGains:white,whitePoint:whiteAt,quality:a.q,
      colourShares:a.shares,meanH:a.meanH,meanE:a.meanE,
      lines:Object.fromEntries(Object.entries(traces).map(([k,pts])=>[k,pts.map(coords)])),
      distance:traces.ruler.length===2?HF.distance(...traces.ruler)*step(W):null,
      geometry:geometry(),brightness:intensity(),spots,
      observations:decisions.some(Boolean)?{topic:set.name,
        answers:set.questions.map((q,i)=>[q[0],decisions[i]?q[decisions[i]]:'Unsure']),
        inconclusive:HF.clues(set,decisions).open}:null};
  }
  function renderBook(){
    const n=book.length;
    text('bookLink','Notebook ('+n+')');text('bookTitle','Field notebook · '+n+' / 60');
    $('record').disabled=!current||n>=60;$('download').disabled=!n;
    $('newSet').disabled=setCount>=60;
    $('records').replaceChildren();
    const set=Number($('studySet').value);
    const shown=book.filter(b=>b.row.set===set);
    text('bookState',shown.length+' fields in this set. Export includes all '+n+' logged fields.'+(n>=60?' Remove a record to free space.':''));
    shown.forEach(b=>{
      const r=b.row,card=el('article'),u=r.unit;
      const name=r.origin==='example'?slideFor(r.example).name:r.origin==='demo'?'Ruler demo':'Teaching photo';
      card.append(b.thumb,el('span','Field '+r.number+' · '+prepName[r.prep],'mini'),el('strong',name),
        el('p',lens(r.objective)+' · '+fmt(r.zoom,2)+'× crop'),
        el('p','Focus '+fmt(r.quality.focus)+' · '+(r.quality.stop.length?'Quality warning':r.quality.warn.length?'Check image':'No flags')));
      if(r.spots)card.append(el('p',r.spots.summary.count+' marks'+(r.spots.truncated?' (truncated)':'')+
        (r.spots.summary.medianSpacing===null?'':' · '+exact(r.spots.summary.medianSpacing)+' '+u+' median spacing')));
      if(r.geometry)card.append(el('p','Cell area '+exact(r.geometry.cell.area)+' '+u+'²'+(r.geometry.nc===null?'':' · N:C '+fmt(r.geometry.nc,2))));
      if(r.distance!==null)card.append(el('p','Ruler '+exact(r.distance)+' '+u));
      if(r.observations){
        const d=el('details');d.append(el('summary',r.observations.topic));
        for(const [prompt,value] of r.observations.answers)d.append(el('p',prompt+' · '+value));
        card.append(d);
      }
      const del=action('Remove field '+r.number,()=>{
        if(!confirm('Remove this record from the local notebook?'))return;
        book.splice(book.indexOf(b),1);renderBook();renderRefs();
      },'ghost');
      card.append(del);$('records').append(card);
    });
  }
  $('record').onclick=()=>{
    if(!current||book.length>=60)return;
    const row=capture();book.push({row,thumb:snapshot(work,'Field '+row.number)});
    renderBook();$('book').open=true;jump($('bookTitle'));
  };
  $('bookLink').onclick=()=>{$('book').open=true;jump($('bookTitle'));};
  $('studySet').onchange=renderBook;
  $('newSet').onclick=()=>{newSet();renderBook();};
  function exportData(){
    return {version:'0.4',purpose:'Education only. Spot marks are unverified.',
      coordinates:'Top-left origin in decoded source pixels. Crop is left, top, side. Geometry centroids are crop-relative in the field unit. Areas use the squared unit.',
      colourOrder:['blue-violet','pink-red','pale','other'],circleRadiusFraction:HF.roi,records:book.map(b=>b.row)};
  }
  $('download').onclick=()=>{
    if(!book.length)return;
    saveJson('notebook',exportData());
  };
  function resetBook(){
    book.length=0;setCount=serial=0;$('studySet').replaceChildren();newSet();renderBook();
  }
  $('clear').onclick=()=>{
    if(!confirm('Clear this photo lab, including traces, reference fields, saved scales and all notebook entries?'))return;
    stopLive();job++;pending=false;lastPrep='other';lastObjective='unknown';dropShots();
    refs.length=sequence=0;calibrations.clear();forget();resetBook();setTopic('space');
    $('book').open=false;notice();showTools('inspect',false);jump($('media'));
  };
  resetBook();
// Optional camera, started by an explicit tap. Captures are individual
  // still frames. The track is stopped whenever the lab loses visibility.
  const video=$('liveVideo');
  let stream=null,interval=null,timeout=null,liveTicket=0,lastTime=-1,previous=null,burst=null;
  const preview=canvas(N).getContext('2d',{willReadFrequently:true});
  const dispose=s=>s?.getTracks().forEach(t=>t.stop());
  function stopLive(info=''){
    ++liveTicket;
    clearInterval(interval);clearTimeout(timeout);interval=timeout=null;
    dispose(stream);stream=null;video.srcObject=null;
    $('liveStage').hidden=$('liveReadout').hidden=$('stopLive').hidden=$('burstLive').hidden=true;
    $('startLive').hidden=false;
    text('liveReadout','');text('liveStatus',info);
    burst=previous=null;lastTime=-1;preview.clearRect(0,0,N,N);
  }
  function readLive(){
    const w=video.videoWidth,h=video.videoHeight,d=Math.min(w,h),now=video.currentTime;
    if(!stream||video.readyState<2||d<128||now===lastTime)return;
    lastTime=now;
    preview.drawImage(video,(w-d)/2,(h-d)/2,d,d,0,0,N,N);
    const {q,lum,m}=HF.analyse(preview.getImageData(0,0,N,N).data,N,'other',d);
    let change=0;
    if(previous)for(let i=0;i<m.length;i++)if(m[i])change+=Math.abs(previous[i]-lum[i]);
    const delta=previous?fmt(change/q.count):'—';previous=lum;
    text('liveReadout','Focus '+fmt(q.focus,0)+'  ·  Frame change '+delta+'  ·  '+(q.stop[0]||q.warn[0]||'Check focus by eye'));
    $('burstLive').disabled=!!burst;
    if(!burst)return;
    if(burst.size!==w+'x'+h){
      clearTimeout(timeout);burst=null;text('liveStatus','Frame size changed. Hold the phone still and try again.');return;
    }
    burst.count++;
    if(!q.stop.length&&q.focus>burst.focus){
      const shot=canvas(w,h);shot.getContext('2d').drawImage(video,0,0,w,h);
      burst.frame=shot;burst.focus=q.focus;burst.selected=burst.count;
    }
    text('liveStatus','Sampling frame '+burst.count+' / 5. Hold steady.');
    if(burst.count===5){
      clearTimeout(timeout);
      const result=burst;burst=null;
      if(!result.frame){
        text('liveStatus','All five frames triggered warnings. Refocus or check lighting before another attempt.');return;
      }
      stopLive('Camera off. Selected frame '+result.selected+' of 5.');
      dropShots();notice();
      initField(result.frame,{kind:'photo',width:w,height:h,liveFrame:result.selected});
    }
  }
  $('startLive').onclick=async()=>{
    if(!navigator.mediaDevices?.getUserMedia){
      text('liveStatus','Live camera unavailable here. Use Take photo or Open photos, or run the app in a supported secure browser context.');return;
    }
    ++job;pending=false;notice();
    const ticket=++liveTicket;
    $('startLive').hidden=true;$('stopLive').hidden=false;
    text('liveStatus','Waiting for camera permission…');
    try{
      const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{
        facingMode:{ideal:'environment'},width:{ideal:1920,max:3072},height:{ideal:1080,max:3072}}});
      if(ticket!==liveTicket||document.hidden||!$('live').open){
        dispose(s);if(ticket===liveTicket)stopLive();return;
      }
      stream=s;video.muted=true;video.srcObject=s;
      $('liveStage').hidden=false;
      const track=s.getVideoTracks()[0];
      if(track)track.onended=()=>{if(ticket===liveTicket)stopLive('Camera stopped. Use Open photos if access is unavailable.');};
      await video.play();
      if(ticket!==liveTicket)return;
      $('burstLive').hidden=false;$('burstLive').disabled=true;
      $('liveReadout').hidden=false;
      text('liveStatus','Focus is relative. A smaller frame change means more similar consecutive frames. Capture replaces the current field.');
      interval=setInterval(()=>{
        try{readLive();}catch{stopLive('Preview unavailable. Use Take photo or Open photos.');}
      },220);
    }catch{
      if(ticket===liveTicket)stopLive('No camera access. Use Take photo or Open photos. You can check camera permissions in your browser.');
    }
  };
  $('burstLive').onclick=()=>{
    if(!stream||burst)return;
    burst={count:0,focus:-1,frame:null,size:video.videoWidth+'x'+video.videoHeight};
    $('burstLive').disabled=true;
    timeout=setTimeout(()=>{if(burst)stopLive('Camera stalled. Use Take photo or Open photos.');},8000);
  };
  $('stopLive').onclick=()=>stopLive('Camera off.');
  $('live').ontoggle=()=>{if(!$('live').open)stopLive();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopLive();});
  window.addEventListener('pagehide',()=>stopLive());

  function activate(){
    if(first){first=false;showTools('inspect',false);sample('steat');return;}
    if(current)displayLayer(layer);
    showTools(pane,false);
  }
  function suspend(){stopLive();job++;pending=false;notice();}
  $('sendScan').onclick=()=>{
    if(!current||current.kind==='demo')return notice('Open a photo or teaching field to scan it.');
    scanDesk.fromLab(current.image,prep(),objective(),current.slide?.id,current.width,current.height);
  };
  return {activate,suspend,sample,stopLive};
})();

function setMode(next){
  if(next===mode)return;
  mode=next;
  const own=mode==='own';
  pressed($('own'),own);pressed($('practice'),!own);
  for(const id of ['media','setup','labTools','belowField','book','methods'])$(id).hidden=!own;
  $('quiz').hidden=own;
  $('title').textContent=own?'Photo lab':'Match the pattern';
  $('intro').textContent=own?'Check the field, measure a feature and compare your observations.':'Compare the field by eye, then check the original texture matcher.';
  if(own)photoLab.activate();
  else{photoLab.suspend();practiceRound();}
}
$('practice').onclick=()=>setMode('practice');
$('own').onclick=()=>setMode('own');
