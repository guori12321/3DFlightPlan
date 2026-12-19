import test from 'node:test'
import assert from 'node:assert/strict'
import {courseAt,wrap,orbit,preset,blend} from './camera.mjs'

test('Chase orbit tracks both drag axes; wheel and pinch preserve orbit',()=>{
  const start=preset('chase')
  const moved=orbit(start,200,150)
  assert.deepEqual(moved,{yaw:38,pitch:50,zoom:11.6})
  assert.deepEqual(orbit(moved,0,0,2),{...moved,zoom:12.6})
  assert.deepEqual(preset('chase'),start)
})
test('Rotate by shortest arc near north, preserving relative view',()=>{
  const pts=[{at:0,bearing:170},{at:5,bearing:-170},{at:10}]
  assert.equal(courseAt(pts,0),170)
  assert.equal(Math.abs(courseAt(pts,5)),180)
  assert.equal(courseAt(pts,8),-170)
  const headings=Array.from({length:201},(_,i)=>courseAt(pts,4+i/100)+38)
  for(let i=1;i<headings.length;i++)assert.ok(Math.abs(wrap(headings[i]-headings[i-1]))<1)
})
test('Short pattern legs still pass through their own bearing',()=>{
  const pts=[{at:0,bearing:0},{at:1,bearing:90},{at:1.1,bearing:180},{at:2}]
  assert.ok(Math.abs(courseAt(pts,1.05)-90)<1e-8)
  assert.equal(courseAt(pts,1),45)
  assert.equal(courseAt(pts,1.1),135)
})
test('Camera clamps extreme gestures and interpolates angles through the seam',()=>{
  const a=orbit(preset('top'),0,900,1e-10)
  assert.equal(a.pitch,0);assert.equal(a.zoom,8)
  const b=orbit(a,0,-900,1e10)
  assert.equal(b.pitch,75);assert.equal(b.zoom,15)
  assert.equal(Math.abs(blend({...a,yaw:179},{...b,yaw:-179},.5).yaw),180)
})
