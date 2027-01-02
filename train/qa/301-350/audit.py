"""Run from repository root after fetching the fixed JSON commit."""
import json,subprocess,re,itertools,hashlib,csv
from pathlib import Path
new='2eff887e0cbb688d76e06772e8eb3688fdd90255'
p=Path("train/qa/301-350")
def get(ref,file):
 return subprocess.check_output(['git','show',ref+':'+file])
def load(ref):
 b=[]
 for i in range(1,36):
  file=f'train/production/batches/{i:02}.json'
  blob=get(ref,file) if subprocess.run(['git','cat-file','-e',ref],capture_output=True).returncode==0 else (Path('eval/input')/Path(file).name).read_bytes()
  assert subprocess.check_output(["git","hash-object","--stdin"],input=blob,text=False).decode().strip()==(p/"blobs.txt").read_text().splitlines()[i-1]
  path=Path('eval/input')/Path(file).name
  path.parent.mkdir(exist_ok=True,parents=True)
  path.write_bytes(blob)
  b.append(json.loads(blob))
 return {r['id']:r for a in b for r in a['scenes']},{e['to']:e for a in b for e in a['entries']}
s,e=load(new)
assert len(s)==len(e)==350
focus=set(list(s)[300:])
(p/"reports/focus.json").write_text(json.dumps(list(s)[300:],ensure_ascii=False)+'\n')
bad={line.split('\t')[0] for line in Path("train/qa/251-300/decisions.tsv").read_text().splitlines() if '\trevise\t' in line}
assert len(bad)==50
bad.update("鈴 鏡 ランプ 耳かき 囲炉裏 お地蔵さん 火の見やぐら 貝殻 漁師 浮き輪 干物 人魚 いちご 筍 とうもろこし 大根 りんご 葡萄 早起き あくび 昼寝 くしゃみ 探し物 口癖 花束".split())
x=bad.copy()
while True:
 y=x|{n for n,r in s.items() if set(r['out'])&x or e[n]['from'] in x}
 if y==x:break
 x=y
q=json.loads(Path('rank/production.js').read_text().split('const ProductionBatch=')[1].split(';')[0])
previous=[r['id'] for r in q['scenes']]
order=previous+[n for n in s if n not in previous and n not in x]
data=dict(version=1,scenes=[s[n] for n in order],entries=[e[n] for n in order])
assert previous==order and len(order)==137
assert q==data and not x.intersection(previous)
for i in range(300,350,10):
 ring=list(s)[i:i+10]
 assert all(b in s[a]['out'] for a,b in zip(ring,ring[1:]+ring[:1]))
 assert bad.intersection(ring)
assert json.loads(subprocess.check_output(['node','-p',"JSON.stringify(require('./rank/production.js'))"]))==data
with (p/'decisions.tsv').open('w') as file:
 print('id','result','direct blockers',sep='\t',file=file)
 for n,r in s.items():
  print(n,'revise' if n in bad else 'hold' if n in x else 'retain' if n in previous else 'add',','.join(t for t in dict.fromkeys([*r['out'],e[n]['from']]) if t in x) or '-',sep='\t',file=file)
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
     if n in list(s)[300:]:fresh+=len(lines)
     print(n,','.join(incoming),i,t,extra,len(lines),hashlib.sha256(''.join(lines).encode()).hexdigest(),sep='\t',file=f)
print('revise',len(bad),'hold',len(x-bad),'kept',len(order),'cartesian',total,'new',fresh)
if not (p/'reports/legacy.json').exists(): raise SystemExit('Run boundaries.cjs and check.cjs, then rerun audit.py for destination products.')
# Cross each source variant with all normal destination pairs and conditional memories.
legacy=json.loads((p/'reports/legacy.json').read_text())
dests={**json.loads(subprocess.check_output(["node","-p","JSON.stringify(Object.fromEntries(require('./rank/paths.js').byId))"])),**s}
with (p/'destinations.tsv').open('w') as f:
 print('source','exit','destination topic','condition','pair','combinations','sha256',sep='\t',file=f)
 count=0
 for n in list(s)[300:]:
  r=s[n]
  for t,v in r['out'].items():
   source=[z for pair in r['pairs'] for z in itertools.product(forms(r['open']),['']+forms(r['extra']),*map(forms,pair),forms(v))]
   for topic in (['パン','りんご','時計','金魚','風車'] if t=='道' else [t]):
    if t!="道" and topic in dests:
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
with (p/'predecessors.tsv').open('w') as f:
 print('source','topic','condition','pair','scene','combinations','sha256',sep='\t',file=f)
 count=0
 for n in list(s)[300:]:
  r=s[n];a=e[n]['from']
  for topic in (['パン','りんご','時計','金魚','風車'] if a=='道' else [a]):
   for i,(cue,u,v) in enumerate(legacy[topic],1):
    h=hashlib.sha256();num=0
    for pair,exit in itertools.product(r['pairs'],r['out'].values()):
     for z in itertools.product(forms(u),forms(v),forms(e[n]['text']),forms(r['open']),['']+forms(r['extra']),*map(forms,pair),forms(exit)):
      h.update(('。'.join(z)+'\n').encode());num+=1
    print(a,topic,cue,i,n,num,h.hexdigest(),sep='\t',file=f);count+=num
 print('legacy predecessor products',count)
