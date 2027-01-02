"""接続候補を組み込んだ試験用の写しを作る（引数=出力先。配信ファイルは変えない）。audit.pyの後に実行する。
production.jsと書き出し一覧、試験側の固定値（件数と内容ハッシュ）だけを置き換える。"""
import json,re,shutil,sys,hashlib,subprocess
from pathlib import Path
out=Path(sys.argv[1]);assert not out.exists()
shutil.copytree('.',out,symlinks=True)
c=json.loads(Path('eval/candidate.json').read_text());n=len(c['scenes'])
def sub(f,pairs):
 p=out/f;t=p.read_text()
 for a,b in pairs:
  assert t.count(a)==1,(f,a);t=t.replace(a,b)
 p.write_text(t)
(out/'rank/production.js').write_text("'use strict';\nconst ProductionBatch="+json.dumps(c,ensure_ascii=False,indent=2)+";\nif(typeof module!=='undefined')module.exports=ProductionBatch;\n")
room=(out/'index.html').read_text();m=re.search(r'const openings=(\[[\s\S]*?\]);',room)
op=json.loads(m[1].replace("'",'"'));op+=[s['seed'] for s in c['scenes'] if s['seed'] not in op]
(out/'index.html').write_text(room.replace(m[0],'const openings='+json.dumps(op,ensure_ascii=False).replace('"',"'")+';'))
h=hashlib.sha256(subprocess.check_output(['node','-e','process.stdout.write(JSON.stringify(require("./rank/production.js")))'],cwd=out)).hexdigest()
sub('rank/test_chapters.cjs',[('assert.equal(production.scenes.length,137)',f'assert.equal(production.scenes.length,{n})'),('assert.equal(production.entries.length,137)',f'assert.equal(production.entries.length,{n})'),('assert.equal(links.size,237)',f'assert.equal(links.size,{n+100})'),('e9efff46d5a4a7eaed4c286b978e590dc5a7fe535ff9339582e7e150817ae443',h)])
sub('rank/test_room.cjs',[('assert.equal(openings.length,253)',f'assert.equal(openings.length,{len(op)})')])
print('scenes',n+100,'openings',len(op),'sha256',h)
