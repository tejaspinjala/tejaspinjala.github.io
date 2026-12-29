import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tagMessage, readable, tagBytes, problem } from '../assets/js/tag.js';

test('a good link becomes one url record', () => {
  assert.deepEqual(tagMessage(' https://tejaspinjala.github.io/hi/ '), { records: [{ recordType: 'url', data: 'https://tejaspinjala.github.io/hi/' }] });
});
test('anything a phone should not open is refused', () => {
  for (const bad of ['', 'tejas', 'http://x.com', 'javascript:alert(1)']) assert.throws(() => tagMessage(bad), /https:\/\//);
});
test('reading finds the link, and the card link fits the smallest tag', () => {
  assert.equal(readable([{ recordType: 'text', data: new Uint8Array() }, { recordType: 'url', data: new TextEncoder().encode('https://a.b/') }]), 'https://a.b/');
  assert.equal(readable([]), '');
  assert.ok(tagBytes('https://tejaspinjala.github.io/hi/') < 137);
});
test('errors are explained', () => assert.match(problem({ name: 'NotReadableError' }), /switched off/));
test('the contact file is a valid card with no phone number', () => {
  const v = readFileSync(new URL('../hi/tejas-pinjala.vcf', import.meta.url), 'utf8');
  assert.match(v, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n[\s\S]*FN:Tejas Pinjala\r\n[\s\S]*END:VCARD\r\n$/);
  assert.doesNotMatch(v, /TEL/);
});
