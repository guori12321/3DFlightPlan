import {test} from 'node:test'
import assert from 'node:assert/strict'
import {navlog,logCSV,nearby,runwayWinds,coordinatesToRoute,gpx} from './navtools.mjs'
import {parse} from './route.mjs'
import {profile} from './model.mjs'
import {fuelPlan} from './fuel.mjs'
const db={AAA:[[-121,37]],BBB:[[-121,38]],CCC:[[-121,39]]}
const points=parse('AAA BBB CCC',db),cfg={climbMode:'vy',alt:3500,gs:110,descentGS:90,target:1000,fpm:500}
const prof=profile(points,{AAA:0,CCC:100},cfg)
const fuel={usable:40,taxi:1.4,climbBurn:11,cruiseBurn:9,descentBurn:7,reserveMin:60}
const state={cfg,prof,points,fuel,departureUTC:Date.parse('2026-01-01T23:55Z')}
test('navlog legs sum to modeled trip time, fuel and distance, including date rollover',()=>{
  const rows=navlog(state),last=rows.at(-1)
  const full=fuelPlan(prof,last.at,cfg.gs,fuel)
  assert.deepEqual(rows.map(r=>r.to),['TOC','BBB','TOD','CCC'])
  for(const [key,value] of [['minutes',full.minutes],['burn',full.burn-fuel.taxi],['distance',last.at]])
    assert.ok(Math.abs(rows.reduce((a,b)=>a+b[key],0)-value)<1e-8)
  assert.equal(last.left,full.landing)
  assert.ok(rows.every(r=>r.course===0&&r.gap==null))
  assert.match(logCSV(rows),/2026-01-02/)
  assert.deepEqual(navlog({...state,prof:{valid:false}}),[])
})
test('CSV correctly quotes coordinate fixes; incomplete DEM or missing fuel does not report zero',()=>{
  const rows=navlog({...state,checked:true,samples:[{at:1,height:NaN}],fuel:{...fuel,usable:NaN}})
  rows[0].to='37.000,-121.000'
  assert.match(logCSV(rows),/"37.000,-121.000"/)
  assert.equal(rows[0].left,null)
  assert.equal(rows[0].gap,null)
})
test('nearby search filters fuel codes and longest runway without equating all avgas',()=>{
  const airports={a:{id:'AAA',rw:[['01',2200],['02',4000]],fuel:'100LL,A'},b:{id:'BBB',rw:[['03',1500]],fuel:'G100UL'}}
  const result=nearby(airports,db,[-121,37.8],2000,'100LL')
  assert.equal(result.length,1)
  assert.equal(result[0].longest[1],4000)
  assert.equal(nearby(airports,db,[-121,37.8],2000,'G100UL').length,0)
})
test('reciprocal wind components reverse, including gusts; missing inputs and invalid gusts are rejected',()=>{
  const pair=[[['36',-121,37],['18',-121,37.02]]]
  const [a,b]=runwayWinds(pair,45,10,15)
  assert.ok(a.steady.cross>7&&a.steady.head>7&&a.peak.cross>10)
  assert.ok(b.steady.cross< -7&&b.steady.head< -7)
  assert.deepEqual(runwayWinds(pair,0,15,12),[])
  assert.deepEqual(runwayWinds(pair,NaN,0),[])
})
test('GPX uses supplied fixes only and mismatched identifiers keep their original coordinates',()=>{
  const items=[{id:'AAA',lat:37,lon:-121},{id:'BBB',lat:38.01,lon:-121}]
  const text=coordinatesToRoute(items,db)
  assert.equal(text,'AAA 38.0100000,-121.0000000')
  const xml=gpx(text,db)
  assert.equal(xml.match(/<rtept /g).length,2)
  assert.doesNotMatch(xml,/TOC|TOD|<ele>|<trk>/)
  assert.throws(()=>coordinatesToRoute([...items,{lat:'',lon:0}],db))
})
