"""End-to-end mobile tests of offline upload, automatic review and manual override."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image
from io import BytesIO
root=Path(__file__).resolve().parent
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or None)
    p=b.new_page(viewport={'width':360,'height':800},is_mobile=True,has_touch=True,offline=True)
    p.set_default_timeout(50000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append(r.url) if r.url.startswith('http') else None)
    p.goto((root/'HistoField-0.8.0.html').as_uri())
    def wait():
        p.wait_for_selector('#runScan:enabled')
        p.wait_for_selector('#scanPattern h2')
    def match(k,wf):
        wait()
        expect(p.locator('#scanPattern h2')).to_have_attribute('data-match',k)
        expect(p.locator('#scanPrep')).to_have_value(wf)
        print(k,wf,'OK',flush=True)
    match('film','film')
    p.click('[data-demo="pearls7"]')
    match('scc','tissue')
    for layer in ['edges','hemat','eosin','marks','raw']:
        option=p.locator('#scanPattern [data-layer="'+layer+'"]')
        option.click()
        expect(option).to_have_attribute('aria-pressed','true')
    p.click('#scanPattern summary')
    assert p.locator('#scanPattern .patRef').count()==3
    for w in [320,384,768,1280]:
        p.set_viewport_size({'width':w,'height':844})
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.set_viewport_size({'width':360,'height':800})
    for src,k,wf in [('steat','steat','tissue'),('renal','kidney','tissue'),('blood','film','film')]:
        p.set_input_files('#scFile',{'name':'sample.jpg','mimeType':'image/jpeg','buffer':(root/(src+'.jpg')).read_bytes()})
        match(k,wf)
    p.select_option('#scanPrep','tissue')
    expect(p.locator('#scanPrep')).to_have_value('tissue')
    for name in ['eosinophil','basophil']:
        p.click('[data-demo="'+name+'"]')
        match('film','film')
        expect(p.locator('#scanPattern h2')).to_have_attribute('data-cell',name.capitalize())
        assert p.locator('#scanPattern [data-layer=hemat]').count()==0
        p.click('#scanPattern summary')
        assert p.locator('#scanPattern .patRef').count()==5
    # Use anonymised file input. A misleading filename must make no difference.
    import base64
    def from_canvas(js,filename='photo.png'):
        blob=p.evaluate(js).split(',')[1]
        p.set_input_files('#scFile',{'name':filename,'mimeType':'image/png','buffer':base64.b64decode(blob)})
    from_canvas("""()=>PatternView.cellPhoto(cellWeights.examples[1],280).toDataURL()""","kidney.png")
    match('film','film')
    expect(p.locator('#scanPattern h2')).to_have_attribute('data-cell','Eosinophil')
    from_canvas("""async()=>{
      const im=new Image();im.src=TissueBank.find(x=>x.id==='fl5').image;await im.decode();
      const c=document.createElement('canvas');c.width=700;c.height=960;
      const ctx=c.getContext('2d');ctx.fillStyle='#07070a';ctx.fillRect(0,0,c.width,c.height);
      ctx.beginPath();ctx.arc(345,430,270,0,Math.PI*2);ctx.clip();
      ctx.drawImage(im,75,160,540,540);return c.toDataURL();
    }""")
    match('steat','tissue')
    for k,shape in [('full','portrait'),('raw','square'),('eosin','square')]:
        p.click('#scanPattern [data-layer='+k+']')
        assert p.locator('#scanPattern .patView canvas').evaluate('c=>c.height>c.width')==(shape=='portrait')
    from_canvas("""()=>{
      const c=document.createElement('canvas');c.width=c.height=480;
      const ctx=c.getContext('2d');ctx.fillStyle='#bbb';ctx.fillRect(0,0,480,480);
      ctx.fillStyle='#383838';for(let i=0;i<480;i+=7)ctx.fillRect(i,0,2,480);return c.toDataURL();
    }""")
    wait()
    expect(p.locator('#scanPattern h2')).to_have_attribute('data-match','other')
    assert p.locator('#scanPattern .patRef').count()==0
    p.select_option('#scanPrep','tissue')
    expect(p.locator('#scanPrep')).to_have_value('tissue')
    buf=BytesIO()
    Image.new('RGB',(512,512),'white').save(buf,'PNG')
    p.set_input_files('#scFile',{'name':'SCC.png','mimeType':'image/png','buffer':buf.getvalue()})
    wait()
    expect(p.locator('#scanPattern h2')).to_have_attribute('data-match','other')
    assert not p.locator('#scanPattern .patRef').count()
    p.click('[data-tab="lab"]')
    for src,k,prep in [('steat','steat','he'),('blood','film','film')]:
        p.set_input_files('#picker',root/(src+'.jpg'))
        expect(p.locator('#labPattern h2')).to_have_attribute('data-match',k,timeout=40000)
        expect(p.locator('#prepType')).to_have_value(prep)
    assert not errors,errors
    print('Automatic mobile comparison, layers, blank rejection and lab modes passed. No network or JS errors.')
    b.close()
