import test from 'node:test';
import assert from 'node:assert';
import { bucketOf, points, openCycle } from '../logic.js';
import { nextBall } from '../sim.js';
test('buckets and points', () => {
  assert.equal(bucketOf(5), '0-5'); assert.equal(bucketOf(11), '11+');
  assert.equal(points('6-10', '6-10'), 10); assert.equal(points('0-5', '6-10'), 3); assert.equal(points('0-5', '11+'), 0);
});
test('a started over is locked', () => {
  const last = { cycle: 1, innings: 1, over: 3 };
  assert.equal(openCycle(last, 1, 3), null); assert.equal(openCycle(last, 1, 4), 1);
});
test('wides are not legal balls and seq increases', () => {
  let b = null, legal = 0, prev = 0;
  for (let i = 0; i < 50; i++) {
    b = nextBall(b); assert.equal(b.seq, prev + 1); prev = b.seq;
    if (!b.wide) legal++;
    assert.equal(b.legalBalls, legal);
  }
});
