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
    const en=guideSteps(s,'en')
    assert.doesNotMatch(JSON.stringify(en),/[\u3400-\u9fff，。、]/)
    const geometry=({at,spots,links})=>[at,spots?.map(v=>v[1]),links?.map(v=>v[1])]
    assert.deepEqual(en.map(geometry),steps.map(geometry))
    assert.match(en[6].lines[0],side==='R'?/right traffic/:/left traffic/)
    assert.match(guideSteps({...s,holdTOD:true},'en')[3].lines[1],/withheld/)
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

import {guideRoute,climbMargins} from './guide.mjs'
import {crossings} from './arrival.mjs'
import {sections} from './sections.mjs'
test('Only named terrain examples can alter the walkthrough',()=>{
  for(const via of ['VPCAL','VPBAV']){
    const options=guideOptions('#guide=O22&via='+via+'&utc=2025-02-10T15:15Z')
    assert.equal(guideRoute(options.via),'KRHV '+via+' O22')
    assert.equal(options.start,Date.parse('2025-02-10T15:15Z'))
  }
  assert.equal(guideRoute(guideOptions('#guide=O22&via=KRHV%20O69').via),'KRHV O22')
  assert.equal(guideRoute('bogus'),'KRHV O22')
})

test('Climb comparison keeps center and flank minima separate and rejects missing samples',()=>{
  const prof={valid:true,altitude:()=>2000}
  const track=Array.from({length:53},(_,i)=>({at:4.9+i/10,height:i===0?3000:i===3?1200:1100,nearby:i===52?4000:i===22?2300:900}))
  const result=climbMargins(track,prof)
  assert.equal(result.center,800)
  assert.equal(result.side,-300)
  assert.equal(result.at,track[3].at)
  assert.equal(result.sideAt,track[22].at)
  assert.equal(climbMargins(track.slice(4),prof),null)
  assert.equal(climbMargins(track.filter((s,i)=>i!==20),prof),null)
  assert.equal(climbMargins(track,{valid:false}),null)
  track[30].nearby=NaN
  assert.equal(climbMargins(track,prof),null)
})

test('Both detours rebuild each paved pattern, airspace and clock from the same Archer settings',()=>{
  const air=load('airspace')
  for(const via of ['VPCAL','VPBAV'])for(const side of ['R','L']){
    const arrival=runways.O22['17/35'].slice()
    if(side==='L')arrival.reverse()
    const points=withArrival(withDeparture(parse(guideRoute(via),db),out,fields.KRHV,cfg),arrival,side)
    const prof=profile(points,fields,cfg),total=points.at(-1).at
    const bands=sections(points,air)
    const s={db,runways,points,prof,total,cfg,fuel:{...cfg,reserveMin:60},bands,terrain:[],holdTOD:false,start:null,
      comparisons:[{via,margins:{at:5.2,sideAt:5.1,center:700,side:600}}]}
    const steps=guideSteps(s)
    assert.ok(prof.valid&&total>85&&prof.at(total).minutes>48)
    assert.equal(points.filter(p=>p.id===via).length,1)
    assert.ok(steps[0].lines[0].includes(via))
    assert.equal(steps[2].at,5.2)
    assert.equal(steps[2].spots[2][1],points.find(p=>p.id===via).at)
    assert.ok(steps[6].lines[0].includes(arrival[0][0]))
    const hits=crossings(s).filter(row=>row.spans.length)
    assert.deepEqual(hits.map(row=>row.code),['KRHV'])
  }
})
