"""推敲をまとめて当てる。編集ファイルの書式: `@バッチ 場面 理由` の下に `<` 旧行の一部 と `>` 新しい文字列 を1組以上。"""
import sys,json,os
H=os.path.dirname(os.path.abspath(__file__));why=json.load(open(f'{H}/reasons.json',encoding='utf8'));S={};cur=None;old=None
for l in open(sys.argv[1],encoding='utf8'):
    l=l.rstrip('\n')
    if not l:continue
    if l[0]=='@':
        b,k,r=l[1:].split(' ',2);cur=b
        if b not in S:S[b]=open(f'{H}/batches/{b}.txt',encoding='utf8').read()
        why[k]=(why[k]+'／'+r) if k in why and r not in why[k] else why.get(k,r)
        i=S[b].index(f'■{k}|');j=S[b].find('\n■',i+1);j=len(S[b]) if j<0 else j
    elif l[0]=='<':old=l[1:]
    elif l[0]=='>':
        seg=S[cur][i:j];assert seg.count(old)==1,(cur,k,old,seg.count(old));S[cur]=S[cur][:i]+seg.replace(old,l[1:])+S[cur][j:];j+=len(l)-1-len(old)
for b,s in S.items():open(f'{H}/batches/{b}.txt','w',encoding='utf8').write(s)
json.dump(why,open(f'{H}/reasons.json','w',encoding='utf8'),ensure_ascii=False,indent=0)
print('推敲',sorted(S))
