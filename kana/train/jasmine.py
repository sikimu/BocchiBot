"""Stage readings in raw/ for review. No model is served by Pages."""
from pathlib import Path
import hashlib, json, re, sys, time, unicodedata
from urllib.request import urlopen
from bs4 import BeautifulSoup

root=Path(__file__).resolve().parents[1]
cache=root/'raw'
cache.mkdir(exist_ok=True)
books=json.loads((root/'data/sources.json').read_text(encoding='utf8'))
def digest(b):
    return hashlib.sha256(b).hexdigest()
def extract(book):
    path=cache/f"{book['id']}.html"
    if not path.exists():
        time.sleep(1)
        with urlopen(book['url'],timeout=60) as response:
            path.write_bytes(response.read())
    raw=path.read_bytes()
    if digest(raw)!=book['html_sha256']:
        raise ValueError(path)
    body=BeautifulSoup(raw.decode('cp932'),'html.parser').select_one('.main_text')
    for el in body.select('.notes,.editor_note,.figcenter,.caption,.midashi,h1,h2,h3,h4,h5,script,style'):
        el.decompose()
    for ruby in body.select('ruby'):
        ruby.replace_with(ruby.rt.get_text())
    for line in unicodedata.normalize('NFC',body.get_text()).splitlines():
        line=line.strip()
        if not line or re.fullmatch('[一二三四五六七八九十〇０-９0-9]+',line):continue
        line=line.replace('RESTAURANT','れすとらん').replace('WILDCAT HOUSE','わいるどきゃっとはうす')
        line=re.sub('[！!？?]+','。',line.replace('ゐ','い').replace('ゑ','え'))
        line=re.sub('[ァ-ヶ]',lambda m:chr(ord(m[0])-96),line)
        line=re.sub('[^ぁ-ゖー。、一-龥々ヶ〇0-9０-９a-zA-Z]','',line)
        for sentence in re.findall('[^。]+。?|。',line):
            while len(sentence)>150:
                n=sentence.rfind('、',0,150)+1 or 150
                yield sentence[:n]
                sentence=sentence[n:]
            if sentence:yield sentence
