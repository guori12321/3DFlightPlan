import {climbPlan} from './performance.mjs?v=arrival2'
import {offset} from './model.mjs?v=arrival2'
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
export function pattern(pair,side,mode,field,afe,airport){
  const [[r,x,y],[,u,v]]=pair
  if(airport==='O22'&&r==='11'&&mode!=='arrival')throw Error('O22 runway 11 departures prohibited.')
  if(airport==='O22'&&['11','29'].includes(r))afe=800
  if(!['L','R'].includes(side)||!Number.isFinite(field)||!(afe>0))throw Error('Set pattern side, field and height.')
  const hdg=Math.atan2((u-x)*Math.cos((v+y)*rad/2),v-y)
  const turn=side==='R'?1:-1, across=hdg+turn*Math.PI/2
  const threshold=[x,y],run=dist(threshold,[u,v])
  const pt=(along,width=0)=>offset(offset(threshold,hdg,along),across,width)
  const height=field+afe
  const name=side==='R'?'Right':'Left'
  const petaluma=airport==='O69'
  const width=petaluma ? .95 : .85
  // Separate the departure climb from the closed-pattern crosswind gate.
  const gate=petaluma?(mode==='departure'?1500:800):0
  if(mode==='lap'&&gate>height)throw Error('O69 circuit needs a higher demo altitude for the crosswind gate.')
  const up=Math.max(run+1,(gate-field)*80/60/500)
  const fix=(id,p,z=height)=>({p,id,z,practice:true})
  const start=fix('RWY '+r,threshold,field)
  const abeam=fix('Abeam '+r,pt(0,width))
  const dw=fix(name+' downwind',pt(run/2,width))
  const final=fix('Final',pt(-.85))
  const landing=fix('Land '+r,threshold,field)
  const arrival=[dw,abeam,fix('Base',pt(-.85,width)),final,landing]
  const entry=fix('45° entry',pt(run/2+.65,width+.65))
  const climb=fix('Climb out',pt(up/2),field+afe/2)
  const departure=[start,climb,fix('Crosswind',pt(up))]
  const exit=fix(name+' 45° exit',pt(up+.9,.9))
  const raw=mode==='arrival'?[entry,...arrival]:mode==='departure'?
    [start,climb,fix('Exit turn',pt(up)),exit]:
    [...departure,fix(name+' turn',pt(up,width)),...arrival]
  if(petaluma&&mode==='departure'){
    raw.splice(1,3,fix('Climb out',pt(up/2),(field+1500)/2),fix('1,500 MSL',pt(up),1500))
  }
  const points=track(raw)
  const top=points.find(p=>p.z===height)?.at??points.at(-1).at
  const tod=points.find(p=>p.id===abeam.id)?.at??null
  if(tod!==null)for(const p of points)if(p.at>tod)p.z=field+afe*(points.at(-1).at-p.at)/(points.at(-1).at-tod)
  const altitude=d=>{
    const i=points.findIndex(p=>p.at>=d)
    if(i<=0)return i===0?points[0].z:points.at(-1).z
    const a=points[i-1],b=points[i]
    return a.z+(b.z-a.z)*(d-a.at)/(b.at-a.at)
  }
  return {points,profile:{top,tod,valid:true,goal:points.at(-1).z,altitude},r,name,side,mode,field,afe:petaluma&&mode==='departure'?1500-field:afe}
}
// Only seed airports for which this viewer has a reviewed rehearsal example.
// Do not infer the active runway from wind, incoming bearing or array order.
export function demoRunway(id){
  return id==='O22'?'17':id==='O69'?'29':['KRHV','RHV'].includes(id)?'31R':''
}
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
const direction=([x,y],[u,v])=>Math.atan2((u-x)*Math.cos((v+y)*rad/2),v-y)
// Round only synthetic corners; the user's fixes and runway endpoints stay put.
// Keep a single named stop at mid-turn; curve samples are not editable fixes.
function roundLegs(legs){
  return legs.flatMap((b,i)=>{
    if(!b.trim||i===0||i===legs.length-1)return [b]
    const a=legs[i-1],c=legs[i+1],before=dist(b.p,a.p),after=dist(b.p,c.p)
    const trim=Math.min(b.trim,before*.44,after*.44)
    if(trim<.01)return [b]
    const u=mix(b.p,a.p,trim/before),v=mix(b.p,c.p,trim/after)
    return Array.from({length:9},(_,j)=>{
      const t=j/8
      const p=mix(mix(u,b.p,t),mix(b.p,v,t),t)
      return j===4?{...b,p}:{id:b.id+' turn',p,curve:true,pattern:true}
    })
  })
}
// Runway-local coordinates in NM: x along the runway, y out from downwind.
// The crossing option is meaningful only on the opposite side, with room to align.
export function canCross(prev,pair,side){
  const a=pair[0].slice(1,3),b=pair[1].slice(1,3)
  const mid=mix(a,b,.5),across=direction(a,b)+(side==='R'?1:-1)*Math.PI/2
  return dist(mid,prev)*Math.cos(direction(mid,prev)-across)<-3
}
function connector(legs,local,x,y,cross){
  const add=(id,u,v,trim=0,extra={})=>{
    legs.push({id,p:local(u,v),pattern:true,trim,...extra})
    x=u;y=v
  }
  if(cross){
    add('Align',0,-3.3,.6)
    add('Midfield',0,-.85,0,{cross:true})
    add('Outside',0,2.1,0,{outside:true})
    add('Rejoin',0,3.15,.7)
    add('Set up',1.65,2.25,.65)
  }else if(y<.35){
    const u=x<0?-2.6:2.6
    if(y<-.85) add('Outside',u,-1.75,.55)
    add('Offset',u,1.65,.65)
  }
  // Tangent onto a straight 45. Turn on the outside of the modeled pattern.
  const k=.91,r=.43,dx=r/Math.SQRT2,sign=x<y?1:-1
  const cx=k-sign*dx,cy=k+sign*dx
  const length=Math.hypot(x-cx,y-cy)
  if(length>r+.1){
    const start=Math.atan2(y-cy,x-cx)-sign*Math.acos(r/length)
    const sweep=(sign*start+(sign===1?1:3)*Math.PI/4+Math.PI*2)%(Math.PI*2)
    const count=Math.max(1,Math.ceil(sweep/.15))
    if(sweep>.08)for(let i=0;i<count;i++){
      const a=start-sign*sweep*i/count
      add('Turn to 45',cx+r*Math.cos(a),cy+r*Math.sin(a),0,{curve:i>0})
    }
  }
  add('45° entry',k,k)
}
export function withArrival(route,pair,side,method='offset'){
  const end=route.at(-1),r=pair[0][0]
  const pts=pattern(pair,side,'arrival',0,1000,end.id).points
  const [entry,dw,abeam,base,final,land]=pts
  // Keep midfield on the physical runway. Move the modeled landing and
  // abeam point to NASR displaced thresholds for the reviewed O22 example.
  const threshold=end.id==='O22'&&({'17':[-120.41199038,38.03505797],'35':[-120.4142578,38.02508411]})[r]
  if(threshold){
    const axis=direction(land.p,pair[1].slice(1,3))
    abeam.p=offset(threshold,axis+(side==='R'?1:-1)*Math.PI/2,.85)
    land.p=threshold
  }
  const legs=[]
  if(!['KRHV','RHV'].includes(end.id)){
    // From the southeast the Petaluma 29 demo would otherwise reverse
    // course at the entry point. Set up on the outside of the downwind.
    const axis=direction(land.p,pair[1].slice(1,3))
    const prev=route.at(-2).p
    const across=axis+(side==='R'?1:-1)*Math.PI/2
    const local=(x,y)=>offset(offset(dw.p,axis,x),across,y)
    const inbound=direction(dw.p,prev),range=dist(dw.p,prev)
    let x=range*Math.cos(inbound-axis),y=range*Math.cos(inbound-across)
    const pet=end.id==='O69'
    // A connector from the opposite side must not cut back through
    // the modeled base or final on the way to a midfield entry.
    if(!pet)connector(legs,local,x,y,method==='cross'&&canCross(prev,pair,side))
    else if(y<.12){
      const beyond=x<0?-2.1:2.1
      if(y<-.95)legs.push({id:'Outside',p:local(beyond,-1.16),pattern:true,trim:.42})
      legs.push({id:'Offset',p:local(beyond,.64),pattern:true,trim:.44})
      x=beyond;y=.64
    }
    if(pet&&x<-.3&&y<2.8){
      // Tangent arc from the inbound leg to a 45-degree intercept,
      // expressed in along-runway / outward NM from midfield downwind.
      const radius=.34,cx=.33-radius/Math.SQRT2,cy=.33+radius/Math.SQRT2
      const start=Math.atan2(y-cy,x-cx)-Math.acos(radius/Math.hypot(x-cx,y-cy))
      const sweep=(start+Math.PI/4+2*Math.PI)%(2*Math.PI)
      const count=Math.max(2,Math.ceil(sweep/.14))
      for(let i=0;i<=count;i++){
        const a=start-sweep*i/count
        legs.push({id:i===count?'45° entry':'Set up',p:local(cx+radius*Math.cos(a),cy+radius*Math.sin(a)),
          pattern:true,curve:i>0&&i<count})
      }
    }else if(pet)legs.push({id:'45° entry',p:entry.p,pattern:true,trim:.31})
  }
  legs.push({id:r+' '+side+' DW',p:dw.p,pattern:true,trim:.12},
    {id:abeam.id,p:abeam.p,pattern:true,abeam:true},
    {id:base.id,p:base.p,pattern:true,trim:.29},
    {id:final.id,p:final.p,pattern:true,trim:.29},
    {id:end.id,p:land.p,pattern:true})
  const raw=[...route.slice(0,-1),...roundLegs([route.at(-2),...legs]).slice(1)]
  const firstLeg=raw.findIndex(p=>p.pattern)
  if(firstLeg>0&&legs[0].id==='45° entry'&&!['O69','KRHV','RHV'].includes(end.id)){
    const a=raw[firstLeg-1].p,b=raw[firstLeg].p,length=dist(a,b)
    if(length>.6)raw.splice(firstLeg,0,{id:'Level',p:mix(a,b,1-.5/length),pattern:true})
  }
  const path=track(raw)
  const first=path.find(p=>p.pattern)
  if(first){
    first.canCross=!['O69','KRHV','RHV'].includes(end.id)&&canCross(route.at(-2).p,pair,side)
    first.runway=r
    first.side=side
    if(end.id==='O22'&&['11','29'].includes(r))first.patternAFE=800
  }
  return path
}
// Geometry gate only: no wind, takeoff roll or actual aircraft performance.
// A tangent turn prevents an immediate backtrack for a fix behind the runway.
export function withDeparture(route,pair,field,cfg){
  const airport=route[0].id,r=pair[0][0]
  if(airport==='O22'&&r==='11')throw Error('O22 runway 11 departures prohibited.')
  if(['KRHV','RHV'].includes(airport)&&r==='31R')return quietOne(route,pair)
  const start=pair[0].slice(1,3),end=pair[1].slice(1,3)
  const axis=direction(start,end),pet=airport==='O69'
  const gate=pet?1500:field+500

  // Use the full band at a mid-band gate: one geometry across all compared
  // cruise levels. A shorter final band climbs at least as fast in this model.
  const climb=climbPlan(field,Math.ceil(gate/1000)*1000,cfg)
  const length=Math.max(dist(start,end)+.8,(climb?.distanceAt(gate)??0)+.01)
  const exit=offset(start,axis,length),next=route[1].p
  const out=[{...route[0],p:start,departureRunway:r}]
  // The physical far end is distinct from a displaced landing threshold.
  // Keep it in playback and inspection without presuming a liftoff point.
  if(airport==='O22')out.push({id:'RWY '+r+' end',p:end,noise:true})
  out.push({id:pet?'1,500 MSL gate':'Climb '+r,p:exit,noise:true,gate})
  const change=direction(exit,next)-axis
  const radius=Math.min(.42,dist(exit,next)/4)
  if(radius>.04&&Math.cos(change)<.98){
    const sign=Math.sign(Math.sin(change))||1
    const center=offset(exit,axis+sign*Math.PI/2,radius)
    const startAngle=axis-sign*Math.PI/2
    const tangent=direction(center,next)-sign*Math.acos(Math.min(1,radius/dist(center,next)))
    const angle=((tangent-startAngle)*sign+Math.PI*4)%(Math.PI*2)
    const count=Math.ceil(angle/.16)
    for(let i=1;i<=count;i++)out.push({id:'Exit '+r,p:offset(center,startAngle+sign*angle*i/count,radius),noise:true,curve:true})
  }
  return track([...out,...route.slice(1)])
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
