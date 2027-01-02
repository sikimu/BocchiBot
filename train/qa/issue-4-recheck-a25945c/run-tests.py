import subprocess,time,json
from pathlib import Path
p=Path(__file__).resolve().parent;root=p.parents[2];results=[]
for f in ['rank/test_chapters.cjs','rank/test_room.cjs','rank/test_replay.cjs','train/test_playback.cjs','train/test_story.cjs','train/test_scene_pipeline.cjs']:
 t=time.monotonic();r=subprocess.run(['node',f],cwd=root,capture_output=True,text=True);(p/'reports'/('test-'+Path(f).stem+'.log')).write_text(r.stdout+r.stderr);results.append({'test':f,'exit':r.returncode,'seconds':time.monotonic()-t});print(results[-1],flush=True)
(p/'reports/tests.json').write_text(json.dumps(results,indent=2)+'\n')
raise SystemExit(any(r['exit']for r in results))
