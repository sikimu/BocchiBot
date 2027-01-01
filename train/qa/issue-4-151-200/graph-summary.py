import json,csv,collections
from pathlib import Path
p=Path(__file__).parent;rows={};batches={}
for name,sub,ns in [('issue-4-01-50','input',range(1,6)),('issue-4-51-100','revised-input',range(6,11)),('issue-4-101-150','input',range(11,16)),('issue-4-151-200','input',range(16,21))]:
 for n in ns:
  for r in json.loads((p.parent/name/sub/f'{n:02}.json').read_text())['scenes']:rows[r['id']]=r;batches[r['id']]=n
index={};low={};stack=[];active=set();components=[]
def visit(v):
 index[v]=low[v]=len(index);stack.append(v);active.add(v)
 for w in rows[v]['out']:
  if w not in rows:continue
  if w not in index:visit(w);low[v]=min(low[v],low[w])
  elif w in active:low[v]=min(low[v],index[w])
 if low[v]==index[v]:
  comp=[]
  while True:
   w=stack.pop();active.remove(w);comp.append(w)
   if w==v:break
  components.append(sorted(comp))
for v in rows:
 if v not in index:visit(v)
result={'candidateOnlySccSizes':sorted(map(len,components),reverse=True),'components':sorted(components,key=lambda x:(-len(x),x)),'candidateEdges':sum(t in rows for r in rows.values() for t in r['out']),'crossBatchEdges':[(v,t) for v,r in rows.items() for t in r['out'] if t in rows and batches[v]!=batches[t]],'note':'Candidate-induced graph only. Full runtime graph including original entries is strongly connected. Closure requires every selectable exit to be approved, not merely one safe route.'}
(p/'reports/graph-summary.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print({k:v for k,v in result.items() if k!='components'})
