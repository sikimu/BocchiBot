"""Freeze the requested revisions; parse Sol's literal data without executing JS."""
import ast,hashlib,json,pathlib,re,subprocess
ROOT=pathlib.Path(__file__).resolve().parent
specs=[('luna-50.json','87a91ac','rank/pilots/luna-50.json'),('sol-a.js','adc97e7','rank/sol-comparison-a.js'),('sol-b.js','adc97e7','rank/sol-comparison-b.js'),('astra-five.json','a128818','train/comparisons/astra-five/scenes.json'),('sol-luna-review.md','e68c3da','rank/pilots/sol-luna-review.md'),('sol-luna-review.csv','e68c3da','rank/pilots/sol-luna-review.csv')]
manifest=[]
for name,rev,source in specs:
 data=subprocess.check_output(['git','show',rev+':'+source]);dest=ROOT/'sources'/name;dest.write_bytes(data)
 manifest.append(dict(file=name,revision=subprocess.check_output(['git','rev-parse',rev],text=True).strip(),source=source,sha256=hashlib.sha256(data).hexdigest(),bytes=len(data)))
(ROOT/'sources.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
def literal(filename):
 source=(ROOT/'sources'/filename).read_text();s=source.split('const SolComparisonChapters=',1)[1].split(';\nif(typeof module',1)[0]
 tokens=re.findall(r"'(?:\\.|[^'\\])*'|[A-Za-z_$\u0080-\uffff][\w$]*|[][{},:]|\S",s);pos=0
 def take():
  nonlocal pos
  t=tokens[pos];pos+=1;return t
 def value():
  t=take()
  if t.startswith("'"):return ast.literal_eval(t)
  if t=='[':
   result=[]
   while tokens[pos]!=']':
    result.append(value())
    if tokens[pos]==',':take()
    else:assert tokens[pos]==']'
   take();return result
  if t=='{':
   result={}
   while tokens[pos]!='}':
    key=take();key=ast.literal_eval(key) if key.startswith("'") else key
    assert key not in result and re.fullmatch(r'[\w\u0080-\uffff]+',key)
    assert take()==':'
    result[key]=value()
    if tokens[pos]==',':take()
    else:assert tokens[pos]=='}'
   take();return result
  raise ValueError('Non-literal candidate content: '+t)
 result=value();assert pos==len(tokens);return result
luna=json.loads((ROOT/'sources/luna-50.json').read_text());astra=json.loads((ROOT/'sources/astra-five.json').read_text())
selected=[{k:row[k] for k in ['id','seed','open','extra','pairs','out']} for row in luna['chapters'][:5]]
normalized={'Luna':dict(version=1,scenes=selected,entries=[]),'Sol':dict(version=1,scenes=literal('sol-a.js')+literal('sol-b.js'),entries=[]),'Astra':astra}
(ROOT/'normalized.json').write_text(json.dumps(normalized,ensure_ascii=False,indent=2)+'\n')
print('Frozen 6 sources; extracted literal data only. No prose, reading or edge was repaired.')
