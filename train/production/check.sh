#!/bin/sh
# 使い方: sh check.sh 群名 01 02 ...   （train/productionで。DICDIR不要）
# 構造・近似・前置き・転載・固定seed生成・既存テストを並列実行し、records/群名/ に保存する。
G=$1; shift; H=$(pwd); O=$H/records/$G; W=$(mktemp -d); mkdir -p $O; F=""; A=""
for n in "$@"; do F="$F batches/$n.json"; A="$A train/production/batches/$n.json"; done
node lint.cjs $F > $O/structure.txt 2>&1 &
node narration.cjs $F > $W/narration.txt 2>&1 &
python3 copycheck.py $F > $O/copycheck.txt 2>&1 &
cd ../..
node train/scene_pipeline.cjs $A > $O/intake.json 2>&1 &
sh train/production/generate.sh $W $A &
for t in train/test_scene_pipeline rank/test_chapters rank/test_room rank/test_replay train/test_playback train/test_story; do
  (node $t.cjs > $W/$(basename $t).log 2>&1; echo "$t exit $?" > $W/$(basename $t).res) & done
wait
cat $W/*.res > $O/tests.txt; cp $W/narration.txt $O/narration.txt
python3 - $W $O <<'P'
import json,sys
w,o=sys.argv[1:]
r={}
for f in('candidate','published'):
    d=json.load(open(f'{w}/{f}.json'));r[f]={k:d[k] for k in('revision','node','seconds','settings','generatorSha256','outputSha256','metrics','unvisited','duplicates')}
    m=d['metrics'];print(f,d['seconds'],'秒',{k:m[k] for k in('runs','scenes','sentences','duplicateSentences','samePairAsPreviousVisit')},'平均かな',round(m['kanaCharacters']/m['sentences'],2),'会話率%',round(100*m['quotedSentences']/m['sentences'],2),'重複率%',round(100*m['duplicateSentences']/m['sentences'],3),'未訪問',len(d['unvisited']))
json.dump(r,open(f'{o}/generation.json','w',encoding='utf8'),ensure_ascii=False,indent=1)
P
cat $O/tests.txt; grep 一括 $O/structure.txt; grep 近似 $O/structure.txt; grep 平均 $O/structure.txt; head -2 $O/copycheck.txt
