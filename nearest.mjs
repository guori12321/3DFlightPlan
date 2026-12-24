import {shelf} from './volumes.mjs?v=dash1'
// Rehearsal display thresholds, not airspace minima. A lateral miss
// outside the vertical band must be close on BOTH axes.
export const tones={far:'#91b6d1',near:'#ffbc56',critical:'#ff626b'}
export function tone(hit,alt){
  if(!hit||!Number.isFinite(alt))return tones.far
  const {status,edge,floor,top,delta}=hit
  const distance=status==='inside'
    ?Math.min(edge/.5,(top-alt)/500,floor==null?Infinity:(alt-floor)/500)
    :Math.max(delta/500,status==='side'?edge/.5:0)
  return distance<=.2+1e-9?tones.critical:distance<=1+1e-9?tones.near:tones.far
}
const ftNM=6076.12
// Local tangent plane (NM). Count holes by parity and measure distance
// to a segment, not the closest vertex or axis-aligned bounding box.
export function footprint(rings,[lon,lat],k){
  let inside=false,edge=Infinity
  for(const ring of rings){
    if(ring.length<3)continue
    let x=(ring.at(-1)[0]-lon)*k,y=(ring.at(-1)[1]-lat)*60
    for(const p of ring){
      const u=(p[0]-lon)*k,v=(p[1]-lat)*60,dx=u-x,dy=v-y
      if((v>0)!==(y>0)&&x-y*dx/dy>0)inside=!inside
      const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)))
      edge=Math.min(edge,(x+t*dx)**2+(y+t*dy)**2)
      x=u;y=v
    }
  }
  return {over:inside||edge<1e-16,edge:Math.sqrt(edge)}
}
// Prefer occupied volumes, then a floor/ceiling directly above or below,
// then a nearby lateral boundary. Never interpret lateral separation as vertical.
export function nearest(features,pos,alt,enabled,proximity=false){
  if(!Number.isFinite(alt)||!enabled.size)return null
  const [x,y]=pos,k=60*Math.cos(y*Math.PI/180)
  let best=null
  for(const f of features){
    const v=f.properties
    if(!enabled.has(v.CLASS))continue
    const [w,s,e,n]=v.bounds
    if(Math.max(w-x,x-e)*k>5||Math.max(s-y,y-n)*60>5)continue
    const limits=shelf(v)
    if(!limits)continue
    const {floor,top}=limits,exclusive=v.UPPER_DESC==='TNI'
    const below=floor!=null&&alt<floor,above=alt>top||(exclusive&&alt===top)
    const delta=below?floor-alt:above?alt-top:0
    if(proximity&&delta>500)continue
    const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates
    for(const rings of polys){
      const {over,edge}=footprint(rings,pos,k)
      if(!over&&edge>5)continue
      const status=!over?'side':below?'below':above?'above':'inside'
      if(proximity&&(status==='inside'||(!over&&edge>.5+1e-9)))continue
      const rank=proximity?Math.max(delta/500,over?0:edge/.5):over?(delta||above?1:0):2
      const distance=!over?Math.hypot(edge,delta/ftNM):rank?delta/ftNM:
        Math.min(edge,(top-alt)/ftNM,floor==null?Infinity:(alt-floor)/ftNM)
      if(best&&(rank>best.rank||rank===best.rank&&distance>=best.distance))continue
      best={feature:f,rings,rank,distance,edge,delta,status,floor,top,exclusive,
        id:v.CLASS,code:v.ICAO_ID||v.IDENT||v.NAME}
    }
  }
  return best
}
const feet=n=>Math.floor(n).toLocaleString('en-US')+' ft'
export function readout(hit){
  const {status,edge,delta,top,floor,exclusive}=hit
  if(status==='side')return (edge<.01?'<0.01':edge<1?edge.toFixed(2):edge.toFixed(1))+' NM lateral'
  if(status==='inside')return 'Inside · '+(floor??'SFC')+'–'+(exclusive?'<':'')+top
  if(!delta)return 'At top · excluded'
  return (delta<1?'<1 ft':feet(delta))+' '+status
}
export function sameLayer(b,hit){
  return !!hit&&!b.exclusion&&hit.code===b.code&&hit.id===b.id&&hit.floor===b.floor&&hit.top===b.top&&hit.exclusive===b.exclusive
}
