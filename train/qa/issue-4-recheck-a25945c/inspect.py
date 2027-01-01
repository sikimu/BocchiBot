import json,re,sys
from pathlib import Path
p=Path(__file__).parent
for n in map(int,sys.argv[1:]):
 b=json.loads((p/f"input/{n:02}.json").read_text())
 for s in b["scenes"]:
  print(s["id"],re.sub(r"\([^)]*\)","",json.dumps({k:v for k,v in s.items() if k not in ["id","seed"]},ensure_ascii=False)))
 print("ENTRIES",re.sub(r"\([^)]*\)","",json.dumps(b["entries"],ensure_ascii=False)))
