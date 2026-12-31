import csv,io,zipfile,collections,json,re,hashlib,unicodedata
from pathlib import Path
from urllib.parse import urlparse
def read_catalog(path):
    with zipfile.ZipFile(path) as z:
        rows=csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]),encoding='utf-8-sig'))
        books=collections.defaultdict(list)
        for b in rows:books[int(b['作品ID'])].append(b)
    return books
def available(books):
    for n,rows in books.items():
        b=rows[0]
        if not re.search(r'(?<!\d)K?9[1-9]3(?!\d)',b['分類番号']):continue
        if any(r['作品著作権フラグ']!='なし' or r['人物著作権フラグ']!='なし' for r in rows):continue
        if not any(r['役割フラグ']=='著者' for r in rows):continue
        if not b['テキストファイルURL']:continue
        yield n,rows

def normalize(title):
    return re.sub(r'[\s「」『』]','',unicodedata.normalize('NFKC',title))
def build():
    root=Path(__file__).resolve().parents[1]
    original={b['id'] for b in json.loads((root/'data/sources.json').read_text('utf8')) if 'html_sha256' in b}
    catalog=dict(available(read_catalog(root/'books.zip')))
    assert original<=set(catalog)
    seen={}
    ids={}
    entries=[]
    with zipfile.ZipFile(root/'texts.zip') as z:
        prefix=z.namelist()[0]
        for n,rows in sorted(catalog.items(),key=lambda x:(x[0] not in original,x[1][0]['文字遣い種別']!='新字新仮名',-int(x[1][0]['最終更新日'].replace('-','') or '0'),x[0])):
            b=rows[0]
            url=b['テキストファイルURL']
            path=urlparse(url).path[1:-4]
            name=prefix+path+'/'+path.split('/')[-1]+'.txt'
            if name in z.NameToInfo:
                raw=z.read(name)
            else:
                with zipfile.ZipFile(root/'raw'/(path.split('/')[-1]+'.zip')) as other:
                    raw=other.read(next(f for f in other.namelist() if f.endswith('.txt')))
            sha=hashlib.sha256(raw).hexdigest()
            key=(tuple(sorted((r['役割フラグ'],r['人物ID']) for r in rows)),normalize(b['作品名']),normalize(b['副題']))
            entry=dict(id=n,title=b['作品名'],subtitle=b['副題'],people=[r['役割フラグ']+' '+r['姓']+r['名'] for r in rows],ndc=b['分類番号'],orthography=b['文字遣い種別'],card=b['図書カードURL'],url=url,sha256=sha,source_bytes=len(raw),input=b['入力者'],proof=b['校正者'],edition=b['底本名1'])
            if key in seen or sha in ids:entry['alternate_of']=seen.get(key,ids.get(sha))
            else:
                seen[key]=n
                ids[sha]=n
            if n==48490:entry['empty']=True  # Title and subtitle only
            entries.append(entry)
    entries.sort(key=lambda b:(b['id'] not in original,b['orthography']!='新字新仮名','K913' not in b['ndc'],b['source_bytes'],b['id']))
    print(len(entries),len(seen),sum(b['source_bytes'] for b in entries if 'alternate_of' not in b),collections.Counter(b['orthography'] for b in entries if 'alternate_of' not in b))
    (root/'data/fiction.jsonl').write_text(''.join(json.dumps(b,ensure_ascii=False)+'\n' for b in entries),encoding='utf8')
if __name__=='__main__':build()
