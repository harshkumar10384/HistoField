// Run with "node --test test.mjs". No downloads, test slides or build step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext, Script } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script id="(\w+)">([\s\S]*?)<\/script>/g)];
const { describe, rankFields } = runInNewContext(
  scripts.find(m => m[1] === 'matcher')[2] + '\n({describe, rankFields})'
);
const n = 128;
const stripes = (x,y) => x % 18 < 9 ? 60 : 180;
const checks = (x,y) => (x+y)%2 ? 100 : 200;
function pixels(fn) {
  const data = new Uint8ClampedArray(n*n*4);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const v = fn(x,y);
    data.set([v,v,v,255],4*(x+n*y));
  }
  return data;
}
const signature = fn => describe(pixels(fn),n);
const bank = [checks,stripes].map(fn => ({ signature:signature(fn) }));

test('every script parses and the document includes the camera and connection restriction',()=>{
  assert.equal(scripts.length,3);
  scripts.forEach(m => new Script(m[2]));
  assert.match(html,/capture="environment"/);
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/\b(fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB)\b/);
});
test('rejects a malformed frame and ignores flat or low-contrast centres',()=>{
  assert.throws(()=>describe([1,2,3,4],n),/square RGBA/);
  assert.equal(signature(()=>255),null);
  assert.equal(signature((x,y)=>128+(x+y)%3),null);
});
test('will not rank an empty image or fewer than two references',()=>{
  assert.equal(rankFields(null,bank).length,0);
  assert.equal(rankFields(signature(stripes),bank.slice(0,1)).length,0);
});
test('returns a repeatable ranking and leaves references in place',()=>{
  const [a,b]=rankFields(signature(stripes),bank);
  assert.equal(a.index,1);
  assert.equal(a.distance,0);
  assert.ok(b.distance>0);
  assert.equal(rankFields(signature(checks),bank)[0].index,0);
});
test('preserves the nearest striped reference after rotation and a brightness shift',()=>{
  const query=signature((x,y)=>stripes(y,x)+30);
  assert.equal(rankFields(query,bank)[0].index,1);
});
test('corners outside the field cannot change the result',()=>{
  const outside=signature((x,y)=>Math.hypot(x-63.5,y-63.5)>58 ? 0 : stripes(x,y));
  assert.deepEqual(outside,signature(stripes));
});
test('equivalent saved descriptors produce equal distances',()=>{
  const [a,b]=rankFields(signature(checks),[bank[0],bank[0]]);
  assert.equal(a.distance,b.distance);
});
