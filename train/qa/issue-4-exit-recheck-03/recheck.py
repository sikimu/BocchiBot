import csv,json,subprocess,itertools,re,hashlib
from pathlib import Path
p=Path(__file__).parent
prior=list(csv.DictReader((p.parent/'issue-4-151-200/all-200-decisions.csv').open()))
rows={};entries=[]
for n in range(1,21):
 b=json.loads(subprocess.check_output(['git','show',f'5bc9e5a:train/production/batches/{n:02}.json']))
 rows.update({r['id']:r for r in b['scenes']});entries+=b['entries']
base=set(json.loads((p.parent/'issue-4-151-200/base-ids.json').read_text())['ids'])-set(rows)
expected=json.loads((p/'expected-24.json').read_text());ids={r['id'] for r in expected['scenes']}
revisions={
'雛人形':{'path':'07.json / 雛人形.out.桜並木','finding':'変更したアルバム出口は合格。ただし未変更の枝がほんのり色づいていたから、既存桜並木の飛ぶ花びら・歩道の桃色の帯へ季節の段階が飛ぶ。開花初期にも読める表現で、散り始めへの経過が不明確。','repair':'この出口1行だけで花びらが散る段階、または開花初期からその段階までの時間経過を明示する。アルバム出口を戻す必要はない。'},
'縄跳び':{'path':'04.json / 縄跳び.out.紙飛行機','finding':'跳び疲れて空き地に座り足もとに白い翼が下りた直後、宛先は二階の窓から/土手の上から紙飛行機を放す。特に二階の窓への移動と飛ばし直す契機がなく場所が切り替わる。','repair':'この出口1行で拾った紙飛行機を別の場所で飛ばし直す行動と移動を示し、宛先の二階/土手の両選択肢に通るか再検査する。'}}
passed={r['scene'] for r in prior if r['editorial']=='PASS'}-revisions.keys()
keep=set(passed);blocked={}
while True:
 b={x:next((t for t in rows[x]['out'] if t not in base and t not in keep),None) for x in keep};b={x:t for x,t in b.items() if t}
 if not b:break
 blocked.update(b);keep-=b.keys()
previous=set(json.loads((p.parent/'issue-4-151-200/reports/closure-200.json').read_text())['connectable']);new=keep-previous
assert len(new)==16 and previous<=keep
batch={'version':1,'scenes':[r for r in expected['scenes'] if r['id'] in new],'entries':[e for e in entries if e['to'] in new]}
(p/'accepted-new.json').write_text(json.dumps(batch,ensure_ascii=False,indent=2)+'\n')
old=json.loads((p.parent/'issue-4-01-50/accepted.json').read_text())
combined={'version':1,'scenes':old['scenes']+batch['scenes'],'entries':old['entries']+batch['entries']}
(p/'accepted-combined.json').write_text(json.dumps(combined,ensure_ascii=False,indent=2)+'\n')
notes={'工事現場':'階段をのぼりきってから屋上の扉を開ける。昼休みのP3も時間が連続。','糸電話':'通話後に糸をほどいて返し、その裁縫箱を開ける。白い糸とボタンに残る別の糸は区別できる。','雛人形':'節句がすんでを明示したアルバム出口は3ペアすべてに通る。未変更の桜出口は別途修正必要。'}
with (p/'scene-decisions.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow(['scene','previousEditorial','currentEditorial','integration','finding','requiredRevision','dependency'])
 for r in expected['scenes']:
  name=r['id'];d=revisions.get(name,{});w.writerow([name,'PASS','REVISE' if name in revisions else 'PASS','CANDIDATE' if name in new else 'REVISE' if name in revisions else 'HOLD',d.get('finding',notes.get(name,'既存入口と全3出口・extra・12発展の境界を再読。今回必須修正を認めず。')),d.get('repair',''),blocked.get(name,'')])
summary={'expectedNew':24,'changedExitsPass':3,'revisions':revisions,'newCandidates':sorted(new),'newCandidateCount':len(new),'revised':2,'heldOfExpected':sorted((ids&passed)-keep),'retainedPriorNine':sorted(previous),'totalConnectable':len(keep),'all200EditorialPass':len(passed),'all200RevisionRequired':200-len(passed),'all200DependencyHold':len(blocked),'allConnectable':sorted(keep)}
(p/'reports/closure.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
# trusted base data, not candidate JavaScript
baseRows=json.loads(subprocess.check_output(['node','-e',"console.log(JSON.stringify(Object.fromEntries(require('./rank/paths.js').byId)))"]))
def forms(s):
 acc=['']
 for t in re.split(r'(\[[^\[\]]+\])',s):acc=[a+b for a in acc for b in (t[1:-1].split('|') if t.startswith('[') else [t])]
 return acc
def plain(s):return re.sub(r'\([^()]*\)','',s)
def incoming(name):return [e['text'] for e in entries if e['to']==name]+[r['out'][name] for r in rows.values() if name in r['out']]
with (p/'route-coverage.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow(['source','pair','target','extra','incomingCount','renderings','sha256']);count=0
 for row in expected['scenes']:
  for n,pair in enumerate(row['pairs'],1):
   for target,out in row['out'].items():
    for extra in [False,True]:
     dest=rows.get(target,baseRows.get(target));parts=[[s for x in incoming(row['id']) for s in forms(x)],forms(row['open'])]+([forms(row['extra'])] if extra else [])+[forms(x) for x in pair]+[forms(out)]+([forms(dest['open'])] if dest else [])
     h=hashlib.sha256();num=0
     for v in itertools.product(*parts):num+=1;h.update(('。'.join(map(plain,v))+'。\n').encode())
     count+=num;w.writerow([row['id'],n,target,int(extra),len(incoming(row['id'])),num,h.hexdigest()])
with (p/'changed-exits-full-destination.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow(['source','target','allIncoming','renderingsIncludingDestinationBodyAndExit','sha256']);total=0
 for name,target in [('工事現場','屋上'),('糸電話','裁縫'),('雛人形','アルバム')]:
  r=rows[name];d=baseRows[target];h=hashlib.sha256();num=0
  for pair,extra,dp,de in itertools.product(r['pairs'],[False,True],d['pairs'],[False,True]):
   parts=[[s for x in incoming(name) for s in forms(x)],forms(r['open'])]+([forms(r['extra'])] if extra else [])+[forms(x) for x in pair]+[forms(r['out'][target]),forms(d['open'])]+([forms(d['extra'])] if de else [])+[forms(x) for x in dp]+[[s for x in d['out'].values() for s in forms(x)]]
   for v in itertools.product(*parts):num+=1;h.update(('。'.join(map(plain,v))+'。\n').encode())
  total+=num;w.writerow([name,target,len(incoming(name)),num,h.hexdigest()])
(p/'reports/coverage.json').write_text(json.dumps({'candidateSkeletons':24*18,'candidateRenderings':count,'changedExitFullDestinationRenderings':total,'note':'Includes all incoming edges from all 200 submitted scenes, including unadopted sources. Full-destination Cartesian enumeration for the 3 changed exits only; legacy 16 destinations reviewed by context, not full-template enumeration.'},indent=2)+'\n')
print(summary);print(count,total)
