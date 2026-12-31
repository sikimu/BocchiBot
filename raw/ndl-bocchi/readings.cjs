// The NDL reading field can flatten 二、三 and 二十三 to the same digits.
// Only accept the written form, annotation boundaries and suffix recorded here.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const header = '数字,元表記,直前の第,次の語,次の読み,数字部分の読み,後続の置換';
const lines = fs.readFileSync(path.join(__dirname, 'readings.csv'), 'utf8')
  .replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
assert.equal(lines.shift(), header);
const entries = new Map();
const key = (...fields) => fields.join('\t');
const pairs = new Set(['二三','三四','四五','五六','六七','七八','八九']);
for (const [i, line] of lines.entries()) {
  if (!line) continue;
  const fields = line.split(',').map(s => s.replace(/^"([^"]*)"$/, '$1'));
  const [num, src, pre, unit, kana, value, replacement] = fields;
  const where = 'readings.csv line ' + (i+2);
  assert(fields.length === 7 && !/[\s"]/.test(fields.join('')), where);
  assert(/^[1-9]\d*$/.test(num) && /^[一二三四五六七八九十百千]+$/.test(src), where);
  assert((!pre || pre === '第') && unit && /^[ぁ-ゖー]+$/.test(kana), where);
  assert(/^[ぁ-ゖー]+$/.test(value) && /^[ぁ-ゖー]*$/.test(replacement), where);
  const pair = pairs.has(src);
  if (pair) {
    assert.equal(num, [...src].map(c => '〇一二三四五六七八九'.indexOf(c)).join(''), where);
    assert(!pre, where);
  }
  const id = key(num, src, pre, unit, kana);
  assert(!entries.has(id), 'Duplicate ' + where);
  entries.set(id, [value, pair ? '概数辞書' : '語句辞書', replacement]);
}

module.exports = function lookup(r) {
  if (r.only || !r.kana || !r.tail.startsWith(r.kana)) return;
  let src = r.src;
  if (r.joined) {
    if (src.length !== 3 || src[1] !== '、' || r.seg !== r.num[0] ||
        r.lastSeg !== r.num[1] || r.num.length !== 2) return;
    src = src[0] + src[2];
    if (!pairs.has(src)) return;
  } else if (r.seg !== r.num) return;
  return entries.get(key(r.num, src, r.pre === '第' ? '第' : '', r.unit, r.kana));
};
