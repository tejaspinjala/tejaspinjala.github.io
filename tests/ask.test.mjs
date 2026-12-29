import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readModel } from '../assets/js/ask.js';

const at = (p) => new URL(`../${p}`, import.meta.url), raw = gunzipSync(readFileSync(at('assets/ask/model.dat')));
const { rank, look, meta } = readModel(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), says = JSON.parse(readFileSync(at('assets/ask/topics.json')));

test('the browser gives the same answers as the trainer', () => {
  for (const [q, [topic, sure]] of Object.entries(meta.samples)) { const [best] = rank(q); assert.equal(best.topic, topic, q); assert.ok(Math.abs(best.sure - sure) < 0.002, `${q}: ${best.sure} vs ${sure}`); }
});
test('every topic has an answer, and every link and follow-up exists', () => {
  const page = readFileSync(at('index.html'), 'utf8');
  assert.deepEqual(Object.keys(says), meta.topics);
  for (const [k, { say, to, next }] of Object.entries(says)) { assert.ok(say, k); if (to) assert.ok(page.includes(`id="${to.slice(1)}"`), `${k} → ${to}`); next.forEach((n) => assert.ok(says[n], `${k} → ${n}`)); }
});
test('empty and odd input does not break it', () => { for (const q of ['', '???', '你好', 'a'.repeat(5000)]) assert.ok(rank(q)[0].sure >= 0); });
test('the opened-up view agrees with the answer', () => {
  const q = 'have you used elasticsearch', { words, hidden, out } = look(q), [best] = rank(q);
  assert.equal(out[0].topic, best.topic); assert.ok(Math.abs(out[0].sure - best.sure) < 1e-9); assert.equal(hidden.length, meta.hidden);
  assert.equal(words.toSorted((a, b) => b.matters - a.matters)[0].word, 'elasticsearch');
  assert.deepEqual(look('').words, []);
});
test('the exam shown on the page is the held-out score', () => { const [right, total] = meta.score; assert.equal(meta.exam.length, total); assert.equal(meta.exam.filter(([, ok]) => ok).length, right); });
