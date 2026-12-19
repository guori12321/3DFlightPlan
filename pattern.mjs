import {offset} from './model.mjs?v=bay4'
const rad=Math.PI/180
const dist=([x,y],[u,v])=>60*Math.hypot((u-x)*Math.cos((y+v)*rad/2),v-y)
export function track(raw){
  const list=[]
  for(const p of raw){
    const a=list.at(-1)
    if(!a){list.push({...p,at:0});continue}
    const length=dist(a.p,p.p)
    if(length<.001)continue
    a.bearing=Math.atan2((p.p[0]-a.p[0])*Math.cos((p.p[1]+a.p[1])*rad/2),p.p[1]-a.p[1])/rad
    list.push({...p,at:a.at+length})
  }
  return list
}
// Distances are illustrative, not a model of aircraft performance or ATC routing.
export function pattern(pair,side,mode,field,afe){
  const [[r,x,y],[,u,v]]=pair
  if(!['L','R'].includes(side)||!Number.isFinite(field)||!(afe>0))throw Error('Set pattern side, field and height.')
  const hdg=Math.atan2((u-x)*Math.cos((v+y)*rad/2),v-y)
  const turn=side==='R'?1:-1, across=hdg+turn*Math.PI/2
  const threshold=[x,y],run=dist(threshold,[u,v])
  const pt=(along,width=0)=>offset(offset(threshold,hdg,along),across,width)
  const height=field+afe
  const name=side==='R'?'Right':'Left'
  const up=run+1
  const fix=(id,p,z=height)=>({p,id,z,practice:true})
  const start=fix('RWY '+r,threshold,field)
  const abeam=fix('Abeam '+r,pt(0,.85))
  const dw=fix(name+' downwind',pt(run/2,.85))
  const final=fix('Final',pt(-.85))
  const landing=fix('Land '+r,threshold,field)
  const arrival=[dw,abeam,fix('Base',pt(-.85,.85)),final,landing]
  const entry=fix('45° entry',pt(run/2+.9,1.75))
  const climb=fix('Climb out',pt(up/2),field+afe/2)
  const departure=[start,climb,fix('Crosswind',pt(up))]
  const exit=fix(name+' 45° exit',pt(up+.9,.9))
  const raw=mode==='arrival'?[entry,...arrival]:mode==='departure'?
    [start,climb,fix('Exit turn',pt(up)),exit]:
    [...departure,fix(name+' turn',pt(up,.85)),...arrival]
  const points=track(raw)
  const top=points.find(p=>p.z===height).at
  const tod=points.find(p=>p.id===abeam.id)?.at??null
  if(tod!==null)for(const p of points)if(p.at>tod)p.z=field+afe*(points.at(-1).at-p.at)/(points.at(-1).at-tod)
  const altitude=d=>{
    const i=points.findIndex(p=>p.at>=d)
    if(i<=0)return i===0?points[0].z:points.at(-1).z
    const a=points[i-1],b=points[i]
    return a.z+(b.z-a.z)*(d-a.at)/(b.at-a.at)
  }
  return {points,profile:{top,tod,valid:true,goal:points.at(-1).z,altitude},r,name,side,mode,field,afe}
}
// Connect the last enroute fix to the selected downwind. Do not infer an
// overhead or opposite-side entry clearance from the direction of arrival.
export function withArrival(route,pair,side){
  const end=route.at(-1)
  const pts=pattern(pair,side,'arrival',0,1000).points.slice(1)
  return track([...route.slice(0,-1),...pts.map(({p,id},i)=>({
    p,id:i===0?pair[0][0]+' '+side+' DW':i===pts.length-1?end.id:id,
    pattern:true,abeam:i===1
  }))])
}
// Illustration: projected 31R centerline crosses the San Jose street
// centerline of Ocala Avenue. A rounded offset follows the county's
// relative turn, not a magnetic course computation or a legal boundary.
export function quietOne(route,pair){
  if(!['KRHV','RHV'].includes(route[0].id)||pair?.[0][0]!=='31R')return route
  const start=pair[0].slice(1,3),ocala=[-121.824186,37.338186]
  const trueAxis=Math.atan2((ocala[0]-start[0])*Math.cos(start[1]*rad),ocala[1]-start[1])
  const after=offset(ocala,trueAxis,.035)
  const end=offset(after,trueAxis+Math.PI/6,.95)
  return track([{...route[0],p:start},{id:'Ocala · approx',p:after,noise:true},
    {id:'Quiet One · demo',p:end,noise:true},...route.slice(1)])
}
