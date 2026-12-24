import test from 'node:test'
import assert from 'node:assert/strict'
import {alternatives,pairedOffsets,historyFor,totals,annotationHits,surroundings,assess,orderOptions} from './avoidance.mjs'
import {planRows,compareLevels,stationsFor} from './suggest.mjs'
import {notices} from './planning.mjs'
import {analyzeTrack} from './track.mjs'

const db={A:[[-121,37]],B:[[-121,38]],C:[[-121,39]],D:[[-120.99,37.3]]}
const fields={A:0,B:800,C:100,D:200}
const cfg={alt:3500,climbMode:'manual',climbRate:500,climbGS:80,gs:110,descentGS:95,patternGS:80,fpm:500,target:1000}
const fuel={taxi:1,climbBurn:14,cruiseBurn:10,descentBurn:7,reserveMin:45,usable:23}
const base=planRows('A B C','route',db,fields)[0]
const context={items:[],runways:{},airports:{A:{id:'A'},B:{id:'B'},C:{id:'C'},D:{id:'D'}},db,fields,logs:[]}
const scan=async (row,sample=()=>300)=>(await compareLevels(row,cfg,[3500],fields,[],async()=>{},sample,()=>true,fuel))[0]
const point=(x,y)=>({type:'Feature',geometry:{type:'Point',coordinates:[x,y]},properties:{title:'Local'}})
const shape=coords=>({type:'Feature',geometry:{type:'Polygon',coordinates:coords},properties:{title:'Area'}})
const rect=(s,n)=>[[-121.1,s],[-120.9,s],[-120.9,n],[-121.1,n],[-121.1,s]]
test('Insert offsets on separate legs around a manual pin and low terrain, retaining fixes',async()=>{
  const area=notices(point(-121,37.3))
  const row={...base,...surroundings(base.points,{...context,items:area})}
  const ref=await scan(row,p=>Math.abs(p[1]-38.45)<.02?4000:0)
  assert.ok(ref.negative&&Math.abs(ref.lowAt-87)<=1.21)
  const options=alternatives(row,[ref],db)
  assert.deepEqual(options.map(v=>v.reason),['area','area','terrain','terrain'])
  const dual=pairedOffsets(row,options,db)
  assert.equal(dual.length,4)
  for(const v of dual){
    assert.deepEqual(v.points.filter(p=>p.id in db).map(p=>p.id),['A','B','C'])
    assert.equal(annotationHits(v.points,area).length,0)
    assert.ok(v.points.at(-1).at>row.nm)
  }
  assert.equal(new Set([...options,...dual].map(v=>v.route)).size,8)
})
test('Very narrow local polygons, holes, points and MultiPolygon are checked horizontally',()=>{
  const narrow=rect(37.5001,37.5002)
  const multi={...shape([]),geometry:{type:'MultiPolygon',coordinates:[[rect(42,43)],[narrow]]}}
  const overlays=notices({type:'FeatureCollection',features:[point(-122,38),shape([narrow]),multi,point(-121,37.2)]})
  assert.equal(annotationHits(base.points,overlays).length,3)
  const hole=rect(36.9,39.1).map(([x,y])=>[x<-121?-121.05:-120.95,y])
  assert.deepEqual(annotationHits(base.points,notices(shape([rect(36,40),hole]))),[])
})
test('Forward KML adds residual bends only, never taxi twice or the return track',async()=>{
  const log=analyzeTrack(Array.from({length:4801},(_,t)=>({
    t,p:[-121+(t<600?.06*Math.sin(t/600*Math.PI):0),37+t/2400]
  })))
  const back={...log,track:log.track.slice().reverse()}
  assert.equal(historyFor([back],base.points),null)
  const history=historyFor([log,back],base.points)
  assert.equal(history.count,1)
  assert.ok(history.residual[0]>0&&history.residual[1]<.001)
  const same=log.track.map(v=>({p:v.p,at:v.nm}))
  assert.deepEqual(historyFor([log],same).residual,[0,0])
  const r=await scan(base)
  const cost=totals({...r,history},cfg,fuel,6)
  assert.ok(cost.minutes>r.estimate.minutes+6)
  assert.ok(Math.abs(cost.burn-r.estimate.burn-cost.historyGal-1)<1e-6)
  assert.equal(cost.required-cost.burn,7.5)
  assert.ok(Math.abs(cost.margin-(fuel.usable-cost.required))<1e-6)
  const neutral=totals(r,cfg,fuel,0)
  assert.equal(neutral.burn,r.estimate.burn)
  assert.equal(neutral.minutes,r.estimate.minutes)
})
test('Airport proxy, missing terrain, freezing and incomplete weather remain visible',async()=>{
  const row={...base,...surroundings(base.points,context)}
  assert.deepEqual(row.nearby.map(v=>v.id),['B','D'])
  const r=await scan(row,()=>NaN)
  const entry=assess(r,cfg,fuel,0,[],3000)
  assert.ok(entry.flags.includes('dem')&&entry.flags.includes('freeze'))
  const [review]=orderOptions([{...entry,wx:{issues:[],missing:true}}])
  assert.ok(review.flags.includes('wxGap'))
  assert.ok(!Number.isFinite(review.low))
})
test('Review prioritizes concerns. Cost sorting keeps the same profiles and warnings',async()=>{
  const r=assess(await scan({...base,...surroundings(base.points,context)}),cfg,fuel,0,[],null)
  const wx={issues:[],missing:false}
  const faster={...r,route:'short',flags:['negative','fuel'],cost:{minutes:2,burn:9},wx}
  const slower={...r,route:'long',cost:{minutes:3,burn:8},wx}
  const storm={...slower,alt:4500,wx:{issues:['Storm'],severity:2,missing:false}}
  const input=[faster,storm,slower]
  const ranked=orderOptions(input)
  assert.equal(ranked.length,2)
  assert.equal(ranked[0].route,'long')
  assert.equal(ranked[0].alt,3500)
  assert.deepEqual(orderOptions(input,'minutes')[0].flags,['negative','fuel'])
  assert.equal(orderOptions(input,'burn')[0].route,'long')
})
test('Expanded comparisons do not exceed seven weather station requests',()=>{
  const ids={},fields={},rows=[]
  for(let i=0;i<10;i++){
    const id='KAA'+String.fromCharCode(65+i)
    ids[id]=[[-120,32+i]];fields[id]=0
    rows.push({points:[{at:0,p:[-120,32+i-.01]},{at:1,p:[-120,32+i+.01]}]})
  }
  assert.equal(stationsFor(rows,ids,fields).length,7)
  assert.ok(rows.at(-1).gaps)
})
import {scenarioWeather} from './avoidance.mjs'
test('Adjusted ETA catches a later storm, leaving the playback marks on model time',()=>{
  const start=Date.parse('2026-01-01T10:00Z')
  const periods=['Clear','Thunderstorms'].map((shortForecast,i)=>({
    startTime:new Date(start+i*3600000).toISOString(),endTime:new Date(start+(i+1)*3600000).toISOString(),
    windSpeed:'3 mph',shortForecast
  }))
  const grids=new Map([['key',{updateTime:new Date(start).toISOString(),periods}]])
  const row={nm:100,p:{at:d=>({minutes:d*.5})},checkpoints:[{key:'key',at:100}],
    cost:{extra:15,minutes:65,bends:[0,0]},estimate:{minutes:50}}
  const wx=scenarioWeather(row,grids,start,start)
  assert.equal(wx.marks[0].level,0)
  assert.equal(wx.severity,2)
  assert.match(wx.later[0],/Thunderstorms/)
})
