import test from 'node:test'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {profile,reminders,envelope,join,circuit} from './model.mjs'
import {parse} from './route.mjs'
const get=n=>JSON.parse(gunzipSync(readFileSync(new URL(n+'.gz',import.meta.url))))
const cfg={alt:3500,gs:110,fpm:500,target:1000,ratio:9,reserve:500,wind:0,from:0}
const db=get('fixes'),fields=get('airports'),air=get('airspace')
test('KRHV joins right downwind before descending through base and final',()=>{
 const p=join(parse('O69 SGD KCCR VPWAL SALAD KLVK VPCAL KRHV',db),circuit(...get('runways').KRHV['13L/31R'].reverse()),'31R')
 const f=profile(p,fields,cfg)
 assert.deepEqual(p.slice(-4).map(v=>v.id),['31R DW','Base','Final','KRHV'])
 assert.ok(p.at(-4).p[0]>db.KRHV[0][0])
 assert.equal(f.altitude(p.at(-4).at),fields.KRHV+1000)
 assert.equal(f.altitude(p.at(-1).at),fields.KRHV)
 assert.ok(reminders(p,air,f,7).some(e=>e.label.includes('D KRHV')&&e.at<e.entry))
})
test('Initial airspace, infeasible high destination, no false TOD',()=>{
 const p=parse('KRHV KLVK KTVL',db),f=profile(p,fields,cfg)
 assert.ok(!f.valid)
 const events=reminders(p,air,f,7)
 assert.ok(events.some(e=>e.entry===0&&e.label.includes('KRHV')))
 assert.ok(!events.some(e=>e.kind==='TOD'))
})
test('Narrow polygon and re-entry detected',()=>{
 const p=parse('37,-122 37,-121 37,-122',db)
 const air=[{properties:{CLASS:'C',IDENT:'TEST',bounds:[-121.501,36,-121.5009,38]},geometry:{type:'Polygon',coordinates:[[[-121.501,36],[-121.501,38],[-121.5009,38],[-121.5009,36],[-121.501,36]]]}}]
 assert.equal(reminders(p,air,profile(p,fields,cfg),7).length,2)
})
test('TNI excludes level flight and touches at the ceiling; TI includes them',()=>{
 const points=[{at:0,p:[-122,37]},{at:10,p:[-121.8,37]}]
 const geometry={type:'Polygon',coordinates:[[[-123,36],[-123,38],[-121,38],[-121,36],[-123,36]]]}
 function entries(upper,start,end){
  const properties={CLASS:'D',IDENT:'TEST',bounds:[-123,36,-121,38],LOWER_CODE:'SFC',UPPER_CODE:'MSL',UPPER_VAL:2500,UPPER_DESC:upper}
  const prof={valid:true,altitude:d=>start+(end-start)*d/10}
  return reminders(points,[{geometry,properties}],prof,0).map(e=>e.entry)
 }
 for(const upper of ['TI','TNI']){
  assert.deepEqual(entries(upper,2499,2499),[0])
  assert.deepEqual(entries(upper,2501,2501),[])
  assert.deepEqual(entries(upper,2500,2500),upper==='TI'?[0]:[])
  assert.deepEqual(entries(upper,2500,3000),upper==='TI'?[0]:[])
  assert.deepEqual(entries(upper,3000,2500),upper==='TI'?[10]:[])
  assert.deepEqual(entries(upper,2000,3000),[0])
  assert.deepEqual(entries(upper,3000,2000),[5])
 }
})
test('Ridge, missing terrain, below-reserve and 20kt headwind truncate glide',()=>{
 const point=[-122,37]
 const nm=(fn,wind=0)=>(envelope(point,3500,{...cfg,wind},fn)[0][1]-37)*60
 assert.ok(nm(()=>0)>4.35&&nm(()=>0)<4.5)
 assert.ok(nm(()=>0,20)<3.2)
 assert.ok(nm(p=>p[1]>37.02?5000:0)<1.21)
 assert.ok(envelope(point,3500,cfg,()=>NaN).every(p=>!p))
 assert.equal(nm(()=>3100),0)
})
