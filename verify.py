from pathlib import Path
import json, hashlib, gzip, re
def sha(data):return hashlib.sha256(data).hexdigest()
def load(path,digest):
    raw=Path(path).read_bytes()
    assert sha(raw)==digest,path
    return raw
m=json.loads(Path('manifest.json').read_bytes())
ids=[];seen=set();chars=total=hard=non=0
for s in m['shards']:
    books=gzip.decompress(load(s['books'],s['sha256'])).splitlines()
    meta=load(s['index'],s['index_sha256']).splitlines()
    assert len(books)==len(meta)==s['count']
    for row,source in zip(books,meta):
        b=json.loads(row);a=json.loads(source)
        assert b['id']==a['id'] and a['credits'] and a['card'] and a['url'] and a['people']
        assert re.fullmatch('[a-f0-9]{64}',a.get('html_sha256') or a['sha256'])
        t=b['text'];raw=t.encode();digest=sha(raw)
        assert digest==a['output_sha256'] and digest not in seen and len(t)==a['chars']
        runs=len(re.findall('[^ぁ-ゖー。、]+',t))
        assert runs==a['nonkana_runs']
        seen.add(digest);ids.append(b['id'])
        chars+=len(t);total+=len(raw);non+=bool(runs);hard+=a['difficult_segments']
assert len(ids)==len(set(ids))==m['books']==6381
assert sha(json.dumps(ids,separators=(',',':')).encode())==m['queue_sha256']
assert (chars,total,hard,non)==tuple(m[k] for k in ['chars','utf8_bytes','difficult_segments','nonkana_books'])
print('OK',len(ids),chars,total,hard,non)
