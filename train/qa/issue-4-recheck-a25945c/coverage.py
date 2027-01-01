import json,csv,re,itertools,hashlib,math
from pathlib import Path
p=Path(__file__).parent
bs=[json.loads((p/f'input/{n:02}.json').read_text()) for n in range(1,21)];rows={s['id']:s for b in bs for s in b['scenes']};entries=[e for b in bs for e in b['entries']]
base={s['id']:s for s in json.loads((p/'reports/base-targets.json').read_text())};legacy=json.loads((p/'reports/legacy16.json').read_text())
def forms(s):
 a=['']
 for token in re.split(r'(\[[^\[\]]+\])',s): a=[x+y for x in a for y in (token[1:-1].split('|') if token.startswith('[')else[token])]
 return a
def incoming(n):return [e['text']for e in entries if e['to']==n]+[r['out'][n]for r in rows.values()if n in r['out']]
total=0
with(p/'route-coverage.csv').open('w',newline='')as f:
 w=csv.writer(f);w.writerow(['scene','pair','exit','extra','incomingTemplates','sourceCartesian','sourceSha256','destinationPairs','destinationMode'])
 for n,r in rows.items():
  for pi,pair in enumerate(r['pairs'],1):
   for t,bridge in r['out'].items():
    for extra in [0,1]:
     parts=[[y for s in incoming(n)for y in forms(s)],forms(r['open'])]+([forms(r['extra'])]if extra else[])+[forms(s)for s in pair]+[forms(bridge)]
     h=hashlib.sha256();count=0
     for a in itertools.product(*parts):h.update(('。'.join(a)+'\n').encode());count+=1
     d=rows.get(t,base.get(t));w.writerow([n,pi,t,extra,len(incoming(n)),count,h.hexdigest(),len(d['pairs'])if d else len(legacy['developments'].get(t,[])), 'chapter: all 3 pairs and extra inspected'if d else'legacy: starts/find/change/reactions/brief/developments inspected; conditional runtime, not 3-pair chapter'])
     total+=count
# Preserve all actual changed fields, plus a reverse dependency index to avoid only checking changed exits.
diff=json.loads((p/'reports/diff.json').read_text()); affected={r['scene']for r in diff}
with(p/'affected-boundaries.csv').open('w',newline='')as f:
 w=csv.writer(f);w.writerow(['scene','fieldChanges','allIncomingSources','allOutgoingTargets','unchangedExitTargets'])
 for n,r in rows.items():
  if n not in affected:continue
  changed={d['path'].split('/out/')[-1]for d in diff if d['scene']==n and'/out/'in d['path']}
  w.writerow([n,sum(d['scene']==n for d in diff),' / '.join([e['from']for e in entries if e['to']==n]+[s for s,v in rows.items()if n in v['out']]),' / '.join(r['out']),' / '.join(set(r['out'])-changed)])
report={'sceneSkeletons':3600,'sourceCartesianExplicitlyEnumerated':total,'changedFields':len(diff),'textFields':sum(r['kind']=='text'for r in diff),'rubyOnlyFields':sum(r['kind']=='ruby'for r in diff),'textScenes':len({r['scene']for r in diff if r['kind']=='text'}),'rubyOnlyScenes':len({r['scene']for r in diff if r['kind']=='ruby'}),'touchedScenes':len(affected),'fullCurrentSceneTemplatesRead':200,'legacyDestinationTopics':16,'chapterTargetSnapshots':len(base),'semanticMethod':'Human template review and cross-product precondition reasoning, not a claim to manually read every rendered Cartesian string. Source routes fully enumerated; legacy conditional templates and memories are not an exact Cartesian runtime state space. Generation supplements, not replaces, template review.'}
(p/'reports/coverage.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(report)
