"""Extract only the main text from Aozora Bunko card 43754."""
from pathlib import Path
import sys, re, unicodedata
from bs4 import BeautifulSoup
from pykakasi import kakasi
from urllib.request import urlopen

URL='https://www.aozora.gr.jp/cards/000081/files/43754_17659.html'
raw=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urlopen(URL,timeout=30).read()
body=BeautifulSoup(raw.decode('cp932'),'html.parser').select_one('.main_text')
for tag in body.select('.notes'):
    tag.decompose()
for ruby in body.select('ruby'):
    ruby.replace_with(ruby.rt.get_text())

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
def convert(line):
    for word,reading in readings.items():
        line=line.replace(word,reading)
    kana=''.join(token['hira'] for token in k.convert(line))
    kana=re.sub(r'[「」…\\s]','',kana)
    if not re.fullmatch('[ぁ-ゖー。、]*',kana):
        raise ValueError(line)
    return kana

lines=unicodedata.normalize('NFC',body.get_text()).splitlines()
text=''.join(convert(line.strip()) for line in lines if line.strip())
assert text.startswith('ふたりのわかいしんし') and text.endswith('なおりませんでした。')
dest=Path(__file__).resolve().parents[1]/'data'/'book.txt'
dest.parent.mkdir(exist_ok=True)
dest.write_text(text,encoding='utf8')
print(len(text),len(set(text)),text[:45],text[-45:])
