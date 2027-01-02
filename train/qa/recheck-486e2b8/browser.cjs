// 実ブラウザ（Chromium）で、旧版をキャッシュ→新版へ更新→旧タブを閉じる→ネットを切って起動・再生、の順に確かめる。
// node browser.cjs 旧版フォルダ 新版フォルダ 出力フォルダ
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict'),os=require('os');
const {chromium}=require('playwright');
const [oldRoot,newRoot,out]=process.argv.slice(2).map(p=>path.resolve(p));
const types={'.html':'text/html','.js':'text/javascript','.cjs':'text/javascript','.png':'image/png','.svg':'image/svg+xml','.wasm':'application/wasm','.webmanifest':'application/manifest+json'};
let root=oldRoot,hits=0;
const server=http.createServer((q,r)=>{hits++;const u=decodeURIComponent(new URL(q.url,'http://x').pathname);let f=u.replace(/^\/BocchiBot\//,'')||'index.html';const p=path.join(root,f);
 if(!u.startsWith('/BocchiBot/')||!p.startsWith(root)||!fs.existsSync(p)){r.writeHead(404);return r.end()}r.writeHead(200,{'Content-Type':types[path.extname(p)]||'application/octet-stream','Cache-Control':'max-age=600'});fs.createReadStream(p).pipe(r)});
const log={steps:[]};const ok=(name,v)=>{log.steps.push({name,...v});console.log('✓',name,JSON.stringify(v??{}).slice(0,420))};
(async()=>{
 await new Promise(r=>server.listen(0,r));const url=`http://localhost:${server.address().port}/BocchiBot/`;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sw-'));
 const ctx=await chromium.launchPersistentContext(dir,{args:['--autoplay-policy=no-user-gesture-required'],viewport:{width:1280,height:800}});
 log.browser=ctx.browser()?.version()??(await (await ctx.newPage()).evaluate(()=>navigator.userAgent));
 const errors=[];ctx.on('page',p=>p.on('pageerror',e=>errors.push(String(e))));
 const state=p=>p.evaluate(async()=>({controller:navigator.serviceWorker.controller?.scriptURL??null,caches:await caches.keys(),openings:openings.length}));
 const active=(p,f)=>p.waitForFunction(f,null,{timeout:30000});
 // 1 旧版
 let page=await ctx.newPage();await page.goto(url);await page.evaluate(()=>navigator.serviceWorker.ready);await active(page,()=>navigator.serviceWorker.controller);
 const a=await state(page);assert.equal(a.openings,116);assert.ok(a.caches.some(k=>k.endsWith('room-5')));ok('旧mainを保存',a);
 // 2 新版を置き、旧タブを開いたまま更新。新しいworkerは待機し、旧タブは旧版のまま
 root=newRoot;await page.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update()});
 await active(page,async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
 const b=await state(page);assert.ok(b.caches.some(k=>k.endsWith('room-5'))&&b.caches.some(k=>k.endsWith('room-11')));ok('更新中：旧タブは旧版のまま、新版が待機',b);
 // 3 旧タブをすべて閉じ、開き直す
 for(const p of ctx.pages())await p.close();page=await ctx.newPage();await page.waitForTimeout(1500);await page.goto(url);
 await active(page,()=>navigator.serviceWorker.controller);await active(page,async()=>(await caches.keys()).length===1);
 const c=await state(page);assert.equal(c.openings,466);assert.ok(c.caches[0].endsWith('room-11'));ok('開き直し：新版だけが残る',c);
 // 4 サーバーを止め、ネットも切って起動し直す
 await ctx.setOffline(true);await new Promise(r=>{server.closeAllConnections();server.close(r)});hits=0;
 for(const p of ctx.pages())await p.close();page=await ctx.newPage();await page.goto(url);assert.equal(await page.evaluate(()=>openings.length),466);
 ok('ネットを切って起動',{offline:await page.textContent('#offline')});
 // 5 新しい書き出しで再生（植木鉢、番号4）
 const play=async(seed,number,turns)=>{
  await page.click('#openSettings');await page.fill('#seed',seed);if(await page.isChecked('#shuffle'))await page.uncheck('#shuffle');await page.fill('#number',String(number));await page.click('#closeSettings');
  await page.evaluate(()=>{globalThis.seen={lips:new Set(),clauses:new Set(),leaf:0,now:[]};const h=c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=97)n=(n*31+d[i])|0;return n};
   globalThis.watch=setInterval(()=>{seen.lips.add(h(lips$));const s=document.querySelector('.speaking');if(s)seen.clauses.add(s.textContent);const t=document.getElementById('now').textContent;if(t&&seen.now.at(-1)!==t)seen.now.push(t);if(h(leaf$))seen.leaf++},80);});
  await page.click('#play');
  await page.waitForFunction(n=>Number(document.getElementById('stage').dataset.turns)>=n,turns,{timeout:90000});
  await page.waitForTimeout(1500);await page.screenshot({path:path.join(out,`offline-${number}.png`)});
  const r=await page.evaluate(()=>{clearInterval(watch);return {phase:document.getElementById('phase').textContent,turns:document.getElementById('stage').dataset.turns,lips:seen.lips.size,clauses:[...seen.clauses],leafFrames:seen.leaf,now:seen.now,audio:audio.state,time:audio.currentTime}});
  await page.click('#pause');await page.waitForFunction(()=>document.getElementById('phase').textContent==='一時停止中');await page.click('#pause');await page.waitForFunction(()=>document.getElementById('phase').textContent==='再生中');
  await page.click('#stop');return r};
 await page.evaluate(()=>{globalThis.lips$=document.getElementById('lips');globalThis.leaf$=document.getElementById('leaf')});
 const d=await play('うえきばち',4,2);assert.equal(d.phase,'再生中');assert.equal(d.audio,'running');assert.ok(d.lips>5&&d.leafFrames>3&&d.clauses.length>3&&d.time>3);assert.match(d.now[0],/^植木鉢/);ok('ネットなしで新しい書き出しを再生（字幕・下線・口・ページ・一時停止）',d);
 const e=await play('ひるねのあ',13,2);assert.match(e.now[0],/^昼寝/);assert.match(e.now.join(''),/せんべい/);ok('2つ目の書き出し（今回直した昼寝）',e);
 // 6 従来版：ネットなしで音声を再生する。音の出口の手前で波形を測る
 const old=await ctx.newPage();
 await old.addInitScript(()=>{globalThis.peak=0;const s=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){const d=this.buffer.getChannelData(0);for(let i=0;i<d.length;i+=7)peak=Math.max(peak,Math.abs(d[i]));globalThis.starts=(globalThis.starts||0)+1;return s.apply(this,a)}});
 await old.goto(url+'v14.html');await old.waitForFunction(()=>!document.getElementById('play').disabled,null,{timeout:60000});
 await old.fill('#seed','きょうは');await old.click('#play');
 await old.waitForFunction(()=>globalThis.starts>=2&&document.getElementById('history').value.length>10,null,{timeout:90000});await old.waitForTimeout(1500);
 const v=await old.evaluate(()=>({title:document.title,phase:document.getElementById('phase').textContent,now:document.getElementById('spoken').textContent,history:document.getElementById('history').value,starts,peak,audio:audio.state,time:audio.currentTime}));
 assert.equal(v.audio,'running');assert.ok(v.peak>.01&&v.time>1);await old.screenshot({path:path.join(out,'offline-v14.png')});await old.click('#stop');ok('ネットなしで従来版の音声を再生',v);
 assert.equal(hits,0);assert.deepEqual(errors,[]);ok('ページのエラー0、サーバーへの通信0',{});
 fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify(log,null,1)+'\n');await ctx.close();fs.rmSync(dir,{recursive:true,force:true});
})().catch(e=>{console.error(e);process.exit(1)});
