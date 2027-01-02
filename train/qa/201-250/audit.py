"""Run from repository root after fetching the three fixed commits."""
import json,subprocess,re,itertools,hashlib,csv
from pathlib import Path
old='430d793f4ca828069c3c2f0edd4091ade530a2cf'
new='e262650a2fc6cc02d9cb05471b796baa8d65bc11'
prior='822e3a5cf3b603ec36e1455459e53d0b1b8944fe'
p=Path("train/qa/201-250")
def get(ref,file):
 return subprocess.check_output(['git','show',ref+':'+file])
def load(ref):
 b=[]
 for i in range(1,26):
  file=f'train/production/batches/{i:02}.json'
  blob=get(ref,file)
  path=Path('eval/input' if ref==new else 'eval/old')/Path(file).name
  path.parent.mkdir(exist_ok=True,parents=True)
  path.write_bytes(blob)
  b.append(json.loads(blob))
 return {r['id']:r for a in b for r in a['scenes']},{e['to']:e for a in b for e in a['entries']}
a,e=load(old);s,g=load(new)
assert e==g and a.keys()==s.keys() and len(s)==len(e)==250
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
assert len(changes)==3 and focus==set("万華鏡 みやげ物屋 雑巾がけ".split()) and all(x.replace("気(き)に入(はい)","気(き)に入(い)")==y for _,x,y in changes)
focus.update(list(s)[200:])
(p/"reports/focus.json").write_text(json.dumps(sorted(focus),ensure_ascii=False))
(p/'reports/delta.json').write_text(json.dumps(changes,ensure_ascii=False,indent=2)+'\n')
bad=set('駅弁 果物屋 月食 長電話 鳩 銀行の列 路面電車 道しるべ'.split())
bad.update('梅雨 台風 大晦日 朝焼け 研ぎ屋 ろくろ ジャム 天ぷら 団子 うどん 雨蛙 りす 啄木鳥 白鳥 竹とんぼ 鉛筆削り ミシン 腕時計 扇風機 湯たんぽ'.split())
x=bad.copy()
while True:
 y=x|{n for n,r in s.items() if set(r['out'])&x or e[n]['from'] in x}
 if y==x:break
 x=y
q=json.loads(get(prior,'rank/production.js').decode().split('const ProductionBatch=')[1].split(';')[0])
previous=[r['id'] for r in q['scenes']]
order=previous+[n for n in s if n not in previous and n not in x]
data=dict(version=1,scenes=[s[n] for n in order],entries=[e[n] for n in order])
assert previous==order and len(order)==137
assert list(diff(q,data,''))==[['/scenes/'+str(order.index('万華鏡'))+'/pairs/0/0',*changes[0][1:]]]
assert get(prior,'index.html')==Path('index.html').read_bytes()
for i in range(200,250,10):
 ring=list(s)[i:i+10]
 assert all(b in s[a]['out'] for a,b in zip(ring,ring[1:]+ring[:1]))
 assert bad.intersection(ring)
assert json.loads(subprocess.check_output(['node','-p',"JSON.stringify(require('./rank/production.js'))"]))==data
with (p/'decisions.tsv').open('w') as file:
 print('id','result','direct blockers',sep='\t',file=file)
 for n,r in s.items():
  print(n,'revise' if n in bad else 'hold' if n in x else 'retain' if n in previous else 'add',','.join(t for t in r['out'] if t in x) or '-',sep='\t',file=file)
def forms(t):
 return [''.join(z) for z in itertools.product(*[u[1:-1].split('|') if u.startswith('[') else [u] for u in re.split(r'(\[[^]]+\])',t)])]
total=fresh=0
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
     if n in list(s)[200:]:fresh+=len(lines)
     print(n,','.join(incoming),i,t,extra,len(lines),hashlib.sha256(''.join(lines).encode()).hexdigest(),sep='\t',file=f)
print('revise',len(bad),'hold',len(x-bad),'kept',len(order),'cartesian',total,'new',fresh)
if not (p/'reports/legacy.json').exists(): raise SystemExit('Run boundaries.cjs and check.cjs, then rerun audit.py for destination products.')
# Cross each source variant with all normal destination pairs and conditional memories.
legacy=json.loads((p/'reports/legacy.json').read_text())
dests={**json.loads(subprocess.check_output(["node","-p","JSON.stringify(Object.fromEntries(require('./rank/paths.js').byId))"])),**s}
with (p/'destinations.tsv').open('w') as f:
 print('source','exit','destination topic','condition','pair','combinations','sha256',sep='\t',file=f)
 count=0
 for n in list(s)[200:]:
  r=s[n]
  for t,v in r['out'].items():
   source=[z for pair in r['pairs'] for z in itertools.product(forms(r['open']),['']+forms(r['extra']),*map(forms,pair),forms(v))]
   for topic in (['パン','りんご','時計','金魚','風車'] if t=='道' else [t]):
    if topic in dests:
     dest=dests[topic];pairs=[['null',*pair]for pair in dest['pairs']]
     lead=[forms(dest['open']),['']+forms(dest['extra'])]
    else:
     pairs=legacy[topic];lead=[]
    for i,(cue,setup,answer)in enumerate(pairs,1):
     h=hashlib.sha256();num=0
     for a1 in source:
      for b1 in itertools.product(*lead,forms(setup),forms(answer)):
       h.update(('。'.join(a1+b1)+'\n').encode());num+=1
     count+=num
     print(n,t,topic,cue,i,num,h.hexdigest(),sep='\t',file=f)
 print('destination products',count)
