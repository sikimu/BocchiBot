"""BocchiBot character Transformer. Run from any directory with Python + NumPy."""
import os
os.environ["OPENBLAS_NUM_THREADS"]="1"
from pathlib import Path
from time import perf_counter
import re, json, struct
import numpy as np
import transformer as tf

ROOT=Path(__file__).resolve().parents[1]
import hashlib

def corpus():
    data=ROOT/'data'
    result=[]
    seen=set()
    for item in json.loads((data/'sources.json').read_text(encoding='utf8')):
        path=data/'train'/f"{item['id']}.txt"
        raw=path.read_bytes()
        digest=hashlib.sha256(raw).hexdigest()
        if digest!=item['kana_sha256'] or digest in seen:
            raise ValueError(f'Changed or duplicate text: {path}')
        seen.add(digest)
        text=raw.decode('utf8')
        if not re.fullmatch('[ぁ-ゖー。、]{2,}',text) or len(text)!=item['chars']:
            raise ValueError(path)
        result.append(text)
    return result

books=corpus()
ABC=''.join(sorted(set(''.join(books))))
SEED=42
STEPS=1000

def encode(text,alphabet):
    ids={c:i for i,c in enumerate(alphabet)}
    return np.array([ids.get(c,len(ids)) for c in text])

def fit(p,steps,lr):
    # Each possible 256-character input window has equal sampling probability.
    docs=[encode(text,ABC) for text in books]
    offsets=np.cumsum([0]+[max(1,len(doc)-tf.T) for doc in docs])
    rng=np.random.default_rng(SEED)
    m,v=[list(map(np.zeros_like,p)) for _ in range(2)]
    for step in range(1,steps+1):
        batch=np.full((tf.T+1,4),len(ABC))
        for col,start in enumerate(rng.integers(offsets[-1],size=4)):
            i=np.searchsorted(offsets,start,side='right')-1
            j=start-offsets[i]
            chunk=docs[i][j:j+tf.T+1]
            batch[:len(chunk),col]=chunk
        mask=batch[1:]<len(ABC)
        loss,grads=tf.gradient(p,batch[:-1],batch[1:][mask],mask)
        if step==1 or step%100==0:
            print(step,loss,flush=True)
        for j,g in enumerate(grads):
            m[j]=.9*m[j]+.1*g
            v[j]=.999*v[j]+.001*g*g
            p[j]-=lr*(m[j]/(1-.9**step))/(np.sqrt(v[j]/(1-.999**step))+1e-8)

if __name__=='__main__':
    start=perf_counter()
    p=tf.init(len(ABC),SEED)
    fit(p,STEPS,.001)
    flat=np.concatenate([a.ravel() for a in p]).astype('<f4')
    assert np.isfinite(flat).all()
    header=json.dumps(dict(chars=ABC,h=tf.D,context=tf.T),ensure_ascii=False).encode()
    raw=b'TRF2'+struct.pack('<I',len(header))+header+flat.tobytes()
    (ROOT/'transformer.bin').write_bytes(raw)
    print('transformer.bin',len(ABC),len(flat),len(raw),perf_counter()-start)
