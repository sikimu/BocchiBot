"""平文の原稿(.txt)からルビ付きの純JSONを作る。制作用の道具で配信には使わない。

python train/production/build.py batches/01.txt [...]   (DICDIR に UniDic の場所)
形式: ■id|seed / 導入 / +補足 / -出来事 // 応答 / >行き先: 文 / <旧場面: 文
読みは 1) 原稿中の明示 漢字(かな) 2) readings.json 3) 既存場面のルビ 4) UniDic の順に決める。
3か4で決まり、既存場面に同じ表記・読みがないものは review として印字し、目で確かめる。
"""
import glob, json, os, re, sys
import fugashi
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
K = '一-龯々ァ-ヺ'; NUM = re.compile('[一二三四五六七八九十百千何半]+(?:本|枚|冊|台|周|度|拍|瞬|小節|歩|音|口|匹|羽|番|回|人|年|列|分|軒|杯|着|足|段|粒|輪|通|日)(?!目|間|後|前)')
RUN = re.compile(f'[{K}][{K}ー]*'); RUBY = re.compile(f'([{K}][{K}ー]*)\\(([ぁ-ゖー]+)\\)')
D = os.environ['DICDIR']; tagger = fugashi.GenericTagger(f'-r {D}/mecabrc -d {D}')
known = {}
for f in glob.glob(os.path.join(ROOT, 'rank', '*.js')):
    for a, b in RUBY.findall(open(f, encoding='utf8').read()): known.setdefault(a, {}).setdefault(b, 0); known[a][b] += 1
manual = json.load(open(os.path.join(HERE, 'readings.json'), encoding='utf8'))
VF = os.path.join(HERE, 'verified.json')
verified = json.load(open(VF, encoding='utf8')) if os.path.exists(VF) else []
hira = lambda s: ''.join(chr(ord(c) - 96) if 'ァ' <= c <= 'ヶ' else c for c in s)
review = {}

def token_rubies(text):
    """kanji-run start -> (end, reading)"""
    marks, pos = {}, 0
    for w in tagger(text):
        s = w.surface; i = text.index(s, pos); pos = i + len(s)
        if not RUN.search(s): continue
        f = w.feature
        kana = hira(f[17] if len(f) > 17 and f[17] not in ('*', '') else (f[9] if len(f) > 9 else ''))
        rx, runs, j = '', [], 0
        for m in RUN.finditer(s):
            rx += re.escape(hira(s[j:m.start()])) + '(.+?)'; runs.append(m); j = m.end()
        m2 = re.fullmatch(rx + re.escape(hira(s[j:])), kana)
        for n, m in enumerate(runs): marks[i + m.start()] = (i + m.end(), m2.group(n + 1) if m2 else '？')
    return marks

def annotate(text, cuts=()):
    """text has no choices; explicit ruby is kept; runs never cross a cut"""
    explicit = {}; plain = ''; j = 0
    for m in RUBY.finditer(text):
        plain += text[j:m.start()]; explicit[len(plain)] = m.group(2); plain += m.group(1); j = m.end()
    plain += text[j:]
    marks = token_rubies(plain); out = {}
    spans = []
    for m in RUN.finditer(plain):
        edges = [m.start(), *[c for c in cuts if m.start() < c < m.end()], m.end()]
        edges += [x for a, r in explicit.items() for x in (a, a + len(next(q for q in RUBY.finditer(text) if len(RUBY.sub(r'\1', text[:q.start()])) == a).group(1))) if m.start() < x < m.end()]
        edges += [x for q in NUM.finditer(m.group()) for x in (m.start() + q.start(), m.start() + q.end()) if m.group() not in manual and m.group() not in known]
        if m.group().startswith('今日') and len(m.group()) > 2: edges.append(m.start() + 2)
        edges = sorted(set(edges)); spans += list(zip(edges, edges[1:]))
    for a, b in spans:
        run = plain[a:b]; tail = plain[b:b + 6]
        if a in explicit: out[a] = (b, explicit[a]); continue
        hit = next((manual[run + tail[:n]] for n in range(6, -1, -1) if run + tail[:n] in manual), None)
        if hit: out[a] = (b, hit); continue
        r, p = '', a
        while p < b and p in marks and marks[p][0] <= b: r += marks[p][1]; p = marks[p][0]
        if p != b or '？' in r: r = '？'
        kn = known.get(run, {})
        if len(kn) == 1 and r not in kn and len(run) > 1: r = next(iter(kn))
        if [run, r] not in verified and (r not in kn or len(kn) > 1): review.setdefault((run, r), plain[max(0, a - 6):b + 6])
        out[a] = (b, r)
    return plain, out

def ruby(pattern):
    """annotate every alternative inside the context of the first alternatives"""
    parts = re.split(r'(\[[^\[\]]+\])', pattern)
    opts = [p[1:-1].split('|') if p.startswith('[') else [p] for p in parts]
    strip = lambda s: RUBY.sub(r'\1', s)
    def render(n, k):
        before = ''.join(o[0] for o in opts[:n]); after = ''.join(o[0] for o in opts[n + 1:])
        lo = len(strip(before)); hi = lo + len(strip(opts[n][k])); res, p = '', lo
        plain, marks = annotate(before + opts[n][k] + after, (lo, hi))
        for a in sorted(marks):
            b, r = marks[a]
            if a < lo < b or a < hi < b: raise SystemExit('ルビが選択肢をまたぐ: ' + pattern)
            if lo <= a < hi: res += plain[p:b] + f'({r})'; p = b
        return res + plain[p:hi]
    return ''.join(('[' + '|'.join(render(n, k) for k in range(len(o))) + ']') if len(o) > 1 else render(n, 0) for n, o in enumerate(opts))

def parse(path):
    scenes, entries, cur = [], [], None
    for line in open(path, encoding='utf8'):
        line = line.strip()
        if not line or line[0] == '#': continue
        if line[0] == '■':
            i, seed = line[1:].split('|'); cur = dict(id=i, seed=seed, open='', extra='', pairs=[], out={}); scenes.append(cur)
        elif line[0] == '+': cur['extra'] = ruby(line[1:])
        elif line[0] == '-': a, b = line[1:].split(' // '); cur['pairs'].append([ruby(a.strip()), ruby(b.strip())])
        elif line[0] == '>': to, t = line[1:].split(':', 1); cur['out'][to] = ruby(t.strip())
        elif line[0] == '<': fr, t = line[1:].split(':', 1); entries.append({'from': fr, 'to': cur['id'], 'text': ruby(t.strip())})
        else: cur['open'] = ruby(line)
    return dict(version=1, scenes=scenes, entries=entries)

if __name__ == '__main__':
    accept = '--accept' in sys.argv  # 目で確かめた読みを記録し、次回は新しいものだけ印字する
    for p in [a for a in sys.argv[1:] if a[0] != '-']:
        data = parse(p)
        with open(p[:-4] + '.json', 'w', encoding='utf8') as f: json.dump(data, f, ensure_ascii=False, indent=1); f.write('\n')
    for (run, r), ctx in sorted(review.items()): print(f'{run}={r}｜{ctx}', end='  ')
    print(f'\n要確認 {len(review)}')
    if accept: json.dump(sorted(verified + [list(k) for k in review]), open(VF, 'w', encoding='utf8'), ensure_ascii=False)
