import {vector,runwayWinds} from './navtools.mjs?v=arrival2'
import {locationAt} from './model.mjs?v=arrival2'

// Landmark anchors, never the extent of a restriction. See README for sources.
export function localNotes(id,runways){
  if(id==='O69')return [{text:'Adobe park · avoid',p:[-122.582713,38.254131]}]
  if(id!=='O22')return []
  const [a,b]=runways.O22['17/35']
  return [
    {text:'Hwy 49 bridge · noise',p:[-120.5000,38.0040]},
    {text:'Historic park · noise',p:[-120.4011,38.0358]},
    {text:'Sonora · noise',p:[-120.3808,37.9836]},
    {text:'17/35 · variable wind',wind:true,p:[(a[1]+b[1])/2,(a[2]+b[2])/2]}
  ]
}
export function closest(points,p){
  let best={nm:Infinity}
  const k=Math.cos(p[1]*Math.PI/180)
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    const x=(a.p[0]-p[0])*k,y=a.p[1]-p[1],u=(b.p[0]-a.p[0])*k,v=b.p[1]-a.p[1]
    const f=Math.min(1,Math.max(0,-(x*u+y*v)/(u*u+v*v||1)))
    const nm=Math.hypot(x+u*f,y+v*f)*60
    if(nm<best.nm)best={nm,at:a.at+f*(b.at-a.at)}
  }
  return best
}
// Intersect each piece of the altitude profile with the shelf. TNI excludes
// its upper plane. Report all separate encounters within the same footprint.
export function crossings({points,bands,prof}){
  const knots=[prof.top,prof.tod,...(prof.breaks||[]),...points.map(p=>p.at)]
  return bands.filter(b=>!b.exclusion).map(b=>{
    const {lo,hi,top,exclusive}=b,floor=b.floor??-Infinity
    const spans=[]
    if(!prof.valid)return {...b,spans,gap:null}
    const cuts=[lo,...knots.filter(d=>d>lo&&d<hi).sort((a,b)=>a-b),hi]
    let min=Infinity,max=-Infinity
    for(let i=1;i<cuts.length;i++){
      const x=cuts[i-1],y=cuts[i],a=prof.altitude(x),z=prof.altitude(y)
      if(x===y)continue
      min=Math.min(min,a,z);max=Math.max(max,a,z)
      if(Math.max(a,z)<floor||(exclusive?Math.min(a,z)>=top:Math.min(a,z)>top))continue
      const at=h=>x+(y-x)*(h-a)/(z-a)
      const start=a<floor?at(floor):a>top?at(top):x
      const end=z<floor?at(floor):z>top?at(top):y
      if(spans.length&&spans.at(-1)[1]>=start-1e-8)spans.at(-1)[1]=end
      else spans.push([start,end])
    }
    return {...b,spans,min,max,gap:spans.length?null:min>=top?min-top:max-floor}
  })
}
export function windFor(mark,now=Date.now()){
  if(!mark||mark.level<0||!(mark.eta>=now&&mark.updated<=now+300000&&now-mark.updated<=43200000))return
  const i='N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ').indexOf(mark.direction)
  if(i>=0&&Number.isFinite(mark.kt)&&mark.kt>=0)return {from:i*22.5,kt:mark.kt}
}
export function compareEnds(a,pairs,wind){
  const rows=wind?runwayWinds(Object.values(pairs),wind.from,wind.kt,wind.gust):[]
  const result=[]
  for(const [name,feet] of a.rw){
    for(const [id,,,flag] of pairs[name]||[]){
      const e=a.ends?.[id]||{},surface=a.surface?.[name]||''
      result.push({...e,id,surface,side:({Y:'Right',N:'Left'})[flag]||'Side unknown',
        remaining:feet-(e.displaced||0),wind:rows.find(r=>r.runway===id)})
    }
  }
  return result.sort((a,b)=>Number(b.surface.startsWith('ASPH')||b.surface.startsWith('CONC'))-
    Number(a.surface.startsWith('ASPH')||a.surface.startsWith('CONC'))||(b.wind?.steady.head??0)-(a.wind?.steady.head??0))
}
export function cues({points,prof,cfg,d,departureUTC}){
  if(!prof.valid||!prof.at)return []
  const end=points.at(-1),first=points.find(p=>p.pattern)
  const times=at=>prof.at(at).minutes
  const event=(name,at)=>({name,at,left:end.at-at,delta:times(at)-times(d),alt:prof.altitude(at),
    utc:departureUTC==null?null:departureUTC+times(at)*60000,p:locationAt(points,at)})
  const list=[]
  if(prof.tod!=null&&prof.goal<cfg.alt)list.push(event('Start descent',prof.tod))
  if(first){
    list.push(event('Level · '+(prof.level?'crossing':'entry'),first.at))
    if(prof.level)list.push(event('Level · pattern',prof.level))
    for(const pt of points.filter(p=>!p.curve&&(p.cross||p.outside||p.id==='Turn to 45'||p.id==='45° entry'||p.id.endsWith(' DW')))){
      if(pt.at!==first.at)list.push(event(pt.id,pt.at))
      else list.at(-1).name='Level · '+pt.id
    }
  }
  return list
}
export function turnCheck(pts,gs){
  // Approximate radius through three successive samples, still-air GS proxy.
  let radius=Infinity
  for(let i=1;i<pts.length-1;i++){
    const a=pts[i-1],b=pts[i],c=pts[i+1]
    if(!b.pattern)continue
    const angle=Math.abs((b.bearing-a.bearing+540)%360-180)
    if(angle>1)radius=Math.min(radius,vector(a.p,c.p).nm/(2*Math.sin(angle*Math.PI/180)))
  }
  return radius===Infinity?null:Math.atan((gs*.514444)**2/(9.81*radius*1852))*180/Math.PI
}
export function shearNotes(reports,now=Date.now()){
  const items=[]
  for(const {id,obs,t} of reports){
    for(const [kind,text,time] of [['METAR',obs?.rawMessage,obs?.timestamp],['TAF',t?.productText,t?.issuanceTime]]){
      if(!/\b(?:WS(?:\d{3}\/|\s+(?:ALL|R(?:WY)?\d))|LLWS|WIND\s*SHEAR|MICROBURST)/i.test(text||''))continue
      const age=now-Date.parse(time)
      if(age>=0&&age<=(kind==='METAR'?75:360)*60000)items.push({id,kind,time,text})
    }
  }
  return items
}

// Last inbound range crossing. A route starting inside and never leaving
// has no such point. Use the airport reference, not miles to touchdown.
export function inboundAt(points,reference,nm){
  if(!reference||!points.length||vector(reference,points.at(-1).p).nm>nm)return null
  const i=points.findLastIndex(p=>vector(reference,p.p).nm>nm)
  if(i<0||i===points.length-1)return null
  let lo=points[i].at,hi=points[i+1].at
  for(let n=0;n<30;n++){
    const mid=(lo+hi)/2
    if(vector(reference,locationAt(points,mid)).nm>nm)lo=mid
    else hi=mid
  }
  return hi
}
