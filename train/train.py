"""BocchiBot character Transformer. Run from any directory with Python + NumPy."""
import os, sys
from pathlib import Path
from time import perf_counter
import re, json, struct
if __name__=='__main__':
    # Embedded Python on Windows may omit the script directory.
    sys.path.insert(0,str(Path(__file__).resolve().parent))
from training_cli import DEFAULT_STEPS, options
if __name__=='__main__':
    args=options()
os.environ.setdefault("OPENBLAS_NUM_THREADS","1")
import numpy as np
import transformer as tf

ROOT=Path(__file__).resolve().parents[1]
import hashlib

def corpus(root=ROOT):
    data=root/'data'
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

SEED=42
STEPS=DEFAULT_STEPS

def encode(text,alphabet):
    ids={c:i for i,c in enumerate(alphabet)}
    return np.array([ids.get(c,len(ids)) for c in text])

def batches(docs,vocab,steps):
    # Each possible 256-character input window has equal sampling probability.
    lengths=np.fromiter(map(len,docs),dtype=np.int64,count=len(docs))
    offsets=np.cumsum(np.insert(np.maximum(1,lengths-tf.T),0,0))
    rng=np.random.default_rng(SEED)
    template=np.full((tf.T+1,4),vocab)
    # Resolve windows in bounded blocks, retaining the original four draws
    # per step in row-major order. Only materialize one batch at a time.
    for start in range(0,steps,256):
        sampled=rng.integers(offsets[-1],size=(min(256,steps-start),4))
        indices=np.searchsorted(offsets[1:],sampled,side='right')
        positions=sampled-offsets[indices]
        for ids,starts in zip(indices.tolist(),positions.tolist()):
            batch=template.copy()
            for col,(i,j) in enumerate(zip(ids,starts)):
                chunk=docs[i][j:j+tf.T+1]
                batch[:len(chunk),col]=chunk
            yield batch

def fit(p,steps,lr,docs,vocab,report=None):
    m,v=[list(map(np.zeros_like,p)) for _ in range(2)]
    scratch=np.empty(max(a.size for a in p),dtype=p[0].dtype)
    for step,batch in enumerate(batches(docs,vocab,steps),1):
        mask=batch[1:]<vocab
        loss,grads=tf.gradient(p,batch[:-1],batch[1:][mask],mask)
        # Reuse one working array and the consumed gradient for Adam.
        # Preserve float32 operation order, including bias correction.
        correction1,correction2=1-.9**step,1-.999**step
        for j,g in enumerate(grads):
            work=scratch[:g.size].reshape(g.shape)
            np.multiply(.1,g,out=work)
            m[j]*=.9
            m[j]+=work
            np.multiply(.001,g,out=work)
            work*=g
            v[j]*=.999
            v[j]+=work
            np.divide(m[j],correction1,out=work)
            work*=lr
            np.divide(v[j],correction2,out=g)
            np.sqrt(g,out=g)
            g+=1e-8
            work/=g
            p[j]-=work
        if report:
            report(step,loss)

def train_model(docs,alphabet,output,steps=STEPS,device='cpu'):
    start=perf_counter()
    p=tf.init(len(alphabet),SEED)
    warmup=5 if steps>5 else 0
    timed_start=start

    def report(step,loss):
        nonlocal timed_start
        if step in (1,warmup,steps) or step%100==0:
            value=float(loss)  # also synchronizes the CUDA stream
            if not np.isfinite(value):
                raise FloatingPointError(f'Non-finite loss at step {step}')
            if step==warmup:
                timed_start=perf_counter()
            if step in (1,steps) or step%100==0:
                print(f'step {step} loss {value:.7f}',flush=True)

    if device=='cuda':
        from cuda_train import fit_cuda
        fit_cuda(p,batches(docs,len(alphabet),steps),.001,report)
    elif device=='cpu':
        print('CPU, BLAS threads:',os.environ['OPENBLAS_NUM_THREADS'],flush=True)
        fit(p,steps,.001,docs,len(alphabet),report)
    else:
        raise ValueError(device)
    end=perf_counter()
    print(f'{steps} steps in {end-start:.3f}s, {(end-timed_start)*1000/(steps-warmup):.3f} ms/step after {warmup} warmup steps')
    raw=model_bytes(p,alphabet)
    if output is not None:
        output.write_bytes(raw)
        print(output,len(alphabet),sum(a.size for a in p),len(raw),perf_counter()-start)

def model_bytes(p,alphabet):
    flat=np.concatenate([a.ravel() for a in p]).astype('<f4')
    if not np.isfinite(flat).all():
        raise FloatingPointError('Non-finite model weights')
    meta=dict(chars=alphabet,h=p[0].shape[1],context=tf.T)
    if len(p)!=6:
        meta['layers']=(len(p)-2)//4
    header=json.dumps(meta,ensure_ascii=False).encode()
    return b'TRF2'+struct.pack('<I',len(header))+header+flat.tobytes()

def load_model(path,alphabet,*,layers,width):
    """Read TRF2 weights for a fresh optimizer, preserving the exact character IDs."""
    raw=path.read_bytes()
    if len(raw)<8 or raw[:4]!=b'TRF2':
        raise ValueError('Expected a TRF2 model')
    end=8+struct.unpack_from('<I',raw,4)[0]
    if end>len(raw):
        raise ValueError('Truncated TRF2 header')
    meta=json.loads(raw[8:end].decode('utf8'))
    if (not isinstance(meta,dict) or not isinstance(alphabet,str) or meta.get('chars')!=alphabet or
            not re.fullmatch('[ぁ-ゖー。、]+',alphabet) or len(set(alphabet))!=len(alphabet)):
        raise ValueError('TRF2 alphabet mismatch')
    depth=meta.get('layers',1)
    if (meta.get('context')!=tf.T or meta.get('h')!=width or type(width) is not int or
            width not in (192,256) or type(depth) is not int or depth not in (1,2) or depth!=layers):
        raise ValueError('TRF2 architecture mismatch')
    n=len(alphabet)+1
    block=[(width,3*width),(width,width),(width,4*width),(4*width,width)]
    shapes=[(n,width)]+block*depth+[(width,n)]
    if len(raw)!=end+4*sum(m*k for m,k in shapes):
        raise ValueError('Invalid TRF2 weight count')
    flat=np.frombuffer(raw,dtype='<f4',offset=end).astype(np.float32)
    if not np.isfinite(flat).all():
        raise ValueError('Non-finite TRF2 weights')
    weights=[]
    for m,k in shapes:
        weights.append(flat[:m*k].reshape(m,k))
        flat=flat[m*k:]
    return weights,hashlib.sha256(raw).hexdigest()

if __name__=='__main__':
    books=corpus()
    alphabet=''.join(sorted(set(''.join(books))))
    output=None if args.benchmark else ROOT/'transformer.bin'
    train_model([encode(text,alphabet) for text in books],alphabet,output,args.steps,args.device)
