import {highest,position,summits,axisCeiling} from './terrain.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'

test('Ahead window excludes higher terrain behind and beyond 10 NM',()=>{
  const track=[3000,0,NaN,1290,100,4000].map((height,i)=>({height,at:i*3}))
  assert.equal(highest(track,3,13).height,1290)
  assert.equal(highest(track).height,4000)
  assert.equal(highest(track,5,8),null)
  assert.equal(highest(track,3,3).height,0)
})
test('Profile uses plot margins and clamps at endpoints',()=>{
  const canvas={clientWidth:354}
  assert.equal(position(canvas,194,80),40)
  assert.equal(position(canvas,0,80),0)
  assert.equal(position(canvas,354,80),80)
})
test('Labels prefer tallest local samples and avoid clustering',()=>{
  const track=[400,1100,1000,2000,300,500,740,320].map((height,at)=>({height,at}))
  assert.deepEqual(summits(track,7).map(p=>p.height),[2000,740])
})

test('Fit airspace includes overhead shelves without compressing terrain by default',()=>{
  const bands=[{floor:7000,top:10000}]
  assert.equal(axisCeiling(3500,bands,false).ceiling,4000)
  assert.equal(axisCeiling(3500,bands,true).ceiling,10000)
  assert.ok(axisCeiling(13000,bands,true).ceiling>13000)
})
