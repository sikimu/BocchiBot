"""番号ごとに分けて測った接続候補の長時間比較を足し合わせる。"""
import json,collections
from pathlib import Path
p=Path(__file__).resolve().parent/'reports';R=[json.loads((p/f'cand-{s}.json').read_text()) for s in (2027,42,17)]
m,tc=collections.Counter(),collections.Counter()
for r in R:
 tc.update(r['topicCounts'])
 for k,v in r['metrics'].items():
  if isinstance(v,int) and not k.endswith(('Length','Pct')):m[k]+=v
pct=lambda k:round(100*m[k]/m['sentences'],4)
o=dict(settings={**R[0]['settings'],'numbers':[2027,42,17]},outputSha256={r['settings']['numbers'][0]:r['outputSha256'] for r in R},metrics=dict(m),meanKanaLength=round(m['kanaCharacters']/m['sentences'],4),medianBySeed=[r['metrics']['medianKanaLength'] for r in R],quotedSentencePct=pct('quotedSentences'),duplicateSentencePct=pct('duplicateSentences'),unvisited=sorted(set.intersection(*[set(r['unvisited']) for r in R])),topics=len(tc),leastVisited=tc.most_common()[:-6:-1],mostVisited=tc.most_common(5))
(p/'candidate.json').write_text(json.dumps(o,ensure_ascii=False,indent=1)+'\n');print(json.dumps(o,ensure_ascii=False))
