"""初稿と現在の原稿を場面別に比べる。使い方: python3 changes.py 初稿フォルダー 出力.md 01 02 ..."""
import sys,os
H=os.path.dirname(os.path.abspath(__file__))
def read(p):
    d={};k=None
    for l in open(p,encoding='utf8'):
        l=l.rstrip('\n')
        if l.startswith('■'):k=l[1:].split('|')[0];d[k]=[l]
        elif k and l.strip() and not l.startswith('#'):d[k].append(l)
    return d
def changes(orig,n):
    a=read(f'{orig}/{n}.txt');b=read(f'{H}/batches/{n}.txt')
    for k in b:
        o=a.get(k,[]);yield k,[x for x in o if x not in b[k]],[x for x in b[k] if x not in o]
if __name__=='__main__':
    w=open(sys.argv[2],'w',encoding='utf8');w.write('# 初稿から現在の原稿への修正\n\n`-`が修正前、`+`が修正後。変更のない場面は省略。\n')
    c=t=0
    for n in sys.argv[3:]:
        for k,x,y in changes(sys.argv[1],n):
            t+=1
            if not x and not y:continue
            c+=1;w.write(f'\n## {n} {k}\n\n```diff\n'+''.join(f'- {l}\n' for l in x)+''.join(f'+ {l}\n' for l in y)+'```\n')
    print('修正場面',c,'/',t)
