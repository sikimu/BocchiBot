// Node.js 24. Run with the unmodified 2021 NDL aozora_dataset.zip as argument.
const fs = require('node:fs'), path = require('node:path'), z = require('node:zlib');
const {createHash} = require('node:crypto'), assert = require('node:assert/strict');
const out = __dirname;
const lookup = require('./readings.cjs');
const {restore}=require('./vowels.cjs');
const zip = fs.readFileSync(process.argv[2]);
const sha256 = createHash('sha256').update(zip).digest('hex');
assert.equal(sha256, '8df5aa0722686cf6c9a2a87f4786ceb5453be8c7a7fe1259c457b1f261215500',
  'This reader only supports the verified NDL release listed in the report.');
// This specific archive uses local headers with known sizes and UTF-8 paths.
function* books() {
  for(let p=0; zip.readUInt32LE(p)===0x04034b50;){
    const n=zip.readUInt16LE(p+26), start=p+30+n+zip.readUInt16LE(p+28);
    const end=start+zip.readUInt32LE(p+18), f=zip.toString('utf8',p+30,p+30+n);
    if(f.endsWith('.txt')){
      let data=zip.subarray(start,end);
      if(zip.readUInt16LE(p+8)===8) data=z.inflateRawSync(data);
      assert.equal(z.crc32(data),zip.readUInt32LE(p+14));
      yield [f,data.toString('utf8')];
    }
    p=end;
  }
}
function tokens(block,digits){
  const v=[];
  for (const m of block.matchAll(/^([^\t\n\r]*)\t([^\t\n\r]*)\t([^\t\n\r]*)\r?$/gm)){
    if(m[3].startsWith('[')||m[1].startsWith('行番号:'))continue;
    v.push({text:m[1],y:m[2],type:m[3]});
  }
  // Require the reading to be reconstructed from the annotation rows.
  if(v.map(t=>t.y).join('').replace(/\s/g,'')!==digits.replace(/\s/g,'')) return null;
  const digitMap=[];
  v.forEach((t,i)=>{for (const c of t.y) if(/[0-9]/.test(c))digitMap.push(i)});
  return {v,digitMap};
}

const {normal,numeral,commonReading}=require('./common.cjs');
const neutral = new Set(('度 ど 度目 枚 円 圓 里 番 番目 畳 畳半 帖 帖半 条 段 台 倍 名 名様 代 代目 文 面 面相 列 語 号 号室 号車 号線 号機 字 行 秒 両 兩 輪 丈 例 列目 秒間 例目 両目 万 萬 万円 万圓 万石 万人 万年 万両 メートル センチ センチメートル グラム キロ キログラム キロメートル フラン ドル マイル ミリ メートル程 ばい まい えん ばん').split(' '));
const units1 = new Set(('室 点 通 句 刀 冊 寸 寸法師 戦 国 頭 滴 隊 艘 等 騎 節 種 策 升 巻 軒家 曲 色 朝 対 線 発 服 走 隻 組 章 束 歳 才 週 週間 週間目 週間後 週間程 周 周年 周忌 書 丁 丁目 挺 町 卓 通り 世紀 冊目 冊子').split(' '));
const oneOnly = new Set(('言 遍 ぺん 派 片 篇 泊 夕 羽 石 発 兵 艘 杯 ぱい ぽん ぴき 軒家 本松 軒屋 刀流 寸法師 ぱつ ぽ ぽんめ').split(' '));
const counter = new Map();
for (const [names,forms] of [
  ['本','ほん ぽん ぼん'],['匹 疋','ひき ぴき びき'],['杯','はい ぱい ばい'],
  ['歩','ほ ぽ ぽ'],['軒 間','けん けん げん'],['階','かい かい がい'],
  ['回','かい かい かい'],['個 箇','こ こ こ'],['分','ふん ぷん ぷん'],
  ['発','はつ ぱつ ぱつ'],['遍','へん ぺん べん'],['泊','はく ぱく ぱく']
]) for(const unit of names.split(' '))counter.set(unit,forms.split(' '));
function decide(r){
  const {num,src,joined,seg,unit,kana,tail,type,only}=r, n=Number(num);
  if(joined)return [null,'複数の注釈にまたがる'];
  if(type==='ひらがな' && num==='1' && ['いちど','いちどに','いちばん'].includes(src)
     &&src==='いち'+seg.slice(1)&&tail.startsWith(seg.slice(1)))return ['いち','ひらがな原文'];
  if(num!==seg||n>9999||String(n)!==num)return [null,'数値の形式'];
  const {src:canonical,stem,u,read}=numeral(n);
  // For a standalone number the supplied digits also cover 一〇 and 拾壱.
  if(only)return [read,'数字のみの行'];
  if(src!==canonical&&src!==num)return [null,'原表記が標準の数詞と異なる'];
  if(!tail||!kana||!tail.startsWith(kana)||!/^[ぁ-ゖー]+$/.test(kana))return [null,'後続の語を特定できない'];
  const hold=[null,'個別確認'];
  if(r.pre==='第'&&['歩','人','日','月'].includes(unit))return [null,'序数の個別確認'];
  if(!n)return unit==='時'&&kana==='じ'?['れい','時刻']:hold;
  const plain=[read,'基本数詞'];
  const short=(six=false)=>{
    if(!u&&n%100===0)return hold;
    if(!u)return [stem.slice(0,-1)+'っ','十の促音'];
    const q=({1:'いっ',6:six?'ろっ':null,8:'はっ'})[u];
    return q?[stem+q,'促音']:plain;
  };
  if(unit==='月'&&kana==='がつ'&&n<=12)
    return [({4:'し',7:'しち',9:'く'})[n]||read,'月名'];
  if(/^時(間|半|頃|過|前|後|限|台|分|ころ|ごろ|すぎ|まで|から|余|程|目|ちょ|を|に|す|まえ|ご|過ぎ|$)/.test(unit)&&kana.startsWith('じ')&&n<=99)
    return [stem+({4:'よ',7:'しち',9:'く'}[u]||(u?normal[u]:'')),'時刻・時間'];
  if(unit==='人'&&kana==='にん'&&n>=3)return [u===4?stem+'よ':read,'人数'];
  if(/^年/.test(unit)&&kana.startsWith('ねん'))return [u===4?stem+'よ':read,'年'];
  if(unit==='日'&&kana==='にち'){
    if(n>10&&n<32&&![14,20,24].includes(n))return [({17:'じゅーしち',19:'じゅーく',27:'にじゅーしち',29:'にじゅーく'})[n]||read,'日'];
    return hold;
  }
  if(unit==='日'&&kana==='か'&&[14,24].includes(n))return [stem+'よっ','日付'];
  if(unit==='日中'&&kana==='にちじゅー'&&n===1)return plain;
  if(unit==='歳'||unit==='才'){if(n===20||kana!=='さい')return hold; return short()}
  if(counter.has(unit)){
    const [base,p,b]=counter.get(unit);
    if(n%100===0)return hold;
    if(unit==='分'&&['ぶん','ぶ'].includes(kana))return n===1&&kana==='ぶん'?hold:plain;
    if(unit==='歩'&&u===3&&kana==='ぽ')return plain;
    const expected=[0,1,6,8].includes(u)?p:u===3?b:base;
    if(kana!==expected){
      if(u===8&&kana===base&&base!==p)return plain;
      if(u===4&&unit==='分'&&kana==='ぷん')return plain;
      if(u===3&&kana===base&&['階','軒','間'].includes(unit))return plain;
      return hold;
    }
    return short(true);
  }
  if(['か月','カ月','ヶ月','箇月','ヵ月','か所','ヵ所','カ所','ヶ所','箇所'].includes(unit)&&kana.startsWith('か'))return short(true);
  if(unit==='尺'&&['しゃく','じゃく'].includes(kana))return kana==='じゃく'?plain:short();
  if(n===1&&oneOnly.has(unit)&&(!/^[ぁ-ゖ]+$/.test(unit)||unit===kana))return [(['言','羽'].includes(unit)?'いち':'いっ'),'一の個別読み'];
  if(['ひき','びき','ぴき','ほん','ぼん','ぽん'].includes(unit)&&unit===kana){
    const mode=[0,1,6,8].includes(u)?'ぴぽ':u===3?'びぼ':'ひほ';
    if(mode.includes(kana[0]))return short(true);
  }
  if(unit==='銭'&&kana==='せん')return short();
  if(unit==='寸'&&kana==='すん')return short();
  if(unit==='千'&&kana==='せん'&&n<=9&&n!==1)return n===8?['はっ','八千']:plain;
  if(unit==='千'&&kana==='ぜん'&&n===3)return plain;
  if(unit==='角'&&kana==='かく'&&n===4)return ['し','四角'];
  if(unit==='角'&&kana==='かく'&&n===3)return plain;
  if(unit==='夜'&&kana==='や'&&n===1)return plain;
  if(n===1&&['城','流','事','軍','大','合'].includes(unit))return plain;
  if(n===1&&['服','子','将'].includes(unit)&&['ぷく','し','しょー'].includes(kana))return ['いっ','一の個別読み'];
  if(unit==='重'&&kana==='じゅー'&&n>=2&&n<=3)return plain;
  if(unit==='条院'&&n===6&&kana==='じょーいん')return plain;
  if(['の','は','を','と','に','で','も','が','だ'].includes(unit)&&r.pre==='第')return plain;
  if(unit==='つ'&&kana==='つ'&&n<=9)return [[null,'ひと','ふた','みっ','よっ','いつ','むっ','なな','やっ','ここの'][n],'つ'];
  if(unit==='度'&&!['ど','どめ'].includes(kana))return hold;
  if(unit==='度目'&&kana!=='どめ')return hold;
  if(unit==='条'&&n===4)return hold;
  if(unit==='畳'&&n===4)return hold;
  if(unit==='名'&&kana!=='めい')return hold;
  if(n===1&&['キロ','キロメートル','キログラム','センチ','センチメートル'].includes(unit))return hold;
  if(neutral.has(unit))return plain;
  if(units1.has(unit)&&n<100){
    if(n===1&&['戦','室','頭','刀','隊','通','週','週間','週間後','週間目','週間程','周','周忌','周年','点','滴','等','町','丁','丁目','挺','句','曲','騎','国','巻','世紀','色','束','対','節','策','冊','種','線','書','隻','章','朝','卓','升','通り','冊目','冊子'].includes(unit))return short();
    if(n===1)return hold;
    if(['週間','週','冊','世紀','点','頭','通','等','戦','隻'].includes(unit))return short();
  }
  return hold;
}

function* occurrences(annot,y,only){
      assert(annot);
      const {v,digitMap}=annot;
      let d=0;
      for(const m of y.matchAll(/([0-9]+)([ぁ-ゖー]*)/g)){
        const [,num,tail]=m, key=num+tail.slice(0,3), i=digitMap[d], j=digitMap[d+num.length-1];
        d+=num.length;
        const src=v.slice(i,j+1).map(t=>t.text).join('');
        const prev=v[i-1], next=v[j+1];
        yield {num,key,tail,src,joined:i!==j,only,
          pos:m.index,seg:v[i].y,lastSeg:v[j].y,type:v[i].type,pre:prev?.text||'',unit:next?.text||'',kana:next?.y||'',
          example:y.slice(Math.max(0,m.index-9),m.index+num.length+10)};
      }

}

function reading(r){
  const result=decide(r);
  const [v,why,replacement]=result[0]?result:(lookup(r)||commonReading(r)||result);
  if(!v)return [null,why];
  if(v.endsWith('っ')&&!/^[かきくけこさしすせそたちつてとぱぴぷぺぽ]/.test(r.tail))return [null,'促音と後続の不一致'];
  if(r.kana==='たん'&&r.unit==='段')return [null,'段の読み'];
  return [v,why,replacement||''];
}
const info={books:0,rows:0,numericRows:0,numbers:0,decided:0,convertedRows:0,accepted:0,
  numberOnlyRows:0,gaps:0,excluded:{},chars:0,segments:0};
const audit=new Map();
const vowels=new Map(),particles=new Map();
function recordChange(table,t,from,to){
  const id=[t.type,t.text,from,to],key=JSON.stringify(id);
  if(!table.has(key))table.set(key,{id,n:0});
  table.get(key).n++;
}
const recordVowel=(t,value)=>recordChange(vowels,t,t.y,value);
const recordParticle=(t,from,to)=>recordChange(particles,t,from,to);
const outfile=name=>path.join(out,name);
const writer=fs.openSync(outfile('sections.jsonl'),'w');
const review=fs.openSync(outfile('excluded.tsv'),'w');
fs.writeSync(review,'作品パス\t元行番号\t理由\n');
function normalize(y){
  // Preserve commas and sentence breaks.
  let text=y.normalize('NFC').replace(/\s+/g,'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
    .replace(/[ゐゑ]/g,c=>c==='ゐ'?'い':'え')
    .replace(/[！？!?]+/g,'。').replace(/[，,]/g,'、')
    .replace(/[「」『』“”‘’（）()〈〉《》【】]/g,'')
    .replace(/[‥…―—・]+|[-.]{2,}/g,'、')
    .replace(/[。、]+/g,s=>s.includes('。')?'。':'、').replace(/^[、。]+/,'');
  if(/[^\u3041-\u3096ー。、]/u.test(text))return [null,'対象外の文字'];
  if(!/[ぁ-ゖ]/u.test(text))return [null,'かななし'];
  if(/^[ぁぃぅぇぉゃゅょゎっー]/.test(text))return [null,'先頭が小書き・長音'];
  return [text];
}
for (const [file,body] of books()){
  info.books++;
  const [,author,title]=file.split('/');
  let start=0,last=0,content='',converted=0,occ=0,buffer='',log='',closes=false;
  function flush(){
    if(content){
      const text=closes?content.replace(/[。、]*$/,'。'):content.replace(/、$/,'。');
      assert.equal(last-start+1,occ);
      buffer+=JSON.stringify({file,author,title,start,end:last,converted,text})+'\n';
      info.segments++;info.chars+=text.length;
    }
    start=0;content='';converted=0;occ=0;closes=false;
  }
  for(const block of body.split(/^行番号: /m).slice(1)){
    const row=Number(block.match(/^(\d+)/)[1]);
    let y=block.match(/^\t([^\t\n\r]*)\t\[入力 読み\]/m)[1];
    const originalReading=y;
    const only=/^\s*\d+(?:\s+\d+)*\s*$/.test(y);
    if(last&&row!==last+1){info.gaps++;flush()}
    else if(only)flush(); // Keep the section boundary before a chapter number.
    last=row;
    info.rows++;
    let reason='',count=0;
    const annot=/[0-9ーわえ]/.test(y)?tokens(block,y):null;
    const spelled=restore(y,annot,recordVowel,recordParticle);
    if(/\d/.test(y)){
      info.numericRows++;
      let i=0,y2='';
      for(const x of occurrences(annot,y,only)){
        info.numbers++;count++;
        const [rawKana,why,replacement='']=reading(x);
        const kana=rawKana?.replaceAll('ー','う')||null;
        const id=[x.num,x.src,x.seg,x.pre==='第'?'第':'',x.unit,x.kana,x.only,why,kana];
        const key=JSON.stringify(id);
        if(!audit.has(key))audit.set(key,{id,n:0,example:[x.example,author,title,row,replacement]});
        audit.get(key).n++;
        if(!kana)reason||=why;
        else info.decided++;
        y2+=spelled.slice(i,x.pos)+(kana||x.num)+replacement;
        i=x.pos+x.num.length+(replacement?x.kana.length:0);
      }
      y=y2+spelled.slice(i);
      if(only)y=y.trim().replace(/\s+/g,'、')+'。';
    }else y=spelled;
    const [line,problem]=reason?[null,reason]:normalize(y);
    if(!line){
      info.excluded[problem]=(info.excluded[problem]||0)+1;
      log+=file+'\t'+row+'\t'+problem+'\n';
      last=row-1;flush();last=row;
      continue;
    }
    if(!content)start=row;
    if(only)info.numberOnlyRows++;
    if(count){info.convertedRows++;converted+=count}
    // Distinguish the particle after a quote from a reply beginning 「は、…」.
    const restoredWa=closes&&line.startsWith('は、')&&originalReading.match(/[ぁ-ゖァ-ヶ]/)?.[0]==='わ';
    if(closes&&!restoredWa&&!/^(と|って|など|だと|を|が|の|に|で|わ、)/.test(line))
      content=content.replace(/[。、]*$/,'。');
    closes=/[」』）】]$/.test(y.trim())&&!line.endsWith('。');
    content+=line;occ++;
    info.accepted++;
  }
  flush();
  fs.writeSync(writer,buffer);fs.writeSync(review,log);
}
fs.closeSync(writer);fs.closeSync(review);
assert.deepEqual([info.books,info.rows,info.numericRows,info.numbers],[1944,1537290,151376,187675]);
assert.equal(info.rows,info.accepted+Object.values(info.excluded).reduce((s,n)=>s+n,0));
const cell=x=>{const s=String(x);return '"'+(/^\s*[-+@=]/.test(s)?"'":"")+s.replaceAll('"','""')+'"'};
for(const [name,table] of [['vowels',vowels],['particles',particles]]){
  const rows=[['種別','元表記','元の読み','変換後','出現数'],
    ...[...table.values()].sort((a,b)=>b.n-a.n).map(({id,n})=>[...id,n])];
  fs.writeFileSync(outfile(name+'.csv'),'\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n');
}
const header=['数字','元表記','元注釈の読み','直前の第','次の語','次の読み','数字のみの行','判定','数字部分の読み','出現数','読み欄の例','作者','作品','元行番号','後続の置換'];
for(const [name,ok] of [['dictionary',true],['pending',false]]){
  const items=[...audit.values()].filter(x=>!!x.id.at(-1)===ok).sort((a,b)=>b.n-a.n);
  info[name]=items.length;
  const lines=[header,...items.map(x=>[...x.id,x.n,...x.example])];
  fs.writeFileSync(outfile(name+'.csv'),'\ufeff'+lines.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n');
}
fs.writeFileSync(outfile('counts.json'),JSON.stringify({sha256,...info},null,2)+'\n');
console.log(info);
