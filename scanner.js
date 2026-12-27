// HistoField scan workspace. Full photos stay local. The stage grid holds file handles,
// measurements and small linked previews, never an array of full-resolution canvases.
const scanDesk=(()=>{
  'use strict';
  const core=ScanCore;
  const canvas=(w,h=w)=>{const c=el('canvas');c.width=w;c.height=h;return c;};
  const tileCanvas=canvas(1),tileCtx=tileCanvas.getContext('2d',{willReadFrequently:true});
  const chip=canvas(28),chipCtx=chip.getContext('2d',{willReadFrequently:true});
  const map=$('overview'),ctxMap=map.getContext('2d');
  const preview=canvas(1);
  const crop=$('detailCrop'),ctxCrop=crop.getContext('2d');
  const glass=$('highView');
  const lenses=[4,10,20,40,60,100];
  const names=['Neutrophil','Lymphocyte','Monocyte','Eosinophil','Basophil'];
  const byName={Basophil:'baso',Eosinophil:'eos',Lymphocyte:'lym',Monocyte:'mono',Neutrophil:'neut'};
  const units=v=>v==='unknown'?'Unknown power':v+'×';
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
  const option=(value,name)=>{const o=el('option',name);o.value=value;return o;};
  const msg=(id,s)=>{$(id).textContent=s;};
  function alertUser(s=''){
    msg('scanAlert',s);$('scanAlert').hidden=!s;
    if(s)$('scanAlert').scrollIntoView({block:'nearest'});
  }
  const allSources=['blood',...slides.filter(s=>s.id!=='blood').map(s=>s.id)];
  $('scanSample').append(option('','Choose an example'),...allSources.map(id=>option(id,slideFor(id).name)));
  for(const id of ['rowCount','colCount']){
    for(let n=1;n<=8;n++)$(id).append(option(n,n));
    $(id).value=id==='rowCount'?'3':'4';
  }

  let stage=false,single=null,grid=core.route(3,4),slot=0,photo=null;
  let job=0,loading=false,running=false,pauseFlag=false,overlay=true,pinning=false;
  let selected=null,tileIndex=0,tilePoint=null,onHigher=false,linkJob=0;
  let blue=[],red=[],cursor=0,filter='main';
  const field=()=>stage?grid[slot].field:single;
  function assign(item){if(stage)grid[slot].field=item;else single=item;}
  const surveyed=()=>field()?.complete===true;
  const completed=()=>stage?grid.map(g=>g.field).filter(f=>f?.complete):surveyed()?[field()]:[];
  const hasWork=f=>f&&(f.complete||f.tiles.some(t=>t.done));
  const allowChange=f=>!hasWork(f)||confirm('Replace this field and its review marks? Export first if you need a copy.');
  function cancel(){
    job++;linkJob++;running=loading=pauseFlag=false;
    tileCanvas.width=tileCanvas.height=1;
    blue=[];red=[];cursor=0;
  }
  function resetView(){
    preview.width=preview.height=1;
    linkJob++;selected=tilePoint=null;tileIndex=0;onHigher=pinning=false;overlay=true;filter='main';
    msg('actionNotice','');$('closeup').open=false;alertUser();
  }
  function readPhoto(input){
    return new Promise((resolve,reject)=>{
      const file=typeof input!=='string',im=new Image();
      if(file&&(!['image/jpeg','image/png','image/webp'].includes(input.type)||input.size>40*1024*1024)){
        reject(Error('Choose JPEG, PNG or WebP up to 40 MB.'));return;
      }
      const src=file?URL.createObjectURL(input):input;
      const cleanup=()=>{if(file)URL.revokeObjectURL(src);};
      im.onerror=()=>{cleanup();reject(Error('That photo could not be opened. Try a JPEG or PNG.'));};
      im.onload=()=>{
        cleanup();
        if(Math.min(im.width,im.height)<128||im.width*im.height>32000000||Math.max(im.width,im.height)>16000){
          reject(Error('Use a photo at least 128 px on each side, up to 32 MP and 16,000 px per side.'));return;
        }
        try{
          const c=canvas(1).getContext('2d');c.drawImage(im,0,0,1,1);c.getImageData(0,0,1,1);
          resolve(im);
        }catch{reject(Error('This browser restricts local images. Open the portable file or choose your own photo.'));}
      };
      im.src=src;
    });
  }
  // A low-resolution pixel signature catches exact repeats. It makes no registration claim.
  function signature(im){
    const c=canvas(18,12).getContext('2d');
    c.drawImage(im,0,0,18,12);
    const a=c.getImageData(0,0,18,12).data;
    return Array.from(a).join(',');
  }
  function fresh(source,im,mode,obj,sampleId,origin){
    return {source,sampleId,origin,width:im.width,height:im.height,mode,obj,
      tiles:core.plan(im.width,im.height),items:[],history:[],complete:false,signature:signature(im)};
  }
  async function load(source,{id=null,mode=null,obj=null,origin='photo',restore=false,replace=false}={}){
    if(!restore&&!replace&&!allowChange(field())){sync();return;}
    cancel();const ticket=job;loading=true;sync();alertUser();
    try{
      const im=source instanceof HTMLCanvasElement?source:await readPhoto(source);
      if(ticket!==job)return;
      if(!restore){
        const f=fresh(source,im,mode||$('scanPrep').value,obj||$('scanLens').value,id,origin);
        if(stage){
          const dup=grid.find((g,i)=>i!==slot&&g.field?.signature===f.signature);
          if(dup)throw Error('This appears to repeat field '+dup.n+'. Capture the next stage position.');
        }
        assign(f);
      }
      photo=im;resetView();
      const active=field();
      if(active){
        const match=await PatternView.start($('scanPattern'),im);
        if(ticket!==job||field()!==active)return;
        if(match){
          active.automatic=match;
          if(!restore&&!mode)active.mode=match.workflow==='film'?'film':'tissue';
        }
      }
    }catch(e){if(ticket===job)alertUser(e.message);}
    finally{if(ticket===job){loading=false;sync();}}
  }
  function moveToSingle(){
    if(running||loading){
      showTab('scan');alertUser('Finish the current scan or cancel it before opening another field.');return false;
    }
    if(!allowChange(single))return false;
    if(stage){cancel();stage=false;photo=null;single=null;resetView();}
    showTab('scan');return true;
  }
  async function sample(id,initial=false){
    if(!initial&&!moveToSingle()){sync();return;}
    const s=slideFor(id);if(!s)return;
    return load(s.file,{id,mode:id==='blood'?'film':'tissue',obj:'unknown',origin:'example',replace:true});
  }
  function fromLab(image,prep,obj,id,w,h){
    if(!moveToSingle())return;
    const copy=canvas(image.width,image.height);
    copy.getContext('2d').drawImage(image,0,0);
    load(copy,{id,mode:prep==='film'?'film':'tissue',obj,origin:w===copy.width&&h===copy.height?'lab':'lab-preview',replace:true});
  }
  function switchView(isGrid,index=slot){
    if(running||loading)return;
    cancel();resetView();stage=isGrid;slot=index;photo=null;
    if(field())return load(field().source,{restore:true});
    else sync();
  }
  function drawStage(){
    $('stagePlan').hidden=!stage;
    pressed($('stageMode'),stage);pressed($('oneMode'),!stage);
    $('stageMode').disabled=$('oneMode').disabled=running||loading;
    if(!stage)return;
    const cols=1+Math.max(...grid.map(g=>g.col)),rows=1+Math.max(...grid.map(g=>g.row));
    const area=$('gridSlots');area.style.gridTemplateColumns='repeat('+cols+',minmax(0,1fr))';
    const buttons=grid.map((g,i)=>{
      const done=g.field?.complete;
      const b=action(g.n+(done?' ✓':g.field?' •':''),()=>{if(i!==slot)switchView(true,i);},done?'done':'');
      b.disabled=running||loading;b.style.gridArea=(g.row+1)+' / '+(g.col+1);
      b.setAttribute('aria-label','Field '+g.n+', row '+(g.row+1)+', column '+(g.col+1)+(done?', scanned':g.field?', loaded':', missing'));
      pressed(b,i===slot);return b;
    });
    area.replaceChildren(...buttons);
    const count=completed().length,g=grid[slot],next=grid[slot+1];
    const dir=!next?'End of route':next.row>g.row?'Move down next':next.col>g.col?'Move right next':'Move left next';
    msg('gridMessage','Field '+g.n+' · row '+(g.row+1)+', column '+(g.col+1)+' · '+dir);
    const all=completed().flatMap(f=>f.items),stats=core.tally(all);
    const counts=Object.entries(stats.labels).map(([name,n])=>name+' '+n).join(' · ');
    msg('stageLabels',counts);$('stageLabels').hidden=!counts;
    msg('stageCounts',count+' of '+(cols*rows)+' positions scanned · '+stats.labelled+' labels across photos · '+(grid.length-count)+' gaps. Check for repeated cells in neighbouring photos.');
    const back=all.filter(core.revisit).length;
    $('stageBack').hidden=!back;$('stageBack').disabled=running||loading;
    msg('stageBack','Revisit ('+back+')');
    $('nextSlot').disabled=count===grid.length||running||loading;
    $('makeGrid').disabled=running||loading;
  }
  $('stageMode').onclick=()=>{if(!stage)switchView(true);};
  $('oneMode').onclick=()=>{if(stage)switchView(false);};
  $('makeGrid').onclick=()=>{
    if(grid.some(g=>g.field)&&!confirm('Start another grid? All fields in the current grid will be cleared.'))return;
    grid=core.route(+$('rowCount').value,+$('colCount').value);switchView(true,0);
  };
  $('nextSlot').onclick=()=>{
    for(let j=1;j<=grid.length;j++){
      const pos=(slot+j)%grid.length;
      if(!grid[pos].field?.complete){
        if(pos===slot)alertUser('This position still needs a scan.');
        else switchView(true,pos);
        return;
      }
    }
  };
  function fileControl(id,handler){
    $(id).onchange=e=>{
      const f=e.target.files?.[0];e.target.value='';
      if(f)handler(f);
    };
  }
  fileControl('scCamera',f=>load(f));fileControl('scFile',f=>load(f));
  $('scanSample').onchange=()=>{if($('scanSample').value)sample($('scanSample').value);else sync();};
  function updateSetup(){
    if(field()&&!surveyed()){
      field().mode=$('scanPrep').value;field().obj=$('scanLens').value;
    }
    const low=['4','10','20'].includes($('scanLens').value);
    msg('modeHelp',low?'Survey at low power. Link a closer photo to review details.':
      $('scanPrep').value==='film'?'Review prominent violet profiles and red cell outlines. Open the RBC map to check individual centres.':
      'Look for large areas of stain and patches with poor detail. Inspect those areas at higher power.');
  }
  $('scanPrep').onchange=$('scanLens').onchange=updateSetup;
  const tileName=(t,f)=>'Tile '+t.n+' / '+f.tiles.length+(t.checked?' ✓':'');
  function sync(){
    if(!photo)PatternView.clear($('scanPattern'));
    const f=field(),done=surveyed()&&!!photo&&!loading;
    drawStage();
    const busy=running||loading;
    $('openCheck').disabled=busy;
    $('quickCases').hidden=stage;
    for(const b of $('quickCases').children)b.disabled=busy;
    $('sampleChooser').hidden=stage;
    $('scanSetup').hidden=done;$('scReview').hidden=!done;
    $('scanSample').value=f?.sampleId||'';
    if(f){$('scanPrep').value=f.mode;$('scanLens').value=f.obj;}
    updateSetup();
    for(const id of ['scFile','scCamera','scanSample','scanPrep','scanLens'])$(id).disabled=busy;
    $('runScan').disabled=!photo||loading;
    $('stopScan').hidden=!running;
    msg('runScan',running?(pauseFlag?'Resume scan':'Pause'):loading?'Opening…':'Start scan →');
    msg('setupTitle',stage?'Stage position '+(slot+1):'Select a field');
    msg('changeField',stage?'Replace photo':'New image');
    msg('fieldName',stage?'Stage field '+(slot+1):f?.sampleId?slideFor(f.sampleId).name:f?.origin?.startsWith('lab')?'Photo lab field':f?.origin?.startsWith('teaching')?'Teaching example':f?'Your image':'Field map');
    msg('mapInfo',f?f.width+' × '+f.height+' px':'');
    $('mapEmpty').hidden=!!photo;
    $('scExport').disabled=!completed().length||busy;
    $('scClear').disabled=busy;
    $('mapActions').hidden=!done;$('sweep').hidden=!done;
    $('scanWork').classList.toggle('hasSource',!!photo);
    msg('sourceCredit','');
    if(f?.sampleId)credit($('sourceCredit'),slideFor(f.sampleId));
    if(f?.origin==='lab-preview')$('sourceCredit').append(' Scanning the lab preview. Open the original in Scan for full resolution.');
    if(done){
      $('tilePick').replaceChildren(...f.tiles.map(t=>option(t.n-1,tileName(t,f))));
      if(!selected)selected=f.items.find(p=>!secondary(p)&&!p.decision)||f.items[0]||null;
      if(selected&&secondary(selected))filter=selected.kind==='centre'?'rbc':'small';
      if(!selected)tilePoint=tileCentre(f.tiles[tileIndex]);
      renderReview();
    }else{
      $('fieldTotals').hidden=true;
      msg('tapHint','Coverage measures the pixels processed in this image. A scan can miss cells.');
      draw();
    }
  }
  function resetField(){
    const f=field();if(!f||!allowChange(f))return;
    cancel();resetView();
    if(stage){assign(null);photo=null;}
    else assign({...fresh(f.source,photo,f.mode,f.obj,f.sampleId,f.origin),automatic:f.automatic});
    sync();
  }
  $('changeField').onclick=resetField;
  $('scClear').onclick=()=>{
    if((single||grid.some(g=>g.field))&&!confirm('Clear the scan image, stage grid, linked photos and review labels? The photo lab is separate.'))return;
    cancel();resetView();photo=single=null;
    for(const c of [crop,chip,glass])c.getContext('2d').clearRect(0,0,c.width,c.height);
    $('labelTotals').replaceChildren();$('scStats').replaceChildren();$('tilePick').replaceChildren();
    $('scanPrep').value='film';$('scanLens').value='unknown';grid=core.route(+$('rowCount').value,+$('colCount').value);slot=0;sync();
    msg('fieldName','Choose an image');
  };
  function measureTile(t,image,mode,violet,reds){
    tileCanvas.width=t.width;tileCanvas.height=t.height;
    tileCtx.fillStyle='white';tileCtx.fillRect(0,0,t.width,t.height);
    tileCtx.drawImage(image,t.left,t.top,t.width,t.height,0,0,t.width,t.height);
    const data=tileCtx.getImageData(0,0,t.width,t.height).data;
    const result=core.measure(data,t,mode);
    for(const p of result.blueRegions)violet.push(p);
    for(const p of result.reds)reds.push(p);
    t.q=result.q;t.done=true;
  }
  function advance(ticket){
    if(ticket!==job||!running||pauseFlag)return;
    const f=field();
    try{
      if(cursor===f.tiles.length){compareProfiles(ticket);return;}
      measureTile(f.tiles[cursor++],photo,f.mode,blue,red);
      if(blue.length+red.length>180000)throw Error('Too many profiles to review safely on a phone. Divide the image into smaller fields.');
      if(cursor===f.tiles.length){
        const result=core.select(f.tiles,f.mode,blue,red);
        Object.assign(f,result);
        f.items.forEach((p,i)=>p.id=i+1);
        f.compared=0;
        draw();compareProfiles(ticket);
        return;
      }
      draw();requestAnimationFrame(()=>advance(ticket));
    }catch(e){discardRun();alertUser(e.message);}
  }
  function discardRun(){
    cancel();const f=field();if(f){f.tiles=core.plan(f.width,f.height);f.items=[];f.compared=0;f.complete=false;}sync();
  }
  let elapsed=0,started=0;
  function pause(){
    if(!running||pauseFlag)return;
    elapsed+=performance.now()-started;
    pauseFlag=true;job++;sync();
  }
  $('runScan').onclick=()=>{
    if(!photo||loading)return;
    if(running&&!pauseFlag){pause();return;}
    alertUser();
    if(!running){cursor=0;blue=[];red=[];running=true;overlay=true;elapsed=0;}
    started=performance.now();
    pauseFlag=false;const ticket=++job;sync();requestAnimationFrame(()=>advance(ticket));
  };
  $('stopScan').onclick=discardRun;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  // Keep a full-photo map on screen while the native tiles are inspected separately.
  const tileCentre=t=>({x:t.x+t.w/2,y:t.y+t.h/2,tile:t.n,whole:true,
    reason:'Tile '+t.n,kind:'area',span:Math.max(t.w,t.h)});
  function draw(){
    const f=field();
    msg('scOverlay',overlay?'Hide map':'Show map');pressed($('scOverlay'),overlay);
    $('scOverlay').disabled=!f;
    const cover=core.coverage(f?.tiles||[]);
    msg('coverage',cover.percent+'%');$('scFill').style.width=cover.percent+'%';
    const status=loading?'Opening photo…':!f?'Waiting for image':running?(pauseFlag?'Paused · ':'Scanning · ')+cover.done+' / '+cover.total+' tiles':
      f.complete?cover.done+' / '+cover.total+' tiles · '+(f.elapsedMs/1000).toFixed(2)+' s · '+units(f.obj):cover.total+' tiles · ready to scan';
    msg('scanStatus',status);
    if(!photo||!f){map.width=920;map.height=480;return;}
    const zoom=Math.min(1140/f.width,980/f.height);
    const w=Math.round(zoom*f.width),h=Math.round(zoom*f.height);
    if(map.width!==w||map.height!==h){map.width=w;map.height=h;}
    const c=ctxMap,unit=Math.max(1.3,w/540);
    // Resample once per photo, then redraw just the overlay at each tile.
    if(preview.width!==w||preview.height!==h){
      preview.width=w;preview.height=h;
      const base=preview.getContext('2d');
      base.fillStyle='#fff';base.fillRect(0,0,w,h);base.drawImage(photo,0,0,w,h);
    }
    c.drawImage(preview,0,0);
    if(!overlay)return;
    const current=selected||tilePoint;
    const at=running?Math.min(f.tiles.length-1,Math.max(0,cursor-1)):current?current.tile-1:-1;
    for(const t of f.tiles){
      const x=t.x*zoom,y=t.y*zoom,tw=t.w*zoom,th=t.h*zoom;
      if(t.done&&!f.complete){c.fillStyle='rgba(0,115,83,.26)';c.fillRect(x,y,tw,th);}
      c.lineWidth=unit*.65;c.strokeStyle='rgba(8,44,39,.45)';c.strokeRect(x,y,tw,th);
      if(t.checked){
        c.fillStyle='#103e37';c.fillRect(x+3*unit,y+3*unit,9*unit,9*unit);
        c.fillStyle='#96f0cb';c.fillRect(x+5*unit,y+5*unit,5*unit,5*unit);
      }
      if(t.n-1===at){
        c.lineWidth=2*unit;c.strokeStyle='#ffe493';
        c.strokeRect(x+unit,y+unit,tw-2*unit,th-2*unit);
      }
    }
    if(!f.complete){
      const firstRow=f.tiles.filter(p=>p.row===0).length;
      const mid=t=>[(t.x+t.w/2)*zoom,(t.y+t.h/2)*zoom];
      const r=Math.max(3,Math.min(6*unit,f.tiles[0].w*zoom/9));
      c.lineJoin=c.lineCap='round';
      for(const [stroke,weight] of [['rgba(7,47,41,.83)',3.2],['#eefff7',1.45]]){
        c.beginPath();f.tiles.forEach((t,i)=>{const [x,y]=mid(t);if(i)c.lineTo(x,y);else c.moveTo(x,y);});
        c.strokeStyle=stroke;c.lineWidth=weight*unit;c.stroke();
      }
      for(let i=0;i<f.tiles.length;i++){
        const t=f.tiles[i],[x,y]=mid(t);
        c.beginPath();c.arc(x,y,i?r*.74:r*1.7,0,Math.PI*2);
        c.fillStyle=i===at?'#ffb642':t.done?'#51ce9a':'#104e41';c.fill();
        c.lineWidth=unit;c.strokeStyle='#e9fff6';c.stroke();
        if(!i){c.font='bold '+(r*2.2)+'px sans-serif';c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.fillText('1',x,y+.5);}
        if(i&&f.tiles[i-1].row===t.row&&f.tiles[i-1].col===(t.row%2?firstRow-1:0)){
          const dir=t.row%2?-1:1,dx=x-dir*t.w*zoom*.47;
          c.beginPath();c.moveTo(dx-dir*r,y-r);c.lineTo(dx,y);c.lineTo(dx-dir*r,y+r);
          c.strokeStyle='#103f35';c.lineWidth=2.2*unit;c.stroke();c.strokeStyle='white';c.lineWidth=1.15*unit;c.stroke();
        }
      }
      return;
    }
    for(const p of [...visibleItems(),...(current?[current]:[])]){
      if(p.decision==='Dismissed'&&!p.flagged&&p!==current)continue;
      const x=p.x*zoom,y=p.y*zoom,r=clamp((p.span||24)*zoom*.7,6*unit,20*unit);
      const chosen=p===current;
      if(!chosen&&p.kind==='centre'&&!p.flagged){
        c.beginPath();c.arc(x,y,clamp(p.span*zoom*.12,1.45*unit,3.2*unit),0,Math.PI*2);
        c.fillStyle=p.decision?'#75ffd1':'#ffdc78';c.fill();
        c.lineWidth=unit*.8;c.strokeStyle='#143931';c.stroke();continue;
      }
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);
      c.lineWidth=(chosen?4:2.6)*unit;c.strokeStyle='rgba(11,42,38,.95)';c.stroke();
      c.lineWidth=(chosen?2.5:1.4)*unit;c.strokeStyle=chosen?'#fff':p.flagged?'#7deaff':p.decision?'#6ef3bd':'#ffbd58';c.stroke();
      if(chosen){
        c.fillStyle='#113b34';c.beginPath();c.arc(x,y-r,8*unit,0,Math.PI*2);c.fill();
        c.fillStyle='white';c.font='bold '+(10*unit)+'px sans-serif';c.textAlign='center';c.textBaseline='middle';
        c.fillText(p.id?'•':'+',x,y-r);
      }
    }
  }
  function pointer(e,c,w,h){
    const rect=c.getBoundingClientRect(),z=Math.min(rect.width/w,rect.height/h);
    const x=Math.floor((e.clientX-rect.left-(rect.width-z*w)/2)/z);
    const y=Math.floor((e.clientY-rect.top-(rect.height-z*h)/2)/z);
    return x>=0&&x<w&&y>=0&&y<h?{x,y,z}:null;
  }
  function userPin(x,y){
    const f=field(),tile=f.tiles.find(t=>core.owns(t,x,y));
    if(!tile)return;
    const same=f.items.find(p=>p.kind!=='quality'&&Math.hypot(p.x-x,p.y-y)<4);
    if(same){filter=same.kind==='centre'?'rbc':'all';choose(same);msg('actionNotice','Opened the existing mark at this point.');return;}
    const p={id:f.items.length+1,x,y,tile:tile.n,span:Math.max(20,Math.min(100,Math.round(Math.min(f.width,f.height)/20))),
      kind:'manual',reason:'Manual pin'};
    f.items.push(p);filter='manual';choose(p);
  }
  map.onclick=e=>{
    const f=field();if(!surveyed())return;
    const pos=pointer(e,map,f.width,f.height);if(!pos)return;
    const {x,y,z}=pos;
    if(pinning){userPin(x,y);return;}
    let best=null,dist=Infinity;
    if(overlay)for(const p of visibleItems()){
      const d=Math.hypot(p.x-x,p.y-y)*z;
      if(d<dist&&d<Math.max(13,Math.min(p.span*z,26))){dist=d;best=p;}
    }
    if(best)choose(best);
    else{
      const tile=f.tiles.find(t=>core.owns(t,x,y));
      if(tile)choose(null,{...tileCentre(tile),whole:false,x,y});
    }
  };
  $('scOverlay').onclick=()=>{overlay=!overlay;draw();};
  function setPin(on){
    pinning=on;pressed($('pinMode'),on);msg('pinMode',on?'Cancel pin':'+ Pin');
    msg('tapHint',on?'Tap a location to pin it. Use Pin centre on a tile to mark it by keyboard.':
      'Tap a ring to inspect it, or tap anywhere to check unmarked tissue. Coverage is for this image only.');
  }
  $('pinMode').onclick=()=>setPin(!pinning);
  $('pinHere').onclick=()=>{if(tilePoint)userPin(tilePoint.x,tilePoint.y);};
  function goTile(i){
    const t=field().tiles[i];if(!t)return;
    choose(null,tileCentre(t));
    if(innerWidth<=850)$('inspectMark').scrollIntoView({block:'start'});
  }
  $('prevTile').onclick=()=>goTile(tileIndex-1);
  $('nextTile').onclick=()=>goTile(tileIndex+1);
  $('tilePick').onchange=()=>goTile(+$('tilePick').value);

  // Only an explicit check in a full tile view advances the student's sweep.
  function drawSweep(){
    const f=field(),s=core.visual(f.tiles),t=f.tiles[tileIndex];
    const full=!!tilePoint?.whole;
    $('sweep').hidden=false;
    msg('sweepCount',s.checked+' / '+s.total+' checked by you');
    $('sweepTrack').hidden=s.total>200;
    if(s.total<=200)$('sweepTrack').replaceChildren(...f.tiles.map((item,i)=>{
      const bar=el('span');
      bar.classList.toggle('visited',!!item.checked);bar.classList.toggle('active',full&&tileIndex===i);
      return bar;
    }));
    $('resumeSweep').disabled=!s.remaining;
    msg('resumeSweep',s.remaining?'Next unchecked':'All tiles checked');
    $('tileReview').hidden=!full;
    $('sweepSkip').disabled=s.remaining<=Number(!t.checked);
    if(full)msg('markIndex',s.checked+' / '+s.total+' checked');
    $('sweepToggle').disabled=!full||(!t.checked&&+$('cropWidth').value<t.w)||(!t.checked&&+$('cropWidth').value<t.h);
    msg('sweepToggle',t.checked?'Reopen tile':'Check & next');
    msg('checkNote',!t.checked&&$('sweepToggle').disabled?'Reset crop to check the whole tile.':
      !s.remaining?'All tiles checked. You can reopen this tile.':t.checked?'Already checked. Reopen to review it again.':
      'Inspect the whole tile. Tap a feature to pin it.');
    msg('sweepHelp',full?('Tile '+t.n+' · '+($('sweepToggle').disabled?'Reset crop to see the whole tile.':
      'Inspect the crop below. Tap a feature in the crop to pin it.')):
      'Check each tile yourself, including areas without rings.');
  }
  $('resumeSweep').onclick=()=>{
    const i=core.nextOpen(field().tiles,tilePoint?.whole?tileIndex:-1);
    if(i>=0)goTile(i);
  };
  $('sweepSkip').onclick=()=>$('resumeSweep').click();
  $('sweepToggle').onclick=()=>{
    const f=field(),t=f.tiles[tileIndex];
    if(!tilePoint?.whole||$('sweepToggle').disabled)return;
    t.checked=!t.checked;
    $('tilePick').options[tileIndex].textContent=tileName(t,f);
    const next=core.nextOpen(f.tiles,tileIndex);
    if(t.checked&&next>=0)goTile(next);else renderReview();
  };
  crop.onclick=e=>{
    if(!tilePoint?.whole)return;
    const f=field(),t=f.tiles[tileIndex],width=+$('cropWidth').value;
    const pos=pointer(e,crop,width,width);
    if(!pos)return;
    const x=Math.round(tilePoint.x-width/2)+pos.x,y=Math.round(tilePoint.y-width/2)+pos.y;
    if(core.owns(t,x,y))userPin(x,y);
    else msg('actionNotice','Choose a point inside the tile boundary.');
  };
  function returns(){
    const route=stage?grid:[{field:single}];
    const queue=[];
    for(const [index,g] of route.entries()){
      if(!g.field?.complete)continue;
      for(const p of g.field.items)if(core.revisit(p))queue.push({index,p});
    }
    return queue;
  }
  $('flagReturn').onclick=()=>{
    if(!selected)return;
    const p=selected;
    p.flagged=!p.flagged;
    if(filter==='revisit'&&!core.revisit(p))filter='all';
    renderReview();
    msg('actionNotice',p.flagged?'Flagged for a closer look.':core.revisit(p)?
      'Flag removed. This check is still unresolved.':'Flag removed.');
  };
  $('stageBack').onclick=$('returnNext').onclick=async()=>{
    const queue=returns();
    if(!queue.length||running||loading)return;
    const {index,p}=queue[(queue.findIndex(a=>a.p===selected)+1)%queue.length];
    if(stage&&slot!==index)await switchView(true,index);
    if(!photo||!field()?.complete||!field().items.includes(p))return;
    filter='revisit';choose(p);
    if(innerWidth<=850)$('inspectMark').scrollIntoView({block:'start'});
    msg('actionNotice',(stage?'Field '+(slot+1)+' · ':'')+'Tile '+p.tile+' · '+(p.flagged?'Flagged for higher power':p.decision||'Check image quality'));
  };
  $('redView').onclick=()=>{
    filter=filter==='rbc'?'main':'rbc';
    choose(visibleItems()[0]||null);
  };

  const small=p=>p.reason==='Small violet mark';
  const redCell=p=>p.kind==='centre'||p.kind==='red';
  const secondary=p=>small(p)||p.kind==='centre';
  const filters=[
    ['main','Priority',p=>!secondary(p)],['model','WBC suggestions',p=>!!p.model?.label||!!p.link?.model?.label],['open','Pending',p=>!p.decision],
    ['wbc','Violet',p=>p.kind==='violet'&&!secondary(p)],['shape','RBC shapes',p=>p.kind==='red'],['rbc','RBC map',redCell],
    ['tissue','Tissue',p=>p.kind==='tissue'],['soft','Focus & light',p=>p.kind==='quality'],
    ['small','Small marks',small],['revisit','Revisit',core.revisit],['manual','My pins',p=>p.kind==='manual'],
    ['saved','Reviewed',p=>!!p.decision],['all','All marks',()=>true]
  ];
  const visibleItems=()=>field().items.filter(filters.find(f=>f[0]===filter)[2]);
  function choose(p,area=null){
    selected=p;tilePoint=area;onHigher=!!p?.link;linkJob++;
    if(p&&!visibleItems().includes(p))filter='all';
    setPin(false);$('closeup').open=false;msg('actionNotice','');
    renderReview();
  }
  function moveMark(step){
    const shown=visibleItems(),n=shown.length;if(!n)return;
    const index=shown.indexOf(selected);
    choose(shown[index<0?0:(index+step+n)%n]);
  }
  $('prevMark').onclick=()=>moveMark(-1);
  $('nextMark').onclick=()=>moveMark(1);
  $('filterQueue').onchange=()=>{filter=$('filterQueue').value;choose(visibleItems()[0]||null);};
  function metric(label,value){
    const d=el('div');d.append(el('b',value),el('span',label));return d;
  }
  function summary(){
    const f=field(),s=core.tally(f.items);
    $('scStats').replaceChildren(metric('Candidates',s.suggestions),metric('Focus / light',s.attention),metric('Your labels',s.labelled));
    const eligible=f.items.filter(p=>p.reason==='Violet profile'),suggested=eligible.filter(p=>p.model?.label);
    $('autoSummary').hidden=!eligible.length;
    const group=names.map(k=>[k,suggested.filter(p=>p.model.label===k).length]).filter(([,n])=>n).map(([k,n])=>k+' '+n);
    msg('autoSummary',eligible.length+' prominent violet profiles · '+suggested.length+' WBC suggestions. '+(group.length?group.join(' · '):'Small marks have a separate filter.'));
    const nr=f.items.filter(redCell).length,back=returns();
    $('redSummary').hidden=f.mode!=='film';
    $('redView').disabled=!nr;pressed($('redView'),filter==='rbc');
    msg('redView',filter==='rbc'?'Priority map':'RBC map');
    msg('redNote',f.diameter?nr+' possible centres · typical width '+Math.round(f.diameter)+' px. Verify before counting.':
      'No consistent cell width. '+(nr?'Only shape prompts are shown.':'Check tiles manually.'));
    $('returnLine').hidden=!back.length;
    msg('returnCount',back.length+' to revisit'+(stage?' across fields':''));
    $('fieldTotals').hidden=!s.labelled;
    $('labelTotals').replaceChildren(...Object.entries(s.labels).map(([k,v])=>metric(k,v)));
    const options=[];
    for(const [id,label,test] of filters){
      const n=f.items.filter(test).length;
      if(n||id===filter||id==='all'||id==='open')options.push(option(id,label+' ('+n+')'));
    }
    $('filterQueue').replaceChildren(...options);$('filterQueue').value=filter;
    $('undoMark').disabled=!f.history.length;
    if(stage)drawStage();
  }
  const hintFor=p=>({
    quality:'Refocus or check illumination here. A low-detail area may also be clear glass.',
    violet:'Check the nucleus and granules. Platelets, overlapping cells and stain can produce rings.',
    centre:p.peak?'Possible centre in a continuous patch. Check for overlap or a partial cell.':'Check the rim, pallor and size against nearby cells. Use a closer photo if needed.',
    red:'Check both ends and the full contour. Touching cells and partial rims can imitate unusual shapes.',
    tissue:'Compare with neighbouring nuclei. An area of stain can include several cells or an artefact.',
    area:'Review the full tile, including unmarked areas. Use the map to centre another feature.',
    manual:'Inspect your chosen location. Save a label only if the feature is clear.'
  })[p.kind];
  function renderReview(){
    const f=field(),p=selected||tilePoint,shown=visibleItems();
    summary();setPin(pinning);
    if(p)tileIndex=p.tile-1;
    $('tilePick').value=tileIndex;
    $('prevTile').disabled=tileIndex===0;$('nextTile').disabled=tileIndex===f.tiles.length-1;
    $('prevMark').disabled=$('nextMark').disabled=!shown.length||(shown.length===1&&selected===shown[0]);
    $('scEmpty').hidden=!!p;
    msg('scEmpty',f.items.length?'No marks in this filter. Use the map to review any tile.':'No automatic marks. Check the field manually.');
    $('inspectMark').hidden=!p;draw();
    crop.classList.toggle('pinTile',!!tilePoint?.whole);
    crop.parentElement.classList.toggle('fullTile',!!tilePoint?.whole);
    if(!p)drawSweep();
    if(!p)return;
    const t=f.tiles[tileIndex];
    msg('markName',p.reason+(p.decision?' · '+p.decision:''));
    msg('markIndex',selected?(shown.indexOf(selected)+1)+' / '+shown.length:'Unmarked view');
    msg('reasonText',(p.clipped?'Partial or merged stain. ':'')+hintFor(p)+(t.q.issue&&p.kind!=='quality'?' Tile check: '+t.q.issue.toLowerCase()+'.':''));
    const manualArea=p.kind==='area',quality=p.kind==='quality',film=f.mode==='film';
    $('flagReturn').hidden=manualArea;
    pressed($('flagReturn'),!!p.flagged);
    msg('flagReturn',p.flagged?'Remove higher-power flag':'Flag for higher power');
    $('reasonText').hidden=!!p.whole;
    $('pinHere').hidden=!manualArea;
    $('decisionLabel').hidden=$('saveMark').parentElement.hidden=manualArea;
    $('closeup').hidden=manualArea;
    $('lookUp').hidden=!film||quality||manualArea;
    $('tryCell').hidden=!film||!['manual','violet'].includes(p.kind);
    const choices=quality?['Checked area','Unresolved']:film?[...names,'Round RBC','Oval RBC','Pencil-like RBC','Crescent-like RBC','Other RBC','Other feature','Unresolved']:
      ['Large profile','Paired nuclei','RS-like (manual only)','Other feature','Unresolved'];
    $('decision').replaceChildren(option('','Choose a label'),...choices.map(k=>option(k,k)));
    $('decision').value=choices.includes(p.decision)?p.decision:'';
    const powers=lenses.filter(n=>f.obj==='unknown'||n>=+f.obj);
    $('higherLens').replaceChildren(...powers.map(n=>option(n,n+'×')));
    $('higherLens').value=p.link?.objective||powers.find(n=>n>=40&&n>Number(f.obj||0))||powers.find(n=>n>=40)||powers[0];
    $('linkedView').hidden=!p.link;
    if(p.link)drawHigher();
    setCrop();
  }
  function sourceFor(p){
    if(onHigher&&p.link)return p.link;
    return {im:photo,x:p.x,y:p.y,objective:field().obj,width:field().width,height:field().height};
  }
  function setCrop(reset=false){
    const p=selected||tilePoint;if(!p||!photo)return;
    const src=sourceFor(p),range=$('cropWidth'),max=Math.min(1600,Math.max(src.im.width,src.im.height));
    range.max=max;
    const initial=onHigher?Math.round(Math.min(src.im.width,src.im.height)*.38):
      p.kind==='quality'||p.kind==='area'?p.span:Math.round(p.span*(redCell(p)?1.85:2.45));
    range.value=clamp((!reset&&(onHigher?p.link?.crop:p.crop))||initial,28,max);
    renderCrop();
  }
  function renderCrop(){
    const f=field(),p=selected||tilePoint,src=sourceFor(p),width=+$('cropWidth').value;
    const x=Math.round(src.x-width/2),y=Math.round(src.y-width/2);
    const edge=x<0||y<0||x+width>src.im.width||y+width>src.im.height;
    ctxCrop.fillStyle='#14302a';ctxCrop.fillRect(0,0,420,420);
    ctxCrop.drawImage(src.im,x,y,width,width,0,0,420,420);
    if(p.whole){
      const t=f.tiles[tileIndex],scale=420/width;
      ctxCrop.lineWidth=2;ctxCrop.strokeStyle='#ffda76';
      ctxCrop.strokeRect((t.x-x)*scale+1,(t.y-y)*scale+1,t.w*scale-2,t.h*scale-2);
    }
    drawSweep();
    const info=onHigher?p.link:p;info.crop=width;
    msg('cropTitle',(onHigher?'Linked':'Original')+' · '+units(src.objective));
    const fx=src.width/src.im.width,fy=src.height/src.im.height;
    msg('markCoords','x '+Math.round(src.x*fx)+' · y '+Math.round(src.y*fy)+' px');
    msg('markMeta',Math.round(width*fx)+' px across'+(p.aspect&&!onHigher?' · aspect '+p.aspect:'')+(edge?' · edge':''));
    msg('swapCrop',onHigher?'Show original crop':'Show linked crop');
    $('cellResult').hidden=true;
    if(f.mode==='film'&&['manual','violet'].includes(p.kind)){
      if(p.reason==='Violet profile'||info.model||onHigher)compareCell();
      else if(p.kind==='violet')showResult('Review manually','Small or clipped regions can be incomplete. Centre one intact cell first.');
    }
  }
  function showResult(title,body){
    $('cellResult').hidden=false;
    $('cellResult').replaceChildren(el('b',title),el('span',body));
  }
  function compareCell(){
    const f=field(),p=selected;
    if(!p||f.mode!=='film')return;
    const cropSrc=sourceFor(p),side=+$('cropWidth').value,info=onHigher?p.link:p;
    const previous=info.model?.label;
    const result=info.model=infer(p,cropSrc,side,onHigher);
    if(result.label!==previous){
      if(filter==='model'&&!visibleItems().includes(p))filter='all';
      summary();draw();
    }
    if(!result.label){
      showResult('No suggestion',result.score===undefined?result.reason:result.reason+'. Check another view or leave unresolved.');return;
    }
    showResult('Compare with '+result.label.toLowerCase(),byId[byName[result.label]].look+' Experimental single-cell match. Check it yourself.');
  }
  function infer(p,cropSrc,side,linked,f=field()){
    const x=Math.round(cropSrc.x-side/2),y=Math.round(cropSrc.y-side/2);
    const edge=x<0||y<0||x+side>cropSrc.im.width||y+side>cropSrc.im.height;
    chipCtx.fillStyle='white';chipCtx.fillRect(0,0,28,28);
    chipCtx.imageSmoothingEnabled=true;chipCtx.imageSmoothingQuality='high';
    chipCtx.drawImage(cropSrc.im,x,y,side,side,0,0,28,28);
    const rgba=chipCtx.getImageData(0,0,28,28).data;
    const rgb=new Uint8Array(2352);
    for(let i=0;i<784;i++)for(let c=0;c<3;c++)rgb[3*i+c]=rgba[4*i+c];
    const fail=(!linked&&p.clipped?'Partial stain. Link a closer photo to check the full cell.':'')||CellNet.gate(rgb,cropSrc.objective,side,edge)||
      (linked?cropSrc.issue:f.tiles[p.tile-1].q.issue?'Check tile focus and exposure first.':'');
    return fail?{label:null,reason:fail}:CellNet.classify(rgb);
  }
  function screenProfile(f,p,im){
    if(p?.reason==='Violet profile'){
      p.crop=clamp(Math.round(p.span*2.45),28,Math.min(1600,Math.max(f.width,f.height)));
      p.model=infer(p,{im,x:p.x,y:p.y,objective:f.obj},p.crop,false,f);
    }
  }
  // Compare primary violet profiles one at a time so the map remains responsive.
  function compareProfiles(ticket){
    if(ticket!==job||!running||pauseFlag)return;
    const f=field();
    try{
      let frameStart=performance.now();
      do{
        screenProfile(f,f.items[f.compared++],photo);
      }while(f.compared<f.items.length&&performance.now()-frameStart<12);
      if(f.compared<f.items.length){
        msg('scanStatus','Checking marks · '+f.compared+' / '+f.items.length);
        requestAnimationFrame(()=>compareProfiles(ticket));return;
      }
      f.elapsedMs=Math.round(elapsed+performance.now()-started);
      f.complete=true;cancel();sync();
    }catch(e){discardRun();alertUser(e.message);}
  }
  $('cropWidth').oninput=renderCrop;$('cropReset').onclick=()=>setCrop(true);
  $('tryCell').onclick=compareCell;
  $('lookUp').onclick=()=>{
    const p=selected;if(!p)return;
    const key=byName[(onHigher?p.link:p).model?.label];
    openGuide(redCell(p)?['rbc','pencil','sickle']:[...new Set([key,'neut','lym','mono','eos','baso'].filter(Boolean))]);
  };

  function drawHigher(){
    const h=selected.link,c=glass.getContext('2d'),w=h.im.width,v=h.im.height;
    const s=Math.min(720/w,520/v);
    glass.width=Math.round(w*s);glass.height=Math.round(v*s);c.drawImage(h.im,0,0,glass.width,glass.height);
    c.beginPath();c.arc(h.x*s,h.y*s,Math.max(10,glass.width*.03),0,Math.PI*2);
    c.strokeStyle='#143d34';c.lineWidth=6;c.stroke();c.strokeStyle='#ffce72';c.lineWidth=3;c.stroke();
    msg('hiTitle',units(h.objective)+' · linked manually');
    msg('hiQuality',(h.issue?h.issue+'. ':'')+'Tap the matching feature to reposition the crop. The original mark keeps its location.');
  }
  async function attach(file){
    const p=selected;if(!p)return;
    if(p.link&&!confirm('Replace the closer photo linked to this mark?'))return;
    const ticket=++linkJob,power=$('higherLens').value;
    msg('actionNotice','Opening closer view…');
    try{
      const im=await readPhoto(file);
      if(ticket!==linkJob||p!==selected)return;
      const f=field();
      if(signature(im)===f.signature)throw Error('This repeats the overview. Choose a new, closer photo.');
      const n=completed().reduce((s,k)=>s+k.items.filter(a=>a.link).length,0);
      if(!p.link&&n>=32)throw Error('This workspace has 32 closer views. Export your notes and unlink a view first.');
      const z=Math.min(1,960/Math.max(im.width,im.height));
      const small=canvas(Math.round(im.width*z),Math.round(im.height*z));
      const c=small.getContext('2d');c.fillStyle='white';c.fillRect(0,0,small.width,small.height);
      c.drawImage(im,0,0,small.width,small.height);
      p.link={im:small,objective:power,width:im.width,height:im.height,x:small.width/2,y:small.height/2};
      checkHigher();onHigher=true;$('closeup').open=false;renderReview();
      msg('actionNotice','Photo linked to mark '+p.id+'. Confirm the same feature by eye.');
    }catch(e){if(ticket===linkJob)msg('actionNotice',e.message);}
  }
  function checkHigher(){
    const h=selected.link,n=Math.min(160,h.im.width,h.im.height);
    const x=clamp(Math.round(h.x-n/2),0,h.im.width-n),y=clamp(Math.round(h.y-n/2),0,h.im.height-n);
    const data=h.im.getContext('2d').getImageData(x,y,n,n).data;
    const lum=Uint8Array.from({length:n*n},(_,i)=>(data[4*i]+2*data[4*i+1]+data[4*i+2])/4);
    h.issue=core.quality(lum,core.plan(n,n,n)[0]).issue;
  }
  fileControl('highCam',attach);fileControl('highFile',attach);
  glass.onclick=e=>{
    const h=selected?.link;if(!h)return;
    const pos=pointer(e,glass,h.im.width,h.im.height);if(!pos)return;
    h.x=pos.x;h.y=pos.y;delete h.model;checkHigher();onHigher=true;drawHigher();setCrop();
  };
  $('unlink').onclick=()=>{
    if(!selected?.link||!confirm('Unlink this closer photo? Your label will stay.'))return;
    linkJob++;delete selected.link;onHigher=false;renderReview();
  };
  $('swapCrop').onclick=()=>{onHigher=!onHigher;setCrop();};

  function decide(value){
    const p=selected,f=field();if(!p)return;
    if(!value){msg('actionNotice','Choose an observation, or leave this mark for later.');return;}
    const old=visibleItems(),at=old.indexOf(p);
    f.history.push({p,previous:p.decision,flagged:p.flagged});
    p.flagged=false;
    p.decision=value;
    const order=old.slice(at+1).concat(old.slice(0,at));
    const next=order.find(m=>!m.decision);
    if(next)choose(next);
    else {if(!visibleItems().includes(p))filter='saved';renderReview();}
    msg('actionNotice','Mark '+p.id+' · '+value+(next?'':' · No more pending in this list.'));
  }
  $('saveMark').onclick=()=>decide($('decision').value);
  $('rejectMark').onclick=()=>decide('Dismissed');
  $('undoMark').onclick=()=>{
    const rec=field().history.pop();if(!rec)return;
    rec.p.decision=rec.previous;rec.p.flagged=rec.flagged;choose(rec.p);msg('actionNotice','Reverted mark '+rec.p.id+'.');
  };
  function record(f){
    const marks=f.items.map(p=>{
      const {link,...basic}=p;
      if(link)basic.closer={objective:link.objective,width:link.width,height:link.height,
        x:Math.round(link.x*link.width/link.im.width),y:Math.round(link.y*link.height/link.im.height),
        crop:Math.round(link.crop*link.width/link.im.width),model:link.model,quality:link.issue,registration:'manual'};
      return basic;
    });
    return {source:f.origin,automatic:f.automatic,elapsedMs:f.elapsedMs,sample:f.sampleId,width:f.width,height:f.height,mode:f.mode,objective:f.obj,
      coverage:core.coverage(f.tiles),visualCheck:core.visual(f.tiles),tiles:f.tiles,marks,tally:core.tally(f.items),
      revisitMarkIds:f.items.filter(core.revisit).map(p=>p.id),
      redMap:f.mode==='film'?{estimatedWidthPx:f.diameter||null,candidates:f.items.filter(redCell).length}:null,
      segmentedRegions:{red:f.redProfiles,violet:f.violetProfiles}};
  }
  function exportReport(){
    const fields=completed(),schedule=stage?grid:[{n:1,row:0,col:0,field:single}];
    return {version:'0.8.0',purpose:'Teaching only. Marks and labels are unverified. Adjacent fields can overlap.',
      units:'x,y from top left in image pixels. Objective is user-entered. Crop is width in pixels.',
      workflow:stage?'manual stage':'image',positions:schedule.length,positionsScanned:fields.length,
      aggregate:core.tally(fields.flatMap(f=>f.items)),remainingRevisits:returns().length,
      route:schedule.map(g=>({position:g.n,row:g.row+1,column:g.col+1,status:g.field?.complete?'scanned':g.field?'loaded':'missing',
        field:g.field?.complete?record(g.field):null}))};
  }
  $('scExport').onclick=()=>{
    if(!completed().length)return;
    saveJson('scan',exportReport());
  };
  // Benchmark only bundled examples. Keep both scans independent of the open field.
  const dialog=$('phoneCheck'), selector=$('checkSample');
  let checkJob=0,checking=false,report=null;
  selector.append(...allSources.map(id=>option(id,slideFor(id).name)));
  function resetCheck(){
    report=null;
    $('checkThumb').src=slideFor(selector.value).file;
    $('checkProgress').value=0;
    msg('checkFirst','—');msg('checkSecond','—');
    msg('checkStatus','Ready to scan');msg('checkDetails','No slide or camera needed.');
    $('saveCheck').hidden=true;
  }
  function checkState(active){
    checking=active;selector.disabled=active;
    msg('runCheck',active?'Cancel':report?'Run again':'Run twice');
    if(!active)tileCanvas.width=tileCanvas.height=1;
  }
  function stopCheck(){
    if(!checking)return;
    checkJob++;resetCheck();checkState(false);msg('checkStatus','Check cancelled');
  }
  selector.onchange=resetCheck;
  $('openCheck').onclick=()=>{
    if(loading||running)return;
    photoLab.stopLive();
    if(!report)resetCheck();
    dialog.showModal();
  };
  $('closeCheck').onclick=()=>{stopCheck();dialog.close();};
  dialog.onclose=stopCheck;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCheck();});
  $('saveCheck').onclick=()=>{if(report)saveJson('check',report);};
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function testPass(id,pass,ticket){
    const source=slideFor(id).file, start=performance.now();
    const im=await readPhoto(source);
    const f=fresh(source,im,id==='blood'?'film':'tissue','unknown',id,'example');
    const violet=[],reds=[];
    for(const [i,t] of f.tiles.entries()){
      await nextFrame();
      if(ticket!==checkJob)return;
      measureTile(t,im,f.mode,violet,reds);
      $('checkProgress').value=50*(pass+(i+1)/f.tiles.length);
      msg('checkStatus','Scan '+(pass+1)+' of 2 · Tile '+(i+1)+' of '+f.tiles.length);
    }
    Object.assign(f,core.select(f.tiles,f.mode,violet,reds));
    for(const p of f.items)screenProfile(f,p,im);
    const elapsedMs=Math.round(performance.now()-start);
    const coverage=core.coverage(f.tiles);
    const result=JSON.stringify([coverage,f.tiles.map(t=>t.q),f.items]);
    // A compact reference for manual comparisons. Within a check compare the full strings.
    let code=2166136261;
    for(let i=0;i<result.length;i++)code=Math.imul(code^result.charCodeAt(i),16777619);
    const stats={elapsedMs,tiles:coverage.done,totalTiles:coverage.total,marks:f.items.length,
      resultCode:(code>>>0).toString(16).padStart(8,'0')};
    if(window.HistoAndroid?.hostPssKiB)stats.androidHostPssKiB=window.HistoAndroid.hostPssKiB();
    msg(pass?'checkSecond':'checkFirst',(elapsedMs/1000).toFixed(2)+' s');
    return {result,stats};
  }
  $('runCheck').onclick=async()=>{
    if(checking){stopCheck();return;}
    const ticket=++checkJob,id=selector.value;
    resetCheck();checkState(true);
    try{
      const a=await testPass(id,0,ticket);
      if(ticket!==checkJob)return;
      const b=await testPass(id,1,ticket);
      if(ticket!==checkJob)return;
      const runs=[a.stats,b.stats];
      const complete=runs.every(r=>r.tiles===r.totalTiles&&r.tiles>0);
      const identical=a.result===b.result;
      report={version:'0.8.0',sample:id,complete,identical,runs,
        purpose:'Repeatability only. Android host PSS excludes the renderer and is not peak memory.'};
      const matched=complete&&identical;
      msg('checkStatus',!complete?'Incomplete scan':!identical?'Results differ':
        !a.stats.marks?'Both scans returned no marks':'Both scans match');
      msg('checkDetails',matched?a.stats.tiles+' tiles · '+a.stats.marks+' marks per scan · '+a.stats.resultCode:
        'Save the report to compare both runs.');
      $('saveCheck').hidden=false;
    }catch(e){
      if(ticket===checkJob){msg('checkStatus','Check stopped');msg('checkDetails',e.message);}
    }finally{if(ticket===checkJob)checkState(false);}
  };
  // A small blind exercise. The raw reference RGB bytes are the first validation image
  // of each of the five classes, with no selection based on network scores.
  const practice=[2,4,1,0,3].map(i=>cellWeights.examples[i]);
  practice.forEach((ex,i)=>{
    const rgb=CellNet.bytes(ex.rgb),c=canvas(28),k=c.getContext('2d'),frame=k.createImageData(28,28);
    for(let j=0;j<784;j++)frame.data.set([rgb[j*3],rgb[j*3+1],rgb[j*3+2],255],j*4);
    k.putImageData(frame,0,0);
    const button=action('',()=>{
      for(const b of $('cellExamples').children)pressed(b,b===button);
      const r=CellNet.classify(rgb);
      msg('practiceAnswer','Reference · '+ex.label+'   /   Model · '+(r.label||'No suggestion')+'. '+byId[byName[ex.label]].look);
    });
    button.setAttribute('aria-label','Reveal example '+(i+1));pressed(button,false);
    button.append(c);$('cellExamples').append(button);
  });
  for(const [key,label] of [['pearls7','SCC'],['fl5','Fatty liver'],['blood','Blood film']]){
    const ref=TissueBank.find(t=>t.id===key);
    const button=action(label,()=>{
      if(key==='blood')return sample('blood');
      if(moveToSingle())load(ref.image,{origin:'teaching reference',obj:'unknown',replace:true});
    });
    button.dataset.demo=key;
    const thumb=el('img');thumb.alt='';thumb.src=ref.image;
    button.prepend(thumb);$('quickCases').append(button);
  }
  for(const ex of cellWeights.examples.slice(0,2)){
    const button=action(ex.label,()=>{
      if(moveToSingle())load(PatternView.cellPhoto(ex,280),{origin:'teaching cell',obj:'unknown',replace:true});
    });
    button.dataset.demo=ex.label.toLowerCase();
    button.prepend(PatternView.cellPhoto(ex));$('quickCases').append(button);
  }
  for(const ref of TissueBank)$('allPatternRefs').append(PatternView.reference(ref));
  sample('blood',true);
  return {pause,fromLab,sample,exportReport};
})();
