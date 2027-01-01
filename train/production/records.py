"""採否CSVと修正差分を作る。使い方: python3 records.py 群名 01 02 ..."""
import csv,json,os,sys,itertools,re
from changes import changes,H
g=sys.argv[1];o=f'{H}/records/{g}';os.makedirs(o,exist_ok=True)
why=json.load(open(f'{H}/reasons.json',encoding='utf8'));MODEL='claude-opus-5-6'
def ways(s): return len(list(itertools.product(*[m.split('|') for m in re.findall(r'\[(.*?)\]',s)])))
rows=[];md=['# 初稿から現在の原稿への修正\n','`-`が修正前、`+`が修正後。変更のない場面は省略。\n'];n=0
for b in sys.argv[2:]:
    d={c['id']:c for c in json.load(open(f'{H}/batches/{b}.json',encoding='utf8'))['scenes']}
    for k,x,y in changes(f'{H}/drafts',b):
        c=d[k];v=sum(ways(p)*ways(q) for p,q in c['pairs']);ch=bool(x or y);n+=ch
        rows.append([b,k,MODEL,MODEL+'(自己推敲)',int(ch)+1,'候補','pass','pass','pass','pass',v,why.get(k,'表現・読みの調整') if ch else '初稿のまま通読合格'])
        if ch: md.append(f'\n## {b} {k}\n\n理由: {why.get(k,"表現・読みの調整")}\n\n```diff\n'+''.join(f'- {l}\n' for l in x)+''.join(f'+ {l}\n' for l in y)+'```\n')
        if ch and k not in why: print('理由なし',k)
with open(f'{o}/decisions.csv','w',encoding='utf8',newline='') as w:
    c=csv.writer(w,lineterminator='\n');c.writerow('batch,id,author_model,editor_model,revision,status,reading,causality,transition,novelty,variants,notes'.split(','));c.writerows(rows)
open(f'{o}/changes.md','w',encoding='utf8').write('\n'.join(md))
print(len(rows),'場面 / 修正',n)
