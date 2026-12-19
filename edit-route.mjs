// All coordinates here are [lon,lat]. Hits are measured in screen pixels,
// so a waypoint stays easy to grab regardless of chart zoom.
export function hitTest(points,trace,xy,project,radius){
  const dist=([x,y])=>Math.hypot(x-xy[0],y-xy[1])
  const firstPattern=points.findIndex(p=>p.pattern)
  const end=firstPattern<0?points.length-1:firstPattern
  const prefix=points.filter(p=>p.noise).length
  let nearest=radius,target
  for(let i=0;i<points.length;i++){
    const d=dist(project(points[i].p))
    if(d<=nearest){
      nearest=d;target={index:i-prefix,move:true,locked:i<=prefix||i>=end}
    }
  }
  if(target)return target
  let j=1
  for(let i=1;i<trace.length;i++){
    const a=trace[i-1],b=trace[i]
    while(j<end&&b.at>points[j].at+1e-7)j++
    if(b.at>points[end].at+1e-7)break
    const [x,y]=project(a.p),[u,v]=project(b.p),dx=u-x,dy=v-y
    const t=Math.max(0,Math.min(1,((xy[0]-x)*dx+(xy[1]-y)*dy)/(dx*dx+dy*dy||1)))
    const d=dist([x+t*dx,y+t*dy])
    if(d<nearest){nearest=d;target={index:j-prefix,move:false,locked:j<=prefix}}
  }
  return target
}
export function edit(text,hit,p){
  const ids=text.split(' ')
  if(hit.locked||hit.index<1||hit.index>=ids.length-(hit.move?1:0))throw Error('Endpoint or pattern is locked.')
  if(!p&&!hit.move)throw Error('Tap an intermediate fix first.')
  const args=p?[p[1].toFixed(5)+','+p[0].toFixed(5)]:[]
  ids.splice(hit.index,hit.move?1:0,...args)
  return ids.join(' ')
}

export function editor(chart,state,commit,ghost,pause){
  const $=id=>document.getElementById(id)
  const map=chart.getContainer(),history=[]
  let active=false,drag=null,picked=null
  const hint=text=>{$('editHint').textContent=text}
  const message='Drag a leg to insert · tap or drag a white fix · endpoints locked'
  function reset(){
    picked=null
    $('undoRoute').disabled=!history.length
    $('removeFix').disabled=true
    hint(message)
  }
  function cleanup(){
    if(!drag)return
    drag.line.remove()
    if(map.hasPointerCapture(drag.id))map.releasePointerCapture(drag.id)
    drag=null
    ghost(null)
    chart.dragging.enable()
    chart.touchZoom.enable()
  }
  function set(on){
    cleanup()
    active=on
    $('editRoute').setAttribute('aria-pressed',String(on))
    $('editRoute').textContent=on?'Done':'Edit route'
    $('editTools').hidden=!on
    map.classList.toggle('editing',on)
    reset()
    if(on)pause()
    chart.invalidateSize()
  }
  $('editRoute').onclick=()=>set(!active)
  function apply(text,index,undo=false){
    const before=state().original
    try{
      commit(text,index)
      if(undo)history.pop()
      else {history.push({text:before,index});if(history.length>30)history.shift()}
      reset()
      hint(undo?'Edit undone · 3D updated':'3D updated · verify all new legs')
    }catch(e){hint(e.message)}
  }
  $('undoRoute').onclick=()=>{
    const last=history.at(-1)
    if(last)apply(last.text,last.index,true)
  }
  $('removeFix').onclick=()=>{if(picked)apply(edit(state().original,picked,null),picked.index)}
  const xy=e=>{const p=chart.mouseEventToContainerPoint(e);return [p.x,p.y]}
  const project=([x,y])=>{const p=chart.latLngToContainerPoint([y,x]);return [p.x,p.y]}
  map.addEventListener('pointerdown',e=>{
    if(!active||!e.isPrimary||e.button!==0||e.target.closest('.leaflet-control'))return
    const {points,trace}=state()
    const hit=hitTest(points,trace,xy(e),project,e.pointerType==='mouse'?12:20)
    reset()
    if(!hit)return
    if(hit.locked){hint('Airport or pattern locked · drag an enroute leg');return}
    e.preventDefault();e.stopPropagation()
    chart.dragging.disable();chart.touchZoom.disable();map.setPointerCapture(e.pointerId)
    pause()
    drag={id:e.pointerId,hit,start:xy(e),line:L.polyline([],{color:'#ec4885',weight:5,dashArray:'7 5',interactive:false}).addTo(chart)}
    if(hit.move){
      picked=hit;$('removeFix').disabled=false
      hint('Selected '+points[hit.index+points.filter(p=>p.noise).length].id+' · drag to move, or remove')
    }
  },true)
  map.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return
    const [x,y]=xy(e)
    if(!drag.pos&&Math.hypot(x-drag.start[0],y-drag.start[1])<4)return
    const {lng,lat}=chart.containerPointToLatLng([x,y])
    drag.pos=[lng,lat]
    const {points}=state(),{index,move}=drag.hit
    const j=index+points.filter(p=>p.noise).length
    const path=[points[j-1].p,drag.pos,points[j+Number(move)].p]
    drag.line.setLatLngs(path.map(([x,y])=>[y,x]))
    ghost(path)
    hint((move?'Move':'Insert')+' · '+lat.toFixed(5)+', '+lng.toFixed(5))
  },true)
  map.addEventListener('pointerup',e=>{
    if(!drag||e.pointerId!==drag.id)return
    const {hit,pos}=drag,[x,y]=xy(e)
    cleanup()
    if(!pos)return
    if(x<0||y<0||x>map.clientWidth||y>map.clientHeight){hint('Outside chart · cancelled');return}
    apply(edit(state().original,hit,pos),hit.index)
  },true)
  for(const type of ['pointercancel','lostpointercapture'])map.addEventListener(type,cleanup)
  window.addEventListener('keydown',e=>{if(active&&e.key==='Escape')set(false)})
  return {get active(){return active},close(){set(false)},reset(){history.length=0;set(false)}}
}
