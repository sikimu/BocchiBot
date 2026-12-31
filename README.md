# BocchiBot（ボッチボット）

ひとりで、ずっと、しゃべってる。

[sikimuAI](https://github.com/sikimu/sikimuAI/tree/f95a606f230de99df52d7a26c1d472af86cb1488) から独立した一人語り専用の文字生成AIです。
「二人の若い紳士」のまま「読み上げ開始」を押すと始まります。学習した文字の範囲で書き換えられます。
宮沢賢治『注文の多い料理店』一作だけで学習したため、話の筋や文法はよく崩れます。

## 試す

```sh
python -m http.server 8000 --bind 127.0.0.1
```

http://127.0.0.1:8000/ を開きます。GitHub Pages では main の / (root) を配信元に指定します。
HTTPS または localhost で「オフラインでも起動できます」と表示されたら、同じブラウザーで同じURLを再度開けます。
初回にモデルと音声を含めて保存します。キャッシュが消えたら再取得が必要です。生成中は入力文を送信しません。
配信ファイルを変更するときは sw.js の version を更新し、オンラインで開いて更新後に全タブを閉じて開き直してください。
直接 index.html を開く場合は weights.bin を選択します。

## 同じモデルを作る
[青空文庫 図書カード43754](https://www.aozora.gr.jp/cards/000081/card43754.html) の新字新仮名版。
底本は新潮文庫『注文の多い料理店』、入力は土屋隆、校正はnoriko saito。
train/prepare.py でルビ、書誌情報と行頭の字下げ、空行を除き、漢字交じりの本文5,552文字を抽出しました。
辞書426文字、59,435パラメータ、ファイル239,017バイト。全編を使用し、未学習部分での評価は行っていません。

空の data/ で下記の手順を実行してください。本文と重みは上書きされます。
```sh
python -m pip install numpy==2.3.5
python train/prepare.py
python train/train.py
```

Python 3.12、NumPy、seed 42。本文からNFC文字辞書を作り、隠れ64のtanh RNNで次の文字を予測します。
32文字ずつに分け、Adamで140回更新します。RNN2形式のままfloat32で保存し、量子化はしません。
自前の本文なら data/book.txt（UTF-8）を用意し train/train.py のみ実行します。data/ はGitの追跡対象外です。

## 一人語り
声は標準の少女（やわらか）だけを使用します。最初のひとこと（128文字以内）を読み終えたら、最大20文字を生成します。
次の入力は今読み終えた断片だけです。読み上げ用のかな変換はモデルへの入力に影響しません。
停止、Esc、ページ離脱で終了します。文字の選択は確率的です。

[hitokoe](https://github.com/fixtan/hitokoe/tree/069115098eede253795b7ba4fc8d2e418cacc6ba) のフォルマント合成を使用。
MITライセンスは [voice/LICENSE](voice/LICENSE) に収録。録音や外部音声サービスは不要です。
開始時に voice/voice.js を読み、Web Audioで波形を再生します。
作品用の簡易読み辞書なので、漢字や助詞は誤読することがあります。
別の作品に替えるときは voice/main.js の読みも更新してください。

再ビルドするには voice ディレクトリで以下を実行します。通常の利用には不要です。
```sh
curl -fLO https://raw.githubusercontent.com/fixtan/hitokoe/069115098eede253795b7ba4fc8d2e418cacc6ba/hitokoe.js
sed '/^export const PEOPLE = {/,/^};/d; /^export const person =/c\export const person = () => ({ ...BASE });' hitokoe.js > single.js
npx --yes esbuild@0.25.12 main.js --charset=utf8 --bundle --minify --outfile=voice.js --banner:js='/*! hitokoe MIT (c) 2026 Lain (fixtan), see LICENSE */'
```
