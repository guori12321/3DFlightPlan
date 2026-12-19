import test from 'node:test'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {nearest,readout,sameLayer} from './nearest.mjs'
import {pattern,withArrival,withDeparture,demoRunway} from './pattern.mjs'
import {profile,reminders,locationAt} from './model.mjs'
import {calls,crossing} from './radio.mjs'
import {parse} from './route.mjs'
const get=id=>JSON.parse(gunzipSync(readFileSync(new URL(id+'.gz',import.meta.url))))
const db=get('fixes'),fields=get('airports'),air=get('airspace'),runways=get('runways')
const route=parse('KRHV VPCAL KLVK SALAD VPWAL KCCR SGD O69',db)
const cfg={gs:110,alt:3500,fpm:500,target:1000}
const enabled=new Set('BCD')
const path=profile(route,fields,cfg)
const rhv=runways.KRHV['13L/31R'].slice().reverse()
const square=n=>[[-n,-n],[n,-n],[n,n],[-n,n],[-n,-n]]
const synthetic=(floor,top,extra={},rings=[square(1)])=>({
  properties:{CLASS:'B',IDENT:'TEST',LOWER_CODE:'MSL',LOWER_VAL:floor,UPPER_CODE:'MSL',UPPER_VAL:top,bounds:[-1,-1,1,1],...extra},
  geometry:{type:'Polygon',coordinates:rings}
})
test('occupied layer wins over vertically closer external layers and respects exclusive tops',()=>{
  const a=synthetic(1000,2000,{UPPER_DESC:'TNI'}),b=synthetic(2000,3000)
  const at=z=>nearest([a,b],[0,0],z,enabled)
  assert.equal(at(1999).floor,1000)
  assert.equal(at(2000).floor,2000)
  assert.equal(at(3000).status,'inside')
  assert.equal(readout(nearest([a],[0,0],2000,enabled)),'At top · excluded')
  assert.equal(readout(at(3000.9)),'<1 ft above')
  assert.equal(readout(at(500)),'500 ft below')
  assert.ok(sameLayer({...at(500)},at(500)))
})
test('holes and lateral bounds are not vertical separation',()=>{
  const shape=synthetic(1000,2000,{},[square(1),square(.05)])
  assert.equal(readout(nearest([shape],[0,0],900,enabled)),'3.0 NM lateral')
  assert.equal(nearest([shape],[1.1,0],900,enabled),null)
  assert.equal(nearest([shape],[.1,0],NaN,enabled),null)
  assert.equal(nearest([shape],[.1,0],900,new Set('D')),null)
  assert.equal(nearest([synthetic(1,2,{EXCLUSION:'1'})],[0,0],1,enabled),null)
})
test('Bay Area rehearsal moves through, below, above and beyond shelves',()=>{
  const near=d=>nearest(air,locationAt(route,d),path.altitude(d),enabled)
  assert.equal(near(0).status,'inside')
  assert.equal(near(18.5).code,'KLVK')
  assert.equal(readout(near(18.5)),'600 ft above')
  assert.equal(readout(near(33)),'1,500 ft below')
  assert.equal(near(70),null)
})
test('circuit climbs, stays level to abeam and returns to field on either side',()=>{
  for(const side of ['R','L']){
    const {points,profile:p}=pattern(rhv,side,'lap',135,1000)
    assert.deepEqual(points.at(-1).p,points[0].p)
    assert.equal(p.altitude(0),135)
    assert.equal(p.altitude(p.top),1135)
    assert.equal(p.altitude(p.tod),1135)
    assert.equal(p.altitude(points.at(-1).at),135)
    assert.equal(points[4].p[0]>db.KRHV[0][0],side==='R')
    assert.ok(points.every((v,i)=>!i||v.at>points[i-1].at))
  }
  assert.throws(()=>pattern(rhv,'','lap',135,1000))
})
test('departure exits and arrival begins on the requested side',()=>{
  const dep=pattern(rhv,'R','departure',135,1000)
  assert.equal(dep.profile.tod,null)
  assert.equal(dep.points.at(-1).id,'Right 45° exit')
  const arr=pattern(rhv,'R','arrival',135,1000)
  assert.equal(arr.profile.altitude(0),1135)
  assert.equal(arr.points.at(-1).id,'Land 31R')
})
test('O69 arrival integration preserves destination identity and level downwind',()=>{
  const pts=withArrival(route,runways.O69['11/29'],'L')
  const p=profile(pts,fields,cfg)
  assert.equal(pts.at(-1).id,'O69')
  assert.equal(p.altitude(pts.find(v=>v.abeam).at),fields.O69+1000)
  assert.equal(p.altitude(pts.at(-1).at),fields.O69)
})
test('archived airport matches are distinct from calls and cannot be skipped by a large tick',()=>{
  const events=calls(route,path,reminders(route,air,path,7),db)
  assert.equal(events.filter(e=>e.record).length,3)
  assert.equal(crossing(events,0,30),2)
  assert.equal(crossing(events,2,30),8)
  assert.equal(crossing(events,8,9),undefined)
  assert.ok(!events.some(e=>!e.record&&e.title.includes('KLVK')))
  assert.deepEqual(calls(route,{valid:false},[],db),[])
})
test('towered circuit has downwind and base prompts; no invented tower at O69',()=>{
  for(const [code,pair] of [['KRHV',rhv],['O69',runways.O69['11/29']]]){
    const drill={...pattern(pair,'R','lap',fields[code],1000),code}
    const {points,profile:p}=drill
    const events=calls(points,p,reminders(points,air,p,7),db,drill)
    assert.equal(events.filter(e=>!e.record).length,code==='O69'?0:3)
  }
})
import {weekBounds,variants} from './radio.mjs'
import {candidates,stationsFor,terrainCheck,rank,weatherFlags} from './suggest.mjs'
test('weekly recording filter uses Pacific Mondays, including across years',()=>{
  assert.deepEqual(weekBounds(new Date('2026-01-01T03:00:00Z')),['2025-12-29','2025-12-31'])
  assert.deepEqual(weekBounds(new Date('2026-07-06T06:59:00Z')),['2026-06-29','2026-07-05'])
  assert.ok(['Higher','Lower','Reroute'].every(x=>variants.some(([name])=>name===x)))
})
test('region comparison generates bounded alternatives with valid fixes for both endpoints',()=>{
  const rows=candidates('KRHV O69',db,fields)
  assert.equal(rows.length,5)
  assert.ok(stationsFor(rows,db,fields).length<=7)
  for(const r of rows){
    assert.equal(r.points[0].id,'KRHV')
    assert.equal(r.points.at(-1).id,'O69')
    assert.ok(r.nm>=rows[0].nm)
  }
  assert.throws(()=>candidates('KRHV KSEA',db,fields))
})
test('stale observations, unknown sky and fog never count as benign weather',()=>{
  const time=Date.parse('2026-11-22T12:00Z')
  const wx=(rawMessage,age=0)=>weatherFlags({wx:['TEST']},new Map([['TEST',{rawMessage,timestamp:new Date(time-age*60000).toISOString()}]]),time)
  assert.equal(wx('10SM CLR').missing,false)
  assert.equal(wx('10SM CLR',90).missing,true)
  assert.equal(wx('10SM').missing,true)
  assert.deepEqual(wx('1 1/2SM BR BKN009').issues,['TEST'])
})
test('three traces detect off-center ridges; missing data blocks a suggestion',async()=>{
  const r=candidates('KRHV O69',db,fields)[0]
  const positions=[]
  const row=await terrainCheck(r,cfg,fields,[],async()=>{},p=>{positions.push(p);return positions.length===302?5000:0},()=>true)
  assert.equal(row.negative,true)
  assert.equal(positions.length%3,0)
  row.wx=[]
  assert.ok(rank([row],new Map())[0].cautions.includes('weather gaps'))
  const gapped=await terrainCheck(r,cfg,fields,[],async()=>{},()=>NaN,()=>true)
  assert.equal(gapped.missing,true)
})

import {tone,tones} from './nearest.mjs'
import {quietOne} from './pattern.mjs'
import {edit,hitTest} from './edit-route.mjs'
import {fuelPlan} from './fuel.mjs'
import {envelope} from './model.mjs'
import {flank,evaluateProximity,groupAlerts,nextAlert} from './proximity.mjs'
import {airport,briefing} from './brief.mjs'
import {sections} from './sections.mjs'
test('color changes on the same shelf above and below, including thresholds',()=>{
  const area=synthetic(2000,4000)
  for(const [ft,expected] of [[501,tones.far],[500,tones.near],[101,tones.near],[100,tones.critical],[0,tones.critical]]){
    for(const alt of [4000+ft,2000-ft,4000-ft,2000+ft]){
      assert.equal(tone(nearest([area],[0,0],alt,enabled),alt),expected)
    }
  }
  assert.equal(tone(null,0),tones.far)
  assert.equal(tone(nearest(air,route[0].p,path.altitude(0),enabled),path.altitude(0)),tones.far)
})
test('lateral proximity requires compatible altitudes and accounts for inside edge',()=>{
  const area=synthetic(2000,4000)
  const check=(nm,alt)=>tone(nearest([area],[1+nm/60,0],alt,enabled),alt)
  assert.equal(check(.1,3000),tones.critical)
  assert.equal(check(.5,3000),tones.near)
  assert.equal(check(-.1,3000),tones.critical)
  assert.equal(check(.02,1700),tones.near)
  assert.equal(check(.02,1200),tones.far)
  assert.equal(check(.6,2001),tones.far)
})
test('alert strips group close samples; banner limited to two NM',()=>{
  const track=[0,1,2,3,4].map((at,i)=>{
    const s={at,p:[i/100,0],height:[980,0,899,900,0][i]}
    s.alerts=evaluateProximity(s,1000,6,[])
    s.level=s.alerts[0]?.level
    return s
  })
  assert.equal(track[0].alerts.length,0)
  assert.equal(nextAlert(track,0).level,1)
  assert.equal(nextAlert(track,1).level,2)
  assert.equal(nextAlert(track,3.5),undefined)
  assert.equal(groupAlerts(track).events.length,1)
  assert.equal(groupAlerts(track).events[0].at,3)
  assert.equal(flank(track,1).length,4)
  assert.equal(evaluateProximity(track[1],1900,6,[synthetic(2000,3000)])[0].level,2)
})
test('custom aircraft changes the glide envelope and modeled burn',()=>{
  const p={valid:true,top:20,tod:80}
  const f={climbBurn:11,cruiseBurn:9,descentBurn:7,taxi:1,reserveMin:60,usable:15}
  const trip=fuelPlan(p,100,100,f,0)
  assert.ok(Math.abs(trip.burn-10)<1e-9)
  assert.deepEqual([trip.used,trip.required,trip.margin],[1,19,-4])
  assert.ok(fuelPlan(p,100,100,{...f,cruiseBurn:12}).burn>trip.burn)
  const footprint=ratio=>envelope([0,0],3000,{ratio,reserve:500,wind:10,from:0,glideSpeed:75},()=>0)
  assert.ok(footprint(12)[0][1]>footprint(9)[0][1])
  assert.deepEqual(footprint(9)[0],footprint(9).at(-1))
})
test('quiet departure and chart editing lock synthetic legs and preserve input indices',()=>{
  const departure=quietOne(route,rhv)
  assert.equal(departure[1].noise,true)
  assert.equal(departure[2].noise,true)
  const hit=i=>hitTest(departure,departure,departure[i].p,p=>p,.0001)
  assert.throws(()=>edit('KRHV VPCAL KLVK',hit(1),[0,0]),/locked/)
  assert.equal(edit('KRHV VPCAL KLVK',hit(3),[-121,37]),'KRHV 37.00000,-121.00000 KLVK')
  assert.equal(quietOne(route,[...rhv].reverse()),route)
})
test('route brief uses matched FAA keys, not navaids or inherited keys',()=>{
  const {airports:index}=get('brief')
  assert.equal(airport(index,'KRHV'),airport(index,'RHV'))
  for(const id of ['constructor','KXYZW','KO69','37,-121'])assert.equal(airport(index,id),undefined)
  const fwd=briefing(index,route,sections(route,air))
  assert.equal(fwd.dest.id,'O69')
  assert.ok(fwd.dest.tie&&fwd.dest.com.some(([use])=>use==='CTAF'))
  assert.ok(fwd.origin.diagram&&fwd.origin.com.some(([use,freq,sector])=>use==='LCL/P'&&sector.includes('31R')))
  assert.ok(fwd.clips.length>=2&&fwd.regional.length>=2)
  assert.equal(fwd.list.filter(r=>r.a.id==='KLVK').length,1)
  const back=briefing(index,[...route].reverse(),[])
  assert.equal(back.dest.id,'KRHV')
  assert.notDeepEqual(back.clips,fwd.clips)
  const drill=briefing(index,route,[],'KHAF')
  assert.equal(drill.list.length,1)
  assert.equal(drill.dest.id,'KHAF')
})

const pet29=[...runways.O69['11/29']].reverse()
test('only reviewed runway examples are seeded; original fixes are immutable',()=>{
  assert.deepEqual(['KRHV','RHV','O69','KLVK','37,-122'].map(demoRunway),['31R','31R','29','',''])
  const orig=structuredClone(route)
  const out=withDeparture(route,rhv,135,{...cfg,climbRate:500})
  const pts=withArrival(out,pet29,'R')
  const stops=pts.filter(v=>!v.curve).map(v=>v.id)
  assert.deepEqual(route,orig)
  assert.deepEqual(stops.slice(-6),['45° entry','29 R DW','Abeam 29','Base','Final','O69'])
  assert.equal(stops[2],'Quiet One · demo')
  assert.deepEqual(pts.at(-1).p,pet29[0].slice(1,3))
  const p=profile(pts,fields,cfg)
  assert.equal(p.valid,true)
  assert.equal(p.altitude(pts.find(v=>v.abeam).at),1090)
  const height=pts.filter(v=>v.pattern).map(v=>p.altitude(v.at))
  assert.ok(height.every((z,i)=>!i||z<=height[i-1]+1e-6))
  assert.equal(height.at(-1),90)
})
test('O69 departure length tracks climb performance and is separate from closed traffic',()=>{
  const direct=parse('O69 SGD KRHV',db)
  let last=Infinity
  for(const climbRate of [400,500,800]){
    const c={...cfg,climbRate}
    const pts=withDeparture(direct,pet29,90,c)
    assert.equal(pts[1].gate,1500)
    assert.ok(pts[1].at<last)
    last=pts[1].at
    assert.ok(profile(pts,fields,c).altitude(last)>=1500)
    assert.equal(profile(pts,fields,{...c,alt:1300}).valid,false)
    assert.deepEqual(pts.filter(p=>!p.noise).map(p=>p.id),['O69','SGD','KRHV'])
  }
  const lap=pattern(pet29,'R','lap',90,1000,'O69')
  assert.ok(lap.profile.altitude(lap.points.find(p=>p.id==='Crosswind').at)>=800)
  assert.throws(()=>pattern(pet29,'R','lap',90,500,'O69'),/gate/)
  const departure=pattern(pet29,'R','departure',90,1000,'O69')
  assert.equal(departure.profile.goal,1500)
})
function assertNoCrossings(pts,label){
  const side=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x)
  for(let i=1;i<pts.length;i++){
    assert.ok(pts[i].at>pts[i-1].at,label)
    const a=pts[i-1].p,b=pts[i].p
    for(let j=i+2;j<pts.length;j++){
      const c=pts[j-1].p,d=pts[j].p
      assert.ok(!(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0),label+' segments '+i+' / '+j)
    }
  }
}
test('O69 arrival and departure from 17 directions on 29 and 11 avoid self-crossing',()=>{
  for(const id of 'KRHV KLVK SGD KSTS KDVO KHAF KSQL KMRY KCCR KAPC KPAO KTRK KTVL KACV KUKI KOAK KSFO'.split(' ')){
    for(const [pair,side] of [[pet29,'R'],[runways.O69['11/29'],'L']]){
      const name=id+' '+pair[0][0]
      const arr=withArrival(parse(id+' O69',db),pair,side)
      assertNoCrossings(arr,name+' arrival')
      assert.ok(arr.some(p=>p.id===pair[0][0]+' '+side+' DW'))
      assertNoCrossings(withDeparture(parse('O69 '+id,db),pair,90,{...cfg,climbRate:500}),name+' departure')
    }
  }
})
test('route comparison uses both airports despite synthetic climb and turn samples',()=>{
  for(const [src,dest,pair] of [['KRHV','KMRY',rhv],['O69','KCCR',pet29]]){
    const rows=candidates(src+' '+dest,db,fields)
    for(const row of rows)row.points=withDeparture(row.points,pair,fields[src],{...cfg,climbRate:500})
    assert.ok(stationsFor(rows,db,fields).length<=7)
    assert.ok(rows.every(r=>r.wx.includes(dest)))
  }
})
