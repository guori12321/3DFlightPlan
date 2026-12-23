import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {guideOptions,clockLabel,guideSteps} from './guide.mjs'
import {parse} from './route.mjs'
import {withArrival,withDeparture} from './pattern.mjs'
import {archerDefaults} from './performance.mjs'
import {profile} from './model.mjs'

test('Walkthrough starts only on explicit request and accepts a valid UTC minute',()=>{
  assert.equal(guideOptions(''),null)
  assert.equal(guideOptions('#guide=elsewhere'),null)
  for(const value of ['','2025-02-29T10:00Z','2025-01-02T10:00','invalid']){
    assert.equal(guideOptions('#guide=O22&utc='+value).start,null)
  }
  const {start}=guideOptions('#guide=O22&utc=2025-01-10T16:30Z')
  assert.match(clockLabel(start,48),/09:18/)
  assert.match(clockLabel(Date.parse('2025-06-10T16:30Z'),48),/10:18/)
  assert.equal(clockLabel(null,12.34),'+12.3 分')
})

const load=name=>JSON.parse(gunzipSync(readFileSync(new URL(name+'.gz',import.meta.url))))
const db=load('fixes'),runways=load('runways'),fields=load('airports')
const cfg={...archerDefaults,alt:5500,target:1000,climbMode:'archer'}
const out=Object.values(runways.KRHV).flatMap(pair=>[pair,pair.slice().reverse()]).find(pair=>pair[0][0]==='31R')
for(const side of ['R','L']){
  test('Walkthrough follows the public Archer example · '+side,()=>{
    const pair=runways.O22['17/35'].slice()
    if(side==='L')pair.reverse()
    const points=withArrival(withDeparture(parse('KRHV O22',db),out,fields.KRHV,cfg),pair,side)
    const prof=profile(points,fields,cfg),total=points.at(-1).at
    const s={db,runways,points,prof,total,cfg,fuel:{...cfg,reserveMin:60},bands:[],terrain:[],holdTOD:false,start:null}
    const steps=guideSteps(s)
    assert.equal(steps.length,9)
    for(const {at,spots} of steps){
      assert.ok(at>=0&&at<=total)
      for(const [,d] of spots||[])assert.ok(d>=0&&d<=total)
    }
    assert.equal(steps[6].at,points.find(p=>p.id==='45° entry').at)
    assert.ok(steps[6].lines[0].includes(pair[0][0]))
    assert.equal(steps[3].spots[0][1],prof.tod)
    assert.equal(steps[8].at,total)
    const warnings=guideSteps({...s,terrain:[{at:2.9,gap:299},{at:total-3,gap:-20}],holdTOD:true})
    assert.equal(warnings[2].at,2.9)
    assert.equal(warnings[2].spots.length,2)
    assert.deepEqual(warnings[3].spots,[])
    assert.ok(warnings[3].lines[1].includes('暂停'))
  })
}
