import re,json,difflib,itertools,sys
exec(open('train/qa/recheck-cb59084/display.py').read().split("new=json")[0])
new=json.loads((R/'generation-route-cases.json').read_text());bd=json.loads((R/'boundaries.json').read_text())
F={}
for n in s:
 x=s[n]
 for t in [x['open'],x['extra'],*sum(x['pairs'],[]),*x['out'].values(),e[n]['text']]:
  for f in forms(t):F.setdefault(re.sub('[、。？「」]','',kana(f)),(norm(f),n))
subs={};odd=set()
def go(d,sp):
  k=re.sub('[、。]','',sp);hit=F.get(k)
  if not hit:
   hit=next((v for q,v in F.items() if len(q)>12 and k.endswith(q)),None)
  if not hit:return
  f,n=hit;dn=norm(d)
  if n not in T: return
  if dn==f or dn.endswith(f):return
  for op,a,b,c,g in difflib.SequenceMatcher(None,f,dn,autojunk=False).get_opcodes():
   if op!='equal' and not (op=='insert' and a==0):subs.setdefault((f[max(0,a-3):b+3],dn[max(0,c-3):g+3]),n)
for r in new:
 if r['id'] in T:
  for c in r['cases'].values():
   for d,sp in zip(c['lines'],c['spoken']):go(d,sp)
for c in bd:
  for d,sp in zip(c['lines'],c['spoken']):go(d,sp)
for (a,b),n in sorted(subs.items()):print(n,a,'→',b)
