import {locationAt,reminders} from './model.mjs?v=arrival2'
export const cases=[
  [60969,'LAX05FA088 · Norden · icing',-120.333335,39.283889],
  [56899,'LAX03FA142 · Eagleville · icing & mountain wave',-120.123336,41.270557],
  [86914,'WPR13FA234 · Floriston · mountain terrain',-120.047775,39.46611]
]
export function nearCases(samples){
  const alerts=[]
  for(const [report,name,x,y] of cases){
    let best=20,at
    for(const s of samples){
      const nm=Math.hypot((s.p[0]-x)*Math.cos(y*Math.PI/180),s.p[1]-y)*60
      if(nm<best){at=s.at;best=nm}
    }
    if(at!=null)alerts.push({at,kind:'HISTORY',label:'History · '+name.split(' · ')[0],detail:name+' · site ~'+best.toFixed(1)+' NM off route, not a forecast',report})
  }
  return alerts
}
export function terrainWarnings(samples,prof,total){
  const out=[]
  let worst=null,missing=false
  const flush=()=>{
    if(worst)out.push({at:worst.at,label:worst.gap<=0?'Terrain intersection':'Low DEM margin',kind:'TERRAIN',detail:Math.round(worst.gap)+' ft modeled separation · no obstacles checked'})
    worst=null
  }
  for(const s of samples){
    const gap=prof.altitude(s.at)-s.height
    if(!Number.isFinite(gap)){missing=true;flush();continue}
    // Do not flag normal runway proximity as an enroute 500 ft warning.
    const terminal=Math.min(s.at,total-s.at)<2
    if(gap<(terminal?-30:500)){
      if(!worst||gap<worst.gap)worst={at:s.at,gap}
    }else flush()
  }
  flush()
  return {out,missing}
}
export function bravo(points,airspace,prof,lead){
  if(!prof.valid)return []
  const shelves=airspace.filter(v=>v.properties.CLASS==='B')
  const direct=reminders(points,shelves,prof,lead)
  const higher=reminders(points,shelves,{...prof,altitude:d=>prof.altitude(d)+500},lead)
  return higher.filter(a=>a.kind==='B'&&!direct.some(b=>a.label===b.label)).map(a=>({...a,label:'B floor ≤500 ft · '+a.label.split(' · ').at(-1)}))
}
export function parseIce(data){
  if(!Array.isArray(data.features)||data.features.length>1000)throw Error('Invalid collection')
  const ice=[]
  for(const {properties:p,geometry:g} of data.features){
    if(p?.hazard!=='ICE'||p.product!=='ZULU'||!Number.isFinite(Date.parse(p.validTime)))continue
    if(!['Polygon','MultiPolygon'].includes(g.type))throw Error('Invalid polygon')
    const coords=g.type==='Polygon'?g.coordinates:g.coordinates.flat()
    if(!coords.length||coords.some(r=>r.length<4||!r.every(pt=>pt.length>=2&&Number.isFinite(pt[0])&&Number.isFinite(pt[1]))))throw Error('Invalid coordinates')
    ice.push({type:'Feature',geometry:g,properties:{CLASS:'ICE',IDENT:String(ice.length),bounds:[-180,-90,180,90],validTime:p.validTime,base:String(p.base??'?'),top:String(p.top??'?')}})
  }
  if(!ice.length)throw Error('No ICE polygons. Not an all-clear.')
  return ice
}
export function iceWarnings(points,ice,prof){
  return reminders(points,ice,{...prof,valid:false},0).map(e=>{
    const p=ice[Number(e.label.split(' ').at(-1))].properties
    return {...e,label:'ICE · check time',detail:'G-AIRMET footprint only · '+p.validTime+' · raw base/top '+p.base+'/'+p.top+' · verify altitude & time'}
  })
}
