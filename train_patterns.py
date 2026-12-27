"""Small fully convolutional study aid. Usage: python train_patterns.py /path/to/extracted/oscc-bacw9-v2
See PATTERN_TESTS.md for the source, scope and limitations of the box labels.
Requires Python, PyTorch (CPU), NumPy and OpenCV. No images are downloaded.
"""
from pathlib import Path
import os, sys, random, math, time, json, base64
import torch
from torch import nn
import numpy as np
import cv2

HERE = Path(__file__).resolve().parent
cv2.setNumThreads(1)
torch.set_num_threads(4)
def annotations(path):
    boxes = []
    for line in path.read_text().splitlines():
        if not line.strip():
            continue
        # Both class IDs describe the same feature. Convert polygons to bounding boxes.
        v = np.asarray(line.split()[1:], float)
        if len(v) == 4:
            x,y,w,h = v
        else:
            a = v.reshape(-1,2)
            x,y = (a.min(0)+a.max(0))*.5
            w,h = np.ptp(a,axis=0)
        if min(w,h)>0:
            boxes.append((x,y,w,h))
    return np.array(boxes)*640

def read_images(folder, split):
    seen = set()
    records = []
    for path in sorted((folder/split/'images').glob('*.jpg')):
        key = path.name.split('_jpg')[0]
        if key in seen:
            continue
        seen.add(key)
        im = cv2.imread(str(path))
        # The training export has extra salt/pepper noise at 5% of pixels.
        if split=='train':
            im = cv2.medianBlur(im,3)
        records.append((im,annotations(folder/split/'labels'/(path.stem+'.txt')),key))
    return records

def feature(p):
    b,g,r = cv2.split(p.astype('float32'))
    return np.stack([((r+b+2*g)*.25-162)/54,(r-b)/55,((r+b)*.5-g-30)/37],-1)

def model():
    ops = []
    ci = 3
    for i,co in enumerate([12,16,24,32,32,32]):
        ops.extend([nn.Conv2d(ci,co,5 if i==0 else 3,2 if i<3 else 1,bias=False),
                    nn.BatchNorm2d(co),nn.ReLU()])
        ci=co
    return nn.Sequential(*ops,nn.Conv2d(ci,1,1)).to(memory_format=torch.channels_last)

def make_pool(records):
    pos,neg = [],[]
    for im,boxes,key in records:
        # Balance low-power fields with close-ups regardless of the number of boxes.
        group = [(im,x,y,math.sqrt(w*h),w/h) for x,y,w,h in boxes]
        if group:
            pos.append(group)
        if key.startswith('OSCC'):
            neg.append((im,boxes))
    controls = []
    for name in ('gut','steat','renal','inf','blood','fat'):
        c = cv2.imread(str(HERE/(name+'.jpg')))
        controls.append(cv2.resize(c,(640,640),interpolation=cv2.INTER_AREA))
    return pos,neg,controls

def sample(pool,positive):
    choose=random.choice
    rand=random.uniform
    pos,neg,controls=pool
    if positive:
        im,x,y,d,ratio=choose(choose(pos))
        x+=rand(-.16,.16)*d
        y+=rand(-.16,.16)*d
        pixel=d/rand(22,42)
        aspect=math.exp(rand(-.24,.24))
    else:
        if random.random()<.27:
            im,boxes=choose(controls),[]
        else:
            im,boxes=choose(neg)
        pixel=math.exp(rand(-.55,2.45))
        aspect=math.exp(rand(-.3,.3))
        for _ in range(18):
            x,y=rand(0,640),rand(0,640)
            if all(math.hypot(cx-x,cy-y)>.56*math.sqrt(w*h)+pixel*4 for cx,cy,w,h in boxes):
                break
    theta=rand(0,math.tau)
    c,s=math.cos(theta)*pixel,math.sin(theta)*pixel
    a,b=c*aspect,s*aspect
    m=np.float32([[a,-s,x-32*(a-s)],[b,c,y-32*(b+c)]])
    patch=cv2.warpAffine(im,m,(65,65),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT_101)
    if random.random()<.4:
        patch=cv2.GaussianBlur(patch,(5,5),rand(.4,1.24))
    return patch

def batch(pool,n):
    count=n//3
    x=np.stack([sample(pool,i<count) for i in range(n)])
    t=torch.from_numpy(x).float()
    lum = t.mean(3,keepdim=True)
    t=lum+(t-lum)*torch.empty(n,1,1,1).uniform_(.64,1.36)
    t=(t-155)*torch.empty(n,1,1,1).uniform_(.72,1.3)+155
    t+=torch.randn(n,1,1,1)*16+torch.randn(n,1,1,3)*9
    t=(t+torch.randn_like(t)*torch.rand(n,1,1,1)*5).clamp_(0,255)
    b,g,r=t.unbind(3)
    x=torch.stack([((r+b+2*g)*.25-162)/54,(r-b)/55,((r+b)*.5-g-30)/37],3)
    return x.permute(0,3,1,2), (torch.arange(n)<count).float()

def export(net,output):
    layers=[]
    def encode(t):
        return base64.b64encode(t.detach().numpy().astype('<f4').tobytes()).decode()
    for i in range(0,len(net),3):
        c=net[i]
        if i+1<len(net):
            c=torch.nn.utils.fusion.fuse_conv_bn_eval(c,net[i+1])
        layers.append(dict(n=c.out_channels,k=c.kernel_size[0],s=c.stride[0],
            w=encode(c.weight.permute(2,3,1,0)),b=encode(c.bias)))
    output.write_text('// HistoField · see PATTERN_TESTS.md for training and attribution.\nconst PearlWeights='+json.dumps(layers,separators=(',',':'))+';\n')

def train(folder):
    torch.manual_seed(703)
    np.random.seed(703)
    random.seed(703)
    rows=read_images(folder,'train')
    pool=make_pool(rows)
    print(len(rows),'training filenames,',sum(len(r[1]) for r in rows),'regions')
    net=model()
    steps=2000
    opt=torch.optim.AdamW(net.parameters(),weight_decay=.006)
    scheduler=torch.optim.lr_scheduler.OneCycleLR(opt,.0025,steps,pct_start=.1)
    start=time.time()
    stats=[]
    for i in range(steps):
        x,y=batch(pool,64)
        opt.zero_grad()
        scores=net(x).flatten()
        loss=nn.functional.binary_cross_entropy_with_logits(scores,y)
        loss.backward()
        opt.step()
        scheduler.step()
        stats.append([loss.item(),((scores>0)==y.bool()).float().mean().item()])
        if (i+1)%100==0:
            print(i+1,'loss, accuracy',np.round(np.mean(stats,0),4),'seconds',round(time.time()-start,1),flush=True)
            stats=[]
            if (i+1)%500==0:
                net.eval()
                export(net,HERE/'pearlWeights.js')
                net.train()

if __name__=='__main__':
    train(Path(sys.argv[1]))
