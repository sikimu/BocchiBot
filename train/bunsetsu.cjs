// Extract reading units, sentence openings, pairs and triples from the NDL ZIP.
const fs=require('node:fs'),z=require('node:zlib'),crypto=require('node:crypto');
const {restore}=require('../raw/ndl-bocchi/vowels.cjs');
const archive=fs.readFileSync(process.argv[2]);
const summary=require('../raw/ndl-bocchi/summary.json');
if(crypto.createHash('sha256').update(archive).digest('hex')!==summary.stage.sha256)
  throw Error('Expected the original NDL aozora_dataset.zip');
const ids=new Map(),words=[],freq=[],pairs=new Map(),openings=[];
// Keep the sequence for a second pass over just the retained words. Negative
// markers separate sentences and discarded readings. Never join across them.
const blocks=[];
let offset=0;
function record(id){
  if(!offset)blocks.push(new Int32Array(1<<20));
  blocks.at(-1)[offset++]=id;
  if(offset===blocks.at(-1).length)offset=0;
}
function collect(text){
  let prev=-1,first=true;
  for(const word of text.normalize('NFC').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
      .replace(/[ゐゑ]/g,c=>c==='ゐ'?'い':'え').replace(/[！？!?。]+/g,'。 ')
      .replace(/[、，,]+/g,'、 ').replace(/[「」『』“”‘’（）()〈〉《》【】]/g,' ')
      .trim().split(/\s+/)){
    if(!/^[あ-ちつ-もやゆよら-ろわん][ぁ-ゖー]{0,11}[。、]?$/u.test(word)){
      prev=-1;
      first=word.endsWith('。');
      continue;
    }
    let id=ids.get(word);
    if(id===undefined){
      id=words.length;
      words.push(word);
      ids.set(word,id);
      freq.push(0);
      openings.push(0);
    }
    freq[id]++;
    if(first)openings[id]++;
    if(prev<0)record(-1);
    record(id);
    if(prev>=0){
      const key=prev*0x4000000+id;
      pairs.set(key,(pairs.get(key)||0)+1);
    }
    prev=word.endsWith('。')?-1:id;
    first=prev<0;
  }
}
for(let p=0;archive.readUInt32LE(p)===0x04034b50;){
  const n=archive.readUInt16LE(p+26),start=p+30+n+archive.readUInt16LE(p+28);
  const end=start+archive.readUInt32LE(p+18);
  if(archive.toString('utf8',p+30,p+30+n).endsWith('.txt')){
    const body=z.inflateRawSync(archive.subarray(start,end)).toString('utf8');
    for(const block of body.split(/^行番号: /m).slice(1)){
      let y=block.match(/^\t([^\t\n\r]*)\t\[入力 読み\]/m)[1];
      if(/[ーわえ]/.test(y)){
        const v=[];
        for(const m of block.matchAll(/^([^\t\n\r]*)\t([^\t\n\r]*)\t([^\t\n\r]*)\r?$/gm)){
          if(!m[3].startsWith('['))v.push({text:m[1],y:m[2],type:m[3]});
        }
        if(v.map(t=>t.y).join('').replace(/\s/g,'')===y.replace(/\s/g,''))y=restore(y,{v});
      }
      collect(y);
    }
  }
  p=end;
}
const list=Array.from(words.keys()).filter(i=>freq[i]>=12).sort((a,b)=>freq[b]-freq[a]).slice(0,65535);
const index=new Map(list.map((id,i)=>[id,i]));
const entries=list.map(i=>[words[i],freq[i],[]]);
for(const [key,count] of pairs){
  if(count<3)continue;
  const left=index.get(Math.floor(key/0x4000000)),right=index.get(key%0x4000000);
  if(left!==undefined&&right!==undefined)entries[left][2].push([right,count]);
}
console.log(words.length,pairs.size,entries.length,entries.reduce((s,e)=>s+e[2].length,0));
pairs.clear();
const retained=new Int32Array(words.length).fill(-1);
list.forEach((id,i)=>{retained[id]=i});
// A frequent triple necessarily contains two frequent pairs. Skipping
// everything else keeps the counter small on the 58M-character corpus.
const known=new Set(),triples=new Map();
entries.forEach(([,,edges],i)=>{
  for(const [j] of edges)known.add(i*65536+j);
});
if(offset)blocks[blocks.length-1]=blocks.at(-1).subarray(0,offset);
let prev=-1,pair=-1;
for(const block of blocks){
  for(const raw of block){
    const id=raw<0?-1:retained[raw];
    const next=prev*65536+id;
    if(id>=0&&known.has(next)){
      if(pair>=0){
        const key=pair*65536+id;
        triples.set(key,(triples.get(key)||0)+1);
      }
      pair=next;
    }else pair=-1;
    prev=id;
  }
}
// Each reading ends with a high bit. Store log frequencies and 16-bit word IDs.
// A script also works under file://, where fetch cannot read a sidecar file.
const alphabet=summary.alphabet,bytes=[];
const logCount=n=>Math.round(12*Math.log2(n));
for(const [word,count,edges] of entries){
  for(const c of word){
    const id=alphabet.indexOf(c);
    if(id<0)throw Error('Unknown character '+c);
    bytes.push(id);
  }
  bytes[bytes.length-1]|=128;
  bytes.push(logCount(count),edges.length&255,edges.length>>8);
  for(const [to,n] of edges)bytes.push(to&255,to>>8,logCount(n));
}
const encoded=Buffer.from(bytes).toString('base64');
const extra=list.map(id=>openings[id]?1+logCount(openings[id]):0);
const continuations=new Map();
for(const [key,count] of triples){
  if(count<3)continue;
  const pair=Math.floor(key/65536);
  if(!continuations.has(pair))continuations.set(pair,[]);
  continuations.get(pair).push([key%65536,count]);
}
for(const [pair,choices] of continuations){
  extra.push(pair&255,(pair>>>8)&255,(pair>>>16)&255,pair>>>24,choices.length&255,choices.length>>8);
  for(const [id,n] of choices)extra.push(id&255,id>>8,logCount(n));
}
console.log('contexts',continuations.size,'triples',(extra.length-list.length-6*continuations.size)/3);
const topics=topicLinks();
fs.writeFileSync(process.argv[3], '// Generated by train/bunsetsu.cjs\nself.kanaPhrases='+JSON.stringify([alphabet,encoded])+';\n'+
  'self.kanaPhrases.push("'+Buffer.from(extra).toString('base64')+'");\n'+
  'self.kanaPhrases.push('+JSON.stringify(topics)+');\n');

// Approximate noun stems by looking for more than one case particle.
// Retain only stems usable in a new sentence, not arbitrary kana substrings.
function topicLinks(){
  const forms=new Map();
  for(const [unit] of entries){
    const m=unit.match(/^(.{2,})([はがをのにもへ])$/);
    if(!m)continue;
    if(!forms.has(m[1]))forms.set(m[1],new Set());
    forms.get(m[1]).add(m[2]);
  }
  const stop=new Set('これ それ あれ どれ ここ そこ あそこ どこ こちら そちら あちら こっち そっち あっち だれ なに こと もの とき ところ よう ため まま うち ほう くらい ほど わけ はず ばかり いま わたし わたくし ぼく おれ じぶん かれ かのじょ あなた おまえ きみ ひと ひとつ ひとり なん ある いる する なる した いた ない いう そう どう こう その この あの どの それら'.split(' '));
  const stems=[...forms.keys()].filter(s=>{
    const particles=[...forms.get(s)];
    if(stop.has(s)||particles.length<2||!/[がを]/.test(particles.join('')))return false;
    const attached=particles.reduce((n,p)=>n+freq[ids.get(s+p)],0);
    return !(freq[ids.get(s)]>attached)&&['は','が','の'].some(p=>openings[ids.get(s+p)]>=3);
  });
  const index=new Map(stems.map((s,i)=>[s,i]));
  const stem=words.map(w=>index.get(w.replace(/(?:から|には|では|[はがをのにもへ])、?$/,''))??-1);
  const occurrences=new Uint32Array(stems.length),pairs=new Map();
  const window=[];
  for(const block of blocks){
    for(const raw of block){
      if(raw<0){window.length=0;continue}
      const id=stem[raw];
      if(id>=0){
        occurrences[id]++;
        for(const other of window){
          if(other<0||other===id)continue;
          const key=Math.min(id,other)*stems.length+Math.max(id,other);
          pairs.set(key,(pairs.get(key)||0)+1);
        }
      }
      window.push(id);
      if(window.length>8)window.shift();
    }
  }
  // Cosine normalization with smoothing reduces the advantage of ubiquitous
  // words and of pairs seen only in a handful of sentences.
  const links=stems.map(()=>[]);
  for(const [key,count] of pairs){
    if(count<5)continue;
    const a=Math.floor(key/stems.length),b=key%stems.length;
    const score=count/Math.sqrt((occurrences[a]+100)*(occurrences[b]+100));
    if(score<.009)continue;
    links[a].push([b,score]);
    links[b].push([a,score]);
  }
  console.log('topics',stems.length);
  return Object.fromEntries(stems.map((s,i)=>[s,links[i].sort((a,b)=>b[1]-a[1])
    .slice(0,5).map(([id])=>stems[id])]));
}
