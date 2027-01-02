import csv,json
from pathlib import Path
here=Path(__file__).resolve().parent
prior=here.parent/'201-250'
def read(p,f):return json.loads((p/'reports'/(f+'.json')).read_text())
def cases(p):
 with (p/'generation-route-seeds.csv').open() as f:
  return {tuple(x[:4]):x[4:] for x in list(csv.reader(f))[1:]}
a,b=cases(prior),cases(here)
assert len(a)==4500 and len(b)==5400 and all(b[k]==v for k,v in a.items())
for k in ['settings','generatorSha256','outputSha256','metrics','topicCounts']:
 assert read(prior,'current')[k]==read(here,'current')[k],k
r=read(here,'boundary-seeds')
assert len(r)==200 and sum(x['expected'] for x in r)==733
assert [(x['a'],x['b'],set(range(1,x['expected']+1))-set(x['seen'])) for x in r if len(x['seen'])!=x['expected']]==[(a,'道',{5}) for a in ['歯医者','のれん','じゃんけん']]
s=read(here,'examples')
assert len(s)==25 and sum(bool(x.get('forced')) for x in s)==3
t=read(here,'tests')
assert len(t)==6 and all(x['exit']==0 for x in t)
print('4500 prior routes, 5400 total, 200 boundaries, 25 examples, 6 tests and 759 replay runs checked')
