from pathlib import Path
import json,sys,re,hashlib,shutil,os
root=Path(__file__).resolve().parents[1]
dest=Path(sys.argv[1]).resolve()
if dest.exists():raise FileExistsError(dest)
scope={'__file__':str(root/'train/assemble.py')}
src=(root/'train/assemble.py').read_text().split("dump(cache/'review.json'")[0]
exec(src,scope)
outputs,issues,books,jobs=map(scope.get,['outputs','issues','books','jobs'])
bad={r[0] for r in issues}
def save(name,data):
    (dest/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
(dest/'data/train').mkdir(parents=True)
(dest/'train').mkdir()
manifest=[]
seen=set()
vocab=set()
pending=[]
for b in books:
    n=str(b['id'])
    if n not in outputs or n in bad:
        pending.append(int(n))
        continue
    t=outputs[n]
    assert re.fullmatch('[ぁ-ゖー。、]{2,}',t),n
    assert b['card'] and b['url'] and b['credits']
    assert b['作品著作権フラグ']==b['人物著作権フラグ']=='なし'
    p=dest/f'data/train/{n}.txt'
    p.write_bytes(t.encode('utf8'))
    digest=hashlib.sha256(p.read_bytes()).hexdigest()
    assert digest not in seen
    seen.add(digest)
    vocab.update(t)
    b.update(chars=len(t),kana_sha256=digest,conversion='jasmine-yomi-4b-Q8_0' if any(re.search('[^ぁ-ゖー。、]',s) for s in jobs[n]) else 'kana/ruby')
    manifest.append(b)
save('data/sources.json',manifest)
summary=dict(books=len(manifest),chars=sum(b['chars'] for b in manifest),vocab=len(vocab),jasmine=sum(b['conversion'].startswith('jasmine') for b in manifest))
print(summary)
save('checkpoint.json',dict(**summary,alphabet=''.join(sorted(vocab)),complete_ids=[b['id'] for b in manifest],pending_ids=pending,model='pakutoma/jasmine-yomi-4b-GGUF',revision='74a93e76843d664146138c0d69da41811adf0f11',archive='0984f7dc18a2270bdfd2ff99bf14fd1b3ebb4f65'))
for name in ['train.py','transformer.py','jasmine.py','jasmine.mjs','assemble.py','catalog.py','extract.py','expand.py','corrections.json','snapshot.py']:
    shutil.copyfile(root/'train'/name,dest/'train'/name)
save('batch.json',[{k:v for k,v in b.items() if k not in ('chars','kana_sha256','credits','conversion')} for b in books])
for p in dest.rglob('*'):
    if p.is_file():p.chmod(0o444)
for p in dest.rglob('*'):
    if p.is_dir():p.chmod(0o555)
dest.chmod(0o555)
