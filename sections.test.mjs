import test from 'node:test'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {parse} from './route.mjs'
import {sections} from './sections.mjs'

const route=[{p:[0,0],at:0},{p:[10,0],at:10}]
const box=(a,b)=>[[a,-1],[a,1],[b,1],[b,-1],[a,-1]]
const feature=(rings,props={},type='Polygon')=>({
  properties:{CLASS:'D',IDENT:'XYZ',LOWER_CODE:'SFC',UPPER_CODE:'MSL',UPPER_VAL:2500,...props},
  geometry:{type,coordinates:rings}
})
const ranges=(fs,points=route)=>sections(points,fs).map(v=>[v.lo,v.hi])

test('Concavity, same-winding holes and overlapping MultiPolygon parts',()=>{
  const shape=[[1,-2],[1,2],[9,2],[9,-2],[6,-2],[6,1],[4,1],[4,-2],[1,-2]]
  const hole=box(2,3)
  assert.deepEqual(ranges([feature([shape,hole])]),[[1,2],[3,4],[6,9]])
  const multi=feature([[shape,hole],[box(3,7)]],{},'MultiPolygon')
  assert.deepEqual(ranges([multi]),[[1,2],[3,9]])
})

test('Clips at the endpoints and joins connected legs by mileage, preserving re-entry',()=>{
  const points=[{p:[0,0],at:0},{p:[5,0],at:10},{p:[5,2],at:18},{p:[5,0],at:26}]
  assert.deepEqual(ranges([feature([box(-2,6)])],points),[[0,14],[22,26]])
  assert.deepEqual(ranges([feature([box(1,4)]),feature([box(3,5)]),feature([box(5,7)])]),[[1,7]])
})

test('Tangent vertices have no length, but shared edges and narrow bands do',()=>{
  assert.deepEqual(ranges([feature([[[1,2],[4,0],[7,2],[1,2]]])]),[])
  assert.deepEqual(ranges([feature([[[1,0],[4,0],[7,2],[1,0]]])]),[[1,4]])
  const [[lo,hi]]=ranges([feature([box(7,7.00001)])])
  assert.ok(Math.abs(hi-lo-.00001)<1e-10)
})

test('Stacked shelves retain limits and exclusions; unsupported vertical references are omitted',()=>{
  const zone=props=>feature([box(1,6)],props)
  const base={lo:1,hi:6,id:'D',code:'XYZ',floor:null,top:2500,exclusive:false}
  const upper={CLASS:'B',ICAO_ID:'KXYZ',LOWER_CODE:'MSL',LOWER_VAL:2500,UPPER_VAL:10000}
  assert.deepEqual(sections(route,[
    zone({UPPER_DESC:'TNI'}),zone(upper),zone({...upper,EXCLUSION:'1'}),
    zone({UPPER_CODE:'STD'}),zone({LOWER_CODE:'AGL'}),zone({CLASS:'E'})
  ]),[
    {...base,exclusive:true},
    {...base,id:'B',code:'KXYZ',floor:2500,top:10000},
    {...base,id:'B',code:'KXYZ',floor:2500,top:10000,exclusion:true}
  ])
})

test('Public example crosses KRHV and overlapping KSFO shelves symmetrically',()=>{
  const load=name=>JSON.parse(gunzipSync(readFileSync(new URL(name+'.gz',import.meta.url))))
  const db=load('fixes'),air=load('airspace')
  const text='KRHV VPCAL KLVK SALAD VPWAL KCCR SGD O69'
  const points=parse(text,db),total=points.at(-1).at
  const forward=sections(points,air),back=sections(parse(text.split(' ').reverse().join(' '),db),air)
  assert.equal(forward[0].code,'KRHV')
  assert.equal(forward[0].lo,0)
  assert.ok(forward.some(v=>v.code==='KSFO'&&v.lo<forward[0].hi&&v.floor>forward[0].top))
  assert.equal(forward.length,back.length)
  for(const f of forward)assert.ok(back.some(v=>v.code===f.code&&v.floor===f.floor&&v.top===f.top&&
    Math.abs(v.lo+f.hi-total)<1e-7&&Math.abs(v.hi+f.lo-total)<1e-7))
})
