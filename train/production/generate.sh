#!/bin/sh
# 使い方: sh train/production/generate.sh 出力先 batch.json...（リポジトリルートから）
O=$1; shift; B=""; for f in "$@"; do B="$B --batch $f"; done
node train/scene_baseline.cjs --starts candidate --scenes 20 --seeds 2027,42,17 $B > $O/candidate.json &
node train/scene_baseline.cjs --starts published --scenes 20 --seeds 2027,42,17 $B > $O/published.json &
wait
