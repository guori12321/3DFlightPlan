import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {graphicStatus,zoneSpans,zoneChecks,zoneOverlay} from './zones.mjs'
import {parse} from './route.mjs'
const points=parse('37,-121 38,-121',{})
const feature={geometry:{type:'Polygon',coordinates:[[[-122,37.3],[-120,37.3],[-120,37.7],[-122,37.7],[-122,37.3]]]},
  properties:{kind:'P',NAME:'Test only',LOWER_CODE:'SFC',LOWER_VAL:0,UPPER_VAL:'3000',UPPER_UOM:'FT',UPPER_CODE:'MSL'}}
function hit(properties,altitude=()=>2500){
  const f={...feature,properties:{...feature.properties,...properties}}
  return zoneChecks(zoneSpans(points,[f]),points,{breaks:[],top:30,tod:38,altitude})[0]
}
test('Altitude separation respects excluded tops and interior profile knots',()=>{
  assert.equal(hit({}).level,2)
  assert.equal(hit({},()=>3000).level,2)
  assert.equal(hit({UPPER_DESC:'TNI'},()=>3000).level,0)
  assert.equal(hit({kind:'R'},d=>d===30?2500:4500).level,2)
  assert.equal(hit({kind:'R',LOWER_CODE:'MSL',LOWER_UOM:'FT',LOWER_VAL:'2800'}).separate,true)
  assert.equal(hit({kind:'R',UPPER_CODE:'STD',UPPER_UOM:'FL'},()=>6000).level,2)
})
test('No assumed TFR schedule, and contextual E, Mode C and TRSA are not bans',()=>{
  for(const kind of ['TFR','DEF','ADIZ'])assert.equal(hit({kind,UPPER_CODE:null}).level,2)
  for(const kind of ['MOA','NSA','ALERT','W','DANGER'])assert.equal(hit({kind}).level,1)
  for(const kind of ['E','MODE-C','TRSA'])assert.equal(hit({kind}).level,0)
  assert.equal(zoneOverlay({zones:[hit({kind:'TFR'}),hit({kind:'E'})]}).length,1)
  const stadium={geometry:{type:'Point',coordinates:[-121.04,37.4]},properties:{kind:'STADIUM'}}
  assert.equal(zoneSpans(points,[stadium]).length,1)
})
test('Incomplete or stale graphical collections never become current',()=>{
  const now=Date.now()
  const data={count:1,timeStamp:new Date(now).toISOString(),features:[{...feature,properties:{kind:'TFR'}}]}
  assert.equal(graphicStatus(data,now),'snapshot')
  assert.equal(graphicStatus(data,now+76*60000),'old')
  assert.equal(graphicStatus({...data,count:2},now),'missing')
  assert.equal(graphicStatus({...data,count:0,features:[]},now),'missing')
  assert.equal(graphicStatus(data,now-3600000),'missing')
  assert.equal(graphicStatus(null),'missing')
})
test('Bundled FAA chart families are present and Alert is distinct from Class A',()=>{
  const data=JSON.parse(gunzipSync(readFileSync(new URL('zones.gz',import.meta.url))))
  const kinds=new Set(data.features.map(f=>f.properties.kind))
  for(const key of ['P','R','MOA','W','ALERT','A','E','MODE-C','NSA','TRSA','ADIZ','DEF','STADIUM'])assert.ok(kinds.has(key))
  assert.ok(data.features.filter(v=>v.properties.kind==='ALERT').every(f=>f.properties.NAME.startsWith('A-')))
  const limited=zoneSpans(points,data.features)
  assert.ok(limited.length&&limited.length<data.features.length)
})
