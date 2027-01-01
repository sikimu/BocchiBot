# 木もれびの朗読室（BocchiBot）

[木もれびの朗読室を開く](https://sikimu.github.io/BocchiBot/) ／ [従来のボッチボット v14.1 を開く](https://sikimu.github.io/BocchiBot/v14.html)

[sikimuAI](https://github.com/sikimu/sikimuAI/tree/f95a606f230de99df52d7a26c1d472af86cb1488) から独立した、一人語りを生成して読み上げるアプリです。文章の生成と音声合成は端末内で行います。話の筋や文法が崩れることがあります。

## 朗読を楽しむ

「読み上げ開始」を押すと、みおが「おだやか朗読」で語り始めます。声に合わせて口が動き、話が進むと本のページをめくります。既定の方式 F はひとつの場面を4〜5文で描きます。たとえば子猫をなでていると背中に花びらがついていて、あとを追ううちに花の話へ移ります。

- ページを開くと書き出しを抽選します。方式 F の「毎回抽選」では、停止後にもう一度始めると書き出しも変わります。自分で入力した書き出しはそのまま使えます。「毎回抽選」を外し、書き出し・方式・抽選番号をそろえると、同じ版の同じ文章をもう一度聴けます。
- 直近に再生した話題3つと店の種類2つを、あらかじめ決めた識別子でブラウザーに記録します。毎回抽選のときに、重なりの少ない話を選ぶために使います。入力した言葉や朗読本文はこの記録に含みません。
- 漢字交じりの字幕で、読んでいる箇所に下線が付きます。再生中も「ひらがなで表示」で切り替えられます。「一時停止」と「再開」で同じ箇所から続けられます。
- 「履歴」から気に入った一節を抜き出し、X投稿用の下書きを編集できます。Xの投稿画面を開くと下書きがXに渡ります。投稿はX側で確定します。

今後の開発対象はトップページの朗読室です。[画面・物語・音声の構成と動作確認](rank/README.md)を参照してください。

## 従来版（v14.1）

従来版は文字単位のTransformerと文節辞書を使い、「ねこ」から「ねずみ」のように数文のあいだ話題を引き継ぎます。口調は変わるままにしています。モデルは青空文庫の1,808作品から選んだ5万区間を2周学習したv13です。[生成例の比較と学習時間の記録](train/research.md)

ページを開くたびに32種類から書き出しを選びます。同じタブで前回の候補を避けるため、提案した書き出しだけを `sessionStorage` に記録します。保存できない場合もランダムに選びます。

## ローカルで試す・オフラインで使う

ローカルで試す場合は、リポジトリのルートで次を実行します。

```sh
python -m http.server 8000 --bind 127.0.0.1
```

ブラウザーで[朗読室](http://127.0.0.1:8000/)または[従来版](http://127.0.0.1:8000/v14.html)を開きます。朗読室の起動には HTTPS または localhost を使ってください。

両方のページは同じサービスワーカーでオフライン用のファイルを保存します。初回の保存が終わると、同じブラウザーで同じURLをオフラインでも開けます。キャッシュが消えたら再取得が必要です。以前のバージョンが表示される場合は、オンラインで開いたあとに両方のページのタブをすべて閉じて開き直してください。

従来版は `v14.html` を直接開くこともできます。`transformer.bin` を選択し、次に `voice/` 内の .wasm、.gguf、.lyx、.lbq を計6個まとめて選択します。

GitHub Pages では main の / (root) を配信元に指定します。配信ファイルを変更するときは `sw.js` の `version` を更新してください。

## 1,944作品の学習データ

国立国会図書館の振り仮名注釈コーパスから作成した[ひらがな本文のZIP](raw/ndl-bocchi/BocchiBot-NDL-kana.zip)（58,765,272文字）を収録しています。[出典と変換手順](raw/ndl-bocchi/README.md)と[集計結果](raw/ndl-bocchi/summary.json)も参照できます。

### 従来版で使うv13のモデルを選んだ条件

96作品を評価用に取り分け、残りから5万区間を抽出しました。共通の初期モデルを1周学習してから、5条件でそれぞれ同じ範囲をもう1周学習しました。未学習作品の次の1文字の正解率が最も高かった全層・バッチ8の `all-b8-fast/epoch-001.bin` が配信用の `transformer.bin` です。[5条件の測定結果](train/v13-comparison.json)

```sh
python train/compare.py --fine-tune --segments 50000 --out raw/ndl-bocchi/runs/v13-comparison
```

未使用の出力先を指定します。v12とv12.1の重みは [models/transformer-v12.bin](models/transformer-v12.bin) に残しています。

### 学習を始めずに時間と計算量を確認する

`--plan` はCPUで入力と設定を確認し、更新回数と所要時間の目安を表示します。PyTorchの読み込みや重みの更新は行いません。初回は学習データを数値化して保存することがあります。次の例で、5条件の比較、共通モデルから1条件だけの再試行、配信モデルから全文を1周する場合を確認できます。

```sh
python train/compare.py --plan --fine-tune --segments 50000
python train/compare.py --plan --fine-tune --segments 50000 --reuse-base raw/ndl-bocchi/runs/v13-comparison/base --only all-b8-fast
python train/epochs.py --plan --epochs 1 --layers 2 --width 192 --bucket --batch-size 8 --fast --init-from transformer.bin --lr 0.0001
```

- `estimated_training_seconds` は[v13の測定値](train/v13-comparison.json)を更新回数に応じて換算した秒数です。前処理と取り分けた作品の評価は含みません。対応する測定値がない条件は `null` です。機材や負荷、小さな試行の初期化時間で変動します。
- `--reuse-base` には手元に保存した比較実験の `base` フォルダを指定します。学習範囲、設定、1周目の記録、モデルのハッシュが一致した場合に共通モデルの学習を省きます。`--only` で比較対象を絞れます。5万区間なら共通モデルを含む全条件で約26分15秒、共通モデルを再利用して5条件で約20分10秒、再利用して全層・バッチ8のみで約4分58秒が目安です。
- 新しい比較は `plan.json` に条件を記録します。中断後は同じ引数と `--out` に `--resume` を加えると、完了済みの条件を飛ばし、途中の条件は保存済みの `latest.pt` から再開します。初回保存の途中で中断した場合は、残ったファイルと設定を確認してその条件だけを最初からやり直します。以前の `plan.json` がない比較からは `--reuse-base` で共通モデルを利用できます。
- `--plan --resume` は `progress.json` から残りの計算量を見積もります。保存直後の中断では、実際の再開地点より古い進捗が表示される場合があります。

### 配信モデルから短時間で追加学習する

v13の重みから始める場合は、CUDA対応のPyTorchとNumPyを使って次のどちらかを実行します。出力は新しいフォルダに保存され、配信用の `transformer.bin` は変わりません。この例では評価用に取り分けた作品も含めて全文を学習します。

```sh
python train/epochs.py --epochs 1 --layers 2 --width 192 --bucket --batch-size 8 --fast --init-from transformer.bin --lr 0.0001 --out raw/ndl-bocchi/runs/tune-all
python train/epochs.py --epochs 1 --layers 2 --width 192 --bucket --batch-size 16 --fast --init-from transformer.bin --lr 0.0001 --last-block-only --out raw/ndl-bocchi/runs/tune-last
```

1行目は全層を更新します。2行目は文字の埋め込みと1層目を固定し、2層目と出力だけを更新するので速く試せます。更新範囲を絞ると正解率が下がる場合があります。どちらも全区間の同じ58,705,543文字分を1周学習します。

- `--init-from` は辞書、層数、幅、文脈長が一致するTRF2の重みを読み、Adamの状態と周回数を初期化します。`--lr` は学習率で、指定しないと0.001です。
- `--fast` は並べた1周分の文字IDをまとめてGPUに置き（約67 MB）、256文字の通常サイズのバッチにCUDA Graphを再利用します。短い組や端数も学習します。バッチサイズや学習率は自動では変えません。GPUや計算量によって速度差は変わります。
- `--last-block-only` と一緒に `--cache-frozen-qkv` を指定すると、固定した1層目の注意計算に使うQ・K・Vを文字と位置ごとに1度だけ計算します。表に約50 MBを追加で使います。`compare.py --fine-tune --compare-qkv` で後半だけを更新する各条件のキャッシュ有無を対にして比較できます。小規模な[実測結果](train/research.md)は時間の見積もりに含めていません。
- 中断後は `--init-from transformer.bin` を `--resume` に置き換えます。保存済みの `latest.pt` に重みとAdamの状態があるので、元のモデルは不要です。ほかの設定と出力先をそろえ、`--epochs` には完了分を含む合計を指定します。

未学習作品での比較は `python train/compare.py --fine-tune --out raw/ndl-bocchi/runs/tune-comparison` で再現できます。96作品を取り分け、残りの作品から4,000区間を選んで共通の初期モデルを作り、各設定で1周追加学習します。

### v12と同じ条件で学習する

CUDA対応のPyTorchとNumPyを使い、リポジトリのルートから未使用の出力先を指定します。

```sh
python train/epochs.py --epochs 20 --layers 2 --width 192 --batch-size 4 --bucket --out raw/ndl-bocchi/runs/two-192-b4-20
```

文脈は最大256文字で、長さ別にまとめて1周58,653ステップ、合計1,173,060ステップ学習しました。v12のモデルは20周目の `epoch-020.bin` です。学習データから固定抽出した同じ1,024組で、次の1文字の正解率はv11の32.13%からv12の36.45%になりました。未知の作品や生成文の自然さはこの数値では評価できません。[v12の全20周の結果](train/v12-metrics.json)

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

### 学習の高速化と2層版の比較

次のコマンドはそれぞれ別の実験です。出力には未使用のフォルダを指定してください。

```sh
python train/compare.py --out raw/ndl-bocchi/runs/comparison
python train/epochs.py --epochs 1 --bucket --batch-size 8 --out raw/ndl-bocchi/runs/fast-one
python train/epochs.py --epochs 1 --layers 2 --width 192 --bucket --batch-size 4 --out raw/ndl-bocchi/runs/compact-two
```

1行目は96作品を評価用に取り分け、残りから4,000区間を抽出して6条件で1周ずつ学習し、各モデルと `comparison.json` を保存します。2行目は1層での速度重視、3行目は容量を抑えた2層で、どちらも全文を学習します。[実測結果と参考文献](train/comparison.md)に比較条件と制約をまとめています。

`--bucket` は予測数を32文字刻みで分類し、同程度の長さの組をまとめてからバッチの順番を混ぜます。短い組を多めに入れ、1回の更新で使う枠を最大 `--batch-size × 256` に収めます。作品や区間の連結は行いません。全データの予測数は従来と同じで、更新はバッチサイズ4で58,653回、8で29,220回です。学習順と更新回数が変わるため、同じ重みにはなりません。

GPUによる全文学習は `--layers 1` または `2`、`--width 192` または `256` を選べます。既定は従来の1層・幅256・バッチ4です。再開時は各設定を合わせ、同じ出力先と `--resume` を指定します。モデル構造やバッチ設定の異なるチェックポイントは再利用できません。GPUの並列演算により、同条件でも重みの末尾に丸め誤差が生じる場合があります。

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

## 従来版のTransformer

v12とv13のTransformerは2層、各層1ヘッド、幅192、FFN幅768、固定の正弦波位置情報、RMSNorm、因果マスクを使います。917,376パラメータで、ファイルは3,669,816バイトです。
開始記号を使わず、直近256文字までを予測に使います。位置と文字の射影を別々に事前計算して再利用します。
v11 の transformer.bin は829,952パラメータ、3,320,107バイト。TRF2、JSON長（uint32 LE）、辞書・幅・文脈長のJSON、
E・QKV・O・A・B・U の順に行優先のfloat32 LEを格納します。量子化なし。推論は transformer.js で実行します。
2層版はJSONに `"layers": 2` を加え、QKV・O・A・Bの組を層の順に2回格納します。各層のFFN幅はモデル幅の4倍です。

## 従来版の文の組み立て方

[bunsetsu.js](bunsetsu.js) は元の振り仮名注釈にある分かち書きを利用します。入力末尾の文を、まとまりの頻度と実際に隣り合った組を使って分割します。語の途中までの入力にも対応します。途中では直前のまとまりに続く候補を出し、さらに一つ前からのつながりも多く見つかる候補を優先します。句点をまたぐ組は集計しません。候補が乏しいときは、疑問の文を句点で閉じる、「ので、」などの後で話題に関連する語を探す、辞書全体から選ぶといった処理をします。

話題語を最大3つ選び、次の2文ではその語や近くに現れやすい関連語を優先することがあります。すでに繰り返した語は優先しません。2文目に新しく出てきた語を次の1文へ引き継ぐことがあります。同じ話題を延々と優先しないよう、その後は選び直します。

通常は続きを2案まで作り、文字予測の平均対数確率、話題とのつながり、助詞や語句の重複、文の長さから1案を選びます。選んだ案だけを音声にし、以後の文脈に反映します。再生に追いつけないと見込んだときは追加の候補を省きます。

文字ごとのAIの予測と出現頻度に加え、文の長さに応じて句読点を含む候補の重みを変えます。同じ節で「を」「は」が重なる候補や、最近使った表現は選ばれにくくします。ひらがなだけでは同音異義語や助詞の区別が難しく、意味が途切れることがあります。

配布用の `bunsetsu-data.js` は65,535種類のまとまり、389,431種類の隣接ペア、文頭の頻度、68,200種類の3連続の組、3,163種類の話題語候補と9,689件の関連を収録しています。頻度は対数に変換して1バイトにまとめています。モデルの文字集合が違うときは文字予測だけを使います。通常の利用に再作成は不要です。

`node train/sample_story.cjs` で固定の8入力から各20文を作り、長さ、反復、話題の継続、助詞の重複、語尾の偏り、生成時間を集計できます。`--seed 17` で乱数、`--count 100` で各入力の文数、`--model ファイル名` でモデル、`--candidates 1` で候補の上限（1〜3）を変えられます。`--all` で全文を表示します。`--audio` は最初の入力から5分ぶんの音声を合成し、次の音声を待つ時間を推定します。音は再生しません。

作り直す場合は[出典と利用条件](raw/ndl-bocchi/README.md)にある元の `aozora_dataset.zip` を使います。ひらがな本文のZIPでは分かち書きが取り除かれています。Node.js 24で以下を実行します。

```sh
node train/bunsetsu.cjs raw/aozora_dataset.zip bunsetsu-data.js
node train/test_story.cjs
```

2行目は生成と音声合成をローカルで検証します。別の学習結果を試すには末尾にモデルのパスを指定します。`node train/test_story_metrics.cjs` で集計、`node train/test_playback.cjs` で再生操作を検証できます。

## 従来版の一人語り
声は mio を使用します。最初のひとこと（256文字以内）を読み上げ、その間に次の一文を準備します。
「一時停止」と「再開」で同じ箇所から続けられます。「読み上げ履歴・Xでシェア」から直近10件の発話をコピーできます。履歴と下書きは停止後も表示し、次の読み上げ開始時に消去します。「再生時間と待ち時間」で続きの生成・合成時間や再生の合間に待った時間を確認できます。

### 気に入った一節をXに投稿する

1. 「読み上げ履歴・Xでシェア」を開き、好きな部分を選んで「一節を抜き出す」を押します。選択しなければ表示中の履歴の最後の一文が入ります。選択中に再生が進んだ場合は「最新の履歴に戻る」で表示を更新できます。
2. 下書きを編集します。最初のひとことが入っている場合は、公開してよい内容か確認してください。[Xの文字数](https://docs.x.com/fundamentals/counting-characters)の表示は目安です。URLや絵文字を加えた場合は実際のカウントと異なることがあります。
3. 「Xの投稿画面を開く」を押した時点で下書きがXに渡ります。投稿するにはX側で確定します。オフラインのときや別画面が開かない場合は「下書きをコピー」を使えます。

### 音声と字幕
原則「。」まで生成します。音声モデルの上限（512トークンのうち12を予約、最大3,000フレーム＝32秒）を超える場合は、収まる範囲の最後の「、」を優先し、なければ途中で区切ります。残りは次の冒頭に引き継ぎます。読みが取れない文字列への安全策として生成を1,000文字で一旦区切ります。
画面には発話中の行とその前後の行を表示します。切り替えには音声合成時に得た音素の長さから各行の開始時刻を推定します。読み替えなどにより字幕が前後する場合があります。
HTTP(S)では Web Worker で次の一文だけを先に準備します。直接ファイルを開いた場合はメインスレッドで処理するため、長文の処理中に表示や停止が遅れることがあります。
読み上げの区切りをまたいで直近の最大256文字を引き継ぎます。1層では1文字ずつ、2層では上限を超えたときに64文字ずつ古い文字を外します。2層では位置が変わるたびに過去の計算をやり直すため、193〜256文字の範囲で履歴を伸ばして計算結果を再利用します。停止すると一人語りの履歴を破棄します。
「256文字で速度を測る」は256文字の入力から1層で20文字、2層で履歴の更新を1回含む64文字を予測します。準備運転後5回の中央値で、音声合成と初期化を含みません。
停止、Esc、ページ離脱で終了します。文字の選択は確率的です。

## 音声

両ページとも音声は [chibi-tts](https://huggingface.co/simulacra-inc/chibi-tts) の mio（みお、24 kHz）です。読みと抑揚は [sizumita / LexiBit-Yomi Standard](https://huggingface.co/sizumita/lexibit-yomi) が推定します。朗読室では、読み上げ用の表記を画面の表示と分け、音の長さや間を読み方に合わせて調整します。オフライン用に両方のWASMを保存し、対応環境ではRelaxed SIMD、それ以外では標準SIMDを使います。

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
