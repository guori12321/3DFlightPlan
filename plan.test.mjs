import {withDeparture} from './pattern.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {profile} from './model.mjs'
import {archerDefaults,climbPlan} from './performance.mjs'
import {fuelPlan} from './fuel.mjs'
import {compareLevels,levels,planRows,rank} from './suggest.mjs'
import {checkpoints,matchPeriod,timedWeather} from './forecast.mjs'
const db={A:[[-121,37]],B:[[-121,38]],C:[[-121,39]]},fields={A:0,C:100}
const cfg={alt:3500,climbMode:'vy',gs:110,descentGS:95,patternGS:80,fpm:500,target:1000}
const row=planRows('A DCT B C','route',db,fields)[0]
const c=profile(row.points,fields,cfg)
const a=profile(row.points,fields,{...cfg,...archerDefaults,climbMode:'archer'})
test('own-route mode keeps all fixes; airport mode requires exactly two endpoints',()=>{
  assert.equal(row.route,'A B C')
  assert.throws(()=>planRows('A B C','airports',db,fields))
  assert.throws(()=>planRows('A B','route',db,fields))
  assert.equal(planRows('A C','airports',db,fields).length,5)
  assert.deepEqual(levels(cfg,'fixed'),[3500])
  assert.deepEqual(levels(cfg,'even'),[2500,4500,6500,8500,10500])
})
test('Vy climb uses height bands, departure elevation and the signed wind component',()=>{
  assert.equal(c.at(0).ias,74)
  assert.ok(c.at(0).gs>73&&c.at(0).gs<76)
  assert.equal(c.altitude(c.top),3500)
  assert.ok(c.climb.at(0).fpm>c.climb.at(c.top).fpm)
  assert.equal(c.at(c.top).climbGal,1.35)
  assert.ok(climbPlan(1000,3500,cfg).nm<c.top)
  assert.ok(climbPlan(0,3500,{...cfg,hot:20}).nm>c.top)
  assert.ok(climbPlan(0,3500,{...cfg,tailwind:-15}).nm<c.top)
  assert.equal(profile(row.points,fields,{...cfg,alt:13000}).valid,false)
})
test('Archer and manual modes do not use Cessna fuel or speeds',()=>{
  assert.equal(a.at(0).ias,76)
  assert.notEqual(a.top,c.top)
  assert.equal(a.at(a.top).climbGal,null)
  const trip=fuelPlan(a,row.nm,115,{...archerDefaults,reserveMin:60},a.top)
  assert.equal(trip.climb,a.climb.minutes*15/60)
  assert.equal(trip.minutes,a.at(row.nm).minutes)
  assert.equal(trip.used,trip.climb+archerDefaults.taxi)
  assert.equal(climbPlan(0,3000,{climbMode:'manual',climbGS:80,climbRate:500}).nm,8)
})
test('phase timing is continuous and uses pattern GS after the arrival gate',()=>{
  const route=[...row.points.slice(0,-1),{id:'join',pattern:true,at:115},{...row.points.at(-1),pattern:true}]
  const p=profile(route,fields,cfg)
  assert.equal(p.at(p.top).gs,110)
  assert.equal(p.at(p.tod).gs,95)
  assert.equal(p.at(115).gs,80)
  assert.ok(Math.abs(p.at(120).minutes-p.at(115).minutes-3.75)<1e-6)
  assert.equal(p.altitude(120),100)
})
const now=Date.parse('2026-01-01T15:00Z')
const data={updateTime:new Date(now).toISOString(),periods:['Sunny','Patchy Fog'].map((shortForecast,i)=>({
  shortForecast,windSpeed:'8 mph',startTime:new Date(now+i*3600000).toISOString(),endTime:new Date(now+(i+1)*3600000).toISOString()
}))}
test('hourly weather matches the ETA, not just the departure hour, never substitutes missing data',()=>{
  const r={...row,p:c,checkpoints:checkpoints(row)}
  const wx=timedWeather(r,new Map(r.checkpoints.map(x=>[x.key,data])),now,now)
  assert.equal(wx.marks[0].level,0)
  assert.equal(wx.marks.at(-1).level,2)
  assert.equal(matchPeriod(data,now+3600000,now).level,2)
  assert.equal(matchPeriod(data,now+7200000,now).level,-1)
  assert.equal(matchPeriod({...data,updateTime:'2025-12-30T00:00Z'},now,now).level,-1)
  assert.equal(matchPeriod(null,now,now).level,-1)
})
test('timed alternatives skip infeasible levels and penalize weather and missing samples',async()=>{
  const short={...row,points:[row.points[0],{...row.points.at(-1),at:20}],nm:20}
  const all=await compareLevels(short,cfg,[3500,11500],fields,[],async()=>{},()=>0,()=>true)
  assert.deepEqual(all.map(r=>r.valid),[true,false])
  const calm={issues:[],missing:false},fog={issues:['Visibility'],severity:2,missing:false}
  const ranked=rank([{...all[0],forecast:fog},{...all[0],forecast:calm}],new Map())
  assert.equal(ranked[0].wx,calm)
})
test('O69 departure turn meets the 1500 ft gate on the full cruise climb curve',()=>{
  const points=[{id:'O69',p:[-122.61,38.26]},{id:'C',p:[-121,39]}]
  const runway=[['29',-122.600218,38.254925,'Y'],['11',-122.610429,38.260661,'N']]
  for(const climbMode of ['vy','archer','manual'])for(const alt of [1500,1800,3500,11500]){
    const settings={...cfg,alt,climbMode,climbGS:80,climbRate:500}
    const legs=withDeparture(points,runway,90,settings)
    const p=profile(legs,{O69:90,C:100},settings)
    assert.ok(p.valid)
    assert.ok(p.altitude(legs[1].at)>=1500)
  }
})
