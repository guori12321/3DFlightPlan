import test from 'node:test'
import assert from 'node:assert/strict'
import {analyzeTrack,budget,matchPlan} from './track.mjs'
import {initialLanguage,translated} from './i18n.mjs'
import {rank} from './suggest.mjs'

const samples=Array.from({length:241},(_,t)=>{
  const x=Math.min(220,Math.max(20,t))-20
  return {p:[-100+Math.min(100,x)/1500,36+Math.max(x-100,0)/1800],t}
})
test('Timed track trims stationary ends, preserves turns and checks both directions',()=>{
  const log=analyzeTrack(samples)
  assert.equal(log.minutes,200/60)
  assert.ok(log.nm>log.direct)
  assert.ok(log.equivalent>0)
  assert.ok(Math.abs(log.parts.reduce((a,p)=>a+p.nm,0)-log.nm)<.001)
  const route=[samples[0],samples.at(-1)]
  assert.equal(matchPlan(log,route),'forward')
  assert.equal(matchPlan(log,route.reverse()),'reverse')
  assert.equal(matchPlan(log,[samples[0],{p:[-99,37]}]),false)
})
test('Missing or discontinuous track data cannot become a straight line',()=>{
  for(const bad of [[],samples.slice(0,10),samples.slice().reverse(),[...samples.slice(0,30),...samples.slice(90)],
    [...samples,{p:[NaN,0],t:250}], [...samples,{p:[0,0],t:250}]]){
    assert.throws(()=>analyzeTrack(bad))
  }
})
test('Extra minutes are separate from base burn and reserve and affect the ranking',()=>{
  const estimate={minutes:45,required:12,margin:1,burn:8}
  const detour=budget(estimate,12,10)
  assert.deepEqual(detour,{minutes:57,required:14,margin:-1,fuel:2})
  assert.equal(estimate.required,12)
  assert.equal(budget(estimate,NaN,10),null)
  assert.equal(budget({...estimate,margin:null},5,10).margin,null)
  const row={estimate,entries:[],forecast:{issues:[]},low:2500,nm:80,valid:true}
  const ranked=rank([{...row,detour},row],new Map())
  assert.deepEqual(ranked[0].cautions,[])
  assert.match(ranked[1].cautions[0],/detour/)
})
test('Language priority, numeric signs and source reports',()=>{
  assert.equal(initialLanguage('en','zh','zh-CN'),'en')
  assert.equal(initialLanguage(null,'zh','en'),'zh')
  assert.equal(initialLanguage('x',null,'zh-TW'),'zh')
  assert.equal(initialLanguage(null,null,'fr'),'en')
  assert.equal(translated(' Flight plan '),' 飞行计划 ')
  assert.equal(translated('Ground -112 ft MSL'),'地面 -112 ft MSL')
  const raw='KRHV 220000Z 27005KT 10SM FEW008'
  assert.equal(translated(raw),raw)
})
