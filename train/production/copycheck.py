"""青空文庫コーパス(ひらがな本文ZIP)と候補の各文を照合し、長い一致を探す。語句の実例率も数える。
python train/production/copycheck.py batches/*.json"""
import itertools, json, os, re, sys, zipfile
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
z = zipfile.ZipFile(os.path.join(ROOT, 'raw/ndl-bocchi/BocchiBot-NDL-kana.zip'))
corpus = '\n'.join(z.read(n).decode('utf8') for n in z.namelist() if n.endswith('.txt') and '/train/' in '/' + n)
N = 12
kana = lambda s: re.sub(r'[「」？]', '', re.sub(r'[一-龯々ァ-ヺ][一-龯々ァ-ヺー]*\(([ぁ-ゖー]+)\)', r'\1', s))
def forms(p):
    parts = [x[1:-1].split('|') if x.startswith('[') else [x] for x in re.split(r'(\[[^\[\]]+\])', p)]
    return {kana(''.join(c)) for c in itertools.product(*parts)}
want = {}
for f in sys.argv[1:]:
    d = json.load(open(f, encoding='utf8'))
    for c in d['scenes']:
        for s in [c['open'], c['extra'], *itertools.chain(*c['pairs']), *c['out'].values()]:
            for k in forms(s): want.setdefault(k, c['id'])
    for e in d['entries']: want.setdefault(kana(e['text']), e['to'])
grams = {k[i:i + N] for k in want for i in range(len(k) - N + 1)}
found = set()
for i in range(len(corpus) - N + 1):
    g = corpus[i:i + N]
    if g in grams: found.add(g)
best = []
for k, i in want.items():
    n = 0
    for a in range(len(k) - N + 1):
        if k[a:a + N] in found:
            b = a + N
            while b < len(k) and k[b - N + 1:b + 1] in found and k[a:b + 1] in corpus: b += 1
            if b - a > n: n = b - a; t = k[a:b]
    if n: best.append((n, i, t, k))
best.sort(reverse=True)
print(f'照合した文 {len(want)} / コーパス {len(corpus)}字 / {N}字以上の一致を含む文 {len(best)} / 最長 {best[0][0] if best else 0}字 / 文全体の一致 {sum(k in corpus for k in want)}')
for b in best[:12]: print(*b)
