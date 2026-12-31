# BocchiBot（ボッチボット）

ひとりで、ずっと、しゃべってる。

[sikimuAI](https://github.com/sikimu/sikimuAI/tree/f95a606f230de99df52d7a26c1d472af86cb1488) から独立した一人語り専用の文字生成AIです。
生成モデルで RNN または Transformer を選びます。切り替えると再生は止まります。
「ふたりのわかいしんし」のまま「読み上げ開始」を押すと始まります。学習したひらがなと「ー。、」の範囲で書き換えられます。
宮沢賢治『注文の多い料理店』一作だけで学習したため、話の筋や文法はよく崩れます。

## 試す

```sh
python -m http.server 8000 --bind 127.0.0.1
```

http://127.0.0.1:8000/ を開きます。GitHub Pages では main の / (root) を配信元に指定します。
HTTPS または localhost で「オフラインでも起動できます」と表示されたら、同じブラウザーで同じURLを再度開けます。
初回に両モデルと音声を含めて保存します。キャッシュが消えたら再取得が必要です。生成中は入力文を送信しません。
配信ファイルを変更するときは sw.js の version を更新し、オンラインで開いて更新後に全タブを閉じて開き直してください。
直接 index.html を開く場合は選択したモデルに合わせて weights.bin または transformer.bin を選択します。

## 同じモデルを作る
[青空文庫 図書カード43754](https://www.aozora.gr.jp/cards/000081/card43754.html) の新字新仮名版。
底本は新潮文庫『注文の多い料理店』、入力は土屋隆、校正はnoriko saito。
train/prepare.py で書誌情報を除き、ルビを優先し、残りを作品用の読み指定とpykakasiでひらがなに変換します。英語の看板もかなで読み、かぎ括弧や空白、改行、三点リーダーを除きます。誤読が残る可能性があります。
本文5,896文字、辞書77文字、RNNは14,414パラメータ、ファイル57,917バイト。全編を使用し、未学習部分での評価は行っていません。

空の data/ で下記の手順を実行してください。本文と重みは上書きされます。
```sh
python -m pip install numpy==2.3.5 beautifulsoup4==4.15.0 pykakasi==2.3.0
python train/prepare.py
python train/train.py
python train/train.py --transformer
```

Python 3.12、NumPy、seed 42。本文からNFC文字辞書を作り、隠れ64のtanh RNNで次の文字を予測します。
32文字ずつに分け、Adamで140回更新します。RNN2形式のままfloat32で保存し、量子化はしません。
自前の本文ならひらがなと「ー。、」だけを使い、改行を入れずに data/book.txt（UTF-8）を用意し 上記の学習コマンドを両方実行します。data/ はGitの追跡対象外です。

## Transformer と RNN の比較

Transformer は1層、1ヘッド、幅30、FFN幅120、固定の正弦波位置情報、RMSNorm、因果マスクを使います。
開始記号と直近31文字までが予測の入力です。長い入力は全文を読み上げ、予測には末尾を使います。
transformer.bin は15,480パラメータ、62,181バイト。TRF1、JSON長（uint32 LE）、辞書と幅のJSON、
E・QKV・O・A・B・U の順に行優先のfloat32 LEを格納します。量子化なし。推論は transformer.js で実行します。

`python train/train.py --compare` で本文の先頭90%だけを使って両モデルを新規学習します。
同じseed、同じ32文字の区切り・バッチ、Adam、学習率0.005、140更新です。配信ファイルは変更しません。
末尾590文字を32文字ずつ区切り、訓練辞書にある589文字を採点しました。未知文字の入力は開始記号扱いです。

| モデル | 次の文字の正解数 | 平均交差エントロピー（自然対数、小さいほど良い） |
| --- | ---: | ---: |
| RNN | 130 / 589 | 3.463 |
| Transformer | 124 / 589 | 3.441 |

単一作品・1回の分割での結果です。読み上げの自然さや他作品での優劣は評価していません。公開版は両方とも全文で学習しています。

## 一人語り
声は標準の少女（やわらか）だけを使用します。最初のひとこと（128文字以内）を読み終えたら、最大20文字を生成します。
次の入力は今読み終えた断片だけです。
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
