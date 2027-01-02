#!/bin/bash
# 検査一式。コミット442296b（接続済み137を含む試験環境）の作業ツリーに、このフォルダを置いてルートで実行する。
# 引数1=接続候補の試験用の写しを作る場所（まだ無いフォルダ）。引数2=part1|part2|part3（省略時は全部）。
set -eu
d=train/qa/recheck-cb59084; c=${1:?出力先}; part=${2:-all}; mkdir -p $d/reports/logs; L=$PWD/$d/reports/logs
all(){ local r=0 p; for p in "$@"; do wait $p || r=1; done; return $r; }
if [ $part = all ] || [ $part = part1 ]; then   # 入力照合・差分・判定の閉包・全経路・接続・前置き・再生例
 python3 $d/audit.py; node $d/runtime.cjs > $d/reports/structure.json
 node $d/generation-coverage.cjs & a=$!; node $d/generation-coverage.cjs old & b=$!; (node $d/boundaries.cjs || true) & e=$!; node $d/prefix.cjs > $d/reports/prefix.json & f=$!
 all $a $b $e $f
 # 道のりんご店の質問（展開5）だけは通常の試行で出ない。ほかに欠けがあれば止める（この3件はexamples.cjsで固定して確かめる）
 python3 -c "import json;r=json.load(open('$d/reports/boundary-seeds.json'));assert [(x['a'],x['b'],set(range(1,x['expected']+1))-set(x['seen'])) for x in r if x['expected']!=len(x['seen'])]==[(a,'道',{5}) for a in ('歯医者','お地蔵さん','口癖')]"
 python3 $d/display.py > $L/display.log; python3 $d/display-forms.py > $L/display-forms.log; node $d/examples.cjs > $L/examples.log
 python3 $d/make-candidate.py $c
fi
if [ $part = all ] || [ $part = part2 ]; then   # 長時間比較
 node train/scene_baseline.cjs > $d/reports/current.json & p=($!)
 for s in 2027 42 17; do (cd $c; node train/scene_baseline.cjs --seeds $s) > $d/reports/cand-$s.json & p+=($!); done
 all ${p[@]}; python3 $d/merge-candidate.py
fi
if [ $part = all ] || [ $part = part3 ]; then   # 試験6本（test_roomは音声合成だけ4分割）
 for w in current candidate; do
  [ $w = current ] && r=. || r=$c; p=()
  for k in 0 1 2 3; do (cd $r; node $d/room-shard.cjs $k 4) > $L/$w-room-$k.log 2>&1 & p+=($!); done
  all ${p[@]}
  for t in rank/test_chapters rank/test_replay train/test_playback train/test_story train/test_scene_pipeline; do (cd $r; node $t.cjs) > $L/$w-$(basename $t).log 2>&1; done
 done
fi
echo 完了 $part
