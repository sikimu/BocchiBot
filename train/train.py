"""BocchiBot character RNN. Run from any directory with Python + NumPy."""
import os, argparse
os.environ["OPENBLAS_NUM_THREADS"]="1"
from pathlib import Path
from time import perf_counter
import re, json, struct, unicodedata
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
def read(name):
    path=ROOT/'data'/name
    return unicodedata.normalize('NFC',path.read_text(encoding='utf8')).rstrip('\n') if path.exists() else ''
book=read('book.txt')
if not book.strip():
    raise SystemExit('data/book.txt に学習する本文を追加してください。')
if not re.fullmatch('[ぁ-ゖー。、]+',book):
    raise SystemExit('本文はひらがなと「ー。、」だけにしてください。')
parser=argparse.ArgumentParser()
parser.add_argument('--transformer',action='store_true')
parser.add_argument('--compare',action='store_true')
args=parser.parse_args() if __name__=='__main__' else parser.parse_args([])
if args.compare:
    cut=int(.9*len(book))
    book,test=book[:cut],book[cut:]
ABC=''.join(sorted(set(book)))
ids={c:i for i,c in enumerate(ABC)}
EOS,TEXT=len(ABC),len(ABC)+3  # RNN2 の予約領域を維持
H,SEED=64,42
def encode(s):
    return [ids.get(c,TEXT) for c in s]

def init():
    rng = np.random.default_rng(SEED)
    def rand(m,n):
        return rng.normal(0, 1/np.sqrt(H), (m,n)).astype('f')
    return [rand(TEXT+1,H), rand(H,H), np.zeros(H,'f'), rand(H,EOS+1), np.zeros(EOS+1,'f')]

def gradient(params, x, targets, active, evaluate=False):
    W, R, b, U, c = params
    h = np.zeros((len(x)+1, x.shape[1], H), 'f')
    for t, token in enumerate(x):
        h[t+1] = np.tanh(W[token] + h[t] @ R + b)
    states = h[1:][active]
    z = states @ U + c
    p = np.exp(z-z.max(axis=1, keepdims=True))
    p /= p.sum(axis=1, keepdims=True)
    rows = np.arange(len(targets))
    loss = -np.log(p[rows,targets]).mean()
    if evaluate:
        return loss,z
    p[rows,targets] -= 1
    p /= len(targets)
    dh = np.zeros_like(h)
    dh[1:][active] = p @ U.T
    # BPTT
    dW, dR, db = map(np.zeros_like, (W,R,b))
    for t in reversed(range(len(x))):
        dz = dh[t+1] * (1-h[t+1]**2)
        np.add.at(dW, x[t], dz)
        dR += h[t].T @ dz
        db += dz.sum(axis=0)
        dh[t] += dz @ R.T
    return loss, [dW,dR,db,states.T @ p,p.sum(axis=0)]

def chunks(s):
    # Teacher forcing. Exclude unseen targets from loss, use TEXT for unknown input.
    n=(len(s)+31)//32
    x=np.full((33,n),EOS)
    for i in range(n):
        seq=[TEXT]+encode(s[i*32:i*32+32])
        x[:len(seq),i]=seq
    active=x[1:]<EOS
    return x[:-1],x[1:][active],active

def fit(p,steps,lr,gradient=gradient):
    rng=np.random.default_rng(SEED)
    m,v=[list(map(np.zeros_like,p)) for _ in range(2)]
    for step in range(1,steps+1):
        start=int(rng.integers(min(len(book),32)))
        x,y,mask=chunks(book[start:])
        cols=rng.choice(x.shape[1],min(32,x.shape[1]),replace=False)
        X=x[:,cols]
        M=mask[:,cols]
        full=np.full_like(x,EOS)
        full[mask]=y
        targets=full[:,cols]
        _,grads=gradient(p,X,targets[M],M)
        for j,g in enumerate(grads):
            m[j]=.9*m[j]+.1*g
            v[j]=.999*v[j]+.001*g*g
            p[j]-=lr*(m[j]/(1-.9**step))/(np.sqrt(v[j]/(1-.999**step))+1e-8)

if __name__=='__main__':
    import transformer as tf
    for use_tf in ([False,True] if args.compare else [args.transformer]):
        start=perf_counter()
        p=tf.init(EOS,SEED) if use_tf else init()
        grad=tf.gradient if use_tf else gradient
        name='transformer.bin' if use_tf else 'weights.bin'
        fit(p,140,.005,grad)
        x,y,mask=chunks(test if args.compare else read('holdout.txt'))
        if len(y):
            loss,z=grad(p,x,y,mask,evaluate=True)
            print(name,'holdout',len(y),'correct',sum(z.argmax(1)==y),'loss',loss)
        if args.compare:
            continue
        flat=np.concatenate([a.ravel() for a in p]).astype('<f4')
        assert np.isfinite(flat).all()
        header=json.dumps(dict(chars=ABC,h=tf.D if use_tf else H),ensure_ascii=False).encode()
        magic=b'TRF1' if use_tf else b'RNN2'
        raw=magic+struct.pack('<I',len(header))+header+flat.tobytes()
        (ROOT/name).write_bytes(raw)
        print(name,len(ABC),len(flat),len(raw),perf_counter()-start)
