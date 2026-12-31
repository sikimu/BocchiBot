"""Reassemble the corpus only after all readings have passed review."""
from pathlib import Path
import re,json,hashlib,sys
root=Path(__file__).resolve().parents[1]
cache=root/'raw'
def load(f):
    return json.loads(f.read_text(encoding='utf8'))
def dump(f,value):
    f.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
jobs=load(cache/'jobs.json')
out=dict(json.loads(line) for line in (cache/'readings.jsonl').read_text(encoding='utf8').splitlines())
fixes=load(root/'train/corrections.json')
books=load(cache/'batch.json')
issues=[]
missing=set()
outputs={}
def preserves(src,kana):
    # Each kanji run can expand to one or more kana. Track every possible
    # end offset so repeated kana cannot cause exponential backtracking.
    positions={0}
    for token in re.findall('[^ぁ-ゖー。、]+|[ぁ-ゖー。、]+',src):
        if not positions:return False
        if re.fullmatch('[ぁ-ゖー。、]+',token):
            positions={i+len(token) for i in positions if kana.startswith(token,i)}
        else:
            ends=set()
            for i in sorted(positions):
                while i<len(kana) and kana[i] not in '。、' and i+1 not in ends:
                    i+=1
                    ends.add(i)
            positions=ends
    return len(kana) in positions

for book in books:
    n=str(book['id'])
    parts=[]
    for src in jobs[n]:
        if re.fullmatch('[ぁ-ゖー。、]+',src):
            parts.append(src)
            continue
        if src not in out:
            missing.add(src)
            continue
        kana=fixes.get(n,{}).get(src,out[src])
        # Preserve every kana from the original (including Aozora ruby).
        # The model can change punctuation or copy a different word.
        if not re.fullmatch('[ぁ-ゖー。、]+',kana) or (
            src not in fixes.get(n,{}) and (not preserves(src,kana) or len(kana)>len(src)*3+3)):
            issues.append([n,src,kana])
        parts.append(kana)
    text=re.sub('[。、]+',lambda m:'。' if '。' in m[0] else '、',''.join(parts))
    if all(t in out or re.fullmatch('[ぁ-ゖー。、]+',t) for t in jobs[n]):
        outputs[n]=text
dump(cache/'review.json',issues)
print(len(outputs),'complete books,',len(missing),'pending sentences,',len(issues),'to check')
if issues or missing or '--apply' not in sys.argv:
    sys.exit(int(bool(issues or missing)))
assert len(outputs)==len(books)==len(set(outputs.values()))
for book in books:
    n=str(book['id'])
    text=outputs[n]
    book.update(chars=len(text),kana_sha256=hashlib.sha256(text.encode()).hexdigest())
    (root/f'data/train/{n}.txt').write_text(text,encoding='utf8')
dump(root/'data/sources.json',books)
print(sum(map(len,outputs.values())),'characters')
