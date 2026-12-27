// All suggestions are descriptions for practice. They are never entered into the manual tally.
const PatternView=(()=>{
  'use strict';
  const atlas={
    film:['Peripheral blood film','Blood','Red cell pattern','Check the violet marks for white cells. A subtype requires one clear, well-centred cell.'],
    scc:['Keratinizing squamous cell carcinoma','Squamous epithelium · site unclear','Squamous cells','Look for concentric pink keratin surrounded by squamous cells. Check atypia and invasion separately. Benign keratin can look similar.'],
    steat:['Fatty liver · steatosis','Liver','Hepatocytes','Look for clear vacuoles within liver cells and nuclei displaced to one side. Compare with adipose tissue and open tubules.'],
    liver:['Hepatic tissue','Liver','Hepatocytes','Check for plates of polygonal cells separated by sinusoids. No specific abnormality is assigned.'],
    fat:['Adipose tissue','Fat · site unclear','Adipocytes','Look for large clear spaces with thin partitions. This view cannot distinguish ordinary fat from a lipoma.'],
    kidney:['Renal tubular pattern','Kidney','Tubular epithelial cells','Check for a ring of nuclei around each lumen. This tool does not assess renal function or injury.'],
    gut:['Intestinal mucosa','Small intestine','Columnar lining cells','Look for villi with a connective tissue core and a continuous epithelial border. Check for goblet cells.'],
    gland:['Glandular pattern','Possible intestinal mucosa','Glandular epithelial cells','Check the lining and arrangement of the glands. Gland shape alone cannot determine malignancy.'],
    skin:['Stratified squamous lining','Skin or squamous mucosa','Keratinocytes','Follow the layers to the surface. Check for surface keratin before interpreting rounded profiles.'],
    other:['No clear match','Unresolved','Unresolved','Try a second field showing the architecture.']
  };
  const pct=n=>(100*n).toFixed(1)+'%';
  const sessions=new WeakMap();
  function clear(root){sessions.delete(root);root.replaceChildren();root.hidden=true;}
  function badge(s){return el('span',s,'patBadge');}
  function reference(ref){
    const item=TissueBank.find(t=>t.id===ref.id),card=el('div',undefined,'patRef');
    const im=el('img');im.src=item.image;im.alt=atlas[ref.group][0]+' reference';im.loading='lazy';
    const b=el('div');
    const src=el('div',undefined,'patSource');
    src.append(cite(['Source',item.source]),' · ',item.author,' · ',cite([item.license,item.terms||null]));
    b.append(el('strong',atlas[ref.group][0]),src);
    card.append(im,b);
    return card;
  }
  function cellPhoto(item,side=28){
    const c=el('canvas'),rgb=CellNet.bytes(item.rgb);
    c.width=c.height=28;
    const ctx=c.getContext('2d'),pic=ctx.createImageData(28,28);
    for(let i=0;i<784;i++)pic.data.set([rgb[i*3],rgb[i*3+1],rgb[i*3+2],255],4*i);
    ctx.putImageData(pic,0,0);
    if(side===28)return c;
    const large=el('canvas');large.width=large.height=side;
    const pen=large.getContext('2d');pen.imageSmoothingEnabled=false;pen.drawImage(c,0,0,side,side);
    return large;
  }
  const cellIds={Basophil:'baso',Eosinophil:'eos',Lymphocyte:'lym',Monocyte:'mono',Neutrophil:'neut'};
  function render(root,{result:r,a,layers,original}){
    const s=r.summary,film=r.workflow==='film',basis=atlas[r.group],quick=r.workflow==='unknown';
    const he=!film&&!quick&&s.stain>.08&&s.other<.42;
    const one=r.single?r.cells[0]:null;
    const view=el('div',undefined,'patView'),body=el('div',undefined,'patBody');
    const top=el('div',undefined,'patLine');
    top.append(badge(quick?'Check photo':film?one?'Blood · single cell':'Blood smear':he?'Tissue · H&E-like':'Tissue section'),el('span','Offline · Study only','patNote'));
    const heading=el('h2',r.discs?'Blood smear · disc pattern':one?one.label||'White-cell close-up':basis[0]);heading.dataset.match=r.group;
    if(one?.label)heading.dataset.cell=one.label;
    const head=el('div',undefined,'patHeader');
    head.append(top,el('span',r.note?'Automatic review':'Possible match','mini'),heading);
    const marks=film?(r.discs||r.cells||[]):r.group==='scc'?r.marks.filter((p,i)=>i===0||p.ring>.18&&p.value>=5&&(p.rose>.18||p.ring>.52&&p.value>6.3)).slice(0,4):
      r.group==='steat'||r.group==='fat'||r.group==='kidney'?r.spaces:[];
    const names=[...new Set((r.cells||[]).map(c=>c.label).filter(Boolean))];
    const info=el('dl',undefined,'patInfo');
    function row(k,v){info.append(el('dt',k),el('dd',v));}
    if(r.group!=='other'){
      row(film?'Sample':'Organ / site',basis[1]);
      row('Cells to check',names.length?names.join(', '):one?'White cell':basis[2]);
      if(one?.label)row('Rotation check',one.agreement+' of 4 views agree');
      else if(film)row('White cells',names.length?'Model suggestions only':'No reliable subtype in this view');
      else row('Pattern',r.group==='steat'?'Possible fatty change':r.group==='scc'?'Possible keratin pearls':'No specific defect assigned');
      body.append(info);
    }
    const hint=r.discs?'Similar round outlines repeat across the image. This suggestion relies on shape. The colour is unsuitable for white-cell typing.':one?(one.label?byId[cellIds[one.label]].look:one.reason+' Try a clearer view with one complete cell.'):(r.note||basis[3]);
    body.append(el('p',hint,'patHint'));
    if(one?.label)body.append(el('p','The rotation check uses the same photo four ways. Agreement can still be wrong.','patNote'));
    if(r.region)body.append(el('p','A dark rim was detected. This comparison covers the centre square only. Tap Full photo to see its position.','patNote'));
    if(!quick&&r.note)body.append(el('p',basis[3],'patNote'));
    const image=el('canvas');image.width=a.w;image.height=a.h;
    image.setAttribute('aria-label','Field image with optional feature and stain layers');
    const pen=image.getContext('2d');
    const controls=el('div',undefined,'patControls'),legend=el('p','','patCaption');
    const captions={full:'The square shows the area used for automatic comparison.',raw:r.region?'Original colours · centre square':'Original colours · full field',edges:'Bright lines show local intensity changes, including artefacts.',
      hemat:'Estimated haematoxylin signal · darker purple means stronger absorption.',
      eosin:'Estimated eosin signal · deeper pink means stronger absorption.',
      marks:r.discs?'Examples of repeated disc outlines · no cell count':one?'Centre of the cell crop · approximate location':film?'Violet profiles for review':r.group==='scc'?'Candidate whorls · check for concentric keratin':'Enclosed pale profiles · bright spaces have several causes'};
    function layer(k){
      for(const b of controls.children)pressed(b,b.dataset.layer===k);
      if(k==='full'){
        image.width=original.w;image.height=original.h;
        pen.putImageData(new ImageData(original.d,original.w,original.h),0,0);
        const f=r.region;
        pen.strokeStyle='#ffe283';pen.lineWidth=2;
        pen.strokeRect(f.x*original.w,f.y*original.h,f.width*original.w,f.height*original.h);
        legend.textContent=captions[k];return;
      }
      image.width=a.w;image.height=a.h;
      const pix=pen.createImageData(a.w,a.h);
      if(k==='raw'||k==='marks')pix.data.set(a.d);
      else{
        const vals=layers[k],col=k==='hemat'?[69,36,133]:[193,22,99];
        for(let i=0;i<vals.length;i++){
          for(let j=0;j<3;j++)pix.data[4*i+j]=k==='edges'?vals[i]:255-(255-col[j])*Math.min(1,vals[i]/175);
          pix.data[4*i+3]=255;
        }
      }
      pen.putImageData(pix,0,0);
      if(k==='marks')for(const q of marks){
        const x=q.x*a.w,y=q.y*a.h,rad=Math.max(4,q.r*Math.max(a.w,a.h)+2);
        pen.beginPath();pen.arc(x,y,rad,0,Math.PI*2);pen.lineWidth=3.5;pen.strokeStyle='#093b35';pen.stroke();
        pen.lineWidth=1.8;pen.strokeStyle='#ffe283';pen.stroke();
        if(q.label){
          pen.font='bold 13px sans-serif';
          const len=pen.measureText(q.label).width+10,u=Math.max(0,Math.min(a.w-len,x-len/2)),v=boundLabel(y-rad-19,a.h);
          pen.fillStyle='#083e33';pen.fillRect(u,v,len,18);pen.fillStyle='white';pen.fillText(q.label,u+5,v+13);
        }
      }
      legend.textContent=captions[k];
    }
    function boundLabel(y,h){return Math.min(h-18,Math.max(0,y));}
    for(const [k,name] of [['full','Full photo'],['raw','Original'],['marks','Marks'],['edges','Edges'],['hemat','H'],['eosin','E']]){
      if(k==='full'&&!original||k==='marks'&&!marks.length||['hemat','eosin'].includes(k)&&!he)continue;
      const b=action(name,()=>layer(k));b.dataset.layer=k;b.title=captions[k];controls.append(b);
    }
    layer(marks.length&&!one?'marks':'raw');
    view.append(image,controls,legend);
    if(!quick){
      const metrics=el('div',undefined,'patStats');
      const small=(k,v)=>{const m=el('div');m.append(el('strong',v),el('span',k));metrics.append(m);};
      if(r.discs)small('Disc examples',String(marks.length));
      else if(one)small('Cell crop','1');
      else if(film)small('Violet marks',String(marks.length));
      else small('Round spaces',String(s.round));
      small('Edge pixels',pct(s.edges));
      if(he){
        small('H share',pct(s.hShare));small('E share',pct(1-s.hShare));
      }
      body.append(metrics);
      if(he){
        const stripe=el('div',undefined,'patDyes'),blue=el('span');blue.style.width=pct(s.hShare);stripe.append(blue);body.append(stripe);
        body.append(el('p','H&E-like colours. Estimated share of stain signal, sensitive to lighting. These percentages are not cell counts or disease severity.','patNote'));
      }
      if(film)body.append(el('p','Look for orange-red granules in eosinophils and coarse dark blue-purple granules in basophils.','patNote'));
      const more=el('details',undefined,'patMore');
      more.append(el('summary','Compare with teaching images'));
      if(film){
        more.append(el('p','Labelled BloodMNIST examples, enlarged from 28 pixels. Compare the nucleus and granules with your photo.','patNote'));
        for(const ex of cellWeights.examples){
          const card=el('div',undefined,'patRef'),desc=el('div');
          desc.append(el('strong',ex.label),el('p',byId[cellIds[ex.label]].look,'patNote'));
          card.append(cellPhoto(ex),desc);more.append(card);
        }
      }else{
        more.append(el('p','Ranked by model output and visual similarity. Reference labels describe the source images.','patNote'));
        for(const match of r.near)if(match)more.append(reference(match));
      }
      body.append(more);
    }
    body.append(el('p','Educational comparison only. Does not establish a diagnosis or rule out disease.','patLimit'));
    root.replaceChildren(head,view,body);
  }
  function start(root,im,onReady){
    const token={};sessions.set(root,token);root.hidden=false;
    const pending=el('p','Comparing the field with 35 teaching images…','patPending');root.replaceChildren(pending);
    const active=()=>sessions.get(root)===token;
    return PatternEngine.identify(im,active,r=>{
      if(active())pending.textContent=r.workflow==='film'?'Reviewing possible white cells…':'Checking colour, edges and tissue architecture…';
    }).then(packet=>{
      if(!packet||!active())return;
      render(root,packet);
      if(onReady)onReady(packet.result);
      return packet.result;
    }).catch(e=>{
      if(active())root.replaceChildren(el('p','Automatic comparison could not finish. Try a smaller JPEG or another field.','patPending'));
      console.error(e);return null;
    });
  }
  return {start,clear,reference,cellPhoto};
})();
