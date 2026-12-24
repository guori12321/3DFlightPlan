import {cut} from './sections.mjs?v=avoid1'
import {closest} from './arrival.mjs?v=arrival2'

const url='https://raw.githubusercontent.com/guori12321/3DFlightPlan/tfr-data/graphic.json'
const sensitive=new Set(['P','R','TFR','DEF','ADIZ'])
const advisory=new Set(['MOA','NSA','W','ALERT','DANGER','STADIUM'])
const stamp=s=>Date.parse(s)
let cached
export function graphicStatus(data,now=Date.now()){
  const age=now-stamp(data?.timeStamp)
  if(!Number.isFinite(age)||age< -300000||!data?.count||data.count!==data.features?.length||
    !data.features.every(f=>f.properties?.kind==='TFR'&&['Polygon','MultiPolygon'].includes(f.geometry?.type)))return 'missing'
  return age>75*60000?'old':'snapshot'
}
export async function zoneData(load,departure){
  const [chart,graphic]=await Promise.all([
    cached??=load('zones').catch(()=>{cached=null;return null}),
    fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8500)})
      .then(res=>res.ok?res.json():null).catch(()=>null)
  ])
  const status=graphicStatus(graphic)
  const date=departure??Date.now()
  const cycles=chart?.sources.map(s=>s.period).filter(Boolean)||[]
  const dates=cycles.flatMap(v=>v.split(' to ').map(s=>stamp(s.replace(/^(\d\d)(\d\d)Z (.*)$/,'$3 $1:$2 UTC'))))
  const valid=dates.length>0&&dates.every((t,i)=>i%2?date<t:date>=t)
  return {available:!!chart,valid,cycles:[...new Set(cycles)],status,asOf:status==='missing'?null:graphic.timeStamp,
    features:[...(status==='missing'?[]:graphic.features),...chart?.features||[]]}
}

// Clip first in the horizontal plane. Each distinct re-entry is evaluated
// separately against all profile knots and the published vertical references.
export function zoneSpans(points,features){
  const result=[]
  const xs=points.map(v=>v.p[0]),ys=points.map(v=>v.p[1])
  const west=Math.min(...xs),east=Math.max(...xs),south=Math.min(...ys),north=Math.max(...ys)
  for(const feature of features){
    const {geometry:g,properties:v}=feature
    if(v.EXCLUSION=='1')continue
    if(g.type==='Point'){
      const h=closest(points,g.coordinates)
      if(h.nm<=3)result.push({feature,lo:h.at,hi:h.at,distance:h.nm})
      continue
    }
    const [w,s,e,n]=v.bounds||[-180,-90,180,90]
    if(e<west||w>east||s>north||n<south)continue
    const spans=[]
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i]
      if(Math.min(a.p[0],b.p[0])>e||Math.max(a.p[0],b.p[0])<w||
        Math.min(a.p[1],b.p[1])>n||Math.max(a.p[1],b.p[1])<s)continue
      for(const rings of g.type==='Polygon'?[g.coordinates]:g.coordinates)cut(rings,a,b,spans)
    }
    let last
    for(const [lo,hi] of spans.sort((a,b)=>a[0]-b[0])){
      if(last&&lo<=last.hi+1e-7)last.hi=Math.max(last.hi,hi)
      else {last={feature,lo,hi};result.push(last)}
    }
  }
  return result
}
function plane(v,side){
  const code=v[side+'_CODE'],raw=v[side+'_VAL'],value=Number(raw)
  if(code==='UNLTD')return {feet:Infinity,text:'UNLTD'}
  if(raw==null||raw===''||!Number.isFinite(value)||value<0)return {text:'?'}
  if(code==='SFC')return {text:value===0?'SFC':value+' AGL'}
  if(code==='MSL'&&v[side+'_UOM']==='FT')return {feet:value,text:value+' MSL'}
  return {text:code==='STD'?'FL '+value:value+' '+(code||'?')}
}
export function zoneChecks(spans,points,p){
  const knots=[p.top,p.tod,...p.breaks,...points.map(v=>v.at)]
  return spans.map(({feature,lo,hi,distance})=>{
    const v=feature.properties,kind=v.kind,lower=plane(v,'LOWER'),upper=plane(v,'UPPER')
    const altitudes=[lo,hi,...knots.filter(x=>x>lo&&x<hi)].map(d=>p.altitude(d))
    const min=Math.min(...altitudes),max=Math.max(...altitudes)
    const separate=max<lower.feet||min>upper.feet||min===upper.feet&&v.UPPER_DESC==='TNI'
    const level=separate?0:sensitive.has(kind)?2:advisory.has(kind)?1:0
    const limits=kind==='STADIUM'?distance.toFixed(1)+' NM':lower.text+'–'+(v.UPPER_DESC==='TNI'?'<':'')+upper.text
    return {feature,kind,level,separate,limits,at:(lo+hi)/2,lo,hi,name:v.NAME}
  }).sort((a,b)=>b.level-a.level||a.lo-b.lo)
}
export function zoneOverlay(r){
  const features=new Map()
  for(const v of r.zones){
    if(!v.level)continue
    features.set(v.feature,{...v.feature,properties:{title:v.kind+' · '+v.name+' · '+v.limits+' · Verify status / 核实启用状态'}})
  }
  return [...features.values()]
}
