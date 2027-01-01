import json,csv,re,itertools,hashlib
from pathlib import Path
p=Path('train/qa/issue-4-recheck-a25945c'); allb=[json.loads((p/f'input/{n:02}.json').read_text()) for n in range(1,21)];rows={s['id']:s for b in allb for s in b['scenes']};entries=[e for b in allb for e in b['entries']]
f={}
def bad(n,path,reason,repair):f[n]={'path':path,'finding':reason,'repair':repair}
bad('和菓子屋','01/out/贈り物 → 贈り物.pairs[2]','菓子をひと箱買う→同じ贈り物の箱を振るとちりんと音がする。菓子と鈴のような中身が両立しない。','買った菓子箱の中身を維持したまま、宛先全3ペアが成立する接続先または明示的な別の贈り物との区別を検討。')
bad('銀行の列','06/out/雨 → 旧雨.find','銀行で順番を待つ間に窓の外の色が変わった→旧雨は家の前の道を家の窓から見る選択肢。銀行から帰宅していない。','銀行から帰宅し窓辺にいるまでを接続文で明示。')
bad('虫の声','07/out/風 → 旧風.change','夜の庭で虫の声がやむ→風が渡る→旧風は日の光に葉を透かす。夜から昼への経過がない。','風の宛先は昼の発展を含むため、翌日等の経過を入れる。')
bad('しりとり','12/out/トンネル → トンネル.open/pairs','電車の旅で暗い穴に入る→トンネル入口に立ち、手をたたく／自転車が通る。車内から歩行者用の穴への移動がない。','電車の回想と、下車して歩くトンネル訪問を区別。')
bad('停電','15/out/空・ラジオ → 宛先発展','停電の晩・復電した直後→空の昼の雲／ラジオP2のこちらの町の青空・お日さま。復電修正だけでは夜昼の矛盾が残る。','両出口とも翌日の移動・試聴であることを明示し、宛先全ペアを確認。')
bad('駅弁','17/out/川 → 旧川.starts/find','列車の窓の下を流れる川→川のほとりを歩く／橋で止まる／足もとの魚を見る。下車が書かれていない。','トンネル出口と同様に、川出口にも下車して水辺へ移る経過が必要。')
bad('フェリー','17/out/海 → 旧海.starts','岸を離れて見えるのは波ばかりという船上→海の見える丘／港のベンチ／遊歩道。上陸せず岸へ切り替わる。','海出口にも上陸後または別の日の陸からの眺めを明示。')
bad('路面電車','17/out/雨 → 旧雨.find','車内で傘を探す→旧雨の家の窓から家の前の道を見る。降車・帰宅がない。','車内の雨と帰宅後の雨を接続文でつなぐ。')
bad('長電話','18/pairs[0][0] 第一選択肢','「じゃあ、切るね」と言ってから、もう三十分が始まっている。経過時間なのに始まるという述語になっている。','三十分という経過と、新しい話が始まる選択肢の両方に自然に続く述語にする。')
bad('玄関','15/out/窓辺（枕.out.玄関からの入力）','修正した枕出口は次の夜の帰宅音。玄関の全ペア後、靴をそろえて上がると日の当たる椅子→窓辺の日差しへ夜のまま進む。','夜の玄関入力も受けるため、窓辺出口で昼までの経過を示す。枕修正だけで全経路合格にはならない。')
bad('月食','13/out/屋上 → 屋上.extra','月食の夜にもっと近くで見ようと屋上へ駆け上がる→屋上は雲の影が町を通る昼の描写。','月を見る夜の目的と、昼の屋上全ペアが衝突しない接続を選ぶ。')
bad('夜行バス','05/out/旅館 → 旅館.pairs[2]','朝の町で降り、まず荷物を宿へ預ける→部屋で荷物をほどくと夕飯ですよ。朝から夕飯までの滞在経過が省かれる。','朝の荷物預けと夕方の入室を区別し、旅館P3を含めて確認。')
bad('果物屋','11/out/贈り物 → 贈り物.pairs[2]','お見舞いの果物籠のリボンを家で探す→箱を振るとちりんと鳴り中身がわかる贈り物。果物の中身を引き継げない。','果物籠と音の鳴る贈り物の同一視を避け、宛先P3まで検査。')
bad('一両電車','09/out/海 → 旧海.starts','線路の先が開けて青いものが広がる車内から、海の見える丘・防波堤・遊歩道へ移る。下車の経過がない。','電車を降りて海を陸から眺めるまでを出口に明示。')
# Additional source-to-target identity regression, under newly changed Sparrow boundary.
bad('鳩','14/pairs[0] → out/駅','乗り込んだ一羽が次の駅で降りてみんなで見送った→鳩の待つホームに次の電車。見送った鳩が元のホームで待つことになる。','駅出口を鳩の居場所に依存しない接続にするか、別の鳩であることを示す。')
(p/'findings.json').write_text(json.dumps(f,ensure_ascii=False,indent=2)+'\n')
prior=list(csv.DictReader((p.parent/'issue-4-151-200/all-200-decisions.csv').open())); old={r['scene']:r['editorial'] for r in prior};old.update({'雛人形':'REVISE','縄跳び':'REVISE'})
passed=set(rows)-f.keys();keep=set(passed);blocked={}
while True:
 bads={x:[t for t in rows[x]['out'] if t in rows and t not in keep] for x in keep};bads={k:v for k,v in bads.items()if v}
 if not bads:break
 blocked.update(bads);keep-=bads.keys()
previous=json.loads((p.parent/'issue-4-exit-recheck-03/accepted-combined.json').read_text());oldids=[s['id'] for s in previous['scenes']];assert set(oldids)<=keep
order=oldids+[s for s in rows if s in keep and s not in oldids]
combined={'version':1,'scenes':[rows[n]for n in order],'entries':[next(e for e in entries if e['to']==n)for n in order]};(p/'accepted-combined.json').write_text(json.dumps(combined,ensure_ascii=False,indent=2)+'\n')
for i in range(0,len(order),50):(p/f'accepted-{i//50+1:02}.json').write_text(json.dumps({'version':1,'scenes':combined['scenes'][i:i+50],'entries':combined['entries'][i:i+50]},ensure_ascii=False,indent=2)+'\n')
with (p/'scene-decisions.csv').open('w',newline='')as out:
 w=csv.writer(out);w.writerow(['number','scene','previous','editorial','integration','finding','repair','blockedBy'])
 for i,(n,r)in enumerate(rows.items(),1):
  d=f.get(n,{});w.writerow([i,n,old[n],'REVISE'if n in f else'PASS','REVISE'if n in f else'CANDIDATE'if n in keep else'HOLD',d.get('finding','原本の全3ペア・3出口・extra・対応入口と改訂差分を照合。今回の対象境界に必須修正を認めず。'),d.get('repair',''),' / '.join(blocked.get(n,[]))])
summary={'source':'a25945c18e3e1b7b242e36d4c60f74561d83b86c','total':200,'editorialPass':len(passed),'revisionRequired':len(f),'dependencyHold':len(passed-keep),'connectable':len(keep),'newCandidates':len(keep)-25,'retainedPrevious25':True,'acceptedIds':order,'adoptionRate':len(keep)/200,'newRevisionComparedToPrior':sorted(n for n in f if old[n]=='PASS'),'firstTwoFixed':['雛人形','縄跳び'],'previousHeldSix':{n:('REVISE'if n in f else'CANDIDATE'if n in keep else'HOLD')for n in ['初日の出','書き初め','節分','花火','七夕','虫の声']}}
(p/'reports/closure.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n');print(summary)
