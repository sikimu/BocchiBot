import csv,hashlib,itertools,json,pathlib,re
p=pathlib.Path(__file__).parent
bs=[json.loads((p/f'input/{n:02}.json').read_text()) for n in range(16,21)]
rows=[r for b in bs for r in b['scenes']];entries=[e for b in bs for e in b['entries']]
review=json.loads((p/'review.json').read_text());bad=review['revisions'];base=set(json.loads((p/'base-ids.json').read_text())['ids'])
prior=list(csv.DictReader((p.parent/'issue-4-01-50/scene-decisions.csv').open()))
prior+=list(csv.DictReader((p.parent/'issue-4-51-100/scene-decisions.csv').open()))
prior+=list(csv.DictReader((p.parent/'issue-4-101-150/scene-decisions.csv').open()))
priorHeld={r['scene'] for r in prior if r['integration']!='CANDIDATE'}
kept={r['id'] for r in rows if r['id'] not in bad};holds={}
while True:
 blocked={r['id']:next((t for t in r['out'] if t in priorHeld or (t not in base and t not in kept)),None) for r in rows if r['id'] in kept}
 blocked={k:v for k,v in blocked.items() if v}
 if not blocked:break
 holds.update(blocked);kept-=blocked.keys()
with (p/'scene-decisions.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator="\n");w.writerow(['number','scene','structure','editorial','integration','evidence_path','finding','required_revision','dependency','notes'])
 for i,r in enumerate(rows):
  d=bad.get(r['id'],['18経路・選択肢横断','今回の基準で必須修正を認めず',''])
  w.writerow([i+151,r['id'],'PASS','REVISE' if r['id'] in bad else 'PASS','CANDIDATE' if r['id'] in kept else 'REVISE' if r['id'] in bad else 'HOLD',*d,holds.get(r['id'],''),review['notes'][i]])
def forms(s):
 a=['']
 for t in re.split(r'(\[[^\[\]]+\])',s):a=[x+y for x in a for y in (t[1:-1].split('|') if t.startswith('[') else [t])]
 return a
def plain(s):return re.sub(r'\([^()]*\)','',s)
by={r['id']:r for r in rows};count=0
with (p/'route-coverage.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator="\n");w.writerow(['scene','pair','exit','extra','renderings','sha256','editorial'])
 for r in rows:
  for n,pair in enumerate(r['pairs'],1):
   for to,out in r['out'].items():
    for extra in [False,True]:
     parts=[sum([forms(e['text']) for e in entries if e['to']==r['id']],[]),forms(r['open'])]+([forms(r['extra'])] if extra else [])+[forms(s) for s in pair]+[forms(out)]+([forms(by[to]['open'])] if to in by else [])
     h=hashlib.sha256();number=0
     for variant in itertools.product(*parts):number+=1;h.update(('。'.join(map(plain,variant))+'。\n').encode())
     count+=number;w.writerow([r['id'],n,to,int(extra),number,h.hexdigest(),'REVISE' if r['id'] in bad else 'PASS'])
summary={'candidates':50,'structuralPass':50,'editorialPass':50-len(bad),'revisionRequired':len(bad),'dependencyHold':len(holds),'connectable':len(kept),'adoptionPct':2*len(kept),'routeSkeletons':900,'cartesianRenderings':count,'acceptedIds':sorted(kept),'priorNonAdoptedCount':len(priorHeld),'priorDependencies':[(r['id'],t) for r in rows for t in r['out'] if t in {x['scene'] for x in prior}]}
(p/'reports/qa-summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
(p/'accepted.json').write_text(json.dumps({'version':1,'scenes':[r for r in rows if r['id'] in kept],'entries':[e for e in entries if e['to'] in kept]},ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False))
