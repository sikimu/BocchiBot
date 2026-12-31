"""One causal head, pre-RMSNorm, ReLU FFN. Matrices are input x output."""
import numpy as np

D=256
T=256
def positions(width):
    phase=np.arange(T)[:,None]/10000**(np.arange(0,width,2)/width)
    return np.stack([np.sin(phase),np.cos(phase)],axis=-1).reshape(T,width).astype('f')

pos=positions(D)
future=np.triu(np.ones((T,T),dtype=bool),1)

def init(vocab,seed,*,layers=1,width=D):
    rng=np.random.default_rng(seed)
    def weight(m,n):
        return rng.normal(0,m**-.5,(m,n)).astype('f')
    params=[rng.normal(0,.5,(vocab+1,width)).astype('f')]
    for _ in range(layers):
        params.extend([weight(width,3*width),weight(width,width),
                       weight(width,4*width),weight(4*width,width)])
    return params+[weight(width,vocab+1)]

def norm(x):
    scale=np.sqrt((x*x).mean(-1,keepdims=True)+1e-5)
    y=x/scale
    def backward(g):
        return (g-y*(g*y).mean(-1,keepdims=True))/scale
    return y,backward

def softmax(z):
    # Both callers pass disposable logits.
    z-=z.max(-1,keepdims=True)
    np.exp(z,out=z)
    z/=z.sum(-1,keepdims=True)
    return z

def linear(x,w):
    # Issue one matrix multiplication across the batch and time axes.
    return (x.reshape(-1,x.shape[-1])@w).reshape(*x.shape[:2],-1)

def outer(x,y):
    return x.reshape(-1,x.shape[-1]).T @ y.reshape(-1,y.shape[-1])

def gradient(params,x,targets,active):
    if len(params)!=6 or params[0].shape[1]!=D:
        raise ValueError('NumPy training supports the original 1-layer model only')
    E,QKV,O,A,B,U=params
    tokens=x.T
    h=E[tokens]+pos[:len(x)]
    a,da=norm(h)
    q,k,v=np.split(linear(a,QKV),3,axis=-1)
    scores=(q@k.transpose(0,2,1))/D**.5
    np.copyto(scores,-np.inf,where=future[:len(x),:len(x)])
    att=softmax(scores)
    mix=att@v
    h=h+linear(mix,O)
    b,db=norm(h)
    relu=linear(b,A)
    np.maximum(relu,0,out=relu)
    out,dout=norm(h+linear(relu,B))
    states=out.transpose(1,0,2)[active]
    logits=states@U
    p=softmax(logits)
    rows=np.arange(len(targets))
    loss=-np.log(p[rows,targets]).mean()

    p[rows,targets]-=1
    p/=len(targets)
    g=np.zeros_like(out)
    g.transpose(1,0,2)[active]=p@U.T
    g=dout(g)
    dB=outer(relu,g)
    dr=linear(g,B.T)
    dr*=relu>0
    dA=outer(b,dr)
    g=g+db(linear(dr,A.T))
    dO=outer(mix,g)
    dm=linear(g,O.T)
    dv=att.transpose(0,2,1)@dm
    dw=dm@v.transpose(0,2,1)
    ds=att*(dw-(dw*att).sum(-1,keepdims=True))/D**.5
    dqkv=np.concatenate([ds@k,ds.transpose(0,2,1)@q,dv],axis=-1)
    dE=np.zeros_like(E)
    # Accumulate whole rows in the original order, including repeated IDs.
    de=g+da(linear(dqkv,QKV.T))
    for idx,update in zip(tokens.flat,de.reshape(-1,D)):
        dE[idx]+=update
    return loss,[dE,outer(a,dqkv),dO,dA,dB,states.T@p]
