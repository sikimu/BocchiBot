"""Recreate only unfinished jobs. Existing data/train is read-only."""
from pathlib import Path
from urllib.request import urlopen
import json, time, zipfile, re, hashlib
from extract import body, source
root=Path(__file__).resolve().parents[1]
cache=root/'raw'
cache.mkdir(exist_ok=True)
state=json.loads((root/'checkpoint.json').read_text('utf8'))
books=[b for b in json.loads((root/'batch.json').read_text('utf8')) if b['id'] in state['pending_ids']]
def fetch(url,path):
    if not path.exists():
        time.sleep(1)
        with urlopen(url,timeout=180) as f:data=f.read()
        path.write_bytes(data)
def split(text):
    for line in text.splitlines():
        for s in re.findall('[^。]+。?|。',line):
            while len(s)>150:
                n=s.rfind('、',0,150)+1 or 150
                yield s[:n]
                s=s[n:]
            if s:yield s
import jasmine
jobs={}
for b in books:
    if 'html_sha256' in b:
        jobs[str(b['id'])]=list(jasmine.extract(b))
        b['credits']=jasmine.BeautifulSoup((cache/f"{b['id']}.html").read_bytes().decode('cp932'),'html.parser').select_one('.bibliographical_information').get_text('\n',strip=True)
if len(jobs)<len(books):
    fetch('https://codeload.github.com/aozorahack/aozorabunko_text/zip/'+state['archive'],cache/'texts.zip')
    with zipfile.ZipFile(cache/'texts.zip') as z:
        for b in books:
            if 'html_sha256' in b:continue
            try:raw=source(z,b)
            except FileNotFoundError:
                fetch(b['url'],cache/b['url'].split('/')[-1])
                raw=source(z,b)
            note=re.search('(?m)^(?:底本：|底本の親本：|入力：)',raw)
            if not note:raise ValueError(b['id'])
            b['credits']=raw[note.start():].strip()
            jobs[str(b['id'])]=list(split(body(raw)))
print(len(jobs),'pending books')
done=json.loads((root/'data/sources.json').read_text('utf8'))
for b in done:
    n=str(b['id'])
    text=(root/f'data/train/{n}.txt').read_bytes()
    if hashlib.sha256(text).hexdigest()!=b['kana_sha256']:raise ValueError(n)
    jobs[n]=[text.decode('utf8')]
books=done+books
assert len(books)==len(jobs)==len(state['complete_ids'])+len(state['pending_ids'])
for name,obj in [('jobs',jobs),('batch',books)]:
    (cache/(name+'.json')).write_text(json.dumps(obj,ensure_ascii=False),encoding='utf8')
