"""Expand jobs.json by a bounded batch of new books. Never publish raw archives."""
import json,re,sys,zipfile
from extract import source
from pathlib import Path
root=Path(__file__).resolve().parents[1]
cache=root/'raw'
books=json.loads((root/'data/sources.json').read_text('utf8'))
known={b['id'] for b in books}
jobs=json.loads((cache/'jobs.json').read_text('utf8'))
def split(text):
    for line in text.splitlines():
        for s in re.findall('[^。]+。?|。',line):
            while len(s)>150:
                n=s.rfind('、',0,150)+1 or 150
                yield s[:n]
                s=s[n:]
            if s:yield s
def sentences(n):
    return list(split((cache/f'fiction/{n}.txt').read_text('utf8')))
def needs_reading(t):
    return re.search('[^ぁ-ゖー。、]',t)
for b in books:
    if 'html_sha256' not in b:jobs[str(b['id'])]=sentences(b['id'])
limit=int(sys.argv[1]) if len(sys.argv)>1 else 0
pending=[]
if limit:
    for line in (root/'data/fiction.jsonl').read_text('utf8').splitlines():
        b=json.loads(line)
        n=b['id']
        if n in known or 'alternate_of' in b or b.get('empty'):continue
        work=sum(len(t) for t in sentences(n) if needs_reading(t))
        priority=0 if b['orthography']=='新字新仮名' and 'K913' in b['ndc'] else 1
        pending.append((priority,work,n,b))
    archive=zipfile.ZipFile(root/'texts.zip')
    # Spread additions over multiple writers, keeping the full queue.
    authors={}
    ordered=[]
    for priority,work,n,b in sorted(pending):
        writer=tuple(b['people'])
        rank=authors.get(writer,0)
        authors[writer]=rank+1
        ordered.append((rank//50,priority,work,n,b))
    for _,_,work,n,b in sorted(ordered)[:limit]:
        original=source(archive,b)
        note=re.search('(?m)^(?:底本：|底本の親本：|入力：)',original)
        if not note:raise ValueError(n)
        b['credits']=original[note.start():].strip()
        b['作品著作権フラグ']=b['人物著作権フラグ']='なし'
        b['author']='、'.join(p[3:] for p in b['people'] if p.startswith('著者 '))
        jobs[str(n)]=sentences(n)
        books.append(b)
    archive.close()
(cache/'batch.json').write_text(json.dumps(books,ensure_ascii=False),encoding='utf8')
(cache/'jobs.json').write_text(json.dumps(jobs,ensure_ascii=False),encoding='utf8')
print(len(books),'books;',len(pending)-min(len(pending),limit),'additional books outside this batch')
