"""Build a native BocchiBot data ZIP without expanding the 100k Windows files."""
import hashlib, json, re
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from collections import Counter

base = Path(__file__).resolve().parent
repo = base.parent if base.name == 'audit' else base.parents[1]
result = base/'BocchiBot-NDL-kana.zip'
counts = json.loads((base/'counts.json').read_text(encoding='utf-8'))
sha = lambda data: hashlib.sha256(data).hexdigest()
alphabet = set()
seen, files, manifest = {}, set(), []
dropped, kept, inventory = Counter(), Counter(), {}
duplicates = []
def put(z, name, data):
    entry = ZipInfo(name, (2026,12,31,0,0,0))
    entry.compress_type = ZIP_DEFLATED
    entry.external_attr = 0o100644 << 16
    z.writestr(entry, data)

with ZipFile(result.with_suffix('.part'), 'w', allowZip64=True) as z, (base/'sections.jsonl').open(encoding='utf-8') as lines:
    for line in lines:
        s = json.loads(line)
        text = s.pop('text')
        size = len(text)
        nrows = s['end'] - s['start'] + 1
        assert nrows >= 1 and re.fullmatch('[ぁ-ゖー。、]+',text)
        data = text.encode('utf-8')
        digest = sha(data)
        book = s['file']
        inv = inventory.setdefault(book,dict(author=s['author'],title=s['title'],file=book,segments=0,chars=0))
        if size < 2 or digest in seen:
            why = 'short' if size < 2 else 'duplicate'
            dropped[why] += 1
            dropped['chars'] += size
            dropped['rows'] += nrows
            duplicates.append(dict(**s,reason=why,match=seen.get(digest)))
            continue
        ident = len(manifest) + 1
        seen[digest] = ident
        inv['segments'] += 1
        inv['chars'] += size
        files.add(book)
        alphabet.update(text)
        kept.update(chars=size,rows=nrows,conversions=s['converted'],windows=max(1,size-256),
                    periods=text.count('。'),commas=text.count('、'))
        manifest.append(dict(id=ident, **s, chars=size, kana_sha256=digest))
        put(z, f'data/train/{ident}.txt', data)
    assert len(manifest)+len(duplicates)==counts['segments']
    assert kept['chars']+dropped['chars']==counts['chars']
    assert kept['rows']+dropped['rows']==counts['accepted']
    abc = ''.join(sorted(alphabet))
    info = dict(books=len(files), authors=len({s['author'] for s in manifest}), segments=len(manifest),
                **kept, vocab=len(abc), alphabet=abc, dropped=dropped, stage=counts)
    def dump(x): return json.dumps(x,ensure_ascii=False,indent=2)+'\n'
    def report(name,content):
        put(z,name,content)
        (base/Path(name).name).write_text(content,encoding='utf-8')
    report('data/summary.json', dump(info))
    report('data/omitted.json', dump(duplicates))
    report('data/books.json', dump(list(inventory.values())))
    put(z,'data/sources.json','[\n'+',\n'.join(json.dumps(i,ensure_ascii=False,separators=(',',':')) for i in manifest)+'\n]\n')
    for name in ['train/train.py','train/transformer.py','train/training_cli.py','train/cuda_train.py']:
        put(z,name,(repo/name).read_bytes())
    for name in ['prepare.cjs','common.cjs','readings.cjs','readings.csv','vowels.cjs','vowels.csv','particles.cjs','particles.csv','test-readings.cjs','package.py','counts.json','dictionary.csv','pending.csv','excluded.tsv']:
        put(z,'audit/'+name,(base/name).read_bytes())
    report('README.md',f"""# BocchiBot 点字由来のひらがな学習データ

国立国会図書館「振り仮名注釈コーパス（青空文庫コーパス）」の入力読み欄を加工しました。音声版、以前の変換データ、学習済みモデルは含みません。
[配布元](https://github.com/ndl-lab/huriganacorpus-aozora) ／ [利用条件 No Copyright](https://github.com/ndl-lab/huriganacorpus-aozora/blob/master/LICENSE) ／ [元のZIP](https://lab.ndl.go.jp/dataset/huriganacorpus/aozora_dataset.zip)

元ZIPのSHA-256 は `{counts['sha256']}` です。

## 内容

- {info['authors']:,}作家、{len(files):,}作品、{len(manifest):,}区間、{kept['chars']:,}文字。句読点を含みます。
- 文字集合は{len(abc)}文字です。 `{abc}`
- data/train/ の本文はUTF-8、BOM・改行なし。data/sources.json の id はこの版の連番です。file は配布元のパス、start と end は両端を含む元の行番号、converted は数字を置換した箇所数です。
- data/books.json は作品別集計、data/summary.json は全体の集計、data/omitted.json は重複と短すぎる区間の記録です。

## 整形と留意事項

元の分かち書きで数字を抽出して原表記と後続語の注釈を照合し、読みへ置換しました。「二、三日」「二三日」は「にさんにち」、「二十三日」は「にじゅーさんにち」です。「四方」は後続の「ほー」も置き換えて「しほう」にしました。

個別規則と辞書で決まらない場合、audit/common.cjs で後続の読みを生かして一般的な読みを選びます。「1にち」は「いちにち」、「1じつ」は「いちじつ」、「1にん」は「いちにん」です。元から「ついたち」「ひとり」とある箇所は維持します。助詞や句読点の前は基本の数詞を使い、助数詞などに応じて促音化します。概数は元表記と数字列が一致する場合だけ扱います。読みが一つでも決まらない行は全体を除外します。文脈による読み分けは省いているため、原文の意図と異なる読みや機械処理の誤りが残る可能性があります。

助詞の表記は audit/particles.cjs で整えています。原文の「は」「へ」に読み「わ」「え」が付いた箇所を前後の注釈や分かち書きと照合し、「わたしは」「がっこうへ」「それでは」などに戻します。「わたし」の「わ」や「えほん」の「え」、原文が「わ」の終助詞は維持します。旧仮名遣いや注釈の区切りによって判定が難しい場合があります。audit/particles.csv は長音を整えた後の読みと助詞の変換結果を、行の採否や重複整理の前に集計したものです。

長音の表記は audit/vowels.cjs で整えています。ひらがなは原表記の「う」「お」を優先し、漢字は読みと語ごとの例外を使って「しほう」「きょう」「とおり」などに変換します。数字の読みも「じゅう」「きゅう」とします。カタカナ由来の長音や原文の呼びかけ「おーい」などは維持します。漢字で書かれた外来語や固有名詞などには誤りが残る可能性があります。audit/vowels.csv に長音を含む元の注釈ごとの処理結果と行の採否を決める前の頻度を記録しています。数字の読みの決定には変換前の注釈を使います。

数字だけの行は元の読み欄の数値に従い、通常の数として読みます。章番号などが直前の本文に続かないよう新しい区間の先頭に置き、末尾に句点を付けます。複数の数は読点で区切ります。例は「一〇」→「じゅう。」「6・5・4」→「ろく、ご、よん。」です。重複整理前に {counts['numberOnlyRows']:,} 行を採用しました。

空白と括弧類を除去し、カタカナはひらがなへ、ゐ・ゑはい・えへ変換しました。疑問符や感嘆符は句点、省略記号などは読点に整理し、末尾の閉じ括弧などで句点を補う場合があります。許容文字以外が残る行や先頭が小書きの行などを除外しました。
元の行番号の欠け、除外行、作品境界で区間を分け、境界をまたぐ学習を防ぎます。2文字未満の{dropped['short']:,}区間と同一本文の重複{dropped['duplicate']:,}区間を省きました。

audit/dictionary.csv は数字規則が適用できた組、pending.csv は保留した組です。頻度は行全体の採否を決める前の集計です。excluded.tsv は除外行ごとの最初の理由を示します。

## 変換辞書の編集

audit/readings.csv が追記用の辞書です。UTF-8 のまま、数字・元表記・直前の第（第または空欄）・次の語・次の読み・数字部分の読み・後続の置換の7列で保存します。列内の空白、半角カンマ、引用符は使えません。最後の列を空にすると元の後続語の読みを残します。出力用の dictionary.csv と pending.csv は再生成されます。

既存の規則で保留された箇所だけを照合します。連続する二つの数「二三」から「七八」までの登録は、対応する「二、三」など、読点で分かれた注釈にも適用されます。数字だけの行、元表記や後続の読みが合わない箇所には適用されません。編集後は audit/ で `node test-readings.cjs` を実行し、下記手順で再作成できます。

## 利用方法

ZIP64対応のツールで空のフォルダへ展開すると、data/ と BocchiBot の現行版と同じ train/ の学習用スクリプトがそろいます。学習環境は Python 3.12 と NumPy 2.3.5 です。学習するときに展開先で `python train/train.py` を実行すると、展開先直下の transformer.bin に書き込みます。同名ファイルがあれば上書きします。全区間の読み込みと数値化にはメモリを使います。現行設定は1,000ステップで、全データを1周する設定ではありません。

元ZIPから再作成する場合、展開先の audit/ に移動し、Node.js 24 で `node prepare.cjs 元ZIPのパス`、次に `python package.py` を実行します。
""")
result.with_suffix('.part').replace(result)
(base/'BocchiBot-NDL-kana.zip.sha256').write_text(sha(result.read_bytes())+'  '+result.name+'\n', encoding='ascii')
print(dump(info),result.stat().st_size)
