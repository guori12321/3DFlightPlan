import test from 'node:test'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {parse} from './route.mjs'
const db=JSON.parse(gunzipSync(readFileSync(new URL('./fixes.gz',import.meta.url))))
test('Ordered fixes and reversibility',()=>{
  const t=parse('krhv DCT klvk KTVL',db)
  assert.equal(t.length,3)
  assert.ok(Math.abs(t[2].at-133.8)<0.2)
  assert.equal(parse('KTVL KLVK KRHV',db)[2].at,t[2].at)
  assert.deepEqual(parse('37,-122 O69',db)[0].p,[-122,37])
})
test('Invalid legs fail closed',()=>{
  for(const r of ['KRHV','KRHV UNKNOWN O69','KRHV KRHV','KRHV 80,-122','KRHV AMBIG'])
    assert.throws(()=>parse(r,{...db,AMBIG:[[0,0],[1,2]]}))
})
