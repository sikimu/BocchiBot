"""Use the current trainer's corpus() and encoder without running training."""
import sys,json,hashlib,zipfile,collections,random,time
from pathlib import Path
start=time.perf_counter()
base=Path(__file__).resolve().parent
repo=base.parents[1]
sys.path.insert(0,str(repo/'train'))
import train
import numpy as np
assert train.ROOT==repo
name='BocchiBot-NDL-kana.zip'
digest=hashlib.sha256((base/name).read_bytes()).hexdigest()
assert digest==(base/(name+'.sha256')).read_text().split()[0]
with zipfile.ZipFile(base/name) as z:
    assert len(z.namelist())==len(set(z.namelist()))
    # The original archive contains the earlier, standalone NumPy trainer.
    if digest=='b29c82010d23c285b098e9f920d2e50bf44bb65dd552c8410c1ba056a354a5d1':
        assert {'train/train.py','train/transformer.py'} <= set(z.namelist())
        trainer_files=[]
    else:
        trainer_files=['train/train.py','train/transformer.py','train/training_cli.py','train/cuda_train.py']
    for f in trainer_files:
        # Git checkouts can use LF or CRLF. Compare the trainer source as text.
        assert z.read(f).decode('utf-8').replace('\r\n','\n')==(repo/f).read_text(encoding='utf-8')
    summary=json.loads(z.read('data/summary.json'))
    md=json.loads(z.read('data/sources.json'))
    assert len(md)==summary['segments']
    assert sum(f.startswith('data/train/') for f in z.namelist())==len(md)
    ends=collections.Counter()
    for i,m in enumerate(md,1):
        assert m['id']==i and ends[m['file']]<m['start']<=m['end']
        ends[m['file']]=m['end']
    assert len(ends)==summary['books']
    for f in z.namelist():
        if not f.startswith('data/train/'): z.read(f)
    print('manifest OK',len(md),'documents',len(ends),'works',flush=True)
    books=train.corpus(zipfile.Path(z))
    print('train.corpus OK',len(books),flush=True)
    assert sum(map(len,books))==summary['chars']
    abc=''.join(sorted(set(''.join(books))))
    assert abc==summary['alphabet'] and len(abc)==summary['vocab']
    assert set('ふたりのわかいしんし。、ー')<=set(abc)
    samples=[(m['title'],m['start'],b[:135]) for b,m in zip(books,md)
             if m['title'] in ('注文の多い料理店','よだかの星','ごん狐') and m['start']<=2]
    assert any('ふたりのわかいしんし' in t and 'いぬをにひき' in t and 'いっぴき' in t for _,_,t in samples) or any(
        'ふたりのわかいしんし' in b and 'いぬをにひき' in b and 'いっぴき' in b for b in books)
    for line in samples:print(line)
    pick=random.Random(42).sample(books,512)
    for s in pick+[min(books,key=len),max(books,key=len)]:
        ids=train.encode(s,abc)
        assert np.all((ids>=0)&(ids<len(abc)))
        assert ''.join(abc[j] for j in ids)==s
    print('encode OK. No learning performed.',len(abc),sum(map(len,books)),round(time.perf_counter()-start,1))
    report=dict(sha256=digest,works=len(ends),segments=len(books),chars=summary['chars'],
                vocabulary=abc,encoder_samples=len(pick)+2,samples=samples)
    (base/'verified.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
