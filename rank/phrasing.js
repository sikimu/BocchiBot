'use strict';
// Choose a construction only where its grammatical role and the actual
// event agree. These are short readings, not sentences from a book.
const RoomLanguage=(()=>{
  const stats=typeof module==='undefined'?RoomPhrasing:require('./phrasing-data.js');
  function affinity(a,b){
    const n=stats.counts[a]?.[b];
    if(!n)return 0;
    const expected=stats.targets[a]*stats.targets[b]/stats.sentences;
    return Math.min(.65,.28*Math.log1p(n/(expected+3)));
  }
  // Keep the attested reading verbatim. Ruby only affects spelling.
  const spelling={
    みみを:'耳(みみ)を',きいて:'聞(き)いて',みている:'見(み)ている',
    きがつ:'気(き)がつ',きづいた:'気(き)づいた',みえた:'見(み)えた',そのとき:'その時(とき)',あいだ:'間(あいだ)',
    いわれて:'言(い)われて',ふりかえって:'振(ふ)り返(かえ)って',おもえば:'思(おも)えば',かんがえて:'考(かんが)えて',
    こごえで:'小声(こごえ)で',いった:'言(い)った',きいた:'聞(き)いた',たずねた:'尋(たず)ねた',わらい:'笑(わら)い',
    かんじが:'感(かん)じが',きがした:'気(き)がした',こころもち:'心持(こころも)ち',とつぜん:'突然(とつぜん)'
  };
  const pattern=new RegExp(Object.keys(spelling).join('|'),'g');
  const written=(phrase,family)=>{
    // In ふと気がつく, とき crosses a word boundary. In 言われてみる,
    // みる is an auxiliary, unlike the verb in ふと見ると.
    const text=phrase.replace(pattern,k=>spelling[k]);
    return family==='look'?text.replace(/み(ると|れば)$/,'見(み)$1'):text;
  };
  function narrator(random){
    const seen=new Map(),families=new Map();
    let previous=-Infinity;
    // One choice per sentence at most. Never put a narrator's gloss into
    // the middle of a quote, or qualify the listener's supplied first words.
    return (form,kana,before,position)=>{
      if(position-previous<2||kana.length>70)return;
      const options=[];
      const add=(family,apply)=>options.push({family,apply});
      const prefix=family=>add(family,p=>p+'、'+form);
      if(kana.includes('「')){
        if(/」と[^、」]*にきいた$/.test(kana))add('ask',p=>form.replace(/(?:聞(?:\(き\))?|き)いた$/,p));
        if(/」と[^、」]*がいった$/.test(kana))add('voice',p=>form.replace(/(?:言(?:\(い\))?|い)った$/,p));
      }else{
        const first=kana.split('、')[0];
        const clean=!/(?:と|たら|ので|て|って|まま|けれど|ながら|すると|とき|うちに|たびに|あとで|ように)$/.test(first)
          &&!/^(?:きがつ|よくみ|それから|そのとき|やがて|すぐに|ふと|もういちど|つぎに|こんどは|いつのまにか|なんだか|しばらく|そのうち|やっと)/.test(kana);
        const visual=/(?:が|は).*(?:ていた|ている|でいた|でいる|いてある|いてあった|みえた|ならんだ|うつった|ひかった|あった)$/.test(kana)
          &&!/(?:わたし|じぶん|きこえ|おとが|こえが|はなし|おもって|まっていた|ことがあった|みていた)/.test(kana);
        const sound=/(?:おとが|こえが|すずが|きこえ|ひびい|なりだし)/.test(kana);
        if(visual&&clean&&kana.length<=35&&/ていた$/.test(form)&&!/(?:みえ|おも|きこえ|きづい)ていた$|きがつ|きづい/.test(kana))
          add('noticed',p=>form.slice(0,-2)+p);
        if(/たようなきがした$/.test(kana))
          add('impression',p=>form.replace(/ような(?:気(?:\(き\))?|き)がした$/,p));
        if(clean){
          if(visual){
            prefix('look');
            prefix('notice');
          }
          if(sound&&!/^(?:はじめは|さいしょは)/.test(kana)){
            prefix('sudden');
            if(/(?:おと|こえ|なきごえ|すず|ひびき)/.test(before))prefix('listen');
          }
          if(/(?:なってきた|かわった|はじめた|だした|ちかづいてきた|ふえてきた|きえていった)$/.test(kana))prefix('pass');
          if(/(?:むかし|ちいさいころ|こどものころ|あのころ|あのとき)/.test(kana))prefix('recall');
          if(/」と.*(?:いった|おしえてくれた|こたえた|いわれた)$/.test(before)&&!sound)prefix('reply');
        }
      }
      if(!options.length||random()>.78)return;
      let chosen,score=-Infinity;
      for(const {family,apply} of options){
        if(position-(families.get(family)??-Infinity)<9)continue;
        for(const [phrase,n,works,authors] of stats.phrases[family]??[]){
          if(position-(seen.get(phrase)??-Infinity)<55||kana.includes(phrase)||before.includes(phrase))continue;
          // Smooth out the very frequent expressions to let less common
          // turns of phrase through, and prefer evidence from many authors.
          const weight=Math.log1p(works+authors+.1*n);
          const value=Math.log(weight)-Math.log(-Math.log(Math.max(random(),1e-12)));
          if(value>score){chosen={phrase,family,apply};score=value}
        }
      }
      if(!chosen)return;
      const {phrase,family,apply}=chosen;
      const changed=apply(written(phrase,family));
      if(changed===form)return;
      seen.set(phrase,position);
      families.set(family,position);
      previous=position;
      return {form:changed,phrase};
    };
  }
  return {affinity,narrator};
})();
if(typeof module!=='undefined')module.exports=RoomLanguage;
