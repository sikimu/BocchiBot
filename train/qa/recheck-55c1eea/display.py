"""実生成した表示文を原稿の展開と照合し、合わない文と自動の前置きが付いた文を出す。変更のない場面は比較元と同一かも見る。"""
import json,re,itertools,csv
from pathlib import Path
here=Path(__file__).resolve().parent;R=here/'reports'
T=json.loads((here/'targets.json').read_text())['targets'].split()
def load(d):
 s,e={},{}
 for i in range(1,36):
  b=json.loads(Path(f'eval/{d}/{i:02}.json').read_text());s.update({r['id']:r for r in b['scenes']});e.update({r['to']:r for r in b['entries']})
 return s,e
s,e=load('input')
def forms(t):return [''.join(z) for z in itertools.product(*[u[1:-1].split('|') if u.startswith('[') else [u] for u in re.split(r'(\[[^]]+\])',t)])]
norm=lambda t:re.sub(r'[、。]','',re.sub(r'\([^)]*\)','',t))
kana=lambda t:re.sub(r'[^ぁ-ゖー]','',re.sub(r'[一-龠々ヶァ-ヺ][一-龠々ヶァ-ヺー]*\(([^)]*)\)',r'\1',t))
new=json.loads((R/'generation-route-cases.json').read_text());old={r['id']:r for r in json.loads((R/'generation-route-cases-old.json').read_text())}
bad=[];prefixed=set();lines=0;spokenbad=[];same=0
for r in new:
 n=r['id'];x=s[n];body=[x['open'],x['extra'],*sum(x['pairs'],[]),*x['out'].values()]
 F={norm(f):kana(f) for t in body for f in forms(t)}
 if n not in T:assert r==old[n],n;same+=1
 for k,c in r['cases'].items():
  for d,sp in zip(c['lines'],c['spoken']):
   lines+=1;dn=norm(d);hit=next((f for f in F if dn==f or dn.endswith(f)),None)
   if hit is None:bad.append((n,k,c['number'],d))
   else:
    if dn!=hit:prefixed.add((n,dn[:-len(hit)],hit))
    if not re.sub('[、。]','',sp).endswith(F[hit]):spokenbad.append((n,k,c['number'],d,sp))
print('生成文',lines,'変更なしで前回と完全一致の場面',same,'表示の不一致',len(bad),'読みの不一致',len(spokenbad),'前置き付き',len(prefixed))
print(bad[:20]);print(spokenbad[:5])
with (here/'prefixed.tsv').open('w') as f:
 for p in sorted(prefixed):
  if p[0] in T:print(*p,sep='\t',file=f)
