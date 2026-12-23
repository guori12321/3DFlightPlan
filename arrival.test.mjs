import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {withArrival,track} from './pattern.mjs'
import {profile,offset} from './model.mjs'
import {vector} from './navtools.mjs'
import {archerDefaults} from './performance.mjs'
const load=name=>JSON.parse(gunzipSync(readFileSync(new URL(name+'.gz',import.meta.url))))
const db=load('fixes'),fields=load('airports'),paved=load('runways').O22['17/35']
const cfg={...archerDefaults,alt:5500,target:1000,climbMode:'archer'}
const origin=db.O22[0]
const diff=(a,b)=>Math.abs((a-b+540)%360-180)
for(const side of ['R','L']){
  const pair=side==='R'?paved:paved.slice().reverse()
  test('O22 '+pair[0][0]+' · west side, level 45 from multiple bearings',()=>{
    for(const bearing of [0,10,45,90,135,180,190,225,270,315,350]){
      const pts=withArrival(track([{id:'Start',p:offset(origin,bearing*Math.PI/180,32)},{id:'O22',p:origin}]),pair,side)
      const entry=pts.find(p=>p.id==='45° entry'),join=pts.find(p=>p.id.endsWith(' DW'))
      assert.ok(entry.p[0]<join.p[0]&&join.p[0]<origin[0])
      const path=profile(pts,fields,cfg)
      assert.ok(path.valid)
      assert.equal(path.altitude(entry.at-.05),3121)
      assert.equal(path.altitude(join.at),3121)
      assert.ok(Math.abs(diff(entry.bearing,vector(pair[1].slice(1,3),pair[0].slice(1,3)).course)-45)<1,bearing)
      assert.ok(pts.every((p,i)=>!i||p.bearing==null||diff(pts[i-1].bearing,p.bearing)<65),bearing)
    }
  })
  test('O22 '+pair[0][0]+' · opposite side midfield then descend outside',()=>{
    const pts=withArrival(track([{id:'Start',p:offset(origin,Math.PI/2,35)},{id:'O22',p:origin}]),pair,side,'cross')
    const path=profile(pts,fields,cfg)
    const cross=pts.find(p=>p.cross),outside=pts.find(p=>p.outside),entry=pts.find(p=>p.id==='45° entry')
    assert.ok(path.valid&&cross.at<outside.at&&outside.at<entry.at)
    assert.equal(path.altitude(cross.at),3621)
    assert.equal(path.altitude(outside.at),3621)
    assert.equal(path.altitude(entry.at-.1),3121)
    assert.equal(profile(pts,fields,{...cfg,alt:3500}).valid,false)
  })
}

import {inboundAt,closest,crossings,compareEnds,windFor,shearNotes,localNotes,cues,turnCheck} from './arrival.mjs'
import {locationAt} from './model.mjs'
import {parse} from './route.mjs'
import {matchPeriod} from './forecast.mjs'
const index=load('brief').airports
test('O22 Archer arrival preserves the original route, separates pavement, turf and displaced thresholds',()=>{
  const raw=parse('KRHV O22',db),copy=structuredClone(raw)
  for(const [pair,side,shift] of [[paved,'R',598],[paved.slice().reverse(),'L',384]]){
    const pts=withArrival(raw,pair,side,'cross')
    const p=profile(pts,fields,cfg)
    assert.ok(!pts.some(v=>v.cross))
    assert.ok(Math.abs(vector(pts.at(-1).p,pair[0].slice(1,3)).nm*6076-shift)<3)
    const events=cues({points:pts,prof:p,cfg,d:0,departureUTC:0})
    assert.ok(events[0].utc>0&&events[0].name==='Start descent')
    assert.ok(events.some(e=>e.name.includes('45° entry')))
    assert.ok(events.at(-1).left<events[0].left)
    assert.ok(p.altitude(pts.find(v=>v.id==='45° entry').at-.1)===3121)
    const at=inboundAt(pts,origin,10)
    assert.ok(Math.abs(vector(origin,locationAt(pts,at)).nm-10)<.001)
    assert.equal(inboundAt(pts,origin,100),null)
    assert.ok(turnCheck(pts,80)<35)
  }
  assert.deepEqual(raw,copy)
  const rows=compareEnds(index.O22,load('runways').O22,{from:10,kt:12})
  assert.deepEqual(rows.slice(0,2).map(r=>[r.id,r.side,r.remaining,r.lda]),[['35','Left',4289,undefined],['17','Right',4075,undefined]])
  assert.ok(rows[0].wind.steady.head>11.9)
  assert.ok(rows.slice(2).every(r=>r.surface==='TURF'))
  assert.equal(index.O22.tower,'NON-ATCT')
  assert.equal(index.RHV.tower,'ATCT')
  assert.ok(index.BUR.wind.some(t=>t.includes('WINDSHEAR')))
  assert.ok(index.O69.noise.some(t=>t.includes('ADOBE')))
})
test('Delta intersections include intermediate altitude breaks, excluded ceilings, repeated entries and unknowns',()=>{
  const points=track([{p:[0,0]},{p:[0,1]}])
  const band={lo:0,hi:60,id:'D',top:2000,floor:null}
  const run=(prof,b=band)=>crossings({points,prof,bands:[b,{...b,exclusion:true}]})
  const flight={valid:true,breaks:[30],altitude:x=>3000-Math.abs(x-30)*100}
  assert.deepEqual(run(flight).map(x=>x.spans),[[[0,20],[40,60]]])
  const edge={valid:true,altitude:()=>2000}
  assert.deepEqual(run(edge)[0].spans,[[0,60]])
  assert.deepEqual(run(edge,{...band,exclusive:true})[0].spans,[])
  assert.equal(run({valid:false})[0].gap,null)
  assert.equal(run(edge,{...band,floor:2500,top:4000})[0].gap,-500)
  assert.equal(run(edge,{...band,top:1500})[0].gap,500)
})
test('wind comparison rejects stale or directionless weather, separates forecast and observed shear mentions',()=>{
  const now=Date.parse('2026-12-23T13:00Z')
  const data={updateTime:'2026-12-23T12:00Z',periods:[{startTime:'2026-12-23T13:00Z',endTime:'2026-12-23T14:00Z',windDirection:'SSW',windSpeed:'5 to 10 mph',shortForecast:'Clear'}]}
  const mark=matchPeriod(data,now+30000,now)
  assert.deepEqual(windFor(mark,now),{from:202.5,kt:8.68976})
  assert.equal(windFor(mark,now+60000),undefined)
  assert.equal(windFor({...mark,direction:'VRB'},now),undefined)
  const reports=[{id:'TEST',obs:{timestamp:data.updateTime,rawMessage:'WS R17'},t:{issuanceTime:data.updateTime,productText:'WS020/25535KT'}}]
  assert.deepEqual(shearNotes(reports,now).map(r=>r.kind),['METAR','TAF'])
  assert.deepEqual(shearNotes(reports,now+7*3600000),[])
  assert.deepEqual(shearNotes([{obs:{timestamp:data.updateTime,rawMessage:'VRB12G28KT'}}],now),[])
})
test('mid-runway wind note is anchored on pavement, not the nearest leg',()=>{
  const m=localNotes('O22',load('runways')).find(n=>n.wind)
  const pts=track(paved.map(r=>({p:r.slice(1,3)})))
  const c=closest(pts,m.p)
  assert.ok(c.nm<.0001&&Math.abs(c.at*2-pts[1].at)<.0001)
})

import {withDeparture,pattern} from './pattern.mjs'
test('O22 turf height stays separate from asphalt and runway 11 never models a departure',()=>{
  const turf=load('runways').O22['11/29']
  const to=parse('KRHV O22',db)
  const arrival=withArrival(to,turf,'R')
  assert.equal(profile(arrival,fields,cfg).goal,2921)
  assert.equal(profile(withArrival(to,paved,'R'),fields,cfg).goal,3121)
  assert.throws(()=>withDeparture(parse('O22 KRHV',db),turf,2121,cfg),/prohibited/)
  assert.throws(()=>pattern(turf,'R','lap',2121,1000,'O22'),/prohibited/)
  assert.equal(pattern(turf,'R','arrival',2121,1000,'O22').afe,800)
})

import {briefAnswers} from './brief-questions.mjs'
test('local arrival questions return the current route, explicit unknowns and dated prices',()=>{
  const points=withArrival(parse('KRHV O22',db),paved,'R')
  const prof=profile(points,fields,cfg)
  const s={points,prof,cfg,d:0,db,holdTOD:true,runways:load('runways'),reports:[],timedMarks:[],winds:new Map(),
    bands:[{id:'D',code:'KRHV',lo:0,hi:3,top:2000,floor:null}]}
  const ask=(query,key)=>briefAnswers(query,s,{dest:index.O22,origin:index.RHV}).get(key)
  assert.match(ask('什么时候开始下降？','entry'),/TOD.*地形/)
  assert.match(ask('提前多远可以45度加入downwind','entry'),/RWY 17 · 45°.*相对机场/)
  assert.match(ask('多高能避开 Delta','airspace'),/KRHV.*2,000 ft MSL/)
  assert.match(ask('noise abatement 区域在哪里','noise'),/Sonora/)
  assert.match(ask('用哪条跑道？','runways'),/未知/)
  s.winds.set('O22',{from:10,kt:12})
  assert.match(ask('用哪条跑道？','runways'),/35 逆风12.0/)
  assert.match(ask('哪个位置可能会有wind shear','shear'),/中段.*不能据此确认/)
  assert.match(ask('哪里加油，停车多少钱','ground'),/普通停机费未知.*2026-12-14/)
  assert.match(ask('where is the fuel?','ground'),/terminal/)
  assert.equal(ask('nothing relevant','ground'),undefined)
})
