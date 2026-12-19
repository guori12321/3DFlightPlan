import test from 'node:test'
import assert from 'node:assert/strict'
import {flightZoom,meters,perspective,airPaths,stations} from './airpath.mjs'
import {nearby,shelf} from './volumes.mjs'

const center=[-121.8,37.3]
const view={center,width:980,height:490,bearing:0,pitch:71,fov:36.87,elevation:meters(3500),
  zoom:flightZoom(center[1],490,36.87,11.6,0)}
test('Aircraft is centered at MSL; ground drops during climb and rises over higher terrain',()=>{
  const project=perspective(view)
  assert.deepEqual(project(center,3500),[490,245])
  assert.ok(project(center,0)[1]>project(center,1700)[1])
  assert.ok(project(center,1700)[1]>245+78)
  assert.ok(project(center,3900)[1]<245)
  const lower=perspective({...view,elevation:meters(3000)})
  assert.ok(lower(center,1700)[1]<project(center,1700)[1]-20)
  assert.equal(project([-121.8,37],0),null)
})
test('A vertical view collapses the drop line but retains altitude and correct bearing',()=>{
  const project=perspective({...view,pitch:0,bearing:90})
  assert.deepEqual(project(center,0),[490,245])
  assert.ok(project([-121.7,37.3],3500)[1]<245)
  assert.ok(project([-121.8,37.4],3500)[0]<490)
})
test('Terrain conflict segments are distinct from unavailable samples',()=>{
  const route=z=>airPaths(p=>p,[0,1,2].map(at=>({at,p:[at,2],height:z})),1,{altitude:()=>1000})
  assert.ok(route(1100).below)
  assert.ok(!route(NaN).below&&!route(NaN).normal&&route(NaN).unknown)
  assert.ok(route(500).normal)
})
const zone={CLASS:'D',ICAO_ID:'KXYZ',LOWER_CODE:'SFC',LOWER_VAL:0,UPPER_CODE:'MSL',UPPER_VAL:2900,UPPER_DESC:'TNI',bounds:[-122,37,-121,38]}
test('Surface is terrain, not zero MSL; upper exclusivity and absolute floors survive',()=>{
  assert.deepEqual(shelf(zone),{floor:null,top:2900,text:'D · KXYZ   SFC–<2900'})
  assert.equal(shelf({...zone,LOWER_CODE:'MSL',LOWER_VAL:1500}).floor,1500)
  for(const patch of [{EXCLUSION:'1'},{UPPER_CODE:'STD'},{LOWER_CODE:'AGL'},{UPPER_VAL:null}])
    assert.equal(shelf({...zone,...patch}),null)
})
test('Airspace culling preserves holes and separate polygons',()=>{
  const ring=[[0,0],[1,1],[0,0]]
  const geometry={type:'MultiPolygon',coordinates:[[ring,ring],[ring]]}
  const features=[{geometry,properties:zone}]
  assert.deepEqual(nearby(features,center,5).map(v=>v.rings.length),[2,1])
  assert.deepEqual(nearby(features,[-90,40],5),[])
})

test('Fixed route stations include short pattern turns and do not move with playback',()=>{
  const fixes=[{p:[-121,37],at:0},{p:[-121,38],at:60},{p:[-121.0001,38.0001],at:60.01}]
  const track=stations(fixes)
  assert.deepEqual(track.at(-2).p,fixes[1].p)
  assert.equal(track.at(-1).at,60.01)
  assert.ok(track.every((s,i)=>!i||s.at-track[i-1].at<.100001))
  for(const s of track)s.height=200
  track[31].height=1200
  for(const at of [3,3.04,3.12]){
    const view=airPaths(p=>p,track,at,{altitude:()=>1000})
    assert.ok(view.below.length)
  }
})
