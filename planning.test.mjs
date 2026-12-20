import test from 'node:test'
import assert from 'node:assert/strict'
import {windTriangle,windAt,balance,limits172,customLimits,atmosphere,short172,daylight,darkness,diversion,notices} from './planning.mjs'
import {station} from './dispatch-layers.mjs'
import {setupDispatch} from './dispatch.mjs'
test('wind from right, true north wrap, headwind, no possible track',()=>{
  assert.equal(typeof setupDispatch,'function')
  assert.equal(windTriangle(0,110,0,10).gs,100)
  assert.equal(windTriangle(0,110,180,10).gs,120)
  assert.ok(Math.abs(windTriangle(0,100,90,50).heading-30)<1e-6)
  assert.ok(Math.abs(windTriangle(0,100,270,50).heading-330)<1e-6)
  assert.equal(windTriangle(90,90,90,92),null)
  assert.equal(windTriangle(90,90,0,95),null)
  assert.equal(windTriangle(null,100,60,10),null)
})
test('wind forecast respects geopotential units, missing rows, time and height bounds',()=>{
  const h={time:[100],wind_speed_900hPa:[20],wind_direction_900hPa:[260],geopotential_height_900hPa:[1000]}
  assert.equal(windAt(h,100000,3300).level,900)
  assert.equal(windAt(h,100000,8000),null)
  assert.equal(windAt(h,2000000,3300),null)
  assert.equal(windAt({...h,wind_speed_900hPa:[null]},100000,3300),null)
})
test('fuel arm and station moments, bounds and negative fuel',()=>{
  assert.deepEqual(balance([[1600,40],[200,40],[0,NaN]],40,6,10),{cg:40,moment:74400,weight:1860})
  assert.equal(balance([[1200,NaN]],45,6,40),null)
  assert.equal(balance([[1200,40]],45,6,-1),null)
  assert.deepEqual(limits172(2250),[38,47.3])
  assert.deepEqual(limits172(2550),[41,47.3])
  assert.equal(limits172(2551),null)
  const rows=[[1500,28,40],[2000,30,42]]
  assert.deepEqual(customLimits(rows,1750),[29,41])
  assert.equal(customLimits(rows,2001),null)
  assert.equal(customLimits(rows.reverse(),1600),null)
})
test('standard atmosphere and fixed-weight POH table corners, interpolation and no extrapolation',()=>{
  assert.deepEqual(atmosphere(0,29.92,15),{pa:0,da:0})
  assert.equal(atmosphere(0,29.92,25).da,1200)
  assert.deepEqual(short172(0,0,false),[860,1465])
  assert.deepEqual(short172(8000,40,true),[840,1755])
  assert.deepEqual(short172(500,5,false),[934,1590])
  for(const pair of [[-1,10],[0,41],[8001,0],[null,10]])assert.equal(short172(...pair),null)
})
test('California summer evening wraps into next UTC day and time split conserves duration',()=>{
  const p=[-122,37],t=Date.parse('2026-06-22T03:00Z')
  const [dawn,rise,set,dusk]=daylight(p,t)
  assert.ok(dawn<rise&&rise<set&&set<dusk)
  assert.equal(new Date(rise).getUTCDate(),21)
  assert.equal(new Date(set).getUTCDate(),22)
  assert.ok(set>t&&set<t+3600000)
  const split=darkness([{at:0,p},{at:90,p}],{at:minutes=>({minutes})},t)
  assert.ok(Object.values(split).every(v=>v>0))
  assert.equal(Object.values(split).reduce((sum,v)=>sum+v,0),90)
})
test('divert calculation includes used fuel, extra time and reserve once',()=>{
  const f={cruiseBurn:10,usable:20,reserveMin:60}
  assert.deepEqual(diversion(f,6,40,100,6),{minutes:30,burn:5,required:21,margin:-1})
  assert.equal(diversion({...f,usable:NaN},6,40,100,6).margin,null)
  assert.equal(diversion(f,6,40,0,6),null)
})
test('GeoJSON filters properties and rejects unsupported or invalid geometry',()=>{
  const feature=(type,coordinates)=>({type:'Feature',properties:{name:'Test',html:'ignore'},geometry:{type,coordinates}})
  assert.deepEqual(notices(feature('Point',[1,2]))[0].properties,{title:'Test'})
  assert.throws(()=>notices(feature('Point',[1,92])))
  assert.throws(()=>notices(feature('LineString',[[1,2],[3,4]])))
  assert.throws(()=>notices(feature('Polygon',[[[0,0],[1,1],[0,1],[2,3]]])))
  assert.equal(notices(feature('MultiPolygon',[[[[0,0],[1,1],[0,1],[0,0]]]])).length,1)
})
test('station lookup does not substitute another airport TAF or fail the observation',async t=>{
  t.mock.method(globalThis,'fetch',async url=>({ok:true,json:async()=>url.endsWith('/latest')?
    {properties:{rawMessage:'KSJC 12004KT'}}:url.endsWith('/SJC')?{'@graph':[{id:'sample'}]}:{productText:'TAF KSFO 010100Z'}}))
  const r=await station('KSJC')
  assert.match(r.title,/TAF unavailable/)
  assert.match(r.title,/KSJC 12004KT/)
  await assert.rejects(station('O69'))
})
