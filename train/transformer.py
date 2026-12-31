"""One causal head, pre-RMSNorm, ReLU FFN. Matrices are input x output."""
import numpy as np

D=30
phase=np.arange(32)[:,None]/10000**(np.arange(0,D,2)/D)
pos=np.stack([np.sin(phase),np.cos(phase)],axis=-1).reshape(32,D).astype('f')

def init(vocab,seed):
    rng=np.random.default_rng(seed)
    def weight(m,n):
        return rng.normal(0,m**-.5,(m,n)).astype('f')
    return [rng.normal(0,.5,(vocab+1,D)).astype('f'),
            weight(D,3*D),weight(D,D),weight(D,4*D),weight(4*D,D),weight(D,vocab+1)]

def norm(x):
    scale=np.sqrt((x*x).mean(-1,keepdims=True)+1e-5)
    y=x/scale
    def backward(g):
        return (g-y*(g*y).mean(-1,keepdims=True))/scale
    return y,backward

def softmax(z):
    p=np.exp(z-z.max(-1,keepdims=True))
    return p/p.sum(-1,keepdims=True)

def outer(x,y):
    return x.reshape(-1,x.shape[-1]).T @ y.reshape(-1,y.shape[-1])

def gradient(params,x,targets,active,evaluate=False):
    E,QKV,O,A,B,U=params
    # Input comes from the RNN batcher. Map TEXT and padding to the start row.
    tokens=np.minimum(x.T,len(E)-1)
    h=E[tokens]+pos[:len(x)]
    a,da=norm(h)
    q,k,v=np.split(a@QKV,3,axis=-1)
    scores=(q@k.transpose(0,2,1))/D**.5
    i,j=np.triu_indices(len(x),1)
    scores[:,i,j]=-np.inf
    att=softmax(scores)
    mix=att@v
    h=h+mix@O
    b,db=norm(h)
    relu=np.maximum(b@A,0)
    out,dout=norm(h+relu@B)
    states=out.transpose(1,0,2)[active]
    logits=states@U
    p=softmax(logits)
    rows=np.arange(len(targets))
    loss=-np.log(p[rows,targets]).mean()
    if evaluate:
        return loss,logits

    p[rows,targets]-=1
    p/=len(targets)
    g=np.zeros_like(out)
    g.transpose(1,0,2)[active]=p@U.T
    g=dout(g)
    dB=outer(relu,g)
    dr=(g@B.T)*(relu>0)
    dA=outer(b,dr)
    g=g+db(dr@A.T)
    dO=outer(mix,g)
    dm=g@O.T
    dv=att.transpose(0,2,1)@dm
    dw=dm@v.transpose(0,2,1)
    ds=att*(dw-(dw*att).sum(-1,keepdims=True))/D**.5
    dqkv=np.concatenate([ds@k,ds.transpose(0,2,1)@q,dv],axis=-1)
    dE=np.zeros_like(E)
    np.add.at(dE,tokens,g+da(dqkv@QKV.T))
    return loss,[dE,outer(a,dqkv),dO,dA,dB,states.T@p]
