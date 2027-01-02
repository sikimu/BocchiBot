"""番号ごとに分けて測った長時間比較を足し合わせる。引数＝c253（共通の253書き出し）またはr456（新しい全書き出し）。"""
import json,collections,sys
from pathlib import Path
p=Path(__file__).resolve().parent/'reports';k0=sys.argv[1];R=[json.loads((p/f'{k0}-{s}.json').read_text()) for s in (2027,42,17)]
m,tc=collections.Counter(),collections.Counter()
for r in R:
 tc.update(r['topicCounts'])
 for k,v in r['metrics'].items():
  if isinstance(v,int) and not k.endswith(('Length','Pct')):m[k]+=v
pct=lambda k:round(100*m[k]/m['sentences'],4)
o=dict(settings={**R[0]['settings'],'numbers':[2027,42,17]},outputSha256={r['settings']['numbers'][0]:r['outputSha256'] for r in R},metrics=dict(m),meanKanaLength=round(m['kanaCharacters']/m['sentences'],4),medianBySeed=[r['metrics']['medianKanaLength'] for r in R],quotedSentencePct=pct('quotedSentences'),duplicateSentencePct=pct('duplicateSentences'),unvisited=sorted(set.intersection(*[set(r['unvisited']) for r in R])),topics=len(tc),leastVisited=tc.most_common()[:-6:-1],mostVisited=tc.most_common(5))
(p/f'{k0}.json').write_text(json.dumps(o,ensure_ascii=False,indent=1)+'\n');print(json.dumps(o,ensure_ascii=False))
