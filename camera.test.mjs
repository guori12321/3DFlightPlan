import test from 'node:test'
import assert from 'node:assert/strict'
import {courseAt,wrap,orbit,preset,blend,controls,frameQueue,motionQuality} from './camera.mjs'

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
  assert.equal(a.pitch,10);assert.equal(a.zoom,8)
  const b=orbit(a,0,-900,1e10)
  assert.equal(b.pitch,80);assert.equal(b.zoom,15)
  assert.equal(Math.abs(blend({...a,yaw:179},{...b,yaw:-179},.5).yaw),180)
})

function harness(){
  const handlers={},captured=new Set(),queue=[],frames=[]
  const root={
    ownerDocument:{defaultView:{addEventListener:(k,f)=>handlers[k]=f}},
    addEventListener:(k,f)=>handlers[k]=f,
    hasPointerCapture:id=>captured.has(id),
    setPointerCapture:id=>captured.add(id),
    releasePointerCapture:id=>captured.delete(id),
    classList:{add(){},remove(){},toggle(){}}
  }
  const map=new Proxy({getContainer:()=>root,stop(){}},{get:(obj,key)=>obj[key]??{disable(){},enable(){}}})
  const schedule=frameQueue(now=>{cam.advance(now);frames.push(cam.state)},f=>queue.push(f))
  const cam=controls(map,schedule,()=>{})
  cam.lock(true)
  const send=(type,id,x,y,control=false)=>handlers[type]({pointerId:id,clientX:x,clientY:y,
    target:{closest:()=>control,setPointerCapture(){}},button:0,pointerType:'touch'})
  return {cam,send,queue,frames,schedule}
}

test('Marker drag respects 4px threshold, absolute anchor and clamped reversals',()=>{
  for(const steps of [5,50]){
    const {send,cam}=harness()
    send('pointerdown',1,10,10)
    send('pointermove',1,13,10)
    assert.deepEqual(cam.state,preset('chase'))
    send('pointermove',1,10,-400)
    assert.equal(cam.state.pitch,80)
    for(let i=1;i<=steps;i++)send('pointermove',1,10+i*100/steps,10+i*100/steps)
    assert.deepEqual(cam.state,orbit(preset('chase'),100,100))
    send('pointerup',1,110,110)
    assert.ok(cam.ignoreClick)
    send('pointerdown',2,20,20)
    assert.ok(!cam.ignoreClick)
  }
})
test('Pinch ×2 adds one zoom, reanchors one remaining finger and cancels cleanly',()=>{
  const {send,cam}=harness()
  send('pointerdown',1,10,10)
  send('pointermove',1,60,10)
  const start=cam.state
  send('pointerdown',2,160,10)
  send('pointermove',1,10,10)
  send('pointermove',2,210,10)
  assert.deepEqual(cam.state,{...start,zoom:start.zoom+1})
  send('pointercancel',2,210,10)
  send('pointermove',1,20,10)
  assert.deepEqual(cam.state,orbit(start,10,0,2))
  send('blur')
  send('pointermove',1,210,10)
  assert.deepEqual(cam.state,orbit(start,10,0,2))
})
test('A burst of moves plus playback requests uses one render slot per frame',()=>{
  const {send,queue,frames,schedule}=harness()
  send('pointerdown',1,0,0)
  for(let i=1;i<=60;i++){
    schedule()
    for(let j=0;j<10;j++)send('pointermove',1,i*10+j,0)
    assert.equal(queue.length,1)
    queue.shift()(i*16)
    assert.deepEqual(frames.at(-1),orbit(preset('chase'),i*10+9,0))
  }
  assert.equal(frames.length,60)
})
test('Buttons and unlocked maps keep native input',()=>{
  const {send,cam,queue}=harness()
  send('pointerdown',1,0,0,true)
  send('pointermove',1,80,80)
  cam.lock(false)
  send('pointerdown',2,0,0)
  send('pointermove',2,80,80)
  assert.equal(queue.length,0)
})

test('Slow motion drops raster cost once and restores full resolution after idle',async()=>{
  const changes=[]
  const frame=motionQuality(1.6,r=>changes.push(r))
  for(const t of [0,16,32,80,96,112,850,883,916,949])frame(t)
  assert.deepEqual(changes,[])
  frame(982);frame(1030)
  assert.deepEqual(changes,[1])
  await new Promise(resolve=>setTimeout(resolve,550))
  assert.deepEqual(changes,[1,1.6])
})

test('Reversing zoom at close pattern scale responds on the first click or pinch',()=>{
  const {cam,send}=harness()
  cam.limitZoom(12.94)
  for(let n=0;n<10;n++)cam.zoom(.45)
  assert.equal(cam.state.zoom,12.94)
  cam.zoom(-.45)
  assert.ok(Math.abs(cam.state.zoom-12.49)<1e-6)
  send('pointerdown',1,0,0)
  send('pointerdown',2,100,0)
  send('pointermove',2,300,0)
  assert.equal(cam.state.zoom,12.94)
  send('pointermove',2,280,0)
  assert.ok(cam.state.zoom<12.94)
})

test('North up holds the chart orientation through course changes and restores the relative orbit',()=>{
  const {cam,send}=harness()
  send('pointerdown',1,0,0)
  send('pointermove',1,100,0)
  send('pointerup',1,100,0)
  const prior=cam.state
  assert.equal(cam.bearing(74),74+prior.yaw)
  cam.setNorthUp(true)
  assert.deepEqual(cam.state,prior)
  for(const course of [74,165,-179,-90,0])assert.equal(cam.bearing(course),0)
  send('pointerdown',2,50,30)
  send('pointermove',2,145,80)
  send('pointerup',2,145,80)
  cam.zoom(.5)
  assert.deepEqual(cam.state,{yaw:prior.yaw,pitch:prior.pitch-7,zoom:prior.zoom+.5})
  cam.setNorthUp(false)
  assert.equal(cam.bearing(-90),-90+prior.yaw)
})
test('North up survives a guided camera change and free pan rejoin',()=>{
  const {cam}=harness()
  cam.setNorthUp(true)
  cam.setMode('top',false)
  cam.lock(false)
  cam.lock(true)
  assert.equal(cam.bearing(123),0)
  assert.equal(cam.northUp,true)
  assert.deepEqual(cam.state,preset('top'))
  cam.setNorthUp(false)
  assert.equal(cam.bearing(123),123)
})
