# Luna rework 01 — first ten scenes

## Scope and provenance

- Reworks only the first ten IDs from the original 50-scene pilot. The untouched first-pass file and its Sol rejection record remain on [`issue-3/luna-pilot`](https://github.com/sikimu/BocchiBot/tree/issue-3/luna-pilot). The prior review (reported in the task handoff) rejected all 50 for copied exits, missing entries, and only three pair expansions.
- New branch: `issue-3/luna-pilot-rework-01`, created from `81eaf5b8358b5dc806a405acc8b59243c8eaf8e5` on `issue-3/scene-pipeline`.
- `scenes.json` is strict pure JSON with only `{version, scenes, entries}` at the root and the six required scene fields on each candidate.
- Only ten scenes are included. No links target the other forty original pilot candidates.

## Before and after

| Check | First pass | Rework 01 |
| --- | --- | --- |
| Range | 50 scenes | First 10 only |
| Entries | No explicit entry lines | 10 entry lines, one per candidate, from allowed legacy IDs |
| Development | 3 pair selections, 3 total combinations | 3 distinct pairs, 4 variants per pair, 12 expanded pairs per scene |
| Exits | Reused pair text and did not bridge to destinations | 3 destination-specific new bridge lines per scene |
| Structure | Sol editorial rejection | Pipeline `structuralPass: true`; 0 duplicate-reading warnings |

## Candidate connections

| Candidate | Entry from | Exactly one legacy exit | Other exits |
| --- | --- | --- | --- |
| 停留所の待合室 | 雨 | 雨 | 継ぎ目の小皿, 図書館 |
| 継ぎ目の小皿 | 本 | 本 | 鉋の作業台, 図書館 |
| 鉋の作業台 | 道 | 道 | 夜更けの洗濯店, 図書館 |
| 夜更けの洗濯店 | 夜 | 夜 | 見つからない楽譜, 郵便局 |
| 見つからない楽譜 | 駅 | 駅 | 風見鶏の屋根, 劇場 |
| 風見鶏の屋根 | 風 | 風 | 古い映写室, 天文台 |
| 古い映写室 | 本 | 本 | 石段の踊り場, 映画館 |
| 石段の踊り場 | 坂 | 坂 | 水門の鍵, 神社 |
| 水門の鍵 | 川 | 川 | 雲の標本箱, 水車 |
| 雲の標本箱 | 空 | 空 | 停留所の待合室, 池 |

## Checks and measurement

Final CLI result is saved in [`intake.json`](intake.json). The exact JSON saved in `scenes.json` was fetched back from the branch and passed to the real `node train/scene_pipeline.cjs` CLI on the attached `issue-3/scene-pipeline` checkout.

- CLI: pass, exit code 0, `structuralPass: true`, 10 scenes, 110 graph nodes, 120 templates, 180 expanded readings, 0 duplicate readings, no warnings.
- Measured CLI wall time for that run: 0.0356 s. This measures the validator invocation only; composition time was not instrumented.
- The relevant baseline files (`train/scene_pipeline.cjs`, `train/SCENE-PIPELINE.md`, `rank/paths.js`, `index.html`) have no diff between the checked-out `issue-3/scene-pipeline` HEAD and `81eaf5b`.
- `node train/test_scene_pipeline.cjs` could not run because it tries to create `/tmp/scene-pipeline-*`; this selected computer is read-only and returned `EROFS`. The actual intake CLI above did run successfully.

## Editorial review status

The intake tool deliberately returns `editorialApproval: false`; it only validates structure. A separate first-pass self-review checked that each entry provides the immediate reason for its opening, each opening establishes the objects and people used by the branches, optional `extra` lines are not required to understand the scene, and each exit follows all three branch outcomes toward the named real destination. The chain moves from rain to evening, workshop, late-night laundry, the night before a recital, dawn, and onward without a stated season change.

This is not a formal Sol approval. The prose is ready for Sol's editorial review; Astra's CLI structural gate passed. No external model/API, GPU, or paid execution was used. `main` was not changed.
