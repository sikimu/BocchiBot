# Issue #3 — Luna pilot review manifest

Status: isolated first-pass pilot data; not merged into `main` or wired into the reader.

- Source baseline recorded: `a3d15f8` (Issue #3 says main has 100 scenes / 116 exits).
- Requested model label: GPT-6 Luna. The execution context exposes no Luna variant identifier, generation-token count, API billing, or per-request usage telemetry; those values are not inferred.
- Cost and usage: no external model/API or GPU job was invoked. Connector calls completed in seconds, but composition wall time was not instrumented.
- Generated candidates: 50. The file uses the existing chapter object shape: `id`, `seed`, `open`, `extra`, `pairs`, `out`, plus `pilot` review metadata.
- Each candidate has three two-line development branches and three outgoing links. `pilot.entry_from` records a proposed legacy scene as an entry; outgoing links include that legacy scene and two candidate scenes.
- The dataset is a standalone review artifact. `rank/paths.js`, the reader, and deployed `main` were not changed, so the application entry point does not load these candidates yet.

## Comparison subjects

| Candidate ID | Label |
| --- | --- |
| 停留所の待合室 | 雨宿りの停留所 |
| 継ぎ目の小皿 | 金継ぎの小皿 |
| 鉋の作業台 | 大工の鉋 |
| 夜更けの洗濯店 | 夜の洗濯屋 |
| 見つからない楽譜 | 失くした楽譜 |

## Candidate connections

| ID | Proposed legacy entry | Candidate exits |
| --- | --- | --- |
| 停留所の待合室 | 雨 | 継ぎ目の小皿, 石段の踊り場 |
| 継ぎ目の小皿 | 本 | 鉋の作業台, 水門の鍵 |
| 鉋の作業台 | 道 | 夜更けの洗濯店, 雲の標本箱 |
| 夜更けの洗濯店 | 夜 | 見つからない楽譜, 郵便受けの赤 |
| 見つからない楽譜 | 駅 | 風見鶏の屋根, 小舟の修理場 |
| 風見鶏の屋根 | 空 | 古い映写室, 朝市の針仕事 |
| 古い映写室 | 本 | 石段の踊り場, 裏庭の井戸 |
| 石段の踊り場 | 道 | 水門の鍵, 夜汽車の窓 |
| 水門の鍵 | 川 | 雲の標本箱, 麦畑の風鈴 |
| 雲の標本箱 | 空 | 郵便受けの赤, 図工室の石膏 |
| 郵便受けの赤 | 手紙 | 小舟の修理場, 古道具の鍵 |
| 小舟の修理場 | 海 | 朝市の針仕事, 港の赤い浮標 |
| 朝市の針仕事 | 道 | 裏庭の井戸, 峠の茶箱 |
| 裏庭の井戸 | 川 | 夜汽車の窓, 屋根裏の地球儀 |
| 夜汽車の窓 | 駅 | 麦畑の風鈴, 渡し場の長靴 |
| 麦畑の風鈴 | 風 | 図工室の石膏, 駅前の植木鉢 |
| 図工室の石膏 | 本 | 古道具の鍵, 雨樋の小石 |
| 古道具の鍵 | 本 | 港の赤い浮標, 古時計のねじ |
| 港の赤い浮標 | 海 | 峠の茶箱, 桟橋の紙灯籠 |
| 峠の茶箱 | 駅 | 屋根裏の地球儀, 林檎箱の底 |
| 屋根裏の地球儀 | 駅 | 渡し場の長靴, 雪囲いの縄 |
| 渡し場の長靴 | 川 | 駅前の植木鉢, 小学校の百葉箱 |
| 駅前の植木鉢 | 駅 | 雨樋の小石, 喫茶店の伝票 |
| 雨樋の小石 | 雨 | 古時計のねじ, 神社の鈴緒 |
| 古時計のねじ | 道 | 桟橋の紙灯籠, 丘の風車 |
| 桟橋の紙灯籠 | 海 | 林檎箱の底, 裏口の靴磨き |
| 林檎箱の底 | 手紙 | 雪囲いの縄, 月見台の望遠鏡 |
| 雪囲いの縄 | 雪 | 小学校の百葉箱, 旅籠の帳場 |
| 小学校の百葉箱 | 本 | 喫茶店の伝票, 橋脚の落書き |
| 喫茶店の伝票 | 道 | 神社の鈴緒, 裁縫箱の青糸 |
| 神社の鈴緒 | 道 | 丘の風車, 運河の荷車 |
| 丘の風車 | 風 | 裏口の靴磨き, 風呂敷の包み |
| 裏口の靴磨き | 道 | 月見台の望遠鏡, 劇場の袖幕 |
| 月見台の望遠鏡 | 夜 | 旅籠の帳場, 乾物屋の秤 |
| 旅籠の帳場 | 駅 | 橋脚の落書き, 霧笛の待合室 |
| 橋脚の落書き | 川 | 裁縫箱の青糸, 植木屋の鋏 |
| 裁縫箱の青糸 | 道 | 運河の荷車, 書店の返却棚 |
| 運河の荷車 | 道 | 風呂敷の包み, 雨戸の隙間 |
| 風呂敷の包み | 道 | 劇場の袖幕, 茶畑の霜柱 |
| 劇場の袖幕 | 夜 | 乾物屋の秤, 終点の落とし物 |
| 乾物屋の秤 | 道 | 霧笛の待合室, 畳屋の昼休み |
| 霧笛の待合室 | 海 | 植木屋の鋏, 貯水槽の水紋 |
| 植木屋の鋏 | 道 | 書店の返却棚, 切符切りの鋏 |
| 書店の返却棚 | 本 | 雨戸の隙間, 停留所の待合室 |
| 雨戸の隙間 | 道 | 茶畑の霜柱, 継ぎ目の小皿 |
| 茶畑の霜柱 | 道 | 終点の落とし物, 鉋の作業台 |
| 終点の落とし物 | 駅 | 畳屋の昼休み, 夜更けの洗濯店 |
| 畳屋の昼休み | 道 | 貯水槽の水紋, 見つからない楽譜 |
| 貯水槽の水紋 | 雨 | 切符切りの鋏, 風見鶏の屋根 |
| 切符切りの鋏 | 駅 | 停留所の待合室, 古い映写室 |

## Self-check

- 50 records; 50 unique IDs.
- Three development pairs and three outgoing destinations per record.
- All `pilot.entry_from` values are from the 16 legacy scene IDs used by the current F graph.
- Inline reading annotations were checked for kana-form readings (2,979 annotations found); `seed`/`open` prefix alignment and opening/extra length checks were also run on the saved file.
- Pair alternatives are original text. The five comparison labels are metadata only; there is no source-text reuse.
- Sol editorial/reading/continuity review and Astra integration/runtime verification remain pending.

## Runtime verification

`node rank/test_chapters.cjs` validates chapters attached to the active graph. This pilot is not imported by that graph, and no deployed/branch runtime entry point was changed. Therefore the runtime test and actual reader playback cannot be claimed as passed. The checks above validate the standalone candidate file only.

## Candidate-specific entry and exit lines

Each candidate's `out` object stores three line options in the same schema used by the F graph. The two candidate-scene exits use the first two response lines from that candidate's own branch set; the legacy exit uses its `extra` line. This gives evaluators concrete line-level connection material while keeping the existing graph untouched.
