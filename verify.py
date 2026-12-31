"""Read-only verification of the stopped patch against the dictionary archive."""
from pathlib import Path
import gzip,hashlib,json,re,sys
here=Path(__file__).resolve().parent
base=Path(sys.argv[1])
def sha(v):return hashlib.sha256(v.encode() if isinstance(v,str) else v).hexdigest()
def get(p):return json.loads(p.read_bytes())
def lines(raw):return [json.loads(line) for line in raw.splitlines() if line.strip()]
def normalized(s):return re.sub('[。、]+',lambda m:'。' if '。' in m[0] else '、',s).strip('。、')
c=get(here/'checkpoint.json')
assert c['state']=='stopped'
for f,h in c['files'].items():assert sha((here/f).read_bytes())==h
cache=lines((here/'readings.jsonl').read_bytes())
segs=lines((here/'segments.jsonl').read_bytes())
books={r['id']:r for r in get(here/'books.json')}
m=get(base/'manifest.json')
assert m['queue_sha256']==c['queue_sha256']
assert len(cache)==c['unique'] and len(segs)==c['processed']
assert len(set(r['cache_index'] for r in segs))==len(cache)
assert sum(r['passed'] for r in segs)==c['passed']
assert len(segs)-c['passed']==c['failed'] and m['difficult_segments']==len(segs)+c['pending']
count=used=0
for shard in m['shards']:
    idx=(base/shard['index']).read_bytes()
    assert sha(idx)==shard['index_sha256']
    meta=lines(idx)
    if not any(a['id'] in books for a in meta):continue
    data=(base/shard['books']).read_bytes()
    assert sha(data)==shard['sha256']
    for a,b in zip(meta,lines(gzip.decompress(data)),strict=True):
        n=a['id']
        if n not in books:continue
        r=books.pop(n);text=b['text']
        assert n==b['id'] and sha(text)==a['output_sha256']==r['base_sha256']
        assert r['input_sha256']==a['input_sha256'] and r['source_sha256']==(a.get('sha256') or a['html_sha256'])
        start=r['first_record'];items=segs[start:start+r['processed']]
        assert used==start and sum(x['passed'] for x in items)==r['passed']
        assert len(items)==r['passed']+r['rejected']
        used+=len(items)
        for x in reversed(items):
            src,candidate=cache[x['cache_index']]
            assert x['id']==n and sha(src)==x['source_sha256'] and sha(candidate)==x['candidate_sha256']
            i=x['offset'];end=i+x['length']
            assert sha(text[i:end])==x['base_span_sha256']
            if x['passed'] and r['complete']:text=text[:i]+normalized(candidate)+text[end:]
        if r['complete']:
            assert sha(text)==r['result_sha256'] and len(text)==r['chars'],n
            count+=1
        else:assert n==c['next_book'] and len(items)==c['next_issue'] and sha(text)==r['base_sha256']
assert not books and used==len(segs)
print('OK',count,'completed outputs,',used,'segments,',len(cache),'unique inputs')
