"""場面と位置を指定して原稿の文を差し替える。書式:
@場面 理由
位置 新しい文        位置: o=導入 +=補足 1a..3b=出来事/応答 >行き先 >旧行き先>新行き先 <旧場面(入口)
"""
import sys,json,os,glob,re
H=os.path.dirname(os.path.abspath(__file__));why=json.load(open(f'{H}/reasons.json',encoding='utf8'))
F={f:open(f,encoding='utf8').read().split('\n') for f in sorted(glob.glob(f'{H}/batches/*.txt'))}
loc={l[1:].split('|')[0]:(f,i) for f,L in F.items() for i,l in enumerate(L) if l.startswith('■')}
cur=None;n=0
for l in open(sys.argv[1],encoding='utf8'):
    l=l.rstrip('\n')
    if not l:continue
    if l[0]=='@':
        cur,r=l[1:].split(' ',1);f,i=loc[cur];L=F[f];j=next((k for k in range(i+1,len(L)) if L[k].startswith('■')),len(L))
        why[cur]=why[cur]+'／'+r if cur in why and r not in why[cur] else why.get(cur,r);continue
    p,t=l.split(' ',1);n+=1
    if p=='o':L[i+1]=t;continue
    if p=='+':k=[k for k in range(i,j) if L[k][:1]=='+'];new='+'+t
    elif p[0] in '123':
        k=[k for k in range(i,j) if L[k][:1]=='-'][int(p[0])-1:][:1];a=L[k[0]][1:].split(' // ');a['ab'.index(p[1])]=t;new='-'+' // '.join(a)
    else:
        q=p[1:].split('>');k=[k for k in range(i,j) if L[k].startswith(p[0]+q[0]+': ')];new=f'{p[0]}{q[-1]}: {t}'
    assert len(k)==1,(cur,p);L[k[0]]=new
for f,L in F.items():open(f,'w',encoding='utf8').write('\n'.join(L))
json.dump(why,open(f'{H}/reasons.json','w',encoding='utf8'),ensure_ascii=False,indent=0)
print('差し替え',n)
