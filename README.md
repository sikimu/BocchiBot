# BocchiBot（ボッチボット）

ひとりで、ずっと、しゃべってる。

[sikimuAI](https://github.com/sikimu/sikimuAI/tree/f95a606f230de99df52d7a26c1d472af86cb1488) から独立した一人語り専用の文字生成AIです。
「ふたりのわかいしんし」のまま「読み上げ開始」を押すと始まります。学習したひらがなと「ー。、」の範囲で書き換えられます。
v11は青空文庫の115作家・1,944作品を20周学習しました。話の筋や文法が崩れることがあります。

## 試す

[GitHub Pages でボッチボットを開く](https://sikimu.github.io/BocchiBot/)。以前のバージョンが表示されたら、オンラインで開いたあとにボッチボットのタブをすべて閉じて開き直してください。

ローカルで試す場合は、リポジトリのルートで次を実行します。

```sh
python -m http.server 8000 --bind 127.0.0.1
```

http://127.0.0.1:8000/ を開きます。GitHub Pages では main の / (root) を配信元に指定します。
HTTPS または localhost で「オフラインでも起動できます」と表示されたら、同じブラウザーで同じURLを再度開けます。
初回にTransformerモデルと音声を含めて保存します。キャッシュが消えたら再取得が必要です。生成中は入力文を送信しません。
配信ファイルを変更するときは sw.js の version を更新し、オンラインで開いて更新後に全タブを閉じて開き直してください。
直接 index.html を開く場合はtransformer.bin を選択し、次に voice/ 内の .wasm、.gguf、.lyx、.lbq を計6個まとめて選択します。

## 1,944作品の学習データ

国立国会図書館の振り仮名注釈コーパスから作成した[ひらがな本文のZIP](raw/ndl-bocchi/BocchiBot-NDL-kana.zip)（58,765,272文字）を収録しています。[出典と変換手順](raw/ndl-bocchi/README.md)と[集計結果](raw/ndl-bocchi/summary.json)も参照できます。

### v11と同じ条件で学習する

リポジトリのルートで、CUDA対応のPyTorchとNumPyを使って実行します。ZIPは展開不要です。初回は空の出力先を指定します。

```sh
python train/epochs.py --epochs 20 --out raw/ndl-bocchi/runs/trial-20
```

59,729区間のそれぞれで、隣り合う文字の組を1周につき1回ずつ学習します。最大256文字分の予測を1組とし、組の順番を周回ごとにシャッフルします。1周は58,705,543文字の予測、65,296ステップです。seed 42、学習率0.001、Adamを使います。

- `progress.json` に進捗と残り時間、`latest.pt` に重み、Adamの状態、再開位置を保存します。保存は最初の100ステップ後、各周の5,000ステップごと、各周の終了時です。
- `epoch-001.bin` から `epoch-020.bin` がブラウザー用モデルです。学習だけではルートの `transformer.bin` を上書きしません。
- `metrics.json` に各周の平均損失とモデルのSHA-256を記録します。[v11の全20周の結果](train/v11-metrics.json)も参照できます。`sample_loss` と `sample_accuracy` は学習データから固定で抽出した1,024組の損失と次の1文字の正解率です。未知の文章に対する精度は測っていません。

中断後は同じコマンドに `--resume` を付けて再開できます。`--epochs` は完了分を含む合計です。20周後に10周追加する場合は、同じデータ、環境、出力先で次を実行します。再開には手元の `latest.pt` が必要です。

```sh
python train/epochs.py --epochs 30 --out raw/ndl-bocchi/runs/trial-20 --resume
```

### 数値化と短時間の試行

数値化だけを行う場合や、ランダムに抽出した区間で短く試す場合は、Python 3.12 と NumPy 2.3.5 で次のコマンドを使います。

```sh
python train/ndl.py
python train/ndl.py --train --steps 1000
```

1行目は数値化と全区間の復元確認だけを行います。2行目は数値データを再利用し、`raw/ndl-bocchi/transformer.bin` に学習結果を保存します。同名の学習結果は上書きされます。ルートの配信用モデルは変わりません。

通常は `raw/ndl-bocchi/BocchiBot-NDL-tokens.npz`（約59 MB）を使います。どちらのコマンドにも `--compressed` を付けると、容量を抑えた `BocchiBot-NDL-tokens-compressed.npz`（約34 MB）を使います。どちらも Git の対象外で、元のZIPと隣のチェックサム・集計ファイルから再作成できます。毎回元ZIPのSHA-256を照合し、数値データがない場合や元データが更新された場合に作り直します。

NPZの `alphabet` は文字コード順の84文字、`tokens` は0〜83の文字ID（uint8）、`bounds` は各区間の開始位置と末尾の次の位置（int64）、`source` は元ZIPのSHA-256です。区間の順序はZIP内の `data/sources.json` と同じで、学習時に区間をまたぎません。短い区間の末尾は学習時だけID 84で埋めます。

リポジトリのルートでは `node raw/ndl-bocchi/test-readings.cjs` で読みの規則を、`python raw/ndl-bocchi/verify.py` でZIPの整合性と学習プログラムでの読み込みを検証できます。ZIP単体で使う場合は、別の空フォルダに展開して、その中で `python train/train.py` を実行します。

### CPU並列化とGPU学習

以下はリポジトリ側のスクリプトで実行します。配布済みZIPに同梱した旧版はCPUの1スレッド用です。

```sh
python train/ndl.py --benchmark --steps 1000 --threads 4
python train/ndl.py --benchmark --steps 1000 --device cuda
python train/ndl.py --train --steps 1000 --device cuda
```

最初の2行は同じ初期値と入力順で計算し、モデルを保存せずに所要時間と学習損失を表示します。3行目はGPUで学習して `raw/ndl-bocchi/transformer.bin` に保存します。どの実行も初期値から開始します。所要時間はデータ読み込み後から計測し、GPUの初期化も含みます。1ステップ当たりの時間は6ステップ以上の場合、最初の5ステップを除いた平均です。

CPUは既定で1スレッドです。`--threads` でNumPyの行列計算に使うスレッド数を指定できます。GPUはCUDA対応のPyTorchが必要です。Python 3.11、NumPy 2.3.5、PyTorch 2.7.1+cu128、GTX 1650 Tiで動作確認しました。CPU版はPyTorchなしで動きます。

どちらも同じモデル構造、バッチサイズ4、float32、Adam、TRF2保存形式です。並列計算の順序で丸め誤差が生じるため、スレッド数やデバイスを変えたときの重みは完全には一致しません。`python train/test_training.py` で区間の境界、重み更新、保存形式を確認し、CUDAが使える場合はCPUとGPUの損失・勾配も比較します。

## 旧版の30作品で学習する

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
v11 の transformer.bin は829,952パラメータ、3,320,107バイト。TRF2、JSON長（uint32 LE）、辞書・幅・文脈長のJSON、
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
