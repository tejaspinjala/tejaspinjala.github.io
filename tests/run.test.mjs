import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRun, carve, air, JUMPS } from '../assets/js/run.js';

const { run: points, top } = JSON.parse(readFileSync(new URL('../assets/world/mountain.json', import.meta.url)));
const run = makeRun(points);

test('the run only ever goes down, and never jumps sideways', () => {
  let prev = run.point(0);
  for (let d = 2; d <= run.length; d += 2) {
    const p = run.point(d);
    assert.ok(p[1] <= prev[1] + 0.35, `uphill at ${d} m`);
    assert.ok(Math.hypot(p[0] - prev[0], p[2] - prev[2]) < 3, `gap at ${d} m`);
    prev = p;
  }
  assert.ok(run.point(0)[1] < top && run.point(0)[1] - prev[1] > 500);
});

test('the rider starts still and stays on the piste', () => {
  assert.equal(carve(0), 0);
  for (let d = 0; d < run.length; d += 5) assert.ok(Math.abs(carve(d)) < 10);
});

test('every backflip takes off and lands on the snow, right way up', () => {
  for (const { at, len, high } of JUMPS) {
    assert.deepEqual(air(at), { y: 0, spin: 0 });
    assert.ok(Math.abs(air(at + len / 2).y - high) < 1e-9);
    assert.ok(air(at + len - 1e-6).y < 1e-3 && Math.abs(air(at + len - 1e-6).spin - Math.PI * 2) < 1e-6);
  }
});
