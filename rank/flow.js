'use strict';
// A sentence is the unit of selection. Only the winner enters short-term memory.
const Flow=(()=>{
  const {register}=typeof module==='undefined'?Narration:require('./plan.js');
  const cases=['が','の','を','は','には','に','から','へ'];
  const vague=/^(?:あれ|これ|それ|もの|ところ|こと|とき|わけ|ため|まま|なか|うえ|した|ほう|まえ|あと|いま|ころ|よう|くらい|ひと|なに|どこ|ここ|そこ|あそこ|だれ|ほか|ひとつ|じぶん|おなじ|すべて|ばあい|とおり|みんな|はず|あいだ|あたり|まわり|はじめ|つもり|はなし|せい|つぎ|むこう|いちど|いつ|どう)$/;
  const pronoun=/^(?:わたし|ぼく|おれ|わたくし|かのじょ|かれ|かれら|あなた|きみ|ふたり)$/;
  const empty=/^(?:こう|そう|どう|ただ|もう|その|あの|この|どの|なにか|なんの|どんな|そんな|こんな|また|すこし|やはり|まだ|すぐ|もちろん|ちょっと|まったく)$/;
  const question=/(?:です|ます|でしょう|ました|でした|ません)か$/;
  const inanimate=/^(?:あめ|ゆき|かぜ|そら|つき|ほし|もり|やま|くも|はな|なみ|ひかり|うみ|ゆめ|まど|あかり|おと|こえ|かお|とびら|よる|ふゆ|あさ)$/;
  const speech=/(?:いいました|いった|こたえた|こたえました|わらった|はなした|おもった|おもいます|きがついた|きがつきました|ください|ごらんなさい)。$/;
  // Loose associations, never text templates. Every proposed opening also
  // has to pass the packed dictionary's start-count and continuation checks.
  const neighbours=new Map();
  for(const row of [
    'そら くも かぜ あおぞら ひかり とり','そら よぞら よる つき ほし ひかり やみ',
    'よる あかり まど へや そと しずけさ','まど かぜ そと にわ ひかり あさ',
    'あめ かぜ くも おと まど','ゆき ふゆ やま','やま もり みち かぜ とり',
    'とり はね こえ もり あさ','はる さくら はな えだ にわ','にわ はな とり ねこ いぬ',
    'うみ なみ ふね かぜ うみべ すな はま','かわ みず おと はし きし ふね',
    'みち まち いえ あしおと ひとびと','いえ へや とびら あしおと こえ',
    'こども はは こえ て かお','こえ ことば め かお みみ','こころ ゆめ おもいで むかし',
    'あさ きょう きのう ひる あした','よる ゆうがた まち あかり','あき かぜ はっぱ つき',
    'ふたり しんし おとこ こえ あしおと','おんな こえ こども かお','いぬ ねこ いえ そと'
  ]){
    const group=row.split(' ');
    for(const name of group){
      if(!neighbours.has(name))neighbours.set(name,new Set());
      for(const other of group)if(name!==other)neighbours.get(name).add(other);
    }
  }
  const scenes=[...neighbours.keys()];
  const dictionaries=new WeakMap();
  // The speaker can tokenize e.g. そらはあおく as そら / はあ / おく.
  // Keep display offsets and give only the voice the known particle reading.
  function spokenUnit(word,index,parts){
    const stem=word.replace(/[。、]$/,'');
    const prev=parts?.[index-1]||'',next=parts?.[index+1]||'';
    const particle=stem.endsWith('は')&&stem.length>1&&
      !/^(?:はは|このは|あげは|いろは|ままはは|は{4,}|[あわ]は+)$/.test(stem);
    let sound=particle?stem.slice(0,-1)+'わ':stem;
    if(/^はは(?:わ|おや|うえ|かた|ぎみ|から|には|[のをがにとへもで])/.test(sound)||
      stem==='はは'&&/^へ[。、の]/.test(next))sound='ハハ'+sound.slice(2);
    // The dictionary normally groups a destination with its particle.
    // A backward split can instead give えき / へ。 or まち / への / みち.
    // Leave a lone へ alone: it may start a verb such as へ / らす.
    const he=stem.match(/へ(?:とも|でも|[はのもとか])?$/);
    if(he&&(he.index>0||prev&&/^(?:へ[。、]|への)$/.test(word))){
      const left=stem.slice(0,he.index)||prev;
      if(!/[へ。、]$|^[えあふて]$/.test(left))
        sound=sound.slice(0,he.index)+'え'+sound.slice(he.index+1);
    }
    // Adjacent particles can cause LexiBit to read the noun へや as エヤ,
    // or to split へやえはいった into へや / え / は(ワ) / いった.
    if(prev.endsWith('は')&&(stem==='へや'&&next.startsWith('へ')||stem.startsWith('へやへ')))
      sound='ヘヤ'+sound.slice(2);
    if(prev.endsWith('へ')&&/^はいっ/.test(stem))sound='ハ'+sound.slice(1);
    return sound+word.slice(stem.length);
  }
  // Prefer another entire candidate to deleting letters from real words.
  function overlap(left,right){
    if(!left||!right||/[。、]$/.test(left))return 0;
    if(left.length>=2&&right.startsWith(left.slice(-2)))return 4;
    if(left.at(-1)!==right[0]||'あいうえおはん'.includes(right[0]))return 0;
    return 2;
  }
  function generator(dict,seed,rng){
    const {words,ids,startCount,frequency,following,hasNext,triple,hasContext}=dict;
    // These caches hold dictionary facts only. Histories and RNGs stay private.
    if(!dictionaries.has(dict))dictionaries.set(dict,{tags:[],forms:new Map(),menus:new Map()});
    const {tags,forms,menus}=dictionaries.get(dict),recent=[],spoken=[];
    const noise=()=>-Math.log(-Math.log(Math.max(1e-12,rng())));
    function tag(id){
      if(tags[id])return tags[id];
      const word=words[id],stem=word.replace(/[。、]$/,'');
      const m=stem.match(/^(.+?)(には|から|[をがはのへにも])$/);
      const root=m?.[1]||'',part=m?.[2]||'';
      const noun=root&&!vague.test(root)&&root!=='きゅう'&&(neighbours.has(root)||pronoun.test(root)||
        root.length>=2&&ids.has(root+'の')&&ids.has(root+'が')&&ids.has(root+'を'))?root:'';
      return tags[id]={id,word,stem,part,noun,style:register(word),end:word.endsWith('。'),live:hasNext(id),
        comma:word.endsWith('、'),generic:empty.test(stem)||vague.test(root),count:frequency(id)};
    }
    function read(text){
      const path=[];
      for(let end=text.length;end&&path.length<12;){
        let i=Math.max(0,end-13);
        while(i<end&&!ids.has(text.slice(i,end)))i++;
        if(i===end)break;
        path.unshift(tag(ids.get(text.slice(i,end))));
        end=i;
      }
      return path;
    }
    // Use the committed segments verbatim. Only unsegmented user input
    // needs a best-effort split when the voice worker asks for a reading.
    let committed=null;
    function describe(text){
      const parts=[];
      let end=text.length;
      if(committed&&text.endsWith(committed.text)){
        for(const t of committed.path.slice().reverse()){
          if(!text.endsWith(t.word,end))break;
          parts.unshift(t.word);
          end-=t.word.length;
        }
      }
      while(end){
        let i=Math.max(0,end-13);
        while(i<end&&!ids.has(text.slice(i,end)))i++;
        if(i===end)i--;
        parts.unshift(text.slice(i,end));
        end=i;
      }
      return {parts,reading:parts.map(spokenUnit).join('')};
    }
    function variants(name){
      if(!forms.has(name))forms.set(name,cases.map(c=>ids.get(name+c))
        .filter(id=>id!=null&&startCount(id)>=3&&hasNext(id)));
      return forms.get(name);
    }
    let style=0;
    function remember(text,path){
      style=style||register(text);
      const topics=new Set(path.map(t=>t.noun).filter(Boolean));
      // For an unknown compound, keep the visible noun, not its case proxy.
      if(!topics.size){
        for(const name of scenes)if(name.length>=2&&cases.some(c=>text.includes(name+c)))topics.add(name);
      }
      recent.push({text,topics,opening:path[0]?.stem,actions:actions(path)});
      if(recent.length>6)recent.shift();
      spoken.push(text);
      if(spoken.length>48)spoken.shift();
    }
    function actions(path){
      // Match adjacent inflections (さいた / さいて) without equating
      // short auxiliaries or dropping any characters from the output.
      return path.filter(t=>!t.noun&&t.stem.length>=3&&/[ただてで]$/.test(t.stem))
        .map(t=>t.stem.slice(0,-1));
    }
    const sentences=seed.split('。');
    let prompt=sentences.pop();
    for(const s of sentences.slice(-6))if(s)remember(s+'。',read(s));
    function context(){
      const links=new Map();
      function link(name,value){
        if(name){
          const old=links.get(name)||0;
          links.set(name,Math.min(1.85,Math.max(old,value)+.32*Math.min(old,value)));
        }
      }
      for(let age=0;age<3&&age<recent.length;age++){
        for(const name of recent.at(-1-age).topics){
          const weakTopic=/^(?:こえ|おと|いろ|ひかり|かお|め|あたま|て)$/.test(name);
          const weight=[1,.85,.55][age]*(weakTopic&&recent.at(-1-age).topics.size>1 ? .45 : 1);
          link(name,weight*1.27);
          for(const other of neighbours.get(name)||[])link(other,weight);
          // Discover related nouns even for subjects outside the small
          // association list, e.g. from Xの Yが and Xには Yが.
          for(const part of ['の','には']){
            for(const [id] of following(ids.get(name+part)).slice(0,8)){
              const t=tag(id);
              if(t.noun&&!pronoun.test(t.noun)&&t.part==='が')link(t.noun,weight*1.1);
            }
          }
        }
      }
      return links;
    }
    function openings(links){
      const pool=new Map();
      function add(id,prior){
        if(id==null||startCount(id)<3||!hasNext(id))return;
        const t=tag(id);
        let score=prior+.2*Math.log(Math.min(150,startCount(id)));
        if(recent.slice(-4).some(s=>s.opening===t.stem))score-=4;
        if(t.noun&&recent.length>=2&&recent.slice(-2).every(s=>s.topics.has(t.noun)))score-=3;
        if(t.part==='が'||t.part==='の'||t.part==='には'||t.part==='を')score+=1;
        if(t.part==='に'||t.part==='から')score-=1.4;
        if(pronoun.test(t.noun)&&t.part==='は')score+=1;
        pool.set(id,Math.max(pool.get(id)??-Infinity,score));
      }
      for(const [name,v] of links)for(const id of variants(name))add(id,v*2);
      for(const w of ['やがて','ふと','すると、','しばらく','そこへ','そして','それから','いつのまにか',
        'もう','その','とおくで','どこからか','とつぜん','しずかに','ひとりの','わたしは','かれは','あたりは'])
        add(ids.get(w),0);
      // Allow a change of scene even if all the remembered words were generic.
      for(let i=0;i<6;i++){
        const name=scenes[Math.floor(rng()*scenes.length)];
        for(const id of variants(name))add(id,-.8);
      }
      return [...pool].map(([id,v])=>({id,v:v+noise()})).sort((a,b)=>b.v-a.v).slice(0,22);
    }
    // Store static scores separately from sampling and sentence constraints.
    function menu(last,before){
      if(before&&!hasContext(before.id,last.id))before=null;
      const key=(before?before.id+1:0)*65536+last.id;
      if(menus.has(key))return menus.get(key);
      const list=following(last.id,before?.id),items=[];
      for(const [id,count] of list){
        const t=tag(id);
        if(!t.end&&!t.live)continue;
        const support=before?triple(before.id,last.id,id):0;
        const fit=Math.log(count/list[0][1]);
        const prior=fit-.18*Math.log(t.count/1000)+(support?1:0)-(t.generic ? .65 : 0);
        items.push({t,fit,support,prior});
        if(items.length===16)break;
      }
      if(menus.size>=1024)menus.delete(menus.keys().next().value);
      menus.set(key,items);
      return items;
    }
    const weights=new Float64Array(16);
    function pick(path,text,target,preferEnd){
      const last=path.at(-1),before=path.at(-2);
      const choices=menu(last,before);
      let total=0;
      for(let i=0;i<choices.length;i++){
        const item=choices[i];
        weights[i]=total;
        const {t,support}=item,n=text.length+t.stem.length;
        if(path.includes(t)||t.stem.length>=3&&text.includes(t.stem))continue;
        let score=item.prior;
        if(t.part&&last.part===t.part&&/[はをが]/.test(t.part))continue;
        if(t.end){
          if(style&&t.style&&style!==t.style)score-=6;
          score+=Math.min(3,(n-target)*.15+1.35);
          if(support&&n>=7)score+=.9;
          if(preferEnd&&n>=7)score+=1.4;
          if(n<6)score-=2;
        }else{
          if(n>target)score-=Math.min(3,(n-target)*.2);
          if(t.comma)score-=.7;
        }
        total+=Math.exp(score/(preferEnd ? .46 : .84));
        weights[i]=total;
      }
      const threshold=rng()*total;
      for(let i=0;i<choices.length;i++)if(weights[i]>threshold)return choices[i];
    }
    function draft(text,path,target,links,preferEnd){
      let evidence=0,steps=0,penalty=0,weak=0;
      for(;steps<10&&text.length<42;){
        const option=pick(path,text,target,preferEnd);
        if(!option)return;
        const {t,fit,support}=option;
        steps++;
        penalty+=overlap(text,t.word);
        evidence+=fit*.7+(support?1.8:0);
        if(path.length>=2&&!support){
          penalty+=.5+.7*weak++;
          if(t.generic||t.count>12000&&!t.end)penalty+=.6;
        }
        if(path.at(-1).comma&&/^(?:いた|いる|きた|いった|なる|なって|なった|あった|しまった|みた|くる|おいた)。?$/.test(t.word))penalty+=4;
        if(path.at(-1).comma&&t.end)penalty+=2;
        path.push(t);text+=t.word;
        if(!t.end)continue;
        const n=text.length-1;
        const tone=register(text);
        if(style&&tone&&style!==tone)penalty+=12;
        if(!style&&t.style===1)penalty+=1.2;
        if(!t.style)penalty+=1;
        if(path.some(x=>inanimate.test(x.noun)&&/^(が|は)$/.test(x.part))&&
          (speech.test(text)||/(?:みあげ|みまわ|みつめ|おもっ|きいて|ながめ|すわっ|ふりむ|あるい|しんじ)/.test(text)))penalty+=6;
        if(/(?:てくれ|わらった|いった|いいました)。$/.test(text)&&path.at(-2).stem.endsWith('ながら'))penalty+=2;
        if(/た。$/.test(text)&&/^あした/.test(text))penalty+=4;
        if(/^(?:かおをし|かおには|くものす|はなから|かぜをきって|とりのこえをかけ)/.test(text))penalty+=3;
        if(/はなの(?:さき|あな)|はなを(?:ならし|かんで)/.test(text)&&links.has('さくら'))penalty+=5;
        if(/(?:おとこ|おんな|ひとり|こども)が(?:ある|あります|あった)。$/.test(text))penalty+=4;
        if(/(?:なかへ|のほうへ|へやへ|そとへ)でて/.test(text)&&recent.at(-1)?.text.includes('でて'))penalty+=2;
        if(/^(?:わたし|ぼく|かれ|あなた)にとって/.test(text))penalty+=1.7;
        if(/^とりのこえ/.test(text)&&!/(?:きこえ|ひび|した。|する。)/.test(text))penalty+=3;
        if(/^(?:きょう|きのう|あした)/.test(text)&&recent.some(s=>/^(?:きょう|きのう|あした)/.test(s.text)))penalty+=2;
        if(/^(?:あさ|よる|ひる|あした|きょう|きのう)に(?:あさ|よる|ひる|ばん)/.test(text))penalty+=4;
        if(/(?:なかで|もので|ことで)(?:ある|あった|あります)。$/.test(text))penalty+=1.7;
        if(!recent.length&&/^.+(?:と|ながら)(?:いった|いいました)。$/.test(text))penalty+=1;
        if(menu(path[0]).length===1)penalty+=1.6;
        if(text.length>12&&path.length>3&&!triple(path[0].id,path[1].id,path[2].id))penalty+=.8;
        if(/(?:なのに|ていたもの|ているもの|ることができ|なければ|ください|ていたこと|ということ|ないもの|てくれ|ていること|いたのであ|るものか|ものとみえ)/.test(text))penalty+=2;
        if(n<7)penalty+=1;
        if(!support&&t.count>20000&&path.length===2)penalty+=2;
        if(n>26)penalty+=(n-26)*.45;
        let related=0,generic=0,commas=0,particles='',bridge=false;
        const nouns=new Set();
        for(const u of path){
          if(u.noun){
            if(nouns.has(u.noun))penalty+=3;
            if(recent.length>=2&&recent.slice(-2).every(s=>s.topics.has(u.noun)))penalty+=3;
            if(u.part==='が'||u.part==='の'||u.part==='には')evidence+=1;
            for(const prev of nouns)if(neighbours.get(prev)?.has(u.noun))bridge=true;
            nouns.add(u.noun);
            related=Math.max(related,links.get(u.noun)||0);
          }
          if(u.generic)generic++;
          if(['は','を','が'].includes(u.part)){
            if(particles.includes(u.part))penalty+=2.5;
            particles+=u.part;
          }
          if(u.comma){particles='';commas++}
        }
        penalty+=Math.max(0,commas-1)*2+.5*generic+Math.max(0,generic-1);
        if(!nouns.size)penalty+=.6;
        if(bridge)penalty-=.85;
        // Prefer a gradual change of scene. Avoid a sudden shift from
        // neutral scenery to violent events when there is no such prompt.
        if(/(?:したいが|しがいが|ころした|ちまみれ|じさつ)/.test(text)&&
          !/(?:ころし|しがい|したいが|ちまみれ|じさつ)/.test(seed))penalty+=4;
        if(links.size&&!related)penalty+=.8;
        const prev=recent.at(-1);
        if(prev&&actions(path).some(a=>prev.actions.includes(a)))penalty+=2.5;
        if(!support&&path.length>3)penalty+=1;
        if(spoken.includes(text))penalty+=12;
        if(path.length>=5&&!path.some(u=>u.comma))penalty+=.45;
        if(path.filter(u=>u.part==='の').length>=3)penalty+=3;
        for(const s of recent){
          if(s.opening===path[0].stem)penalty+=2;
          if(s.text.slice(-4)===text.slice(-4))penalty+=1.3;
          if(s===recent.at(-1)&&s.text.slice(-3)===text.slice(-3))penalty+=1.6;
          for(let i=0;i<=text.length-5;i++)if(s.text.includes(text.slice(i,i+5))){penalty+=2.6;break}
        }
        const score=evidence/steps+related*1.85-Math.abs(n-target)*.09-penalty;
        return {text,path,score};
      }
    }
    // Try an attested modifier for short, otherwise self-contained sentences.
    // A previous topic may return in a new role (そらを -> そらには ほしが).
    function qualify(row,links){
      const [first,second]=row.path;
      if(!second||row.text.length>16||!first.noun||pronoun.test(first.noun))return;
      const options=[];
      for(const [id,n] of dict.preceding(first.id)){
        const t=tag(id);
        if(t.generic||t.comma||row.text.includes(t.stem)||overlap(t.word,row.text)||recent.some(s=>s.opening===t.stem))continue;
        if(/^(?:かお|て|め|こども|おとこ|おんな)$/.test(first.noun)&&first.part!=='が')continue;
        const known=links.get(t.noun)||0;
        const descriptive=/(?:い|かな|きな|げな)$/.test(t.stem)&&!t.stem.endsWith('ない');
        const shift=known&&['の','には','から'].includes(t.part)&&!row.text.includes(t.noun);
        const evidence=triple(id,first.id,second.id);
        if(!descriptive&&!shift&&!(evidence&&/(?:に|り|と|く|から)$/.test(t.stem)))continue;
        if(!evidence&&!shift&&(!inanimate.test(first.noun)||n<8||!['が','を'].includes(first.part)))continue;
        if(!evidence&&first.part==='の')continue;
        if(t.noun&&recent.length>=2&&recent.slice(-2).every(s=>s.topics.has(t.noun)))continue;
        if(t.part==='の'&&first.part==='を'&&!evidence)continue;
        if(t.stem.length<3||t.noun&&row.path.some(x=>x.noun===t.noun))continue;
        options.push({t,weight:Math.log(n)*.32+(evidence?1:0)+known});
      }
      let best=2+noise(),selected;
      for(const {t,weight} of options){
        const value=weight+noise();
        if(value>best){best=value;selected=t}
      }
      if(selected&&!spoken.includes(selected.word+row.text)){
        row.path.unshift(selected);row.text=selected.word+row.text;
      }
    }
    // Unknown compounds can retain a known ending (よぞらを -> そらを).
    // Otherwise borrow the distribution of a similar noun in the same case.
    // Its spelling is never substituted for the user's words.
    function backoff(text){
      const part=text.at(-1);
      if(!'はがをにへ'.includes(part))return [];
      const stem=text.slice(0,-1);
      for(let n=Math.min(12,stem.length);n>=2;n--){
        const name=stem.slice(-n),id=ids.get(name+part);
        if(id!=null&&hasNext(id))return [tag(id)];
        if(neighbours.has(name)){
          const choices=[...neighbours.get(name)].map(x=>ids.get(x+part)).filter(hasNext);
          if(choices.length)return choices.map(tag);
        }
      }
      const proxy={を:'そとを',に:'そとに',へ:'まちへ',が:'ひとが',は:'わたしは'}[part];
      return hasNext(ids.get(proxy))?[tag(ids.get(proxy))]:[];
    }
    function close(prefix,initial){
      if(prefix&&!prefix.endsWith('、'))return {text:prefix+'。',path:initial};
      // If random walks all get stuck, search short paths from real starts.
      let queue=dict.starts.map(([id])=>[tag(id)]);
      for(let depth=0;depth<5;depth++){
        const next=[];
        for(const path of queue){
          for(const {t} of menu(path.at(-1),path.at(-2))){
            if(t.end)return {text:prefix+path.map(u=>u.word).join('')+t.word,path:path.concat(t)};
            if(next.length<128&&!path.includes(t))next.push(path.concat(t));
          }
        }
        queue=next;
      }
      throw Error('文を結べる候補がありません。');
    }
    function next(){
      const prefix=prompt;
      prompt='';
      const initial=read(prefix),links=context();
      const target=recent.at(-1)?.text.length<=13?19:14;
      const last=initial.at(-1);
      const suffixes=[];
      if(last&&!last.part&&!last.comma&&(neighbours.has(last.word)||pronoun.test(last.word)||
          following(last.id).length<=2)){
        for(const p of ['が','は','に']){
          const id=ids.get(last.word+p);
          if(id!=null&&hasNext(id)&&(p!=='に'||!suffixes.length))suffixes.push(tag(id));
        }
      }
      const candidates=new Map();
      const fallback=prefix&&!last?.live?backoff(prefix):[];
      const boundary=prefix.endsWith('、')||/^(?:むかし){2}$/.test(prefix);
      if(boundary)for(const t of initial)for(const name of neighbours.get(t.noun)||[])links.set(name,1);
      const start=!prefix||boundary?openings(links):[];
      const complete=question.test(prefix)||/(?:です|ます|でした|ました|ません|ございます|こんにちは|こんばんは)$/.test(prefix)||
        last&&initial.length>1&&ids.has(last.word+'。')&&/(?:い|た|る|だ|ない)$/.test(last.word)&&!last.part;
      if(!complete){
        for(let i=0;i<(start.length?start.length*3:36);i++){
          let path=initial.slice(),text=prefix;
          if(start.length){
            const first=tag(start[i%start.length].id);
            path=[first];text+=first.word;
          }else if(suffixes.length){
            const t=suffixes[i%suffixes.length];
            path[path.length-1]=t;text+=t.part;
          }else if(fallback.length){
            path=[fallback[i%fallback.length]];
          }
          if(!path.length)break;
          const row=draft(text,path,target,links,i<(start.length||18));
          if(boundary&&row&&row.path.some(t=>t.noun&&prefix.includes(t.noun)))row.score-=4;
          if(boundary&&row)row.score-=overlap(prefix,path[0].word);
          if(suffixes.length&&row&&path.at(initial.length-1)?.part==='が')row.score+=.8;
          if(row)candidates.set(row.text,row);
        }
      }
      let best=-Infinity,winner;
      for(const row of candidates.values()){
        const score=row.score+(prefix ? .35 : .44)*noise();
        if(score>best){winner=row;best=score}
      }
      winner??=close(prefix,initial);
      if(!prefix)qualify(winner,links);
      if(fallback.length&&!suffixes.length&&winner.path!==initial)winner.path.shift();
      committed=winner;
      remember(winner.text,winner.path);
      return winner.text.slice(prefix.length);
    }
    next.describe=describe;
    return next;
  }
  return {generator,overlap,spokenUnit};
})();
if(typeof module!=='undefined')module.exports=Flow;
