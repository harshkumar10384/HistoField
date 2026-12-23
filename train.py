"""Train the browser's eight-logit cell network on BloodMNIST (28 x 28).
Usage: OPENBLAS_NUM_THREADS=2 python3 train.py /path/to/bloodmnist.npz
See SCANNING.md for provenance, controls, interpretation and dependencies.
"""
import argparse, base64, hashlib, json, subprocess, time
from pathlib import Path
import numpy as np

names = ['Basophil','Eosinophil','Erythroblast','Immature granulocyte',
         'Lymphocyte','Monocyte','Neutrophil','Platelet']
target = [0,1,4,5,6]
mean = np.array([190,155,175],np.float32)
scale = np.array([65,70,40],np.float32)
seed = 404
rng = np.random.default_rng(seed)

def load(path):
    if hashlib.md5(Path(path).read_bytes()).hexdigest()!='7053d0359d879ad8a5505303e11de1dc':
        raise ValueError('Expected official MedMNIST v2 BloodMNIST 28 px file.')
    with np.load(path,allow_pickle=False) as data:
        return {k:(data[k+'_images'],data[k+'_labels'].ravel()) for k in ['train','val','test']}

def param(val):
    return np.array(val,dtype='f')
def weight(n,k):
    return param(rng.normal(size=(n,k))*np.sqrt(2/n))

# Each block computes a 3x3 same convolution, batch normalization, ReLU and optional max pool.
# The running mean/variance and learned scale/offset are folded into the exported filters.
class Block:
    def __init__(self,c,k,pool):
        self.w=weight(c*9,k)
        self.g=param(np.ones(k))
        self.b=param(np.zeros(k))
        self.mu=param(np.zeros(k))
        self.var=param(np.ones(k))
        self.pool=pool
        self.c=c
        self.k=k

    def forward(self,x,train):
        n,h,_,c=x.shape
        pad=np.pad(x,((0,0),(1,1),(1,1),(0,0)))
        z=np.lib.stride_tricks.sliding_window_view(pad,(3,3),axis=(1,2))
        a=np.ascontiguousarray(z.transpose(0,1,2,4,5,3)).reshape(-1,9*c)
        raw=a@self.w
        if train:
            m=raw.mean(0)
            raw-=m
            v=(raw*raw).mean(0)
            self.mu=.93*self.mu+.07*m
            self.var=.93*self.var+.07*v
        else:
            raw-=self.mu
            v=self.var
        iv=1/np.sqrt(v+.0001)
        raw*=iv
        out=raw*self.g+self.b
        mask=out>0
        np.maximum(out,0,out=out)
        p=out.reshape(n,h,h,self.k)
        if self.pool:
            ab=p.reshape(n,h//2,2,h//2,2,self.k)
            q=ab.max(2).max(3)
            if train:
                mask=(ab==q[:,:,None,:,None,:]).reshape(mask.shape)&mask
            p=q
        if train: self.cache=(n,h,mask,a,raw,iv)
        return p

    def grad(self,d,first):
        n,h,mask,a,raw,iv=self.cache
        if self.pool:
            d=(mask.reshape(n,h//2,2,h//2,2,self.k)*d[:,:,None,:,None,:]).reshape(-1,self.k)
        else:
            d=d.reshape(-1,self.k)*mask
        db=d.sum(0)
        dg=(d*raw).sum(0)
        d-=(db+dg*raw)/len(d)
        d*=self.g*iv
        dw=a.T@d
        dx=None
        if not first:
            dx=np.zeros((n,h+2,h+2,self.c),'f')
            g=(d@self.w.T).reshape(n,h,h,3,3,self.c)
            for i in range(3):
                for j in range(3):
                    dx[:,i:i+h,j:j+h]+=g[:,:,:,i,j]
            dx=dx[:,1:-1,1:-1]
        self.cache=None
        return dx,[(self.w,dw),(self.b,db),(self.g,dg)]

    def export(self):
        fac=self.g/np.sqrt(self.var+.0001)
        return (self.w*fac).astype('f'),(self.b-self.mu*fac).astype('f')

def augment(x):
    n=len(x)
    if rng.random()<.5: x=x.transpose(0,2,1,3)
    x=x.copy()
    for axis in (1,2):
        ix=rng.random(n)<.5
        x[ix]=np.flip(x[ix],axis)
    # Small changes to the crop centre and framing.
    offset=rng.uniform(-1.3,1.3,(2,n,1))
    grid=np.arange(28)-13.5
    xy=np.clip(np.rint(13.5+offset+rng.uniform(.92,1.08,(1,n,1))*grid),0,27).astype(int)
    y=x[np.arange(n)[:,None,None],xy[0,:,:,None],xy[1,:,None,:]].astype('f')
    y-=mean
    y*=param(rng.uniform(.86,1.14,(n,1,1,1)))
    y+=param(rng.normal(0,6,(n,1,1,3))+rng.normal(0,6,(n,1,1,1)))
    return y/scale

def softmax(z):
    s=np.exp(z-z.max(1,keepdims=True))
    return s/s.sum(1,keepdims=True)

def predict(x,layers,w,b):
    pred=[]
    for lo in range(0,len(x),128):
        a=(x[lo:lo+128].astype('f')-mean)/scale
        for l in layers:a=l.forward(a,False)
        pred.append(a.mean((1,2))@w+b)
    return np.concatenate(pred)

def fit(data,epochs,batch):
    x,y=data['train']
    val,truth=data['val']
    layers=[Block(3,12,True),Block(12,24,True),Block(24,40,False),Block(40,40,False)]
    w=weight(40,8)
    b=param(np.zeros(8))
    states={}
    t=0
    best=np.inf
    for epoch in range(epochs):
        start=time.time()
        lr=.00015+.0024*(1+np.cos(np.pi*epoch/epochs))/2
        order=rng.permutation(len(x))
        correct=0
        for lo in range(0,len(order),batch):
            idx=order[lo:lo+batch]
            a=augment(x[idx])
            for l in layers: a=l.forward(a,True)
            z=a.mean((1,2))
            d=softmax(z@w+b)
            correct+=(d.argmax(1)==y[idx]).sum()
            d[np.arange(len(idx)),y[idx]]-=1.
            d/=len(idx)
            pairs=[(w,z.T@d),(b,d.sum(0))]
            d=np.broadcast_to((d@w.T)[:,None,None,:]/49,a.shape)
            for l in reversed(layers):
                d,params=l.grad(d,l is layers[0])
                pairs.extend(params)
            t+=1
            for p,g in pairs:
                if id(p) not in states:states[id(p)]=(np.zeros_like(p),np.zeros_like(p))
                m,v=states[id(p)]
                m*=.9
                m+=.1*g
                v*=.999
                v+=.001*g*g
                p-=lr*np.sqrt(1-.999**t)/(1-.9**t)*m/(np.sqrt(v)+1e-8)
        logits=predict(val,layers,w,b)
        loss=-np.log(softmax(logits)[np.arange(len(val)),truth]+1e-12).mean()
        print(f'{epoch+1:2d}  {time.time()-start:.1f}s  train {correct/len(y):.4f} val {(logits.argmax(1)==truth).mean():.4f} CE {loss:.5f}',flush=True)
        if loss<best:
            best=loss
            arrays=[arr for layer in layers for arr in layer.export()]+[w,b]
            np.savez('best.npz',epoch=epoch+1,**{'p'+str(i):a for i,a in enumerate(arrays)})

def evaluate(data,path):
    with np.load(path,allow_pickle=False) as f:
        arrays=[f['p'+str(i)] for i in range(10)]
        epoch=int(f['epoch'])
    layers=[]
    for i in range(4):
        mat,offset=arrays[2*i:2*i+2]
        l=Block(mat.shape[0]//9,len(offset),i<2)
        l.w=mat
        l.b=offset
        l.var.fill(.9999)
        layers.append(l)
    x,y=data['val']
    val=predict(x,layers,*arrays[-2:])
    temps=np.arange(.6,2.01,.05)
    temp=float(round(temps[np.argmin([-np.log(softmax(val/t)[np.arange(len(y)),y]+1e-12).mean() for t in temps])],2))
    vals=softmax(val/temp)
    use=np.isin(vals.argmax(1),target)
    thresh=.95
    for cut in np.arange(.65,.951,.025):
        ix=use&(vals.max(1)>=cut)
        if ix.sum()>0 and (y[ix]==vals.argmax(1)[ix]).mean()>=.97:
            thresh=round(float(cut),3)
            break
    # First validation example of each requested class, in dataset order.
    examples=[]
    for category in target:
        i=int(np.flatnonzero(y==category)[0])
        examples.append({'index':i,'label':names[category],
                         'rgb':base64.b64encode(x[i].tobytes()).decode('ascii')})
    raw=np.concatenate([a.ravel() for a in arrays]).astype('<f4')
    enc=base64.b64encode(raw.tobytes()).decode('ascii')
    obj={'examples':examples,'names':names,'mean':mean.tolist(),'scale':scale.tolist(),'channels':[3,12,24,40,40],
         'target':target,'temperature':temp,'cut':thresh,'epoch':epoch,'params':enc}
    Path('weights.js').write_text('// BloodMNIST (CC BY 4.0), Yang et al. and Acevedo et al. See SCANNING.md.\nconst cellWeights='+json.dumps(obj,separators=(',',':'))+';\n')
    stats={'epoch':epoch,'temperature':temp,'threshold':thresh,'classes':names}
    for split in ['val','test']:
        a,b=data[split]
        logits=val if split=='val' else predict(a,layers,*arrays[-2:])
        prob=softmax(logits/temp)
        top=prob.argmax(1)
        show=np.isin(top,target)&(prob.max(1)>=thresh)
        mask=np.isin(b,target)
        matrix=np.zeros((8,8),int)
        np.add.at(matrix,(b,top),1)
        stats[split]={'matrix':matrix.tolist(),'n':len(b),'correct8':int((b==top).sum()),
          'wbc':int(mask.sum()),'correct_wbc':int(((top==b)&mask).sum()),
          'shown_wbc':int((show&mask).sum()),'shown_other':int((show&~mask).sum()),
          'correct_shown':int(((b==top)&show).sum())}
        if split=='test':
            np.savez('crosscheck.npz',x=a[:32],logits=logits[:32])
    print(json.dumps(stats))
    Path('metrics.json').write_text(json.dumps(stats,indent=2)+'\n')

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('archive')
    ap.add_argument('--epochs',type=int,default=24)
    ap.add_argument('--evaluate-only',action='store_true')
    args=ap.parse_args()
    data=load(args.archive)
    if not args.evaluate_only:fit(data,args.epochs,96)
    evaluate(data,'best.npz')
    if Path('evaluate.mjs').exists() and Path('network.js').exists():
        x,y=data['test']
        rows=np.column_stack([y.astype('u1'),x.reshape(len(x),-1)])
        output=subprocess.run(['node','evaluate.mjs'],input=rows.tobytes(),capture_output=True,check=True)
        Path('browser-metrics.json').write_bytes(output.stdout)

