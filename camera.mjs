// Relative view controls, independent of the playback clock and aircraft altitude.
const clamp=(x,l,h)=>Math.min(h,Math.max(l,x))
export const wrap=a=>((a+180)%360+360)%360-180
const smooth=t=>t*t*(3-2*t)

export function courseAt(points,d){
  for(let i=1;i<points.length-1;i++){
    const a=points[i-1],b=points[i],c=points[i+1]
    const half=Math.min(.64,(b.at-a.at)*.45,(c.at-b.at)*.45)
    if(d<b.at-half)return a.bearing
    if(half>0&&d<=b.at+half){
      const t=smooth(clamp(.5+(d-b.at)/(2*half),0,1))
      return a.bearing+wrap(b.bearing-a.bearing)*t
    }
  }
  return points.at(-2).bearing
}

export function preset(mode){
  return {
    chase:{yaw:-26,pitch:71,zoom:11.6},
    ahead:{yaw:0,pitch:75,zoom:12.1},
    top:{yaw:0,pitch:18,zoom:10.2}
  }[mode]
}
export function orbit(view,dx,dy,factor=1){
  return {
    yaw:wrap(view.yaw+dx*.32),
    pitch:clamp(view.pitch-dy*.14,10,80),
    zoom:clamp(view.zoom+Math.log2(factor),8,15)
  }
}
export function blend(a,b,fraction){
  const t=smooth(clamp(fraction,0,1))
  return {yaw:wrap(a.yaw+wrap(b.yaw-a.yaw)*t),
    pitch:a.pitch+(b.pitch-a.pitch)*t,zoom:a.zoom+(b.zoom-a.zoom)*t}
}

// Only lower the WebGL backing resolution after repeated slow frames.
// A single stall or two gestures separated by idle time should not trigger it.
export function motionQuality(full,setRatio){
  let prev=null,slow=0,reduced=false,timer
  function restore(){
    if(reduced)setRatio(full)
    prev=null;slow=0;reduced=false
  }
  return now=>{
    if(full<=1)return
    const gap=now-prev
    if(prev===null||gap>600)slow=0
    else slow=Math.max(0,slow+(gap>30?1:-.5))
    prev=now
    if(!reduced&&slow>=4){
      reduced=true
      setRatio(1)
    }
    if(reduced){
      clearTimeout(timer)
      timer=setTimeout(restore,500)
    }
  }
}

// One pending frame for input, preset transitions, playback and profile scrubs.
export function frameQueue(render,request=requestAnimationFrame){
  let pending=false
  return ()=>{
    if(pending)return
    pending=true
    request(now=>{pending=false;render(now)})
  }
}

export function controls(map,schedule,reset){
  const root=map.getContainer()
  const pointers=new Map()
  const handlers=['dragPan','dragRotate','scrollZoom','boxZoom','doubleClickZoom',
    'touchZoomRotate','touchPitch','keyboard']
  let locked=false,northUp=false,moved=false,lastTap=null,ignoreUntil=0
  let maxZoom=15
  let view=preset('chase'),transition=null,base,origin,span
  const excluded=e=>e.target.closest('button,a,input,select,textarea,.maplibregl-ctrl')
  const xy=e=>[e.clientX,e.clientY]
  function spread(){
    const [a,b]=pointers.values()
    return Math.hypot(a[0]-b[0],a[1]-b[1])
  }
  function anchor(){
    base=view
    origin=pointers.values().next().value
    span=pointers.size===2?spread():0
  }
  function zoom(factor){
    transition=null
    view=orbit(view,0,0,factor)
    view.zoom=Math.min(maxZoom,view.zoom)
    anchor()
    schedule()
  }
  function clear(){
    const ids=[...pointers.keys()]
    pointers.clear()
    for(const id of ids)if(root.hasPointerCapture(id))root.releasePointerCapture(id)
    moved=false;lastTap=null
    root.classList.remove('dragging-view')
  }
  root.addEventListener('pointerdown',e=>{
    if(!locked||e.button!==0||excluded(e)||pointers.size>=2)return
    transition=null
    if(!pointers.size){moved=false;ignoreUntil=0}
    else {moved=true;lastTap=null}
    pointers.set(e.pointerId,xy(e))
    anchor()
    // Keep the original click target until we cross the drag threshold.
    e.target.setPointerCapture(e.pointerId)
  },true)
  root.addEventListener('pointermove',e=>{
    if(!locked||!pointers.has(e.pointerId))return
    const [x,y]=xy(e),dx=x-origin[0],dy=y-origin[1]
    pointers.set(e.pointerId,[x,y])
    if(!moved&&Math.hypot(dx,dy)<=4)return
    moved=true
    if(!root.hasPointerCapture(e.pointerId))root.setPointerCapture(e.pointerId)
    root.classList.add('dragging-view')
    if(pointers.size===1)view=orbit(base,northUp?0:dx,dy)
    else if(span<=8)anchor()
    else {
      view=orbit(base,0,0,Math.max(8,spread())/span)
      view.zoom=Math.min(maxZoom,view.zoom)
      if(view.zoom===maxZoom||view.zoom===8)anchor()
    }
    schedule()
  },true)
  function release(e){
    if(e.type==='lostpointercapture'&&root.hasPointerCapture(e.pointerId))return
    if(!pointers.delete(e.pointerId))return
    if(pointers.size)anchor()
    else root.classList.remove('dragging-view')
    if(moved||e.type!=='pointerup'){ignoreUntil=performance.now()+350;lastTap=null;return}
    if(e.pointerType!=='touch')return
    const now=performance.now()
    if(lastTap&&now-lastTap.time<340&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<26){
      lastTap=null;ignoreUntil=now+600;reset()
    }else lastTap={time:now,x:e.clientX,y:e.clientY}
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,release,true)
  root.ownerDocument.defaultView.addEventListener('blur',clear)
  const ignore=()=>moved&&pointers.size>0||performance.now()<ignoreUntil
  root.addEventListener('click',e=>{
    if(locked&&!excluded(e)&&ignore()){e.preventDefault();e.stopImmediatePropagation()}
  },true)
  root.addEventListener('dblclick',e=>{
    if(!locked||excluded(e)||ignore())return
    e.preventDefault();ignoreUntil=performance.now()+600;reset()
  },true)
  root.addEventListener('wheel',e=>{
    if(!locked||excluded(e))return
    e.preventDefault()
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?root.clientHeight:e.ctrlKey?6:1)
    zoom(Math.exp(-.0017*clamp(delta,-400,400)))
  },{passive:false,capture:true})
  return {
    lock(on){
      if(locked===on)return
      locked=on
      if(on)map.stop()
      else transition=null
      for(const name of handlers)map[name][on?'disable':'enable']()
      root.classList.toggle('orbiting',on)
      clear()
    },
    limitZoom(ceiling){
      maxZoom=clamp(ceiling,8,15)
      if(view.zoom<=maxZoom)return
      view={...view,zoom:maxZoom}
      if(pointers.size)anchor()
    },
    // Keep the relative orbit intact while the map faces chart north.
    get northUp(){return northUp},
    setNorthUp(on){northUp=on},
    bearing(course){return northUp?0:course+view.yaw},
    get state(){return view},
    get ignoreClick(){return ignore()},
    advance(now){
      if(!transition)return
      const t=(now-transition.start)/360
      view=blend(transition.from,transition.to,t)
      if(t>=1)transition=null
      else schedule()
    },
    setMode(mode,animate){
      clear()
      const to=preset(mode)
      if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        transition={start:performance.now(),from:view,to}
        schedule()
      }else{transition=null;view=to}
    },
    zoom(amount){
      if(locked)zoom(2**amount)
      else map.zoomTo(map.getZoom()+amount,{duration:180})
    }
  }
}
