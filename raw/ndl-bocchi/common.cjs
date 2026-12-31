// Shared by the precise rules in prepare.cjs and the less specific rules below.
const digits='〇一二三四五六七八九', normal=['れい','いち','に','さん','よん','ご','ろく','なな','はち','きゅー'];
function numeral(n){
  const u=n%10,t=Math.floor(n/10)%10,h=Math.floor(n/100)%10,k=Math.floor(n/1000);
  const part=(i,s)=>!i?'':(i===1?'':digits[i])+s;
  const src=part(k,'千')+part(h,'百')+part(t,'十')+(digits[u]||'').replace('〇','');
  const stem=(!k?'':({1:'せん',3:'さんぜん',8:'はっせん'}[k]||normal[k]+'せん'))
    +(!h?'':({1:'ひゃく',3:'さんびゃく',6:'ろっぴゃく',8:'はっぴゃく'}[h]||normal[h]+'ひゃく'))
    +(!t?'':(t===1?'':normal[t])+'じゅー');
  return {src:src||'〇',read:stem+(u||!n?normal[u]:''),stem,u};
}

const particles=new Set(('の ノ に を と から まで も は で が だ です だっ でも だけ ほど ばかり くらい ぐらい しか とも とか なら より や へ だろ な ずつ づつ あまり がらみ').split(' '));
const oldDigits={'壱':'一','弐':'二','参':'三','拾':'十','廿':'二十','卅':'三十','零':'〇'};
const pairs={'一二':'いちに','二三':'にさん','三四':'さんよん','四五':'しご',
  '五六':'ごろく','六七':'ろくしち','七八':'しちはち','八九':'はちきゅー'};

// The annotation can join two values: 十四、五 → 145, 二、三十 → 230.
// Require both the written digits and the exact numeric annotation to agree.
function rangeReading(r,boundary){
  const m=r.src.match(/^([二三四五六七八九]?十)?([一二三四五六七八])([、―]?)([二三四五六七八九])(十?)$/);
  if(!m||r.pre==='第')return;
  const [,t,a,sep,b,scale]=m, pair=a+b;
  if(!pairs[pair]||(t&&scale))return;
  const tens=t?(digits.indexOf(t[0])>0?digits.indexOf(t[0]):1)*10:0;
  const left=String(tens+digits.indexOf(a)),right=String(digits.indexOf(b)*(scale?10:1));
  if(r.num!==left+right)return;
  if(r.joined ? (!sep||r.seg!==left||r.lastSeg!==right) : r.seg!==r.num)return;
  const {unit,kana}=r;
  let value=(t?numeral(tens).read:'')+pairs[pair];
  if(!scale&&pair==='三四'&&/^(人|年|時)/.test(unit))value=value.slice(0,-1);
  if(!scale&&pair==='三四'&&unit==='日'&&kana==='か')value='さんよっ';
  else if(scale)value+='じゅー';
  if(!boundary&&!particles.has(unit)){
    if(!/^(人|年|歳|才|日|度|本|歩|時|分|間|軒|冊|町|枚|円|銭|両|里|尺|寸|回|名|騎|匹|個|カ|箇|ヶ|ヵ|杯|羽|丁|頭|点|週間|万|台|隻|種|組|発|字|倍|割|行|番|石|畳|代|貫|郡|秒|服|遍|ぺん)/.test(unit))return;
    if(unit==='日'&&!kana.startsWith('にち')&&!(pair==='三四'&&kana==='か'))return;
    if((scale||/[六八]$/.test(pair))&&/^[かきくけこぱぴぷぺぽ]/.test(kana))value=value.slice(0,-1)+'っ';
    else if(scale&&/^[さしすせそたちつてと]/.test(kana))value=value.slice(0,-1)+'っ';
  }
  return [value,'概数の一般読み'];
}

function commonReading(r){
  const {num,src,seg,unit,kana,tail,pre}=r;
  if(r.only)return;
  const boundary=!tail&&(!kana||/^[\s\p{P}]+$/u.test(kana));
  if(!boundary&&(!tail.startsWith(kana)||!/^[ぁ-ゖー]+$/.test(kana)))return;
  const n=Number(num);
  if(!r.joined&&num!==seg)return;
  if(n>9999||String(n)!==num)return;
  const {src:canonical,read,stem,u}=numeral(n);
  const standard=src.replace(/[壱弐参拾廿卅零]/g,c=>oldDigits[c]).replace(/^一千/,'千');
  const year=/^年/.test(unit)&&kana.startsWith('ねん');
  const writtenYear=year&&/^[一二][〇一二三四五六七八九]{3}$/.test(src)
    &&[...src].map(c=>digits.indexOf(c)).join('')===num;
  if(r.joined||!(standard===canonical||src===num||writtenYear))return rangeReading(r,boundary);
  if(boundary)return [read,'独立した数'];
  const plain=[read,'一般読み'];
  if(particles.has(unit)||/^(すぎ|くらい|かも|たる|かっこー)/.test(kana))return plain;
  if(unit==='か'&&!/^か(げつ|しょ|ねん|じょー|こく|そん|い|ん)/.test(tail))return plain;
  if((unit==='さ'||unit==='た')&&tail===kana)return plain;
  if(unit==='日'&&n===1&&['にち','じつ','んち'].includes(kana))return ['いち','一日'];
  if(unit==='日'&&kana==='にち'&&n===49&&pre!=='第')return ['しじゅーく','四十九日'];
  if(unit==='日'&&kana==='にち'&&n===20&&pre!=='第')return ['はつ','二十日','か'];
  if(unit==='日'&&kana==='か'&&[3,14,24].includes(n))return [n===3?'みっ':stem+'よっ','日付'];
  if(unit==='日'&&!['にち','じつ'].includes(kana))return;
  if(unit==='人'&&kana!=='にん')return;
  if(n===1&&/^(時|刻|晌)/.test(unit)&&kana.startsWith('とき'))return ['ひと','和語'];
  if(n===4&&unit==='ほう'&&kana==='ほー')return ['し','四方','ほう'];
  if(u===4&&(year||(/^人/.test(unit)&&kana.startsWith('にん'))||
      (/^時/.test(unit)&&kana.startsWith('じ'))))return [stem+'よ','年・人数・時刻'];
  if(n<=12&&/^月/.test(unit)&&kana.startsWith('がつ'))return [({4:'し',7:'しち',9:'く'})[n]||read,'月名'];
  if(n===4&&/^(半|門|壁|角|書|国|条|州|君子|大|絃|路|方|家$|季|重|かく|高弟|世|将|宿)/.test(unit))return ['し','四の一般読み'];
  if(n===4&&/^(男|文字|斗樽)/.test(unit))return ['よ','四の一般読み'];
  if(n===4&&unit==='畳')return ['よ','四畳'];
  if(n===7&&/^(生|夜|星|堂|不思議|道|条|回忌|言|彩)/.test(unit))return ['しち','七の一般読み'];
  if(n===9&&/^(拝|族|曜|尾|天|星|牛)/.test(unit))return ['く','九の一般読み'];
  if(n===1&&/^(粒|山|箱|口|束|皿|袋|組|筋|晩|足|息)/.test(unit)&&/^(つぶ|やま|はこ|くち|たば|さら|ふくろ|くみ|すじ|ばん|あし|いき)/.test(kana))return ['ひと','和語'];
  if(/^[ぁぃぅぇぉっゃゅょゎーん]/.test(kana)&&!kana.startsWith('んち'))return;
  if(/^(人前|人目)/.test(unit)&&!kana.startsWith('にん'))return;
  if(/^日/.test(unit)&&kana.startsWith('にち'))return plain;
  if(kana==='つ'||kana==='つき'||kana==='たび'||kana==='ま')return;
  if(/^(数|何|幾|余|万|地方|地域|区域|地区|青年|少年|少女|商人|将校|士官|私人|家臣|家老|町人|書生|金|格好|恰好|頁|仙|磅)/.test(unit))return plain;
  if(/^[ァ-ヶー]{2,}/.test(unit)&&!/^パイ$/.test(unit))return plain;
  if(/^[かきくけこさしすせそたちつてとぱぴぷぺぽ]/.test(kana)){
    const hard=/^[かきくけこぱぴぷぺぽ]/.test(kana);
    if(!u&&n%100===0&&n%1000!==0&&hard)return [read.slice(0,-1)+'っ','百の促音'];
    if(!u&&n%100!==0)return [stem.slice(0,-1)+'っ','十の促音'];
    if(u===1||(u===6&&hard)||(u===8&&(hard||/^(歳|才|丁|町|千|頭|冊|点|尺)/.test(unit))))
      return [stem+({1:'いっ',6:'ろっ',8:'はっ'})[u],'一般読みの促音'];
  }
  return plain;
}
module.exports={normal,numeral,commonReading};
