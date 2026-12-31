# BocchiBot（ボッチボット）

ひとりで、ずっと、しゃべってる。

[sikimuAI](https://github.com/sikimu/sikimuAI/tree/f95a606f230de99df52d7a26c1d472af86cb1488) から独立した一人語り専用の文字生成AIです。
「ふたりのわかいしんし」のまま「読み上げ開始」を押すと始まります。学習したひらがなと「ー。、」の範囲で書き換えられます。
宮沢賢治『注文の多い料理店』一作だけで学習したため、話の筋や文法はよく崩れます。

## 試す

```sh
python -m http.server 8000 --bind 127.0.0.1
```

http://127.0.0.1:8000/ を開きます。GitHub Pages では main の / (root) を配信元に指定します。
HTTPS または localhost で「オフラインでも起動できます」と表示されたら、同じブラウザーで同じURLを再度開けます。
初回にTransformerモデルと音声を含めて保存します。キャッシュが消えたら再取得が必要です。生成中は入力文を送信しません。
配信ファイルを変更するときは sw.js の version を更新し、オンラインで開いて更新後に全タブを閉じて開き直してください。
直接 index.html を開く場合はtransformer.bin を選択します。

## 同じモデルを作る
[青空文庫 図書カード43754](https://www.aozora.gr.jp/cards/000081/card43754.html) の新字新仮名版。
底本は新潮文庫『注文の多い料理店』、入力は土屋隆、校正はnoriko saito。
train/prepare.py で書誌情報を除き、ルビを優先し、残りを作品用の読み指定とpykakasiでひらがなに変換します。英語の看板もかなで読み、かぎ括弧や空白、改行、三点リーダーを除きます。誤読が残る可能性があります。
本文5,896文字、辞書77文字。公開版は全文で学習しています。

空の data/ で下記の手順を実行してください。本文と重みは上書きされます。
```sh
python -m pip install numpy==2.3.5 beautifulsoup4==4.15.0 pykakasi==2.3.0
python train/prepare.py
python train/train.py
```

Python 3.12、NumPy、seed 42。本文からNFC文字辞書を作り、Transformerで次の文字を予測します。
入力256文字と1文字ずらした正解を組にして、最大4組ずつAdamで140回更新します。学習率は0.001です。
自前の本文ならひらがなと「ー。、」だけを使い、改行を入れずに data/book.txt（UTF-8）を用意し python train/train.py を実行します。data/ はGitの追跡対象外です。

## Transformer

Transformer は1層、1ヘッド、幅256、FFN幅1024、固定の正弦波位置情報、RMSNorm、因果マスクを使います。
開始記号を使わず、直近256文字までを予測に使います。位置と文字の射影を別々に事前計算して再利用します。
transformer.bin は826,368パラメータ、3,305,750バイト。TRF2、JSON長（uint32 LE）、辞書・幅・文脈長のJSON、
E・QKV・O・A・B・U の順に行優先のfloat32 LEを格納します。量子化なし。推論は transformer.js で実行します。

## 一人語り
声は標準の少女（やわらか）だけを使用します。最初のひとこと（256文字以内）を読み上げ、その間に次の一文を準備します。
生成は「。」まで続け、一文をまとめて音声にします。1,000文字までに「。」が出ない場合は最後の「、」で区切り、生成済みの残りを次の冒頭に引き継ぎます。「、」もなければ1,000文字で区切ります。
画面には発話中の行とその前後の行を表示します。切り替えには音声合成時に得た拍ごとの開始時刻を使います。
HTTP(S)では Web Worker で次の一文だけを先に準備します。直接ファイルを開いた場合はメインスレッドで処理するため、長文の処理中に表示や停止が遅れることがあります。
直近256文字を読み上げの区切りをまたいで引き継ぎ、古い文字から捨てます。停止すると履歴を破棄します。
「256文字で速度を測る」は256文字の入力で次の20文字を予測する所要時間を表示します。準備運転後5回の中央値で、音声合成と初期化を含みません。
停止、Esc、ページ離脱で終了します。文字の選択は確率的です。

[hitokoe](https://github.com/fixtan/hitokoe/tree/069115098eede253795b7ba4fc8d2e418cacc6ba) のフォルマント合成を使用。
MITライセンスは [voice/LICENSE](voice/LICENSE) に収録。録音や外部音声サービスは不要です。
開始時に voice/voice.js を読み、Web Audioで波形を再生します。
漢字の読み辞書は同梱しません。助詞の「は」などは発音が不自然になることがあります。

再ビルドするには voice ディレクトリで以下を実行します。通常の利用には不要です。
```sh
curl -fLO https://raw.githubusercontent.com/fixtan/hitokoe/069115098eede253795b7ba4fc8d2e418cacc6ba/hitokoe.js
sed '/^export const PEOPLE = {/,/^};/d; /^export const person =/c\export const person = () => ({ ...BASE });' hitokoe.js > single.js
npx --yes esbuild@0.25.12 main.js --charset=utf8 --bundle --minify --outfile=voice.js --banner:js='/*! hitokoe MIT (c) 2026 Lain (fixtan), see LICENSE */'
```
