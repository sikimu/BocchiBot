"""固定コミットの入力照合・差分・選択肢の直積・つながりの計算。リポジトリのルートで実行する。
python3 train/qa/recheck-55c1eea/audit.py
固定コミットが手元にない時、blob IDが違う時は止まる（以前のキャッシュは使わない）。"""
import json,subprocess,itertools,hashlib,re,sys
from pathlib import Path
here=Path(__file__).resolve().parent;cfg=json.loads((here/'targets.json').read_text())
run=lambda *a:subprocess.check_output(a)
def load(ref,folder):
 assert run('git','rev-parse','--verify',ref+'^{commit}').decode().strip()==ref,ref
 s,e,blobs={},{},[]
 Path('eval',folder).mkdir(parents=True,exist_ok=True)
 for i in range(1,cfg['batches']+1):
  file=f'train/production/batches/{i:02}.json';blob=run('git','show',f'{ref}:{file}')
  oid=run('git','rev-parse',f'{ref}:{file}').decode().strip()
  assert subprocess.check_output(['git','hash-object','--stdin'],input=blob).decode().strip()==oid
  blobs.append(f'{oid}  {file}');Path('eval',folder,f'{i:02}.json').write_bytes(blob)
  b=json.loads(blob)
  s.update({r['id']:r for r in b['scenes']});e.update({r['to']:r for r in b['entries']})
 return s,e,blobs
new,ent,blobs=load(cfg['fixed'],'input');old,oent,oblobs=load(cfg['base'],'old')
prior=(here/'base-blobs.txt').read_text().split('\n')
assert [b.split()[0] for b in oblobs]==[x.split()[0] for x in prior if x],'比較元のblob IDが前回の検査記録と違う'
(here/'blobs.txt').write_text('\n'.join(blobs)+'\n')
targets=cfg['targets'].split();ids=list(new)
assert len(new)==len(ent)==cfg['batches']*10 and len(set(targets))==len(targets)==4 and ids==list(old)
# 差分は対象の中だけにある。宛先・入口・順序・書き出しは変わっていない。
def fields(r,e):
 yield 'open',r['open'];yield 'extra',r['extra']
 for i,p in enumerate(r['pairs'],1):yield f'{i}a',p[0];yield f'{i}b',p[1]
 for t,x in r['out'].items():yield '>'+t,x
 yield '<'+e['from'],e['text']
strip=lambda t:re.sub(r'\([^)]*\)','',t)
changes=[]
for n in ids:
 a,b=dict(fields(old[n],oent[n])),dict(fields(new[n],ent[n]));assert list(a)==list(b) and old[n]['seed']==new[n]['seed'],n
 changes+=[(n,k,a[k],b[k],'読み' if strip(a[k])==strip(b[k]) else '本文') for k in a if a[k]!=b[k]]
assert {c[0] for c in changes}==set(targets),'対象外に変更がある、または変更のない対象がある'
with (here/'changes.tsv').open('w') as f:
 print('scene','place','kind','before','after',sep='\t',file=f)
 for n,k,x,y,t in changes:print(n,k,t,strip(x) if t=='本文' else x,strip(y) if t=='本文' else y,sep='\t',file=f)
# 判定と依存の固定点
verdict={l.split('\t')[0]:l.split('\t')[1] for l in (here/'verdicts.tsv').read_text().splitlines()[1:]}
assert list(verdict)==targets and set(verdict.values())<={'pass','revise'}
def closure(bad):
 x=set(bad)
 while True:
  y=x|{n for n,r in new.items() if set(r['out'])&x or ent[n]['from'] in x}
  if y==x:return x
  x=y
q=json.loads(Path('rank/production.js').read_text().split('const ProductionBatch=')[1].split(';')[0])
previous=[r['id'] for r in q['scenes']];assert len(previous)==137
assert [r['id'] for r,e in zip(q['scenes'],q['entries']) if r!=new[r['id']] or e!=ent[r['id']]]==['急須'],'接続済み137のうち急須以外のデータが変わった'
def count(bad):
 x=closure(bad);return dict(文章合格=len(new)-len(set(bad)),要修正=len(set(bad)),依存保留=len(x-set(bad)),接続可能=len(new)-len(x),接続済み137から外れる=[n for n in previous if n in x],保留の組={ids.index(n)//10+1 for n in x})
bad=[n for n,v in verdict.items() if v=='revise'];held=closure(bad)
extra=cfg.get('outside',[]);bad+=cfg.get('found',[]);held=closure(bad)
report=dict(検査前=count(targets[:]),今回=count(bad),四件だけで数えた場合=count([n for n in bad if n not in cfg.get('found',[])]))
for r in report.values():r['保留の組']=sorted(r['保留の組'])
(here/'reports/closure.json').write_text(json.dumps(report,ensure_ascii=False,indent=1)+'\n')
with (here/'decisions.tsv').open('w') as f:
 print('no','id','result','direct blockers',sep='\t',file=f)
 for i,n in enumerate(ids,1):
  r=new[n];print(i,n,'revise' if n in bad else 'hold' if n in held else 'retain' if n in previous else 'add',','.join(t for t in dict.fromkeys([*r['out'],ent[n]['from']]) if t in held) or '-',sep='\t',file=f)
# 接続候補（試験用。配信ファイルには入れない）
keep=previous+[n for n in ids if n not in previous and n not in held]
Path('eval/candidate.json').write_text(json.dumps(dict(version=1,scenes=[new[n] for n in keep],entries=[ent[n] for n in keep]),ensure_ascii=False))
# 対象場面の、両入口×導入×補足有無×対×出口の全選択肢
def forms(t):return [''.join(z) for z in itertools.product(*[u[1:-1].split('|') if u.startswith('[') else [u] for u in re.split(r'(\[[^]]+\])',t)])]
total=rows=0
with (here/'routes.tsv').open('w') as f:
 print('scene','from','pair','exit','extra','cartesian','sha256',sep='\t',file=f)
 for n in targets:
  r=new[n];inc={ent[n]['from']:ent[n]['text'],**{u:v['out'][n] for u,v in new.items() if n in v['out']}}
  for i,p in enumerate(r['pairs'],1):
   for t,v in r['out'].items():
    for x in (0,1):
     parts=[sum(map(forms,inc.values()),[]),forms(r['open']),*([forms(r['extra'])] if x else []),*map(forms,p),forms(v)]
     lines=['。'.join(z)+'\n' for z in itertools.product(*parts)];total+=len(lines);rows+=1
     print(n,','.join(inc),i,t,x,len(lines),hashlib.sha256(''.join(lines).encode()).hexdigest(),sep='\t',file=f)
print('固定',cfg['fixed'],'比較元',cfg['base']);print('変更',len(changes),{k:sum(c[4]==k for c in changes) for k in ('本文','読み')},'場面',len({c[0] for c in changes}))
print('経路',rows,'直積',total);print(json.dumps(report,ensure_ascii=False))
