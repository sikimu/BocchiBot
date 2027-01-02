"""前回提出からの差分記録を作る。リポジトリルートで:
python3 train/production/recheck.py 比較元コミット 出力dir 判定csv(number,scene,..editorial,integration) 前の経路.txt 後の経路.txt 最後のバッチ番号
経路.txt は routes.cjs の出力。閉包は構造上の接続の試算で、文章の合格判定ではない。"""
import csv,glob,json,os,re,subprocess,sys
base,o,dec,rt0,rt1,last=sys.argv[1:];os.makedirs(o,exist_ok=True)
S=lambda s:re.sub(r'\([ぁ-んー]+\)','',s);new,prev={},{}
for f in sorted(glob.glob('train/production/batches/*.json')):
    n=f[-7:-5]
    if n>last:continue
    for src,c in((open(f,encoding='utf8').read(),new),(subprocess.run(['git','show',f'{base}:{f}'],capture_output=True,text=True,check=True).stdout,prev)):
        d=json.loads(src);e={x['to']:x['text'] for x in d['entries']}
        for x in d['scenes']:c[x['id']]=(n,x['out'],{'導入':x['open'],'補足':x['extra'],**{f'対{i+1}-{j+1}':t for i,q in enumerate(x['pairs']) for j,t in enumerate(q)},**{'出口→'+k:v for k,v in x['out'].items()},'入口':e.get(x['id'],'')})
Q={q['scene']:q for q in csv.DictReader(open(dec,encoding='utf8'))};rev={k for k,q in Q.items() if q['editorial']!='PASS'};rows=[];ch={}
for k,(n,_,b) in new.items():
    a=prev[k][2]
    for z in b:
        if a.get(z)!=b[z]:
            text=S(a.get(z,''))!=S(b[z]);rows.append([n,k,Q[k]['editorial'],z,'本文' if text else '読み',S(a.get(z,'')) if text else a[z],S(b[z]) if text else b[z]])
            if text:ch.setdefault(k,[]).append(z)
with open(o+'/changes.csv','w',encoding='utf8',newline='') as w:csv.writer(w,lineterminator='\n').writerows([['バッチ','場面','直前の判定','位置','種類','修正前','修正後'],*rows])
def closure(ok):
    ok=set(ok)
    while True:
        bad={k for k in ok if any(x in new and x not in ok for x in new[k][1])}
        if not bad:return sorted(ok)
        ok-=bad
al=set(new);c={'qaPassOnly':closure(al-rev),'ifRevisedPass':closure(al)}
json.dump({'baseline':base,'revised':sorted(rev),'changed':sorted(ch),'untouchedRevise':sorted(rev-set(ch)),'changedAfterQaPass':sorted(set(ch)-rev),'counts':{k:len(v) for k,v in c.items()},'closure':c,'note':'構造上の接続の試算。文章の合格判定ではない。'},open(o+'/closure.json','w',encoding='utf8'),ensure_ascii=False,indent=1)
def routes(f):
    r={};k=None
    for l in open(f,encoding='utf8'):
        if l[0]=='■':k=l[1:-1]
        else:r.setdefault(k,[]).append(l[:-1])
    return r
A,B=routes(rt0),routes(rt1);L=['# 修正した出口・文の前後の実生成','',f'前は`{base}`、後はこの記録を含むコミット。`routes.cjs`で実際に出た全文のうち、直した出口は全3対×補足有無、対の修正は該当する対の全出口を載せる。#は再現番号。']
for k,z in ch.items():
    hit=lambda l:any((w[0]=='出' and l.split('|')[1]==w[3:]) or (w[0]=='対' and l[1]==w[1]) or w in('導入','補足') for w in z)
    L+=['',f'## {k}（{"、".join(z)}）','','### 前','',*['- '+l for l in A[k] if hit(l)],'','### 後','',*['- '+l for l in B[k] if hit(l)]]
open(o+'/generated-before-after.md','w',encoding='utf8').write('\n'.join(L)+'\n')
print('変更文',len(rows),'場面',len(ch),'未着手',sorted(rev-set(ch)),'QA合格後の変更',sorted(set(ch)-rev),{k:len(v) for k,v in c.items()})
