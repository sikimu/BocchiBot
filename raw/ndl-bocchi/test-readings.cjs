const assert = require('node:assert/strict');
const lookup = require('./readings.cjs');
const day = {num:'23', src:'二三', seg:'23', unit:'日', kana:'にち', tail:'にちも'};
const split = {...day, src:'二、三', joined:true, seg:'2', lastSeg:'3'};
assert.deepEqual(lookup(day), ['にさん','概数辞書','']);
assert.deepEqual(lookup(split), lookup(day));
for (const r of [
  {...day, src:'二十三'}, {...day, src:'23'}, {...day, pre:'第'},
  {...day, num:'3', seg:'3'}, {...day, tail:''}, {...day, only:true},
  {...day, kana:'か', tail:'か'}, {...split, lastSeg:'4'},
  {...split, src:'二、四'}, {...day, num:'1', src:'一', seg:'1'}
]) assert.equal(lookup(r), undefined);
const sides = {num:'4', src:'四', seg:'4', unit:'方', kana:'ほー', tail:'ほーに'};
assert.deepEqual(lookup(sides), ['し','語句辞書','ほう']);
assert.equal(lookup({...sides, unit:'方角'}), undefined);
const word = {num:'3', src:'三', seg:'3', unit:'男', kana:'なん', tail:'なんの'};
assert.equal(lookup(word)[0], 'さん');
assert.equal(lookup({...word, unit:'者', kana:'しゃ', tail:'しゃ'}), undefined);
assert.equal(lookup({...word, unit:'者', kana:'しゃ', tail:'しゃ', pre:'第'})[0], 'さん');
const {commonReading}=require('./common.cjs');
function example(num,src,unit,kana,extra={}){
  const r={num,src,unit,kana,tail:kana.trim(),seg:num,...extra};
  const result=lookup(r)||commonReading(r);
  if(result)return result[0]+(result[2]||kana);
}
assert.equal(example('1','一','日','にち'),'いちにち');
assert.equal(example('1','一','日','じつ'),'いちじつ');
assert.equal(example('1','一','人','にん'),'いちにん');
assert.equal(example('1','一','刻','とき'),'ひととき');
assert.equal(example('1','一','刻','こく'),'いっこく');
assert.equal(example('4','四','方','ほー'),'しほう');
assert.equal(example('20','二十','日','にち'),'はつか');
assert.equal(example('1','一','か','か',{tail:'かげつ'}),'いっか');
assert.equal(example('1','一','か','か'),'いちか');
assert.equal(example('1','一','から','から'),'いちから');
assert.equal(example('40','四十','過','すぎ'),'よんじゅーすぎ');
assert.equal(example('50','五十','位','くらい'),'ごじゅーくらい');
assert.equal(example('100','百','本','ぽん'),'ひゃっぽん');
assert.equal(example('10','拾','銭','せん'),'じゅっせん');
assert.equal(example('1830','一八三〇','年','ねん'),'せんはっぴゃくさんじゅーねん');
assert.equal(example('12','十二','',''),'じゅーに');
assert.equal(example('23','二三','の','の'),'にさんの');
assert.equal(example('23','二十三','の','の'),'にじゅーさんの');
assert.equal(example('145','十四、五','人','にん',{joined:true,seg:'14',lastSeg:'5'}),'じゅーしごにん');
assert.equal(example('230','二三十','分','ぷん'),'にさんじゅっぷん');
assert.equal(example('23','二、三','の','の',{joined:true,seg:'2',lastSeg:'4'}),undefined);
assert.equal(example('1','一','日','にち',{tail:'じつ'}),undefined);
assert.equal(example('3','二三','日','にち'),undefined);
assert.equal(example('515','五・一五','',''),undefined);
assert.equal(example('09','〇九','の','の'),undefined);
const {spelling,restore}=require('./vowels.cjs');
for(const [text,y,want] of [
  ['四方','しほー','しほう'],['今日','きょー','きょう'],['東京','とーきょー','とうきょう'],
  ['遠','とー','とお'],['通','とーり','とおり'],['通','つー','つう'],
  ['珈琲','こーひー','こーひー'],['弟','おとーと','おとうと'],['学校','がっこー','がっこう']
])assert.equal(spelling({text,y,type:'漢字'}),want);
assert.equal(spelling({text:'コーヒー',y:'こーひー',type:'カタカナ'}),'こーひー');
assert.equal(spelling({text:'ゾウ',y:'ぞー',type:'カタカナ'}),'ぞう');
assert.equal(spelling({text:'欧羅巴',y:'よーろっぱ',type:'漢字'}),'よーろっぱ');
assert.equal(spelling({text:'葡萄酒',y:'ぶどーしゅ',type:'漢字'}),'ぶどうしゅ');
assert.equal(spelling({text:'おーい',y:'おーい',type:'ひらがな'}),'おーい');
assert.equal(spelling({text:'ありがとう',y:'ありがとー',type:'ひらがな'}),'ありがとう');
assert.equal(restore('きょー  1にち もー',{v:[
  {text:'今日',y:'きょー',type:'漢字'}, {text:'一',y:'1',type:'漢数字'},
  {text:'日',y:'にち',type:'漢字'}, {text:'もう',y:'もー',type:'ひらがな'}
]}),'きょう  1にち もう');
const hira=(text,y=text)=>({text,y,type:'ひらがな'});
const checkParticles=(v,expected)=>assert.equal(restore(v.map(t=>t.y).join(''),{v}),expected);
checkParticles([hira('わたし'),hira('は','わ'),hira(' '),hira('えほん')],'わたしは えほん');
checkParticles([{text:'学校',y:'がっこー',type:'漢字'},hira('へ','え'),hira('は','わ')],'がっこうへは');
checkParticles([hira('それでは','それでわ')],'それでは');
checkParticles([hira('こんにちは','こんにちわ')],'こんにちは');
checkParticles([hira('きょうは','きょーわ')],'きょうは');
checkParticles([hira('そこへ','そこえ')],'そこへ');
checkParticles([hira('わたし'),hira('だ'),hira('わ')],'わたしだわ');
checkParticles([hira('へえ'),hira('わかる')],'へえわかる');
checkParticles([hira('か'),hira('へる','える')],'かえる');
checkParticles([{text:'思',y:'おも',type:'漢字'},hira('は','わ'),hira('ず')],'おもわず');
checkParticles([{text:'考',y:'かんが',type:'漢字'},hira('へ','え'),hira('て')],'かんがえて');
checkParticles([{text:'ハワイ',y:'はわい',type:'カタカナ'}],'はわい');
console.log('Reading tests passed');
