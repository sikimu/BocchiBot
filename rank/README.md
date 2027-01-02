# 木もれびの朗読室の開発

[公開トップ](https://sikimu.github.io/BocchiBot/) は朗読室です。試聴版Fから取り込んだ画面、挿絵、文の組み立て、音声処理をこのリポジトリで改良します。従来の文字予測モデルを使う [v14.html](../v14.html) は比較用です。

## 変更する場所

| 対象 | ファイル |
|---|---|
| 画面、書き出し、字幕、再生と先読み | [index.html](../index.html) |
| 語りの方式、音声合成の呼び出し | [rank-worker.js](../rank-worker.js) |
| 既定の方式Fと方式Eの場面、文の長さ、繰り返しの抑制 | [long.js](long.js) |
| 話題、語彙、書き出しに合わせた続き | [scene.js](scene.js)、[flow.js](flow.js)、[topic-data.js](topic-data.js) |
| 文節の統計と先読み | [packed.js](packed.js)、[plan.js](plan.js)、[rank.js](rank.js) |
| 声の高さ、間、音素と字幕の時刻 | [prosody.js](prosody.js)、[voice/main.js](../voice/main.js) |
| リップシンク、ページめくり | [lips.js](lips.js)、[turn.js](turn.js) |
| 履歴からの抜き出しとXの下書き | [sharing.js](../sharing.js) |

文節の統計には[国立国会図書館の振り仮名注釈コーパス](../raw/ndl-bocchi/README.md)から作った共通の辞書を使います。[ITAとROHANから取り入れた語句](KANA-SOURCES.md)も参照してください。

窓辺の挿絵は試聴版F用に生成した `reader.png` です。口元と本の位置は1672×941の座標に合わせています。`turn-*.png` は手・袖・紙を一緒に描いたページめくりのコマです。差し替えるときは絵の位置と動きの重なりを確認してください。

## 動作確認

リポジトリ直下で Node.js 24 を使います。

```sh
node rank/test_chapters.cjs
node rank/test_room.cjs
node rank/test_replay.cjs
node train/test_playback.cjs
node train/test_story.cjs
```

最初のテストは237場面の相互到達性と追加221場面の読み・分岐を検査します。次に253種類の書き出しから各20文を生成し、完結した場面が4〜5文になることを確認します。方式Fの音声合成、字幕、口の動き、オフライン対象も検証します。3行目は再生と先読み、台詞の下線、ひらがな表示、抜粋、再抽選の検査です。残りの2行で従来版の互換性を確認します。

追加場面は `garden.js`、`town.js`、`home.js`、`journey.js`、独立QA済み137場面（PR #11 の137を維持、万華鏡の読みを修正）の `production.js` にあり、`paths.js` が既存場面とつなぎます。`phrasing.js` は場面の途中で「ふと見ると」などの言い回しを選びます。書き出しと場面をつなぐ文はそのまま使います。同じ表現は55文、同じ種類の表現は9文以上空けて再利用します。

元データがある環境では `node train/learn_phrasing.cjs` で `phrasing-data.js` を再生成できます。青空文庫コーパスで4作品以上、3著者以上に現れた表現を採用し、隣り合う文に出た話題の頻度も行き先の抽選に使います。`node train/study_length.cjs` で旧版と現在の文の長さ、会話の割合を比較できます。

方式Fは `long.js` の `episode` と `shops` で出来事を1〜2文語ります。`developments` はその内容に合わせて続きの2文を組で選びます。`memories` は2〜5場面前に出たものを思い返す候補です。最後に `bridges` から、今の場面と次の場面の両方に合う一文を選びます。[繰り返しを減らす実験と再現手順](REPETITION.md)も参照してください。

ブラウザーで再現するときは「設定」で「毎回抽選」を外し、書き出しを「そらを」、抽選番号を2027に設定します。既定の方式F、みおの落ち着いた声、おだやか朗読で「空をぼんやりと眺めているうちに」から始まります。再生中は字幕の下線と口の動き、次の発話ではページめくりを確認します。停止中は絵の中の本を押して動きを試せます。

配信ファイルを変更するときは [sw.js](../sw.js) のキャッシュの版を上げ、新しい素材があれば保存対象にも加えます。
