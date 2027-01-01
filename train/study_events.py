"""Mine short subject/action cues from local NDL annotations, never output excerpts.

python train/study_events.py [鐘 障子 ...]
"""
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import sys
import zipfile

root = Path(__file__).resolve().parents[1] / 'raw'
sys.stdout.reconfigure(encoding='utf8')
with zipfile.ZipFile(root/'ndl-bocchi/BocchiBot-NDL-kana.zip') as f:
    sources = json.loads(f.read('data/sources.json'))
books = defaultdict(list)
for row in sources:
    books[row['file']].append(row)
authors = sorted({row['author'] for row in sources})
heldout = set(authors[::5])  # A fixed split. Don't allow any work by these writers into training.

# Trust original word boundaries, retain written forms for disambiguation.
# Require an adjacent predicate-shaped word. Counts are associations, not a parse.
subject = re.compile(r'([一-龥々]{1,5}|[ァ-ヶー]{2,6})\t(\S+)\t(?:漢字|カタカナ)')
predicate = re.compile(r'([一-龥々]{1,3})\t(\S+)\t漢字\r?\n((?:[ぁ-ゖ]+\t\S+\tひらがな\r?\n){1,5})(?=\t |[^\n]*\t記号|行番号: |\Z)')
particle = re.compile(r'\nが\tが\tひらがな\r?\n\t \t分かち書き\r?\n')
counts = Counter()
by_book, by_author = defaultdict(set), defaultdict(Counter)
readings = defaultdict(Counter)
train, test = defaultdict(Counter), Counter()
votes = defaultdict(set)
with zipfile.ZipFile(root/'aozora_dataset.zip') as archive:
    for file, spans in books.items():
        text = archive.read(file).decode('utf8')
        accepted = set()
        for row in spans:
            accepted.update(range(row['start'], row['end']+1))
        for m in particle.finditer(text):
            start = text.rfind('\n', 0, m.start())+1
            noun = subject.fullmatch(text[start:m.start()].rstrip('\r'))
            action = predicate.match(text, m.end())
            if not noun or not action:
                continue
            pos = text.rfind('行番号: ', 0, start)+5
            if int(text[pos:text.index('\t', pos)]) not in accepted:
                continue
            ending = [t.split('\t') for t in action[3].splitlines()]
            suffix = ''.join(t[0] for t in ending)
            if not re.fullmatch('[ぁ-ゖ]{0,4}(?:[るた]|んだ)', suffix) or suffix.endswith('かった'):
                continue
            pair = noun[1], action[1]+suffix
            author = spans[0]['author']
            counts[pair] += 1
            by_book[pair].add(file)
            by_author[pair][author] += 1
            readings[pair][noun[2]+'が'+action[2]+''.join(t[1] for t in ending)] += 1
            if author in heldout:
                test[pair] += 1
            else:
                train[pair[0]][pair[1]] += 1
                votes[pair[0]].add(author)

# Compare exact surface-form prediction against a global verb frequency baseline.
# A frequent writer has only one vote toward a subject's eligibility.
totals = Counter()
for actions in train.values():
    totals.update(actions)
def top(actions):
    return sorted(actions, key=lambda a: (-actions[a], -totals[a], a))[:3]

baseline = top(totals)
predicted = {n: top(actions) for n, actions in train.items() if len(votes[n]) >= 2}
trials = [(a, predicted[n], count) for (n,a),count in test.items() if n in predicted]
print('train/test authors',len(authors)-len(heldout),len(heldout),
      'eligible hits/total',sum(w for _,_,w in trials),test.total())
for k in [1,3]:
    print(f'top{k} global/subject',
          sum(w for a,_,w in trials if a in baseline[:k]),
          sum(w for a,b,w in trials if a in b[:k]))

# Cue inventory uses all works after evaluation. Literal subject absence is
# a first-pass filter only: variations in spelling and synonyms still overlap.
stories = (root.parent/'rank/long.js').read_text(encoding='utf8')
known = set(sys.argv[1:])
ranked = sorted(counts, key=lambda p: (len(by_author[p]),len(by_book[p]),counts[p]), reverse=True)
new = [p for p in ranked if p[0] not in stories and len(by_author[p])>=3]
unambiguous = [p for p in new if len(readings[p]) == 1]
print('books', len(books), 'hits', sum(counts.values()), 'pairs',len(counts),
      'absent_subjects_3authors_pairs',len(new),
      'single_reading_pairs', len(unambiguous),
      'distinct_subjects', len({p[0] for p in unambiguous}))
print('cue\thits\tbooks\tauthors\tmax_author_hits\treading(s)')
for p in ([p for p in ranked if p[0] in known and counts[p]>=2] if known else new[:40]):
    a = by_author[p]
    print('が'.join(p),counts[p],len(by_book[p]),len(a),max(a.values()),dict(readings[p].most_common(3)),sep='\t')
