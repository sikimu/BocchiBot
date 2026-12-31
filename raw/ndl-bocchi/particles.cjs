// The corpus records kana chunks, not part-of-speech tags. Change only
// positions where spelling and pronunciation agree on a particle candidate.
const afterWa = /^(と|な|ね|ねえ|の|です|だ|なあ|で|よ|さ|に|のう|か|も|から|とも|なん|じゃ|なら|って|ネ|ナ|ッ)$/;
const afterE = /^(も|は|の|と|で|か|でも|まで|など|です|ばかり|だけ|なり|やら|なんか|さえ|な|ね|だ|だって|ども|なら|なんぞ|なぞ|に|なん|のみ|よ|って|とは)$/;
const directions = /^(ここ|そこ|あそこ|どこ|どこか|これ|それ|あれ|こちら|そちら|あちら|ところ|そと|なか|うち|むこう|ほう|こっち|そっち|あっち|どっち|まえ|そば|みぎ|ひだり|ドウロクジン)[へヘ]$/;

function particle(t, value, prev, next){
  if(!/[わえ]/.test(value)||!/[はへハヘ]/.test(t.text))return value;
  if(t.type!=='ひらがな'&&t.type!=='カタカナ')return value;
  const src=t.text.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
  const boundary=!next||next.type==='分かち書き'||next.type==='記号'||/^[\s\p{P}]/u.test(next.y);
  if(src==='は'&&value==='わ'){
    // 思はず, 言はぬ, etc. are verb forms, not the topic marker.
    if(!boundary&&!afterWa.test(next.text))return value;
    return 'は';
  }
  if(src==='へ'&&value==='え'){
    if(!boundary&&!afterE.test(next.text))return value;
    if(/^(考|答|教|与|與|変|變|迎|加|伝|傳|抱|覚|覺|備|支|替|換|訴|堪|耐|絶|見|聞こ|かぞ|たと|いにし)$/.test(prev?.text))return value;
    return 'へ';
  }
  // Match the entire rest of the chunk, including restored vowels. Do not
  // restore historical verb spellings such as かへる or はれる.
  if(src==='はね'&&value==='わね')return 'はね';
  if(src.endsWith('は')&&value===src.slice(0,-1)+'わ'){
    if(src==='いは'&&prev?.text!=='或')return value;
    if(/^(ぎは|びは|かは|あは|おほは|こは|にほは)$/.test(src))return value;
    if(boundary||afterWa.test(next.text))return src;
  }
  if(directions.test(t.text)&&value===src.slice(0,-1)+'え')return src;
  return value;
}
module.exports=particle;
