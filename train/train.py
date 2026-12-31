"""BocchiBot character Transformer. Run from any directory with Python + NumPy."""
import os
os.environ["OPENBLAS_NUM_THREADS"]="1"
from pathlib import Path
from time import perf_counter
import re, json, struct, unicodedata
import numpy as np
import transformer as tf

ROOT=Path(__file__).resolve().parents[1]
def read(name):
    path=ROOT/'data'/name
    return unicodedata.normalize('NFC',path.read_text(encoding='utf8')).rstrip('\n') if path.exists() else ''
book=read('book.txt')
if len(book.strip())<2:
    raise SystemExit('data/book.txt に学習する本文を追加してください。')
if not re.fullmatch('[ぁ-ゖー。、]+',book):
    raise SystemExit('本文はひらがなと「ー。、」だけにしてください。')
ABC=''.join(sorted(set(book)))
ids={c:i for i,c in enumerate(ABC)}
EOS=TEXT=len(ABC)
SEED=42
def encode(s):
    return [ids.get(c,TEXT) for c in s]

def chunks(s):
    # 256 real inputs and the next 256 targets, shifted by one character.
    n=(max(0,len(s)-1)+tf.T-1)//tf.T
    x=np.full((tf.T+1,n),EOS)
    for i in range(n):
        seq=encode(s[i*tf.T:(i+1)*tf.T+1])
        x[:len(seq),i]=seq
    active=x[1:]<EOS
    return x[:-1],x[1:][active],active

def fit(p,steps,lr):
    rng=np.random.default_rng(SEED)
    m,v=[list(map(np.zeros_like,p)) for _ in range(2)]
    for step in range(1,steps+1):
        start=int(rng.integers(min(len(book)-1,tf.T)))
        x,y,mask=chunks(book[start:])
        cols=rng.choice(x.shape[1],min(4,x.shape[1]),replace=False)
        X=x[:,cols]
        M=mask[:,cols]
        full=np.full_like(x,EOS)
        full[mask]=y
        targets=full[:,cols]
        loss,grads=tf.gradient(p,X,targets[M],M)
        if step==1 or step%20==0:
            print(step,loss,flush=True)
        for j,g in enumerate(grads):
            m[j]=.9*m[j]+.1*g
            v[j]=.999*v[j]+.001*g*g
            p[j]-=lr*(m[j]/(1-.9**step))/(np.sqrt(v[j]/(1-.999**step))+1e-8)

if __name__=='__main__':
    start=perf_counter()
    p=tf.init(EOS,SEED)
    fit(p,140,.001)
    x,y,mask=chunks(read('holdout.txt'))
    if len(y):
        loss,z=tf.gradient(p,x,y,mask,evaluate=True)
        print('holdout',len(y),'correct',sum(z.argmax(1)==y),'loss',loss)
    flat=np.concatenate([a.ravel() for a in p]).astype('<f4')
    assert np.isfinite(flat).all()
    header=json.dumps(dict(chars=ABC,h=tf.D,context=tf.T),ensure_ascii=False).encode()
    raw=b'TRF2'+struct.pack('<I',len(header))+header+flat.tobytes()
    (ROOT/'transformer.bin').write_bytes(raw)
    print('transformer.bin',len(ABC),len(flat),len(raw),perf_counter()-start)
