"""付けたルビを、選択肢を展開した文全体のUniDic読みと照合し、食い違う語だけを出す。"""
import json,re,sys,os,itertools,collections,fugashi
D=os.environ['DICDIR'];t=fugashi.GenericTagger(f'-r {D}/mecabrc -d {D}')
K=lambda s:''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in s)
N=lambda s:s.replace('づ','ず').replace('ぢ','じ')
out=collections.OrderedDict()
for f in sys.argv[1:]:
    d=json.load(open(f,encoding='utf8'));S=[(e['to'],e['text']) for e in d['entries']]
    for x in d['scenes']: S+=[(x['id'],s) for s in [x['open'],x['extra'],*[y for p in x['pairs'] for y in p],*x['out'].values()]]
    for i,s in S:
        parts=[p[1:-1].split('|') if p[0]=='[' else [p] for p in re.findall(r'\[[^\]]*\]|[^\[]+',s)]
        for v in range(max(map(len,parts))):
            e=''.join(p[min(v,len(p)-1)] for p in parts);plain='';mine=[]
            for m in re.finditer(r'([^\W\d_ぁ-んー]+|[ァ-ヴー]+[^\W\d_ぁ-んー]*)\(([ぁ-んー]+)\)|(.)',e):
                if m[1]: mine.append((len(plain),len(plain)+len(m[1]),m[2]));plain+=m[1]
                else: plain+=m[3]
            pos=0;tok=[]
            for w in t(plain):
                a=plain.index(w.surface,pos);pos=a+len(w.surface);k=w.feature[17] if len(w.feature)>17 else None
                tok.append((a,pos,w.surface,K(k) if k and k!='*' else w.surface))
            for a,b,r in mine:
                cov=[x for x in tok if x[1]>a and x[0]<b];s0=cov[0][0];e0=cov[-1][1]
                # 語全体の読みを、自分のルビと送り仮名で組み立てて比べる
                mineall='';p=s0
                for q,z,rr in mine:
                    if q>=s0 and z<=e0: mineall+=plain[p:q]+rr;p=z
                mineall+=plain[p:e0];uni=''.join(x[3] for x in cov)
                if N(K(mineall))!=N(uni): out.setdefault((plain[s0:e0],mineall,uni),f'{i} {plain[max(0,s0-6):e0+5]}')
for (w,m,u),c in sorted(out.items()): print(f'{w} {m}≠{u}｜{c}')
print('食い違い',len(out))
