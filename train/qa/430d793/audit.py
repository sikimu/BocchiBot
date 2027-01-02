"""Run from repository root after fetching the three fixed commits."""
import json,subprocess,re,itertools,hashlib,csv
from pathlib import Path
p=Path(__file__).parent
old='a25945c18e3e1b7b242e36d4c60f74561d83b86c'
new='430d793f4ca828069c3c2f0edd4091ade530a2cf'
prior='c3b567612713fd35b7aee3eb4c9e504a8573766d'
def get(ref,file):
 return subprocess.check_output(['git','show',ref+':'+file])
def load(ref):
 b=[]
 for i in range(1,21):
  file=f'train/production/batches/{i:02}.json'
  blob=get(ref,file)
  path=Path('eval/input' if ref==new else 'eval/old')/Path(file).name
  path.parent.mkdir(exist_ok=True,parents=True)
  path.write_bytes(blob)
  b.append(json.loads(blob))
 return {r['id']:r for a in b for r in a['scenes']},{e['to']:e for a in b for e in a['entries']}
a,e=load(old);s,g=load(new)
assert e==g and a.keys()==s.keys() and len(s)==len(e)==200
def diff(x,y,k):
 if isinstance(x,dict):
  assert x.keys()==y.keys()
  for n in x: yield from diff(x[n],y[n],k+'/'+n)
 elif isinstance(x,list):
  assert len(x)==len(y)
  for i,t in enumerate(x):yield from diff(t,y[i],k+'/'+str(i))
 elif x!=y:yield [k,x,y]
changes=list(diff(a,s,''))
focus={k.split('/')[1]for k,_,_ in changes}
assert len(changes)==17 and len(focus)==15
(p/'reports/delta.json').write_text(json.dumps(changes,ensure_ascii=False,indent=2)+'\n')
bad=set('駅弁 果物屋 月食 長電話 鳩 銀行の列 路面電車 道しるべ'.split())
x=bad.copy()
while True:
 y=x|{n for n,r in s.items() if set(r['out'])&x or e[n]['from'] in x}
 if y==x:break
 x=y
q=json.loads(get(prior,'train/qa/issue-4-recheck-a25945c/accepted-combined.json'))
previous=[r['id'] for r in q['scenes']]
order=previous+[n for n in s if n not in previous and n not in x]
data=dict(version=1,scenes=[s[n] for n in order],entries=[e[n] for n in order])
assert not set(previous)&x and all(data[k][:106]==q[k] for k in ['scenes','entries'])
assert json.loads(subprocess.check_output(['node','-p',"JSON.stringify(require('./rank/production.js'))"]))==data
with (p/'decisions.tsv').open('w') as file:
 print('id','result','direct blockers',sep='\t',file=file)
 for n,r in s.items():
  print(n,'revise' if n in bad else 'hold' if n in x else 'retain' if n in previous else 'add',','.join(t for t in r['out'] if t in x) or '-',sep='\t',file=file)
def forms(t):
 return [''.join(z) for z in itertools.product(*[u[1:-1].split('|') if u.startswith('[') else [u] for u in re.split(r'(\[[^]]+\])',t)])]
total=0
with (p/'routes.tsv').open('w') as f:
 print('scene','from','pair','exit','extra','cartesian','sha256',sep='\t',file=f)
 for n in sorted(focus):
  r=s[n];incoming={e[n]['from']:e[n]['text'],**{u:v['out'][n] for u,v in s.items() if n in v['out']}}
  for i,pair in enumerate(r['pairs'],1):
   for t,v in r['out'].items():
    for extra in [0,1]:
     parts=[sum(map(forms,incoming.values()),[]),forms(r['open']),*([forms(r['extra'])]if extra else []),*map(forms,pair),forms(v)]
     lines=['。'.join(z)+'\n'for z in itertools.product(*parts)]
     total+=len(lines)
     print(n,','.join(incoming),i,t,extra,len(lines),hashlib.sha256(''.join(lines).encode()).hexdigest(),sep='\t',file=f)
print('revise',len(bad),'hold',len(x-bad),'kept',len(order),'cartesian',total)
