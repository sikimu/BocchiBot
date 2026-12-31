// Keep offsets identical to the annotated input so
// that the numeric rules can still inspect the original reading and boundaries.
const particle=require('./particles.cjs');
const longU = /([うくぐすずつづぬふぶぷむゆゅるおこごそぞとどのほぼぽもよょろ])ー/g;
const exceptions = new Map([
  ['遠:とー','とお'], ['遠:どー','どお'], ['通:とー','とお'], ['通:とーり','とおり'],
  ['多:おー','おお'], ['大:おー','おお'], ['大:おーい','おおい'], ['頬:ほー','ほお'],
  ['十:とー','とお'], ['氷:こーり','こおり'], ['狼:おーかみ','おおかみ'],
  ['凍:こー','こお'], ['仰:おー','おお']
]);

function spelling({text,y,type}){
  if(!y.includes('ー'))return y;
  if(type==='ひらがな'||type==='カタカナ'){
    // The spelling is available directly, including a separately annotated う.
    if(text.length===y.length)
      return y.replace(/ー/g,(_,i)=>({う:'う',お:'お',ウ:'う',オ:'お'})[text[i]]||'ー');
    if(text.includes('う')&&!text.includes('ー'))return y.replace(/ゅー/g,'ゅう');
  }
  if(type!=='漢字')return y;
  const exact=exceptions.get(text+':'+y);
  if(exact)return exact;
  // Leave loanword readings (including kanji spellings such as 珈琲) intact.
  if(/ー|珈琲|咖啡|麦酒|羅馬|欧羅巴|歐羅巴|紐育|巴里|浪[漫曼]/.test(text))return y;
  if(/^(すとーぶ|ふぉーく|すーぷ|れこーど|ちゅーぶる|しょーる|ぶるー|ぼーる|そーす|ろーぷ|こーる|ごーる|ほーる|すーつ|ぶーつ|しゅーず)$/.test(y))return y;
  if((text==='給仕'&&y==='ぼーい')||(/艇|舟|船/.test(text)&&y==='ぼーと')||
     (text==='行路'&&y==='こーす')||(text==='曹達'&&y==='そーだ'))return y;
  if(/[^うくぐすずつづぬふぶぷむゆゅるおこごそぞとどのほぼぽもよょろ]ー/.test(y))return y;
  return y.replace(longU,'$1う');
}

function restore(y,annotations,record,recordParticle){
  if(!/[ーわえ]/.test(y)||!annotations)return y;
  const fixed=annotations.v.map((t,i,v)=>{
    const value=spelling(t);
    if(record&&t.y.includes('ー'))record(t,value);
    const result=particle(t,value,v[i-1],v[i+1]);
    if(recordParticle&&result!==value)recordParticle(t,value,result);
    return result;
  }).join('').replace(/\s/g,'');
  // tokens() has verified equality apart from whitespace. Preserve original
  // spaces, which distinguish separate numbers from a single digit string.
  let i=0;
  return y.replace(/\S/g,()=>fixed[i++]);
}
module.exports={spelling,restore};
