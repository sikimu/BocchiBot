'use strict';
const assert=require('node:assert/strict');
const {quality,playback,timing}=require('./story_metrics.cjs');

const rows=[
  ['ねこをみた。','いぬをみた。','ふねをみた。','ねこをみた。','さかなをみた。','いぬをみた。'],
  ['いぬをおう。','ねこをみて、とりをおう。','ふねをとりをおう。','みずをを']
];
const extractor={
  topicWords:text=>text.match(/ねこ|いぬ|ふね|とり|さかな/g)||[],
  segment:text=>text.split(' '),links:{ねこ:['さかな','とり']}
};
const stats=quality(rows,extractor);
// The second cat is within the window. The second dog is four sentences
// later. The following dog belongs to a new story.
assert.equal(stats.continued,2);
assert.equal(stats.related,1); // とり also matches exactly and counts only once.
assert.equal(stats.transitions,8);
assert.deepEqual(stats.runs,[2,2]);
assert.deepEqual(quality([['ねこ','ねこといぬ','いぬ'],['いぬ']],extractor).runs,[3]);
assert.equal(stats.objectRepeats,2);
assert.equal(quality([['きょうは ねこは ねた。','ねこは、いぬは ねた。','かれは はしる。']],extractor).topicRepeats,1);
assert.equal(stats.endings,2);
assert.deepEqual(stats.top,[['をみた',6],['をおう',3]]);
assert.equal(quality([['ねこ。'],['ねこ。']],extractor).transitions,0);

// Startup is excluded, waits use the previous waveform duration only.
assert.deepEqual(playback([{length:800,elapsed:3000},{length:100,elapsed:100},
  {length:150,elapsed:300},{length:200,elapsed:150}]),{duration:1250,stalls:1,wait:200});
assert.deepEqual(playback([{length:800,elapsed:3000},{length:100,elapsed:1000},
  {length:150,elapsed:300}],900),{duration:1050,stalls:1,wait:100});
assert.equal(timing([1,2,3]),'平均2.0ms、95パーセンタイル3.0ms');
assert.match(timing(Array.from({length:20},(_,i)=>20-i)),/19\.0ms$/);
