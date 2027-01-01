"""Recompute closure from all 200 recorded editorial decisions; never infer a hold is a pass."""
import json,csv
from pathlib import Path
p=Path(__file__).parent
prior=[];rows={}
for name,sub,ns in [('issue-4-01-50','input',range(1,6)),('issue-4-51-100','revised-input',range(6,11)),('issue-4-101-150','input',range(11,16)),('issue-4-151-200','input',range(16,21))]:
 prior+=list(csv.DictReader((p.parent/name/'scene-decisions.csv').open()))
 for n in ns:
  for r in json.loads((p.parent/name/sub/f'{n:02}.json').read_text())['scenes']:rows[r['id']]=r
assert len(rows)==len(prior)==200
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
  assert len(c)<201
 chains[x]=c
summary={'considered':len(rows),'editorialPass':sum(r['editorial']=='PASS' for r in prior),'revisionRequired':sum(r['editorial']=='REVISE' for r in prior),'connectable':sorted(kept),'dependencyHold':len(blocked),'adoptionPct':len(kept)/len(rows)*100,'chains':chains}
assert kept=={'霧','山びこ','滝','苔','どんぐり','かかし','ひまわり','潮だまり','蜘蛛の巣'}
(p/'reports/closure-200.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print({k:v for k,v in summary.items() if k!='chains'})

with (p/'all-200-decisions.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(prior[0]),lineterminator='\n');w.writeheader();w.writerows(prior)
# A replaced edge is modelled as pointing to an already approved existing scene.
# This is a structural what-if, not an approved text or actual graph mutation.
passed={r['scene'] for r in prior if r['editorial']=='PASS'}
failed=set(rows)-passed
edges=sorted((x,t) for x in passed for t in rows[x]['out'] if t in failed)
def close(replaced):
 keep=set(passed)
 while True:
  drop={x for x in keep if any(t not in base and t not in keep and (x,t) not in replaced for t in rows[x]['out'])}
  if not drop:return keep
  keep-=drop
initial=close(set());single=[]
for e in edges:
 admitted=close({e})-initial
 single.append({'from':e[0],'to':e[1],'newlyConnectable':sorted(admitted),'gain':len(admitted)})
single.sort(key=lambda r:(-r['gain'],r['from'],r['to']))
selected=set();last=set(initial);steps=[]
while len(selected)<len(edges):
 best=max((e for e in edges if e not in selected),key=lambda e:(len(close(selected|{e})-last),e))
 selected.add(best);now=close(selected);steps.append({'edge':list(best),'marginalGain':len(now-last),'newlyConnectable':sorted(now-last),'totalConnectable':len(now)});last=now
assert last==passed
batches=[]
for n in range(1,21):
 ids={prior[i]['scene'] for i in range((n-1)*10,n*10)}
 batches.append({'batch':n,'editorialPass':len(ids&passed),'revisionRequired':len(ids&failed),'connectable':len(ids&initial),'boundaryEdges':[list(e) for e in edges if e[0] in ids]})
strategy={'method':'Hypothetically retarget PASS→REVISE edges to a distinct approved existing non-original scene; preserve 3 exits and exactly one original-scene exit. No text/graph changed. All 18 paths need fresh editorial+structural validation.', 'baselineConnectable':len(initial),'allEditorialPass':len(passed),'directBlockedBoundaryEdges':len(edges),'singleEdgeScenarios':single,'greedySequence':steps,'byBatch':batches}
(p/'reports/repair-strategy.json').write_text(json.dumps(strategy,ensure_ascii=False,indent=2)+'\n')
print('single-edge gains',[(x['from'],x['to'],x['gain']) for x in single[:10]])
print('first greedy steps',steps[:5])
print('all boundary repairs',len(edges),'hypothetical connectable',len(last))
