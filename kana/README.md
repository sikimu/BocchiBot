# ボッチボットのかな変換チェックポイント

このブランチでは **kana/ 以下** が試験学習用です。ルートの公開用データや重みは更新しません。checkpoint.json に確定数、辞書、完了IDと処理待ちIDがあります。data/sources.json は学習順の出典・変更履歴・SHA-256、data/train/ は UTF-8、改行なし。原文のひらがなとルビを優先し、空白、注記、書誌欄を除去して記号を整理しました。漢字を含む文のみ jasmine-yomi-4b Q8_0 で変換。ひらがなの欠落や置換を検査し、必要な補正は train/corrections.json に記録しています。漢字の読みすべてを人手で校正したものではありません。

[青空文庫の収録ファイルの取り扱い](https://www.aozora.gr.jp/guide/kijyunn.html)に従い、作品と関係者の著作権フラグが「なし」のものに限定しています。底本、入力、校正などは各作品の credits を参照してください。

### 試験学習

このフォルダを別の書き込み可能な場所へコピーし、コピー先で Python 3.12 と numpy==2.3.5 を使用して `python train/train.py` を実行します。出力はコピー先の transformer.bin です。生成した重みはこのブランチには含めません。

### 作品単位での再開

Node.js 24 と Python 3.12 を使用。完了済みの本文は照合専用です。未完の作品は先頭から再開します。モデルと raw/ はローカル限定です。

```sh
python -m pip install beautifulsoup4==4.15.0
npm install --no-save --package-lock=false node-llama-cpp@3.22.5
curl -fL https://huggingface.co/pakutoma/jasmine-yomi-4b-GGUF/resolve/74a93e76843d664146138c0d69da41811adf0f11/jasmine-yomi-4b-Q8_0.gguf -o jasmine.gguf
python train/resume.py
node train/jasmine.mjs
python train/assemble.py
```

モデルのハッシュは起動時に確認します。raw/review.json の要確認箇所を原文と照合し、作品ID・原文をキーに train/corrections.json を補正してから、検査済みの新規作品だけを追加してください。既存の完了行は変換来歴を含めそのまま保持します。`snapshot.py` は既存の来歴を上書きし、`assemble.py --apply` 単独では checkpoint.json を更新しないため、どちらも保存には使いません。新規本文の SHA-256 と文字数を data/sources.json に追加し、checkpoint.json の集計・辞書・完了 ID と未完 ID を同時に更新して照合します。途中の変換を再開するには同じ場所で `node train/jasmine.mjs` を再実行します。

## 保存状況

- 完了46作品、87,164文字、辞書81文字。Jasmine 適用23作品、かなとルビのみ23作品。
- 130作品のうち未完84作品。次の ID は 43752。途中キャッシュはローカル限定です。
- 今回の追加分は Windows、Node.js 24.19、Python 3.13、PARALLEL=1 で処理しました。MSI では PowerShell で `$env:GGML_VK_VISIBLE_DEVICES="1"`、`$env:JASMINE_GPU="auto"`、`$env:PARALLEL="1"` を設定し、NVIDIA を単独で使います。デバイス番号は環境により異なります。
- [公式目録](https://www.aozora.gr.jp/index_pages/list_person_all_extended_utf8.zip) の SHA-256 は a615fa6ddb6ef3e0ad598337f5d08f1570c3d2aa51cc5d43a62998ca904905be。data/fiction.jsonl はNDCの物語分類と全関係者の権利フラグで抽出した6,713件です。alternate_of の285件と本文なしの1件を除き、6,427作品が対象。remaining.json は未処理の6,297件のIDを示します。batch.json は現在の130作品の原典情報です。原典には[一括テキスト](https://aozorahack.org/aozorabunko_text/)も利用しました。
- 初回45作品の変換環境は Linux x86_64、CPU、Node.js 24.24.0、Python 3.12、node-llama-cpp 3.22.5。チャット形式は使わず末尾に <sep>、temperature 0。RAMが不足する場合は並列数を `PARALLEL=1` に下げます。対応GPUを試す場合は `JASMINE_GPU=auto node train/jasmine.mjs`（PowerShellでは先に `$env:JASMINE_GPU="auto"`）。
