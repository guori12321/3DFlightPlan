export function locationAt(points,d){
  const i=points.findLastIndex((v,j)=>v.at<=d&&j<points.length-1)
  const a=points[i],b=points[i+1],f=(d-a.at)/(b.at-a.at)
  return a.p.map((x,k)=>x+(b.p[k]-x)*f)
}
export function profile(points,fields,{alt,gs,fpm,target,climbRate=500}){
  const dest=points.at(-1),end=points.find(v=>v.pattern)||dest,start=fields[points[0].id],field=fields[dest.id]
  const rate=fpm*60/gs, climb=climbRate*60/gs
  const goal=field==null?null:field+target
  const tod=goal==null?null:end.at-(alt-goal)/rate
  const top=start==null?0:(alt-start)/climb
  const abeam=points.find(v=>v.abeam)||end
  const altitude=d=>d>end.at?(d<=abeam.at?goal:field+target*(dest.at-d)/(dest.at-abeam.at)):Math.min(alt,start==null?Infinity:start+d*climb,goal==null?Infinity:goal+(end.at-d)*rate)
  const gate=points.find(v=>v.gate)
  const valid=(!gate||altitude(gate.at)>=gate.gate)&&top>=0&&(goal==null||alt>=goal)&&top<=(tod??end.at)
  return {altitude,valid,tod,goal,top}
}
export function circuit([r,x,y,side],other){
  const start=[x,y],end=other.slice(1,3)
  const angle=Math.atan2((end[0]-x)*Math.cos(y*Math.PI/180),end[1]-y)
  const sideStep=p=>offset(p,angle+(side==='Y'?1:-1)*Math.PI/2,.85)
  const up=offset(end,angle,.83),final=offset(start,angle,-.83)
  const mid=sideStep([(x+end[0])/2,(y+end[1])/2])
  return [start,end,up,sideStep(up),mid,sideStep(final),final,start]
}
export function join(points,path,runway){
  const out=points.slice(0,-1)
  for(const [i,p] of path.slice(4).entries()){
    const a=out.at(-1),x=(p[0]-a.p[0])*Math.cos((p[1]+a.p[1])*Math.PI/360),y=p[1]-a.p[1]
    a.bearing=Math.atan2(x,y)*180/Math.PI
    out.push({id:[runway+' DW','Base','Final','KRHV'][i],p,at:a.at+60*Math.hypot(x,y),pattern:true})
  }
  return out
}
export const glide=(agl,ratio,reserve)=>Math.max(0,agl-reserve)*ratio/6076.12
export function offset([x,y],angle,nm){
  return [x+Math.sin(angle)*nm/(60*Math.cos(y*Math.PI/180)),y+Math.cos(angle)*nm/60]
}
function inside([x,y],rings){
  let hit=false
  for(const ring of rings){
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [a,b]=ring[i],[c,d]=ring[j]
      if((b>y)!=(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit
    }
  }
  return hit
}
export function reminders(points,features,prof,lead){
  const total=points.at(-1).at,events=[],zones=new Map()
  if(prof.valid&&prof.tod!=null&&prof.tod<total)events.push({at:prof.tod,label:'TOD · plan',kind:'TOD'})
  for(const {properties:v,geometry:g} of features){
    if(v.EXCLUSION=='1')continue
    const key=v.CLASS+' '+(v.ICAO_ID||v.IDENT||v.NAME)
    const [w,b,e,n]=v.bounds
    const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates
    for(let i=1;i<points.length;i++){
      const a=points[i-1],z=points[i], [x,y]=a.p,[X,Y]=z.p
      if(Math.max(x,X)<w||Math.min(x,X)>e||Math.max(y,Y)<b||Math.min(y,Y)>n)continue
      const cuts=[a.at,z.at,...[prof.top,prof.tod].filter(t=>t>a.at&&t<z.at)]
      for(const poly of polys)for(const ring of poly)for(let j=1;j<ring.length;j++){
        const [u,h]=ring[j-1],dx=ring[j][0]-u,dy=ring[j][1]-h
        const det=(X-x)*dy-(Y-y)*dx
        if(!det)continue
        const t=((u-x)*dy-(h-y)*dx)/det,r=((u-x)*(Y-y)-(h-y)*(X-x))/det
        if(t>0&&t<1&&r>=0&&r<=1)cuts.push(a.at+t*(z.at-a.at))
      }
      cuts.sort((a,b)=>a-b)
      for(let j=1;j<cuts.length;j++){
        let lo=cuts[j-1],hi=cuts[j]
        if(hi-lo<1e-8||!polys.some(poly=>inside(locationAt(points,(lo+hi)/2),poly)))continue
        if(prof.valid){
          const l=prof.altitude(lo),h=prof.altitude(hi)
          const min=v.LOWER_CODE==='MSL'?v.LOWER_VAL:-Infinity,max=v.UPPER_CODE==='MSL'?v.UPPER_VAL:Infinity
          const lowest=Math.min(l,h)
          if(Math.max(l,h)<min||(v.UPPER_DESC==='TNI'?lowest>=max:lowest>max))continue
          const at=val=>lo+(hi-lo)*(val-l)/(h-l)
          const end=h>max?at(max):h<min?at(min):hi
          lo=l>max?at(max):l<min?at(min):lo
          hi=end
        }
        if(!zones.has(key))zones.set(key,[])
        zones.get(key).push([lo,hi])
      }
    }
  }
  for(const [key,spans] of zones){
    let last=-1
    for(const [entry,end] of spans.sort((a,b)=>a[0]-b[0])){
      if(entry>last+1e-6){
        const kind=key[0],task={B:'Clearance',C:'Approach',D:'Tower'}[kind]
        events.push({at:Math.max(0,entry-lead),label:(entry===0?'Start · ':task+'? · ')+key,kind,entry})
      }
      last=Math.max(end,last)
    }
  }
  return events.sort((a,b)=>a.at-b.at)
}
export function envelope(pos,alt,cfg,sample){
  const path=[]
  for(let i=0;i<72;i++){
    const angle=i*Math.PI/36
    const headwind=Math.max(0,cfg.wind*Math.cos(angle-cfg.from*Math.PI/180))
    const ratio=cfg.ratio*(1-headwind/(cfg.glideSpeed||68))
    let limit=0,missing=false
    for(let step=1;step<=500;step++){
      const nm=step*.05
      const ground=sample(offset(pos,angle,nm))
      if(!Number.isFinite(ground)){missing=true;break}
      if(glide(alt-ground,ratio,cfg.reserve)<nm)break
      limit=nm
    }
    path.push(missing?null:offset(pos,angle,limit))
  }
  path.push(path[0])
  return path
}
