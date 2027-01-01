"""別系統の辞書(SudachiDict)で、選択肢を展開した文全体の読みを照合する。UniDic自体の誤りを見つけるための道具。
pip install sudachipy sudachidict_core が必要。python crosscheck2.py batches/*.json"""
import json,re,sys,collections
from sudachipy import Dictionary
T=Dictionary().create()
K=lambda s:''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in s)
N=lambda s:s.replace('づ','ず').replace('ぢ','じ')
out=collections.OrderedDict();seen=collections.Counter()
for f in sys.argv[1:]:
    d=json.load(open(f,encoding='utf8'));S=[(e['to'],e['text']) for e in d['entries']]
    for x in d['scenes']:S+=[(x['id'],s) for s in [x['open'],x['extra'],*[y for p in x['pairs'] for y in p],*x['out'].values()]]
    for i,s in S:
        parts=[p[1:-1].split('|') if p[0]=='[' else [p] for p in re.findall(r'\[[^\]]*\]|[^\[]+',s)]
        for v in range(max(map(len,parts))):
            e=''.join(p[min(v,len(p)-1)] for p in parts);plain='';mine=[]
            for m in re.finditer(r'([^\W\d_ぁ-んー]+|[ァ-ヴー]+[^\W\d_ぁ-んー]*)\(([ぁ-んー]+)\)|(.)',e):
                if m[1]:mine.append((len(plain),len(plain)+len(m[1]),m[2]));plain+=m[1]
                else:plain+=m[3]
            tok=[(w.begin(),w.end(),w.surface(),K(w.reading_form())) for w in T.tokenize(plain)]
            for a,b,r in mine:
                cov=[x for x in tok if x[1]>a and x[0]<b];s0=cov[0][0];e0=cov[-1][1];my='';p=s0
                for q,z,rr in mine:
                    if q>=s0 and z<=e0:my+=plain[p:q]+rr;p=z
                my+=plain[p:e0];su=''.join(x[3] for x in cov)
                if N(K(my))!=N(su):
                    k=(plain[s0:e0],K(my),su);seen[k]+=1;out.setdefault(k,f'{i} {plain[max(0,s0-6):e0+5]}')
for k,c in sorted(out.items()):print(f'{k[0]} {k[1]}≠{k[2]}｜{seen[k]}｜{c}')
print('食い違い',len(out))
