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
    pitch:clamp(view.pitch-dy*.14,0,75),
    zoom:clamp(view.zoom+Math.log2(factor),8,15)
  }
}
export function blend(a,b,fraction){
  const t=smooth(clamp(fraction,0,1))
  return {yaw:wrap(a.yaw+wrap(b.yaw-a.yaw)*t),
    pitch:a.pitch+(b.pitch-a.pitch)*t,zoom:a.zoom+(b.zoom-a.zoom)*t}
}

// MapLibre owns free exploration. In aircraft lock, keep map clicks for airspace
// inspection but use relative pointer deltas instead of panning away from the plane.
export function controls(map,redraw,reset){
  const canvas=map.getCanvasContainer()
  const pointers=new Map()
  const handlers=['dragPan','dragRotate','scrollZoom','boxZoom','doubleClickZoom',
    'touchZoomRotate','touchPitch','keyboard']
  let locked=false,moved=false,lastTap=null,ignoreUntil=0
  let view=preset('chase'),transition=null,frame=0
  const schedule=()=>{
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0
      if(transition){
        const t=(performance.now()-transition.start)/360
        view=blend(transition.from,transition.to,t)
        if(t>=1)transition=null
        else schedule()
      }
      if(locked)redraw()
    })
  }
  function adjust(dx,dy,factor=1){
    transition=null
    view=orbit(view,dx,dy,factor)
    schedule()
  }
  const xy=e=>[e.clientX,e.clientY]
  const spread=()=>{
    const [a,b]=pointers.values()
    return Math.hypot(a[0]-b[0],a[1]-b[1])
  }
  let origin
  canvas.addEventListener('pointerdown',e=>{
    if(!locked||e.button!==0||e.target!==map.getCanvas())return
    if(!pointers.size){origin=xy(e);moved=false}
    pointers.set(e.pointerId,xy(e))
    if(pointers.size>1)moved=true
    e.target.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove',e=>{
    const p=pointers.get(e.pointerId)
    if(!p||!locked)return
    const [x,y]=xy(e)
    if(!moved&&Math.hypot(x-origin[0],y-origin[1])<=4)return
    moved=true
    const before=pointers.size===2?spread():0
    pointers.set(e.pointerId,[x,y])
    if(pointers.size===1)adjust(x-p[0],y-p[1])
    else if(before>8&&spread()>8)adjust(0,0,spread()/before)
  })
  function release(e){
    if(!pointers.delete(e.pointerId))return
    if(moved||e.type!=='pointerup'){ignoreUntil=performance.now()+250;lastTap=null;return}
    if(e.pointerType!=='touch')return
    const now=performance.now()
    if(lastTap&&now-lastTap.time<340&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<26){
      lastTap=null;ignoreUntil=now+600;reset()
    }else lastTap={time:now,x:e.clientX,y:e.clientY}
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,release)
  canvas.addEventListener('dblclick',e=>{
    if(!locked)return
    e.preventDefault();ignoreUntil=performance.now()+600;reset()
  })
  canvas.addEventListener('wheel',e=>{
    if(!locked)return
    e.preventDefault()
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:e.ctrlKey?6:1)
    adjust(0,0,Math.exp(-.0017*clamp(delta,-400,400)))
  },{passive:false,capture:true})
  return {
    lock(on){
      if(locked===on)return
      locked=on
      if(on)map.stop()
      else transition=null
      for(const name of handlers)map[name][on?'disable':'enable']()
      canvas.classList.toggle('orbiting',on)
      pointers.clear()
      lastTap=null
    },
    get state(){return view},
    get ignoreClick(){return moved&&pointers.size>0||performance.now()<ignoreUntil},
    setMode(mode,animate){
      const to=preset(mode)
      if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        transition={start:performance.now(),from:view,to}
        schedule()
      }else{transition=null;view=to}
    },
    zoom(amount){
      if(locked)adjust(0,0,2**amount)
      else map.zoomTo(map.getZoom()+amount,{duration:180})
    }
  }
}
