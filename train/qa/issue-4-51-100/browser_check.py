"""Explicitly requested local Chromium test; no external publishing or network dependency."""
import functools,http.server,json,pathlib,threading,time,os
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[3];out=pathlib.Path(__file__).parent/'reports'
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/';report={'url':url,'externalPublication':False,'errors':[]};start=time.monotonic()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('BOCCHI_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
  context=browser.new_context(viewport={'width':1280,'height':900},service_workers='allow')
  page=context.new_page();page.on('pageerror',lambda e:report['errors'].append(str(e)))
  response=page.goto(url);report['httpStatus']=response.status
  page.wait_for_function("document.querySelector('#offline').textContent.includes('オフラインでも')",timeout=60000)
  page.reload();page.wait_for_function('navigator.serviceWorker.controller!==null')
  report['cacheKeys']=page.evaluate('caches.keys()')
  page.locator('#openSettings').click();page.locator('#shuffle').uncheck();page.locator('#seed').fill('きりのあさは');page.locator('#number').fill('2027');page.locator('#closeSettings').click()
  page.locator('#play').click();page.wait_for_function("document.querySelector('#now').textContent.includes('霧')",timeout=60000)
  report['firstSubtitle']=page.locator('#now').inner_text();page.wait_for_function("document.querySelector('#now .speaking')!==null",timeout=15000)
  report['activeSubtitle']=page.locator('#now .speaking').inner_text()
  page.locator('#pause').click();report['pauseLabel']=page.locator('#pause').inner_text();page.locator('#pause').click()
  page.wait_for_function("document.querySelector('#now').textContent!=="+json.dumps(report['firstSubtitle']),timeout=30000)
  report['nextSubtitle']=page.locator('#now').inner_text();page.locator('#stop').click()
  context.set_offline(True);page.reload();page.wait_for_function('navigator.serviceWorker.controller!==null');report['offlineTitle']=page.title()
  page.locator('#openSettings').click();page.locator('#shuffle').uncheck();page.locator('#seed').fill('やまびこに');page.locator('#number').fill('2027');page.locator('#closeSettings').click();page.locator('#play').click()
  page.wait_for_function("document.querySelector('#now').textContent.includes('山びこ')",timeout=60000);report['offlineSubtitle']=page.locator('#now').inner_text();page.locator('#stop').click()
  page.goto(url+'v14.html');report['offlineLegacyTitle']=page.title()
  report['pass']=not report['errors'];browser.close()
except Exception as e:
 report['pass']=False;report['failure']=str(e)
finally:
 server.shutdown();report['seconds']=round(time.monotonic()-start,3);(out/'browser.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False))
