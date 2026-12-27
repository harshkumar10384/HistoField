"""Train the experimental whole-field router locally. See PATTERN_TESTS.md for sources."""
from train_patterns import *
from zipfile import ZipFile
import hashlib
GROUPS=['film','scc','steat','liver','fat','kidney','gut','gland','skin','other']
def load(folder):
    fields={k:[] for k in GROUPS}
    def add(group,buf):
        im=cv2.imdecode(np.frombuffer(buf,np.uint8),1)
        fields[group].append(cv2.resize(im,(256,256),interpolation=cv2.INTER_AREA))
    bank=json.loads((HERE/'tissueBank.js').read_text().split('const TissueBank=')[1].strip()[:-1])
    for item in bank:
        for _ in range(20 if item['group'] in ['scc','film','gland','fat'] else 1):
            add(item['group'],base64.b64decode(item['image'].split(',')[1]))
    for im,box,key in read_images(folder/'oscc','train'):
        fields['scc'].append(cv2.resize(im,(256,256),interpolation=cv2.INTER_AREA))
    with ZipFile(folder/'bccd.zip') as z:
        train=z.read(next(f for f in z.namelist() if f.endswith('/Main/train.txt'))).decode().split()
        for f in sorted(z.namelist()):
            if '/JPEGImages/' in f and Path(f).stem in train:add('film',z.read(f))
    with ZipFile(folder/'chula.zip') as z:
        paths=sorted(f for f in z.namelist() if '/Dataset/' in f and f.endswith('.jpg') and Path(f).stem.isdigit())
        for f in [p for p in paths if int(Path(p).stem)%5][:200]:add('film',z.read(f))
    with ZipFile(folder/'crc.zip') as z:
        for key,out in [('ADI','fat'),('NORM','gland'),('TUM','gland'),('DEB','other'),('LYM','other'),('STR','other'),('MUS','other'),('MUC','other')]:
            for f in sorted(f for f in z.namelist() if '/'+key+'/' in f and f.endswith('.tif'))[:120]:add(out,z.read(f))
    print({k:len(v) for k,v in fields.items()},flush=True)
    return [fields[k] for k in GROUPS]
def getbatch(pool):
    x,y=[],[]
    for i in range(48):
        j=random.choice([0,0,0,1,1,2,3,4,5,6,7,8,9,9])
        im=random.choice(pool[j])
        d=random.randint(115,256) if i%2==0 else 256
        a,b=random.randint(0,256-d),random.randint(0,256-d)
        u=cv2.resize(im[a:a+d,b:b+d],(127,127),interpolation=cv2.INTER_AREA)
        if random.random()<.5:u=cv2.flip(u,1)
        u=np.rot90(u,random.randrange(4))
        if random.random()<.22:u=cv2.GaussianBlur(u,(5,5),random.uniform(.3,1.08))
        x.append(u);y.append(j)
    t=torch.from_numpy(np.stack(x)).float()
    lum=t.mean(3,keepdim=True)
    t=lum+(t-lum)*torch.empty(48,1,1,1).uniform_(.55,1.4)
    t=(t-160)*torch.empty(48,1,1,1).uniform_(.7,1.3)+160
    t+=torch.randn(48,1,1,1)*13+torch.randn(48,1,1,3)*8
    b,g,r=t.clamp_(0,255).unbind(3)
    x=torch.stack([((r+b+2*g)*.25-162)/54,(r-b)/55,((r+b)*.5-g-30)/37],3)
    return x.permute(0,3,1,2),torch.tensor(y)
def run(folder):
    random.seed(713)
    torch.manual_seed(713)
    pool=load(folder)
    ci=3
    ops=[]
    for i,co in enumerate([12,20,32,48,64]):
        ops.extend([nn.Conv2d(ci,co,5 if i==0 else 3,2,bias=False),nn.BatchNorm2d(co),nn.ReLU()])
        ci=co
    net=nn.Sequential(*ops,nn.Conv2d(ci,len(GROUPS),1)).to(memory_format=torch.channels_last)
    steps=1250
    opt=torch.optim.AdamW(net.parameters(),weight_decay=.007)
    schedule=torch.optim.lr_scheduler.OneCycleLR(opt,.003,steps,pct_start=.08)
    start=time.time()
    stats=[]
    for i in range(1,steps+1):
        x,y=getbatch(pool)
        opt.zero_grad()
        scores=net(x).mean((2,3))
        loss=nn.functional.cross_entropy(scores,y,label_smoothing=.04)
        loss.backward()
        opt.step()
        schedule.step()
        stats.append([loss.item(),(scores.argmax(1)==y).float().mean().item()])
        if i%50==0:
            print(i,np.round(np.mean(stats,axis=0),4),round(time.time()-start,2),flush=True)
            stats=[]
        if i%250==0:
            net.eval()
            export(net,HERE/'fieldWeights.js')
            p=HERE/'fieldWeights.js'
            p.write_text(p.read_text().replace('PearlWeights','FieldWeights'))
            net.train()
if __name__=='__main__':run(Path(sys.argv[1]))
