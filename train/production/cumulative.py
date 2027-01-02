"""累計の生成結果と閉包の試算を記録する。train/productionで:
python3 cumulative.py 生成dir（candidate.json published.json intake.json） 経路.json 新しい50場面の群名 最初のバッチ番号 判定csv"""
import csv,glob,json,sys
g,rt,name,first,dec=sys.argv[1:];r={'intake':json.load(open(g+'/intake.json',encoding='utf8'))}
for f in('candidate','published'):
    d=json.load(open(f'{g}/{f}.json',encoding='utf8'));r[f]={k:d[k] for k in('revision','node','seconds','settings','generatorSha256','outputSha256','metrics','unvisited','duplicates')};m=d['metrics'];print(f,m['runs'],'試行',m['sentences'],'文 重複',m['duplicateSentences'],'直前同一',m['samePairAsPreviousVisit'],'未訪問',d['unvisited'])
json.dump(r,open(f'records/cumulative-001-{name[-3:]}.json','w',encoding='utf8'),ensure_ascii=False,indent=1)
out,new={},set()
for f in sorted(glob.glob('batches/*.json')):
    for s in json.load(open(f,encoding='utf8'))['scenes']:
        out[s['id']]=s['out']
        if f[-7:-5]>=first:new.add(s['id'])
ok={q['scene'] for q in csv.DictReader(open(dec,encoding='utf8')) if q['editorial']=='PASS'}
def closure(k):
    k=set(k)
    while True:
        bad={x for x in k if any(t in out and t not in k for t in out[x])}
        if not bad:return len(k)
        k-=bad
c={'QA合格分のみ':closure(ok),'QA合格分と新50':closure(ok|new),'新50の単独':closure(new),f'全{len(out)}が合格なら':closure(out)}
json.dump({'counts':c,'note':'構造上の接続の試算。文章の合格判定ではない。'},open(f'records/{name}/closure.json','w',encoding='utf8'),ensure_ascii=False,indent=1);print(c)
d=json.load(open(rt,encoding='utf8'));json.dump(d,open(f'records/{name}/routes.json','w',encoding='utf8'),ensure_ascii=False,indent=1);print('経路',d['covered'],'/',d['expected'])
