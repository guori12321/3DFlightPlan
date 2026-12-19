// The map uses Web Mercator and a centered perspective camera (no padding or roll).
// Project the planned MSL profile separately from MapLibre's terrain-draped route.
const rad=Math.PI/180
const circumference=2*Math.PI*6371008.8
const north=lat=>Math.asinh(Math.tan(lat*rad))/(2*Math.PI)
const widthM=lat=>circumference*Math.cos(lat*rad)
const focal=(height,fov)=>height/(2*Math.tan(fov*rad/2))
export const meters=feet=>feet*.3048

// Set a repeatable camera-to-aircraft distance regardless of viewport or latitude.
// The normal Chase preset is 2.25 NM back along the viewing axis.
export function chaseScale(lat,height,fov,close){
  const distance=2.25*1852
  const base=Math.log2(focal(Math.max(1,height),fov)*widthM(lat)/(512*distance))
  return base-11.6+1.3*close
}
export function flightZoom(lat,height,fov,zoom,close){
  return Math.min(16,Math.max(6,zoom+chaseScale(lat,height,fov,close)))
}
export function perspective({width,height,fov,zoom,center,elevation,bearing,pitch}){
  const scale=512*2**zoom,m=scale/widthM(center[1]),f=focal(height,fov)
  const n=north(center[1]),c=Math.cos(bearing*rad),s=Math.sin(bearing*rad)
  const cp=Math.cos(pitch*rad),sp=Math.sin(pitch*rad)
  return ([lon,lat],altitudeFt)=>{
    const x=(lon-center[0])/360*scale,y=(north(lat)-n)*scale
    const right=x*c-y*s,along=x*s+y*c,up=(meters(altitudeFt)-elevation)*m
    const depth=f+along*sp-up*cp
    if(depth<height/50||!Number.isFinite(depth))return null
    return [width/2+f*right/depth,height/2-f*(along*cp+up*sp)/depth]
  }
}

// Use a fixed sampling grid per leg. Keep the actual fixes, including short
// pattern legs, so chart, ground trace, air trace and profile share one path.
export function stations(points,step=.1){
  const result=[{at:0,p:points[0].p,height:NaN}]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],length=b.at-a.at
    const count=Math.ceil(length/step)
    for(let j=1;j<count;j++){
      const f=j/count
      result.push({at:a.at+f*length,p:a.p.map((v,k)=>v+(b.p[k]-v)*f),height:NaN})
    }
    result.push({at:b.at,p:b.p,height:NaN})
  }
  return result
}

// Stop at the near plane instead of drawing a spurious line through the camera.
export function airPaths(project,track,at,profile){
  const paths={normal:'',warn:'',below:'',unknown:'',avoid:[]}
  let previous=null,lastKind,prior
  const add=(pos,d,h,level)=>{
    const alt=profile.altitude(d),p=project(pos,alt)
    if(!p){previous=null;lastKind=null;return}
    const last=paths.avoid.at(-1)
    if(!last||Math.hypot(p[0]-last[0],p[1]-last[1])>9)paths.avoid.push(p)
    const xy=p[0].toFixed(1)+' '+p[1].toFixed(1)
    const state=level===2?'below':!Number.isFinite(h)?'unknown':alt<h?'below':level?'warn':'normal'
    if(previous){
      const kind=state==='below'||prior==='below'?'below':state==='unknown'||prior==='unknown'?'unknown':state==='warn'||prior==='warn'?'warn':'normal'
      paths[kind]+=(kind===lastKind?'L':'M'+previous+'L')+xy
      lastKind=kind
    }
    previous=xy;prior=state
  }
  for(let i=0;i<track.length;i++){
    const b=track[i],a=track[i-1]
    if(b.at<at-14)continue
    if(a&&a.at>at+22)break
    if(a&&a.at<at&&b.at>at){
      const f=(at-a.at)/(b.at-a.at)
      add(a.p.map((v,k)=>v+(b.p[k]-v)*f),at,a.height+(b.height-a.height)*f)
    }
    add(b.p,b.at,b.height,b.level)
  }
  return paths
}
