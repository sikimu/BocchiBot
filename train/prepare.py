"""Recreate the tracked kana from the exact Aozora XHTML listed in sources.json."""
import hashlib, json, re, time, unicodedata
from pathlib import Path
from urllib.request import urlopen

from bs4 import BeautifulSoup
from pykakasi import kakasi

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'data'
CACHE=ROOT/'raw'
# 作品中の英語の看板と、文脈によって読みが変わる箇所。
readings = {
    'RESTAURANT':'れすとらん', 'WILDCAT HOUSE':'わいるどきゃっとはうす',
    '二ひき':'にひき', '二疋':'にひき', '一疋':'いっぴき', '居や':'いや',
    '横っ腹':'よこっぱら', '二三発':'にさんぱつ', '四百':'よんひゃく',
    '空い':'すい', '喰べ':'たべ', '君':'きみ', '入ろ':'はいろ',
    '入り':'はいり', '入っ':'はいっ', '札':'ふだ', '一日':'いちにち',
    '硝子戸':'がらすど', '開き戸':'ひらきど', '戸':'と', 'お方':'おかた',
    '厳しい':'きびしい', '人たち':'ひとたち', '互に':'たがいに',
    '口を開け':'くちをあけ', '尖っ':'とがっ', '斯う':'こう', '瓶':'びん',
    '十五分':'じゅうごふん', '匂':'におい', 'その他':'そのた',
    '室':'へや', 'からだ中':'からだじゅう', 'がたんと開け':'がたんとあけ',
}
k=kakasi()

def digest(content):
    return hashlib.sha256(content).hexdigest()

def convert(raw,number):
    page=BeautifulSoup(raw.decode('cp932'),'html.parser')
    body=page.select_one('.main_text')
    for el in body.select('.notes, .editor_note, .figcenter, .caption, .midashi, h1, h2, h3, h4, h5, script, style'):
        el.decompose()
    for ruby in body.select('ruby'):
        ruby.replace_with(ruby.rt.get_text())
    lines=[]
    for line in unicodedata.normalize('NFC',body.get_text()).splitlines():
        line=line.strip()
        if not line or re.fullmatch(r'[一二三四五六七八九十〇０-９0-9]+',line):
            continue
        for word,sound in {'ある日':'あるひ','その日':'そのひ','この日':'このひ','三十一日':'さんじゅういちにち','ここにいる人':'ここにいるひと','ここの人':'ここのひと','人たち':'ひとたち','その人':'そのひと','この人':'このひと','あの人':'あのひと','四つ':'よっつ','その次':'そのつぎ','一匹':'いっぴき','一疋':'いっぴき','一羽':'いちわ'}.items():
            line=line.replace(word,sound)
        if number==43754:
            for word,reading in readings.items():
                line=line.replace(word,reading)
        line=re.sub('[！!？?]+','。',line)
        line=line.replace('ゐ','い').replace('ゑ','え')
        result=''.join(t['hira'] for t in k.convert(line))
        if re.search('[一-龥a-zA-Z0-9０-９]',result):
            print('check',number,line[:45],re.findall('[一-龥a-zA-Z0-9０-９]+',result)[:4])
        lines.append(re.sub('[^ぁ-ゖー。、]','',result))
    text=re.sub('[。、]+',lambda m:'。' if '。' in m[0] else '、',''.join(lines))
    return text, page.select_one('.bibliographical_information').get_text('\n',strip=True)

def rebuild():
    CACHE.mkdir(exist_ok=True)
    for entry in json.loads((DATA/'sources.json').read_text(encoding='utf8')):
        n=entry['id']
        path=CACHE/f'{n}.html'
        if not path.exists():
            time.sleep(1)
            with urlopen(entry['url'],timeout=60) as response:
                path.write_bytes(response.read())
        raw=path.read_bytes()
        if digest(raw)!=entry['html_sha256']:
            raise ValueError(f'{n}: upstream changed, review source before updating')
        text,_=convert(raw,n)
        if digest(text.encode())!=entry['kana_sha256']:
            raise ValueError(f'{n}: conversion differs')
        target=DATA/'train'/f'{n}.txt'
        target.parent.mkdir(exist_ok=True)
        target.write_text(text,encoding='utf8')
        print(n,len(text))

if __name__=='__main__':
    rebuild()
