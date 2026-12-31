"""Extract Aozora text from an offline archive, with the given ruby."""
from pathlib import Path
import json, re, hashlib, zipfile, unicodedata
from urllib.parse import urlparse
root=Path(__file__).resolve().parents[1]
cache=root/'raw'
def source(z,b):
    p=urlparse(b['url']).path[1:-4]
    f=next(iter(z.NameToInfo))+p+'/'+p.split('/')[-1]+'.txt'
    if f in z.NameToInfo:
        raw=z.read(f)
    else:
        with zipfile.ZipFile(cache/(p.split('/')[-1]+'.zip')) as other:
            raw=other.read(next(x for x in other.namelist() if x.endswith('.txt')))
    if hashlib.sha256(raw).hexdigest()!=b['sha256']:raise ValueError(b['id'])
    return raw.decode('cp932','replace').replace('\r','')
def body(text):
    lines=text.split('\n')
    sep=[i for i,l in enumerate(lines[:100]) if re.fullmatch('-{15,}',l.strip())]
    start=sep[1]+1 if len(sep)>1 else next((i+1 for i,l in enumerate(lines) if not l.strip()),0)
    if sep and '表記について' in '\n'.join(lines[:sep[0]]):start=sep[0]+1
    if not start:return ''
    if start==2 and len(lines)>3 and not lines[3].strip() and len(lines[2])<14:start=4
    out=[]
    for line in lines[start:]:
        line=line.strip()
        if line=='入力者注':break
        if line.startswith(('●入力者注','※入力者注')):break
        line=re.sub('［※[^］]*］','',line)
        if re.match('^(底本[：:]|底本の親本[：:]|入力[：:]|校正[：:]|青空文庫作成ファイル)',line):break
        if not line or re.fullmatch('[一二三四五六七八九十〇０-９0-9]+',line):continue
        line=re.sub('※?［＃[^］]*］','',line)
        line=re.sub('｜([^｜《》]+)《([^《》]+)》',r'\2',line)
        line=re.sub('[一-龥〆〇々ヶ]+《([^《》]+)》',r'\1',line)
        line=re.sub('《[^》]+》','',line)
        line=unicodedata.normalize('NFKC',line)
        line=re.sub('[!?]+','。',line).replace('ゐ','い').replace('ゑ','え')
        line=re.sub('[ァ-ヶ]',lambda m:chr(ord(m[0])-96),line)
        line=re.sub('[^ぁ-ゖー。、一-龥々〇0-9a-zA-Z]','',line)
        if line:out.append(line)
    return '\n'.join(out)
def main():
    out=cache/'fiction'
    out.mkdir(exist_ok=True)
    known={b['id'] for b in json.loads((root/'data/sources.json').read_text('utf8')) if 'html_sha256' in b}
    total=count=ready=0
    with zipfile.ZipFile(root/'texts.zip') as z:
        for line in (root/'data/fiction.jsonl').read_text('utf8').splitlines():
            b=json.loads(line)
            if 'alternate_of' in b or b['id'] in known or b.get('empty'):continue
            path=out/f"{b['id']}.txt"
            text=body(source(z,b))
            if not text or re.search('青空文庫作成|てきすと中に現れる記号|入力者注|表記について|底本の親本',text):
                print('review',b['id'],b['title'])
                continue
            path.write_text(text,encoding='utf8')
            total+=len(text)
            ready+=int(bool(re.fullmatch('[ぁ-ゖー。、\\n]+',text)))
            count+=1
            if count%500==0:print(count,total,ready,flush=True)
    print(count,total,ready)
if __name__=='__main__':main()
