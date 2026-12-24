import test from 'node:test'
import assert from 'node:assert/strict'
import {corridors,blends,corridorFit,sideSamples,sideMargins,noiseAreas,noiseSpans} from './corridor.mjs'
import {historyFor,orderOptions,alternatives,pairedOffsets} from './avoidance.mjs'
import {compareLevels,trialRates} from './suggest.mjs'
import {parse} from './route.mjs'
import {localNotes} from './arrival.mjs'
import {profile} from './model.mjs'
import {withDeparture} from './pattern.mjs'
import {analyzeTrack} from './track.mjs'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'

const db={A:[[-120,35]],B:[[-120,35.5]],C:[[-120,36]]}
const row={route:'A B C',points:parse('A B C',db),nm:60,noise:[],notices:[],nearby:[]}
const cfg={alt:4500,climbMode:'manual',climbRate:600,climbGS:80,gs:115,descentGS:100,fpm:500,patternGS:80,target:1000}
const fuel={climbBurn:15,cruiseBurn:10,descentBurn:7,taxi:1,reserveMin:45}
const warm=async()=>{},active=()=>true
const mountain=([x,y])=>Math.abs(x+120)<.022&&Math.abs(y-35.25)<.06?6000:100

test('Terrain lattice skirts a ridge, preserves fixes and skips unsupported probes',async()=>{
  const paths=await corridors(row,db,warm,mountain,active)
  assert.ok(paths.out.length&&!paths.incomplete)
  for(const v of paths.out){
    assert.deepEqual(v.points.filter(p=>p.id in db).map(p=>p.id),['A','B','C'])
    const [trial]=await compareLevels({...v,nm:v.points.at(-1).at},cfg,[4500],{A:100,C:100},[],warm,mountain,active)
    assert.ok(trial.peak<6000)
  }
  const missing=await corridors(row,db,warm,()=>NaN,active)
  assert.deepEqual(missing,{out:[],incomplete:true})
  await assert.rejects(corridors(row,db,warm,mountain,()=>false),/Cancelled/)
})
test('Reduced offsets splice valley vertices only into unaffected legs',async()=>{
  const options=alternatives({...row,noise:[{at:13,nm:0}]},[{valid:true,low:250,lowAt:48}],db)
  const paths=await corridors(row,db,warm,mountain,active)
  const refined=blends(row,options,pairedOffsets(row,options,db),paths.out,db)
  assert.ok(refined.some(r=>r.blend))
  assert.equal(new Set(refined.map(r=>r.route)).size,refined.length)
  for(const r of refined)assert.deepEqual(r.points.filter(p=>p.id in db).map(v=>v.id),['A','B','C'])
})
test('Lateral margin uses ring segments, endpoint exclusions, surface and shelf altitude',()=>{
  const ring=[[-119.99,35.1],[-119.95,35.1],[-119.95,35.3],[-119.99,35.3],[-119.99,35.1]]
  const feature={geometry:{type:'Polygon',coordinates:[ring]},properties:{CLASS:'C',ICAO_ID:'KXXX',
    bounds:[-119.99,35.1,-119.95,35.3],LOWER_CODE:'MSL',LOWER_VAL:2000,UPPER_CODE:'MSL',UPPER_VAL:4000}}
  const scan=f=>sideSamples(row.points,[{p:[-120,35.2],at:12}],[f])
  const hits=scan(feature)
  assert.equal(hits.length,1)
  assert.ok(hits[0].edge>.48&&hits[0].edge<.5)
  const margins=z=>sideMargins(hits,{altitude:()=>z})
  assert.equal(margins(1499).length,0)
  assert.equal(margins(4501).length,0)
  assert.equal(margins(3100).length,1)
  assert.equal(scan({...feature,properties:{...feature.properties,ICAO_ID:'C'}}).length,0)
  assert.equal(scan({...feature,properties:{...feature.properties,EXCLUSION:'1'}}).length,0)
})
test('Multiple rates share DEM traces and replay with the same TOD, gate and fuel clock',async()=>{
  const fields={A:100,C:100}
  const scan=adaptive=>compareLevels(row,cfg,[4500],fields,[],warm,([,y])=>Math.abs(y-35.9)<.002?2520:100,active,fuel,adaptive)
  const [original]=await scan(false),rates=await scan(true)
  assert.deepEqual(rates.map(v=>v.fpm),[500,400,600])
  assert.deepEqual(trialRates(2000),[2000])
  const fast=rates.at(-1)
  assert.ok(original.low<500&&fast.low>500&&fast.p.tod>original.p.tod)
  assert.notEqual(fast.estimate.burn,original.estimate.burn)
  const replay=profile(row.points,fields,{...cfg,fpm:fast.fpm})
  assert.equal(replay.tod,fast.p.tod)
  assert.equal(replay.altitude(60),1100)
  assert.equal(replay.at(60).minutes,fast.estimate.minutes)
})
test('Two same-direction tracks vote equally, reverse data stays out',()=>{
  const log=offset=>analyzeTrack(Array.from({length:2101},(_,t)=>({t,p:[-120+offset*Math.sin(t*Math.PI/2100),35+t/2100]})))
  const a=log(.05),b=log(0)
  const reverse={...a,track:[...a.track].reverse()}
  const h=historyFor([a,b],row.points)
  assert.ok(h.fit>.5)
  assert.equal(h.fit,corridorFit([a],row.points)/2)
  assert.equal(historyFor([reverse],row.points),null)
  assert.equal(historyFor([b,reverse],row.points).fit,0)
})
test('History breaks close ties, never outranks a narrow margin or a restricted footprint',()=>{
  const common={...row,wx:{issues:[]},flags:[],entries:[],traffic:[],low:1100,peak:1900,cost:{minutes:30,burn:6}}
  const a={...common,history:{fit:.1}},b={...common,route:'alternate',history:{fit:2}}
  const best=changes=>orderOptions([b,{...a,...changes}])[0].route
  assert.equal(best({}),a.route)
  assert.equal(best({margins:[{edge:.32}]}),b.route)
  assert.equal(best({flags:['restricted']}),b.route)
  assert.equal(best({noiseHits:[{length:1}]}),b.route)
})
const read=name=>JSON.parse(gunzipSync(readFileSync(new URL('./'+name+'.gz',import.meta.url))))
const runways=read('runways')
test('O22 advisory polygons intersect by segment even with no vertex inside',()=>{
  const areas=noiseAreas(localNotes('O22',runways))
  assert.equal(areas.length,3)
  assert.equal(noiseAreas(localNotes('OTHER',runways)).length,0)
  const hit=noiseSpans([{at:0,p:[-120.6,38.004]},{at:9.5,p:[-120.4,38.004]}],areas)
  assert.equal(hit[0].name,'Hwy 49')
  assert.ok(Math.abs(hit[0].length-3)<.04)
  assert.deepEqual(noiseSpans(row.points,areas),[])
})
test('O22 paved ends have distinct climb axes and a rate-dependent gate before the turn',()=>{
  const runway=runways.O22['17/35']
  const route=parse('O22 A',{...db,O22:[[-120.41456,38.03042]]})
  for(const pair of [runway,[...runway].reverse()]){
    const path=withDeparture(route,pair,2121,cfg)
    assert.deepEqual(path[0].p,pair[0].slice(1,3))
    assert.deepEqual(path[1].p,pair[1].slice(1,3))
    assert.ok(path[2].gate>2121&&path[2].at>path[1].at)
    assert.ok(path[3].curve)
    assert.ok(withDeparture(route,pair,2121,{...cfg,climbRate:200})[2].at>path[2].at)
  }
})
