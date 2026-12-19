import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// Load the browser .js as an ES module even on Node without package.json type detection.
const source=readFileSync(new URL('./height.js',import.meta.url)).toString('base64')
const ok={ok:true,blob:async()=>({})}
const pos=[-122,37]
function fixture(t,fetch){
  const data=new Uint8ClampedArray(256*256*4).fill(128)
  const mocks={fetch,createImageBitmap:async()=>({close(){}}),
    document:{createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data})})})}}
  for(const [name,value] of Object.entries(mocks)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,name)
    t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name])
    globalThis[name]=value
  }
  return import('data:text/javascript;base64,'+source+'#'+encodeURIComponent(t.name))
}

test('A replacement scan waits for the same tile and sees the decoded height',async t=>{
  let resolve,calls=0
  const {warm,sample}=await fixture(t,()=>new Promise(done=>{calls++;resolve=done}))
  const first=warm(pos,0),next=warm(pos,0).then(()=>sample(pos))
  await new Promise(done=>setImmediate(done))
  assert.equal(calls,1)
  assert.ok(Number.isNaN(sample(pos)))
  resolve(ok)
  assert.equal(await first,1)
  assert.equal(await next,128.5*3.28084)
  assert.equal(await warm(pos,0),0)
  assert.equal(calls,1)
})

test('Failed tiles do not trigger glide refresh; later requests retry with backoff',async t=>{
  let now=0,calls=0
  const clock=Date.now
  t.after(()=>{Date.now=clock})
  Date.now=()=>now
  const {warm,sample}=await fixture(t,async()=>{
    if(++calls===1)throw Error('offline')
    return calls===2?{ok:false}:ok
  })
  for(const time of [0,4999,5000,14999]){
    now=time
    assert.equal(await warm(pos,0),0)
    assert.ok(Number.isNaN(sample(pos)))
    assert.equal(calls,time<5000?1:2)
  }
  now=15000
  assert.equal(await warm(pos,0),1)
  assert.equal(calls,3)
  assert.ok(Number.isFinite(sample(pos)))
})

test('Mixed glide area counts only successes and settles after a single refresh',async t=>{
  let calls=0
  const {warm}=await fixture(t,async()=>++calls%2?ok:{ok:false})
  assert.equal(await warm(pos),5)
  assert.equal(await warm(pos),0)
  assert.equal(calls,9)
})

test('Concurrent fills retain 50 decoded tiles and protect a recently warmed one',async t=>{
  const {warm,sample}=await fixture(t,async()=>ok)
  const points=Array.from({length:60},(_,i)=>[-122+i*.5,37])
  await Promise.all(points.map(p=>warm(p,0)))
  const loaded=points.filter(p=>Number.isFinite(sample(p)))
  assert.equal(loaded.length,50)
  assert.equal(await warm(loaded[0],0),0)
  assert.equal(await warm([-90,37],0),1)
  assert.ok(Number.isFinite(sample(loaded[0])))
  assert.equal(loaded.filter(p=>Number.isFinite(sample(p))).length,49)
})
