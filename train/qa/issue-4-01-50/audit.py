"""Data-only QA inventory. Editorial decisions are human/model judgments, not automated proofs."""
import csv, hashlib, itertools, json, pathlib, re
root=pathlib.Path(__file__).parent
batches=[json.loads((root/f'input/{n:02}.json').read_text()) for n in range(1,6)]
rows=[r for b in batches for r in b['scenes']]
entries=[e for b in batches for e in b['entries']]
# Numbers in pair references are one-based. Reject means revision required for this release.
defects={
 'エレベーター':('P3→屋上 / extra両方','帰りは町が上がってきた＝下降中の後、最上階の表示だけで屋上へ接続。再上昇が欠ける。','出口で再上昇・到着を示すか、P3の現在位置を全出口と整合させる。'),
 '和菓子屋':('P2/P3→贈り物 / extra両方','見ているだけのP2/P3の後に「もうひと箱」。先行する購入・一箱を持つ前提がない。','全ペアに通る出口で購入を導入し、「もう」の前提を解消する。'),
 '雷':('入口空の屋外開始→extra有、またはP3','空には朝の散歩・道から始まる版がある。入口は空の変色だけで、部屋・家の冷蔵庫へ移る経緯がない。','入口か共通冒頭で帰宅・屋内への避難を置く。extra省略時も成立させる。'),
 'ぬか漬け':('P3→お弁当/夜 / extra両方','電車でつり革や本を持つ現在へ進んだ後、台所で胡瓜を詰める・壺のふたを閉める。帰宅や回想復帰がない。','電車部分を明示的回想にするか、帰宅/翌朝を接続に明示する。'),
 'お弁当':('P3後半「寒くないように」×全出口 / extra両方','「寒くないように…と書いてあったのに、空はどこまでも青かった」は逆接の理由が成立しない。晴れていても寒い。','忠告と結末を対応したペアにするか、どちらにも通る結末にする。'),
 'けん玉':('入口雪→P1/P2/P3→縄跳び / extra両方','雪で表に出られないという入口の制約を解除せず、外で足を動かしたい→縄跳びへ移る。','晴れ間・雪解け・別の日など外出可能になった契機を接続に置く。'),
 '地図':('入口本の机/本棚版→P1/P2、P3→トンネル','本の最後の地図を開いた場面から、畑で道案内・二十分歩行へ移る開始がない。P3の祖母の庭の印から目の前のトンネルにも位置説明がない。','共通冒頭で地図を持って出かけたことを示し、全ペアの出口で現在地を整合させる。'),
 '合唱':('入口鳥→P1「私だけ」 / extra両方','近くの学校から聞こえる歌声を聞く立場から、音楽室の低声部で歌う私へ、入室・参加・回想の切替なしに変わる。','学校で自分の練習に参加する導入、または明示的回想を入口/冒頭に置く。')}
notes=['湯気・浮力・朝の買い物の三観察。','傘骨・修理・忘れ傘を分ける。','靴底から曲がる方向を断定する台詞は推敲余地。','正午の広場と時計のずれが具体的。','電話と届かない声。未発話の気持ちから手紙へ。','小銭と菓子選びの小さな駆け引き。','補助輪・風・走行を別発見にする。','作業音と見習いの動きを観察。','上下方向の接続要修正。','購入前提を出口で共有できていない。','足音の主・水滴・距離感の三差。','屋外版から屋内への切替不足。','呼声・秘密・水音の三差。','轟音で会話が届かない描写と水の追跡。','小世界・弾力・成長時間の三差。','実・りす・子の配列。少数の実のじゃらじゃらは誇張。','人違い・孫の絵・灯台比喩。夏への出口は回想明示。','道迷い・花への質問・種。全出口で迷路を出る。','貝のふり・潮の迎え・挨拶。潮刻はこの場面の予想。','雫・葉・洗濯の回想。針仕事/山/風への動機。','編み物と毛糸の記憶。既存裁縫との差は素材と手触り。','小銭の量・音・使途。商店街へ自分で額を決める。','電車へ進んだ分岐と出口に不整合。','停電と火の動き。復電後も消していないろうそくは残る。','片方の靴下と足の不揃い。','梅の酸味と世代の時間。','既存時計屋に近いが家の時計と家族の日課に分化。','選択肢の直積で逆接不成立。','干した布団・家族・夢。','空室の痕跡と引越し。駅入口からの時間は推敲余地。','既存道の金魚店と近い。日替わり命名と飼育の視点は別、題材重複注意。','甲羅・歩み・方向を観察。','散歩相手と犬の社交。','壁のやもりと灯り。','手と影の見立て。','糸の張り・秘密・伝わり方。','雪の外出制限が出口で解消されない。','回数・跳び始め・空地の身体感覚。','紙の跡と飛行・返送。','糸と風の引き合い。糸の端の結び忘れの余韻は好みが分かれる。','親子・動物の列・観察する人。','水中の姿と見上げる視点。','夜の車内・休憩・到着。再乗車は通常の省略として許容。','屋内の地図から移動する契機不足。','巻きねじと箱の記憶。特定曲・旋律の再現なし。','観客から参加者へ役割切替不足。','借り物・声援・競技の具体性。','扇子・箸の見立て・客席。実在演目引用なし。','片手の寒さ・持ち主・子の手。返却完了の省略は推敲余地。','昇降・地上の人・夕方。出口に降りる動作。']
assert len(notes)==len(rows)==50
kept={r['id'] for r in rows if r['id'] not in defects}; removed={}
while True:
 bad={r['id']:next((t for t in r['out'] if t in {x['id'] for x in rows} and t not in kept),None) for r in rows if r['id'] in kept}
 bad={k:v for k,v in bad.items() if v}
 if not bad:break
 removed.update(bad);kept-=bad.keys()
accepted={'version':1,'scenes':[r for r in rows if r['id'] in kept],'entries':[e for e in entries if e['to'] in kept]}
(root/'accepted.json').write_text(json.dumps(accepted,ensure_ascii=False,indent=2)+'\n')
with (root/'scene-decisions.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['number','scene','structure','editorial','integration','evidence_path','finding','required_revision','dependency','notes'])
 for n,r in enumerate(rows,1):
  d=defects.get(r['id'],('18経路・選択肢テンプレート横断','今回の基準で阻害する不整合を認めず',''))
  w.writerow([n,r['id'],'PASS','REVISE' if r['id'] in defects else 'PASS','CANDIDATE' if r['id'] in kept else 'REVISE' if r['id'] in defects else 'HOLD',*d,removed.get(r['id'],''),notes[n-1]])
def forms(s):
 a=['']
 for token in re.split(r'(\[[^\[\]]+\])',s):
  a=[x+y for x in a for y in (token[1:-1].split('|') if token.startswith('[') else [token])]
 return a
def plain(s):return re.sub(r'\([^()]*\)','',s)
# Hash every Cartesian rendering (entry/open/extra/pair/exit/target open where provided).
# Route table is coverage evidence, not automatic semantic approval of each rendering.
allrows={r['id']:r for r in rows};routecount=0;expanded=0;lines=[]
with (root/'route-coverage.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['scene','pair','exit','extra','entry_variants','cartesian_renderings','sha256','scene_editorial'])
 for r in rows:
  for p,pair in enumerate(r['pairs'],1):
   for to,out in r['out'].items():
    for extra in [False,True]:
     h=hashlib.sha256();n=0
     parts=[sum([forms(e['text']) for e in entries if e['to']==r['id']],[]),forms(r['open'])]
     if extra:parts.append(forms(r['extra']))
     parts += [forms(pair[0]),forms(pair[1]),forms(out)]
     # Existing target opens are inspected in source; not falsely counted as full products here.
     if to in allrows:parts.append(forms(allrows[to]['open']))
     for product in itertools.product(*parts):
      n+=1;h.update(('。'.join(map(plain,product))+'。\n').encode())
     expanded+=n;routecount+=1
     w.writerow([r['id'],p,to,int(extra),len(parts[0]),n,h.hexdigest(),'REVISE' if r['id'] in defects else 'PASS'])
  lines += [s for text in [r['open'],r['extra'],*sum(r['pairs'],[]),*r['out'].values()] for s in forms(text)]
summary={'candidates':50,'structuralPass':50,'editorialPass':50-len(defects),'revisionRequired':len(defects),'dependencyHold':len(removed),'integrationCandidates':len(kept),'candidateAdoptionPct':100*len(kept)/50,'routeSkeletons':routecount,'cartesianRenderings':expanded,'acceptedIds':[r['id'] for r in accepted['scenes']], 'method':'GPT-6 template/choice cross-check; product enumeration is structural coverage, not an independent human review or listening test.'}
(root/'reports/qa-summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False))
