"""Offline browser test. python pattern_test.py DATA_FOLDER
Use training archives documented in PATTERN_TESTS.md plus their untouched test splits.
"""
from pathlib import Path
import os,sys,base64,io,json,hashlib,collections
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parent
def data(folder):
    with ZipFile(folder/'bccd.zip') as z:
        ids=z.read(next(f for f in z.namelist() if f.endswith('/Main/test.txt'))).decode().split()
        train=z.read(next(f for f in z.namelist() if f.endswith('/Main/train.txt'))).decode().split()
        assert set(train).isdisjoint(ids)
        for f in sorted(z.namelist()):
            if '/JPEGImages/' in f and Path(f).stem in ids:
                yield 'BCCD',f,z.read(f),None
    with ZipFile(folder/'chula.zip') as z:
        paths=sorted(f for f in z.namelist() if '/Dataset/' in f and f.endswith('.jpg') and Path(f).stem.isdigit())
        seen={hashlib.sha256(z.read(p)).digest() for p in paths if int(Path(p).stem)%5}
        held=[]
        for p in paths:
            if int(Path(p).stem)%5:continue
            b=z.read(p)
            h=hashlib.sha256(b).digest()
            if h not in seen:held.append((p,b))
            seen.add(h)
        for p,b in held[:36]:yield 'Chula',p,b,None
    with ZipFile(folder/'crc.zip') as z:
        for key in ['ADI','NORM','TUM','DEB','LYM','STR','MUS','MUC']:
            paths=sorted(f for f in z.namelist() if '/'+key+'/' in f and f.endswith('.tif'))
            assert len(paths)>=130
            for f in paths[-10:]:
                b=io.BytesIO()
                Image.open(io.BytesIO(z.read(f))).convert('RGB').save(b,'JPEG',quality=95)
                yield 'CRC',f,b.getvalue(),None
    for f in sorted((folder/'oscc'/'test'/'images').glob('*.jpg')):
        boxes=[]
        for line in (f.parent.parent/'labels'/(f.stem+'.txt')).read_text().splitlines():
            v=list(map(float,line.split()[1:]))
            if len(v)==4:
                x,y,w,h=v
                boxes.append([x-w/2,y-h/2,x+w/2,y+h/2])
            else:boxes.append([min(v[::2]),min(v[1::2]),max(v[::2]),max(v[1::2])])
        yield 'OSCC',f.name,f.read_bytes(),boxes

def run(folder):
    counts=collections.defaultdict(collections.Counter)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or None)
        page=browser.new_page(offline=True)
        page.goto((root/'HistoField-0.8.0.html').as_uri())
        page.wait_for_selector('#scanPattern h2',timeout=60000)
        for group,f,b,boxes in data(folder):
            if len(sys.argv)>2 and group!=sys.argv[2]:continue
            src='data:image/jpeg;base64,'+base64.b64encode(b).decode()
            d=page.evaluate("""async ([src,full])=>{
                const im=new Image();im.src=src;await im.decode();
                const r=full?(await PatternEngine.identify(im)).result:PatternEngine.preliminary(im).early;
                return [r.workflow,r.group,r.marks.slice(0,1),!!r.single,!!r.region];
            }""",[src,boxes is not None or group=='CRC'])
            c=counts[group]
            c['n']+=1;c[d[0]]+=1
            if d[3]:c['centralCell']+=1
            if d[4]:c['autoCrop']+=1
            if group=='CRC':
                c['pattern_'+d[1]]+=1
            if boxes is not None:
                if d[1]=='scc':
                    c['suggested']+=1
                    if d[2] and any(x1<=d[2][0]['x']<=x2 and y1<=d[2][0]['y']<=y2 for x1,y1,x2,y2 in boxes):
                        c['topMarkInBox']+=1
                print(Path(f).stem.split('_jpg')[0],d[0],d[1],d[2],flush=True)
            if c['n']%18==0:print(group,c,flush=True)
        browser.close()
    print(json.dumps(counts,indent=2))
    return counts
if __name__=='__main__':run(Path(sys.argv[1]))
