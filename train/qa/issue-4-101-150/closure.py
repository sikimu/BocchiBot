"""Recompute closure from all 150 recorded editorial decisions; never infer a hold is a pass."""
import json,csv
from pathlib import Path
p=Path(__file__).parent
prior=[];rows={}
for name,sub,ns in [('issue-4-01-50','input',range(1,6)),('issue-4-51-100','revised-input',range(6,11)),('issue-4-101-150','input',range(11,16))]:
 prior+=list(csv.DictReader((p.parent/name/'scene-decisions.csv').open()))
 for n in ns:
  for r in json.loads((p.parent/name/sub/f'{n:02}.json').read_text())['scenes']:rows[r['id']]=r
assert len(rows)==len(prior)==150
base=set(json.loads((p/'base-ids.json').read_text())['ids'])-set(rows)
kept={r['scene'] for r in prior if r['editorial']=='PASS'};blocked={}
while True:
 b={x:next((t for t in rows[x]['out'] if t not in base and t not in kept),None) for x in kept};b={x:t for x,t in b.items() if t}
 if not b:break
 blocked.update(b);kept-=b.keys()
chains={}
for x in sorted(blocked):
 c=[x]
 while c[-1] in blocked:
  c.append(blocked[c[-1]])
  assert len(c)<151
 chains[x]=c
summary={'considered':len(rows),'editorialPass':sum(r['editorial']=='PASS' for r in prior),'revisionRequired':sum(r['editorial']=='REVISE' for r in prior),'connectable':sorted(kept),'dependencyHold':len(blocked),'adoptionPct':len(kept)/len(rows)*100,'chains':chains}
assert kept=={'霧','山びこ','滝','苔','どんぐり','かかし','ひまわり','潮だまり','蜘蛛の巣'}
(p/'reports/closure-150.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print({k:v for k,v in summary.items() if k!='chains'})
