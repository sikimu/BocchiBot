# BocchiBot（ボッチボット）

ひとりで、ずっと、しゃべってる。

[sikimuAI](https://github.com/sikimu/sikimuAI/tree/f95a606f230de99df52d7a26c1d472af86cb1488) から独立した一人語り専用の文字生成AIです。
「ふたりのわかいしんし」のまま「読み上げ開始」を押すと始まります。学習したひらがなと「ー。、」の範囲で書き換えられます。
宮沢賢治、新美南吉、小川未明、楠山正雄、夢野久作の30作品で学習しました。話の筋や文法が崩れることがあります。

## 試す

```sh
python -m http.server 8000 --bind 127.0.0.1
```

http://127.0.0.1:8000/ を開きます。GitHub Pages では main の / (root) を配信元に指定します。
HTTPS または localhost で「オフラインでも起動できます」と表示されたら、同じブラウザーで同じURLを再度開けます。
初回にTransformerモデルと音声を含めて保存します。キャッシュが消えたら再取得が必要です。生成中は入力文を送信しません。
配信ファイルを変更するときは sw.js の version を更新し、オンラインで開いて更新後に全タブを閉じて開き直してください。
直接 index.html を開く場合はtransformer.bin を選択し、次に voice/ 内の .wasm、.gguf、.lyx、.lbq を計6個まとめて選択します。

## 1,944作品の学習データ

次回の学習用に、国立国会図書館の振り仮名注釈コーパスから作成した[ひらがな本文のZIP](raw/ndl-bocchi/BocchiBot-NDL-kana.zip)（58,765,272文字）を収録しています。[出典と変換手順](raw/ndl-bocchi/README.md)と[集計結果](raw/ndl-bocchi/summary.json)も参照できます。

配信中のモデルは従来の30作品で学習したものです。1,944作品で学習する場合は、ZIPを別の空フォルダに展開して、その中で `python train/train.py` を実行します。リポジトリのルートでは `node raw/ndl-bocchi/test-readings.cjs` で読みの規則を、`python raw/ndl-bocchi/verify.py` でZIPの整合性と学習プログラムでの読み込みを検証できます。

## 同じモデルを作る

[作品一覧と変換履歴](data/README.md) ／ [出典とハッシュ](data/sources.json)

リポジトリに変換済み本文を収録しています。再学習には青空文庫への接続も、かな変換用ライブラリも不要です。
Python 3.12でリポジトリのルートから以下を実行します。transformer.bin を上書きします。

```sh
python -m pip install numpy==2.3.5
python train/train.py
```

- data/train/ は30作品、102,304文字。ここから辞書81文字を作ります。
- sources.json 記載順に読み、作品ごとの SHA-256、文字数、重複を確認します。自分の手元で本文を編集する場合は対応する chars と kana_sha256 も更新してください。
- seed 42、学習率0.001、Adamで1,000回更新。各回、同じ作品内に収まる256文字の入力と1文字ずらした正解を4組抽出します。開始位置は全文中の有効な候補から均等に選びます。環境によって浮動小数点演算の結果は変わります。

### 青空文庫から本文を再作成する場合のみ

```sh
python -m pip install beautifulsoup4==4.15.0 pykakasi==2.3.0
python train/prepare.py
```

元のXHTMLは raw/ にキャッシュします。配信元の内容が変わっていれば、変更された作品の上書き前に停止します。
学習用の本文はブラウザーの生成処理やオフライン保存では取得しません。

## Transformer

Transformer は1層、1ヘッド、幅256、FFN幅1024、固定の正弦波位置情報、RMSNorm、因果マスクを使います。
開始記号を使わず、直近256文字までを予測に使います。位置と文字の射影を別々に事前計算して再利用します。
transformer.bin は828,416パラメータ、3,313,954バイト。TRF2、JSON長（uint32 LE）、辞書・幅・文脈長のJSON、
E・QKV・O・A・B・U の順に行優先のfloat32 LEを格納します。量子化なし。推論は transformer.js で実行します。

## 一人語り
声は mio を使用します。最初のひとこと（256文字以内）を読み上げ、その間に次の一文を準備します。
原則「。」まで生成します。音声モデルの上限（512トークンのうち12を予約、最大3,000フレーム＝32秒）を超える場合は、収まる範囲の最後の「、」を優先し、なければ途中で区切ります。残りは次の冒頭に引き継ぎます。読みが取れない文字列への安全策として生成を1,000文字で一旦区切ります。
画面には発話中の行とその前後の行を表示します。切り替えには音声合成時に得た音素の長さから各行の開始時刻を推定します。読み替えなどにより字幕が前後する場合があります。
HTTP(S)では Web Worker で次の一文だけを先に準備します。直接ファイルを開いた場合はメインスレッドで処理するため、長文の処理中に表示や停止が遅れることがあります。
直近256文字を読み上げの区切りをまたいで引き継ぎ、古い文字から捨てます。停止すると履歴を破棄します。
「256文字で速度を測る」は256文字の入力で次の20文字を予測する所要時間を表示します。準備運転後5回の中央値で、音声合成と初期化を含みません。
停止、Esc、ページ離脱で終了します。文字の選択は確率的です。

## 音声

音声は [chibi-tts](https://huggingface.co/simulacra-inc/chibi-tts) の mio（24 kHz）。読みと抑揚は [sizumita / LexiBit-Yomi Standard](https://huggingface.co/sizumita/lexibit-yomi) が推定します。音声関連の初回取得は約6.69 MBです。オフライン用に両方のWASMを保存し、対応環境ではRelaxed SIMD、それ以外では標準SIMDを使います。外部に文章を送信しません。

chibi-runtime 0.6.0、chibi-tts、chibi-runtime-lexibit 0.1.1のコード・実行ファイルは[Apache-2.0](voice/LICENSE)。JSは必要な部分をまとめて圧縮し、BocchiBotの読み込み処理を追加しました。LexiBitの辞書とモデルは[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)で変更せず同梱しています。[出典・権利表示](voice/NOTICE.txt)

### 音声ファイルの再構築

```sh
npm install --no-save --package-lock=false chibi-runtime@0.6.0 chibi-runtime-lexibit@0.1.1 esbuild@0.25.12
./node_modules/.bin/esbuild voice/main.js --bundle --format=iife --minify --target=es2020 --define:import.meta.url=undefined --banner:js='/*! chibi-runtime 0.6.0 and chibi-runtime-lexibit 0.1.1 | Apache-2.0 | bundled and minified for BocchiBot, see LICENSE and NOTICE.txt */' --outfile=voice/voice.js
cd voice
cp ../node_modules/chibi-runtime/dist/tts/web/simd/chibi_tts_bg.wasm tts.wasm
cp ../node_modules/chibi-runtime/dist/tts/web/relaxed/chibi_tts_bg.wasm relaxed.wasm
cp ../node_modules/chibi-runtime-lexibit/runtime/lexibit.wasm .
cp ../node_modules/chibi-runtime-lexibit/NOTICE.txt .
url=https://huggingface.co/sizumita/lexibit-yomi/resolve/914dcb443df73823dca5252a6bb9c82f0a2f37f8
curl -fsSLO "$url/dictionary.lyx"
curl -fsSLO "$url/lexibit-runtime/lexibit-yomi-standard.lbq"
curl -fsSL https://huggingface.co/simulacra-inc/chibi-tts/resolve/f1d97065f3bd87586e2af41aef24e9acc8569c95/chibi-runtime/chibi-tts-int4.gguf -o tts.gguf
```
