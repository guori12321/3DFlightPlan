import {test} from 'node:test'
import assert from 'node:assert/strict'
import {archerRunway} from './archer-runway.mjs'

// Independent examples printed below each graph (the two takeoff plots in
// each pair use DIFFERENT headwinds). Check only the named plot each time.
for(const [figure,flaps,pa,lb,wind,column,feet] of [
  ['5-5',0,2000,2400,15,1,1900],
  ['5-6',0,2000,2400,8,0,1100],
  ['5-7',25,2000,2400,8,1,1860],
  ['5-8',25,2000,2400,10,0,950],
  ['5-29',40,2300,2264,5,1,1290],
  ['5-30',40,2300,2264,5,0,825]
])test('VB-760 example '+figure+' at 70°F',()=>{
  const ft=archerRunway(pa,(70-32)/1.8,lb,wind,flaps)[column]
  assert.ok(Math.abs(ft-feet)<=25)
})
test('Archer chart excludes gaps, tailwind, unsupported flaps, non-numeric and out-of-range inputs',()=>{
  for(const args of [[0,15,2450,0,0],[1000,20,2550,-1,25],[0,15,2550,16,25],[0,15,2551,0,25],
    [0,15,2000,0,25],[0,9,2550,0,25],[0,27,2550,0,40],[0,20,2550,0,10],
    [4001,15,2550,0,25],[null,15,2550,0,40],[0,15,NaN,0,40]])
    assert.equal(archerRunway(...args),null)
})
test('Archer interpolation preserves monotone temperature, altitude, weight and headwind trends',()=>{
  for(const flaps of [0,25,40])for(const pa of [0,1000,2000,3000,4000])
    for(const t of [10,15,20,25])for(const lb of [2100,2250,2400,2550])for(const h of [0,5,10,15]){
      const r=archerRunway(pa,t,lb,h,flaps)
      if(!r)continue
      assert.ok(r[0]>0&&r[1]>=r[0]&&r.every(v=>v%25===0))
      for(const next of [[pa+1000,t,lb,h],[pa,t+5,lb,h],[pa,t,lb+150,h],[pa,t,lb,h-5]]){
        const x=archerRunway(...next,flaps)
        if(x)assert.ok(x.every((v,i)=>v>=r[i]),JSON.stringify({flaps,pa,t,lb,h,r,next,x}))
      }
    }
})
