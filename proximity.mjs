import {nearest,readout} from './nearest.mjs?v=distance2'
const classes=new Set('BCD')
export function flank(track,index){
  const a=track[Math.max(0,index-1)].p,b=track[Math.min(track.length-1,index+1)].p,[x,y]=track[index].p
  const k=60*Math.cos(y*Math.PI/180),dx=(b[0]-a[0])*k,dy=(b[1]-a[1])*60
  const length=Math.hypot(dx,dy)||1
  return [-.5,-.25,.25,.5].map(off=>[x-off*dy/length/k,y+off*dx/length/60])
}
export function evaluateProximity(s,alt,total,air){
  const list=[]
  if(!Number.isFinite(alt))return list
  const terminal=Math.min(s.at,total-s.at)<.6
  const add=(type,gap,label,level)=>list.push({type,gap,label,level,at:s.at})
  const gap=alt-s.height,side=alt-s.nearby
  if(gap<=500&&(!terminal||gap< -30)){
    add('Terrain',gap,'Terrain '+Math.floor(gap)+' ft',gap<=100?2:1)
  }
  if(!terminal&&side<=500&&(!Number.isFinite(gap)||side<gap-50)){
    add('Ridge',side,'Side terrain '+Math.floor(side)+' ft',side<=100?2:1)
  }
  const hit=nearest(air,s.p,alt,classes,true)
  if(hit){
    const name=hit.id+' '+hit.code
    add(name,hit.rank,name+' · '+readout(hit),hit.rank<=.2+1e-9?2:1)
  }
  return list.sort((a,b)=>b.level-a.level)
}
export function groupAlerts(track){
  const zones=[],prev=new Map(),lines=[]
  for(let i=0;i<track.length;i++){
    const s=track[i]
    for(const e of s.alerts||[]){
      const last=prev.get(e.type)
      if(!last||last.i!==i-1){
        const zone={i,worst:e,lo:s.at,hi:s.at}
        zones.push(zone);prev.set(e.type,zone)
      }else{
        last.hi=s.at;last.i=i
        if(e.gap<last.worst.gap)last.worst=e
      }
    }
    if(i===0)continue
    const level=Math.max(s.level||0,track[i-1].level||0)
    if(!level)continue
    const last=lines.at(-1)
    if(last&&last.level===level&&last.end===i-1){
      last.end=i
      last.path.push(s.p)
    }else lines.push({level,end:i,path:[track[i-1].p,s.p]})
  }
  const events=zones.map(({lo,hi,worst:e})=>({kind:'PROX',at:e.at,label:e.label,
    detail:lo.toFixed(1)+'–'+hi.toFixed(1)+' NM from start · '+(e.type==='Ridge'?'highest side sample at ±0.25 or ±0.5 NM; not AGL':e.type==='Terrain'?'plan minus centerline DEM':'modeled boundary · verify independently')}))
  return {events,lines}
}
export function nextAlert(track,d){
  let lo=0,hi=track.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(track[mid].at<d-.05)lo=mid+1
    else hi=mid
  }
  let first
  for(let i=lo;i<track.length&&track[i].at<=d+2;i++){
    const a=track[i].alerts?.[0]
    if(a&&(!first||a.level>first.level))first=a
  }
  return first
}
