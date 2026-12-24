import {corridorFit,noiseAreas,noiseSpans} from './corridor.mjs?v=corr1'
import {zoneSpans,zoneChecks} from './zones.mjs?v=avoid1'
// Scenario comparisons, never a navigation solution. Track records affect
// local scores and costs only, never coordinates, tile keys or NWS requests.
import {timedWeather} from './forecast.mjs?v=arrival2'
import {parse} from './route.mjs'
import {locationAt} from './model.mjs?v=arrival2'
import {closest,localNotes,turnCheck} from './arrival.mjs?v=arrival2'
import {cut} from './sections.mjs?v=avoid1'
import {matchPlan} from './track.mjs?v=avoid1'
import {fuelPlan} from './fuel.mjs?v=plan1'
import {iceWarnings} from './risk.mjs?v=arrival2'

const nm=([x,y],[a,b])=>60*Math.hypot((x-a)*Math.cos((y+b)*Math.PI/360),y-b)
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))

// Follow the modeled path to the first exit from the same radius used by
// analyzeTrack. Compare curvature only, not groundspeeds from different days.
function endBend(points,span){
  const start=points[0]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    if(nm(start.p,b.p)<span)continue
    let lo=0,hi=1
    for(let n=0;n<20;n++){
      const f=(lo+hi)/2
      if(nm(start.p,a.p.map((x,k)=>x+f*(b.p[k]-x)))<span)lo=f
      else hi=f
    }
    const length=Math.abs(a.at+(b.at-a.at)*hi-start.at)
    return {length,bend:Math.max(0,length-span)}
  }
}
export function historyFor(logs,points){
  const same=logs.filter(log=>matchPlan(log,points)==='forward')
  if(!same.length)return null
  const span=Math.min(...same.map(log=>log.span))
  const ends=[endBend(points,span),endBend([...points].reverse(),span)]
  if(ends.some(e=>!e)||ends[0].length+ends[1].length>points.at(-1).at)return null
  const mean=fn=>same.reduce((sum,log)=>sum+fn(log),0)/same.length
  // Recut both historical and modeled paths at identical radii.
  const recorded=same.map(log=>{
    const path=log.track.map(v=>({p:v.p,at:v.nm}))
    return [endBend(path,span),endBend(path.reverse(),span)]
  })
  if(recorded.some(pair=>pair.some(v=>!v)))return null
  const residual=ends.map((e,j)=>Math.max(0,recorded.reduce((n,row)=>n+row[j].bend,0)/same.length-e.bend))
  return {fit:corridorFit(same,points),count:same.length,span,ends,residual,minutes:mean(l=>l.minutes),nm:mean(l=>l.nm)}
}

export function totals(r,cfg,fuel,extra){
  const e=r.estimate
  const bends=[0,0]
  let minutes=0,gal=0
  if(r.history){
    const {residual,ends}=r.history
    const used=d=>fuelPlan(r.p,r.nm,cfg.gs,fuel,d).used
    for(let i=0;i<2;i++){
      const length=ends[i].length
      const a=i?r.nm-length:0,b=i?r.nm:length
      const ratio=residual[i]/length
      bends[i]=ratio*(r.p.at(b).minutes-r.p.at(a).minutes)
      minutes+=bends[i]
      gal+=ratio*(used(b)-used(a))
    }
  }
  const allowance=gal+extra*fuel.cruiseBurn/60
  return {extra,bends,historyMin:minutes,historyGal:gal,minutes:e.minutes+minutes+extra,
    burn:e.burn+allowance,required:e.required+allowance,margin:e.margin==null?null:e.margin-allowance}
}

// Flight prep polygons are user-defined review areas regardless of their
// label, visibility, reported validity or height. No live NOTAM inference.
export function annotationHits(points,items){
  const hits=[]
  for(const {geometry:g,properties} of items){
    let at=Infinity
    if(g.type==='Point'){
      const hit=closest(points,g.coordinates)
      if(hit.nm<=2)at=hit.at
    }else{
      const spans=[]
      for(const rings of g.type==='Polygon'?[g.coordinates]:g.coordinates){
        for(let i=1;i<points.length;i++)cut(rings,points[i-1],points[i],spans)
      }
      for(const [lo,hi] of spans)at=Math.min(at,(lo+hi)/2)
    }
    if(Number.isFinite(at))hits.push({at,name:properties.title})
  }
  return hits
}
export function surroundings(points,{items,runways,airports,db,fields,logs,zones}){
  const ids=[points[0].id,points.at(-1).id]
  const local=ids.flatMap(id=>localNotes(id,runways)).filter(v=>!v.wind)
  const noise=local.map(v=>({...closest(points,v.p),name:v.text})).sort((a,b)=>a.nm-b.nm)
  const polygons=noiseAreas(local),noiseHits=noiseSpans(points,polygons)
  const nearby=[]
  // Geometric proxy only. Aircraft presence and airfield activity are unknown.
  if(airports){
    const low=Math.min(...points.map(v=>v.p[1]))-.06,high=Math.max(...points.map(v=>v.p[1]))+.06
    for(const {id} of Object.values(airports)){
      const p=db[id]?.[0]
      if(!p||db[id].length!==1||ids.includes(id)||p[1]<low||p[1]>high)continue
      const hit=closest(points,p)
      if(hit.nm<=3)nearby.push({...hit,id,elevation:fields[id]??Infinity})
    }
  }
  const turns=points.slice(1,-1).filter((v,i)=>!v.curve&&!v.noise&&!v.pattern&&
    Math.abs((v.bearing-points[i].bearing+540)%360-180)>105)
  return {spans:zoneSpans(points,zones?.features||[]),noise,polygons,noiseHits,nearby,trafficUnknown:!airports,notices:annotationHits(points,items),
    history:historyFor(logs,points),turns}
}

// Insert new vertices around a local conflict. Preserve every input fix and
// rerun terminal geometry, terrain, airspace, performance and weather afterward.
export function alternatives(base,profiles,db,limit=4){
  const raw=parse(base.route,db),targets=[]
  const ref=profiles.filter(r=>r.valid).sort((a,b)=>b.low-a.low)[0]
  if(raw.length>=100)return []
  const add=(at,reason)=>{
    if(!Number.isFinite(at))return
    const pos=locationAt(base.points,clamp(at,0,base.nm))
    const target=closest(raw,pos).at
    if(!targets.some(t=>Math.abs(t.target-target)<3))targets.push({target,reason})
  }
  for(const v of ref?.zones||[])if(v.level===2)add(v.at,'restricted')
  for(const v of base.notices)add(v.at,'area')
  if(ref?.low<1000)add(ref.lowAt,'terrain')
  for(const v of ref?.iceHits||[])add(v.at,'ice')
  for(const v of ref?.zones||[])if(v.level===1)add(v.at,'special')
  for(const v of ref?.entries||[])if(v.entry>2&&v.entry<base.nm-3)add(v.entry,'airspace')
  for(const v of base.noiseHits||[])add(v.at,'noise')
  for(const v of base.noise)if(v.nm<=2)add(v.at,'noise')
  for(const v of ref?.margins||[])if(v.edge<1)add(v.at,'airspace')
  for(const v of base.nearby)add(v.at,'airport')
  add(ref?.lowAt,'terrain')
  add(base.nm/2,'offset')
  const rows=[],seen=new Set([base.route])
  for(const {target,reason} of [...targets,...targets]){
    let idx=raw.findIndex((p,i)=>i&&p.at>=target)
    if(idx<1)idx=raw.length-1
    const a=raw[idx-1],b=raw[idx],length=b.at-a.at
    if(length<3)continue
    const angle=a.bearing*Math.PI/180
    const along=clamp(target-a.at,Math.min(6,length*.35),length-Math.min(6,length*.35))
    const center=locationAt(raw,a.at+along)
    const size=Math.min(14,length*.32,Math.min(along,length-along)*1.15)
    for(const sign of [1,-1]){
      for(const factor of [1,.52]){
        const offset=size*sign*factor
        const y=center[1]+Math.sin(angle)*offset/60
        const x=center[0]-Math.cos(angle)*offset/(60*Math.cos(center[1]*Math.PI/180))
        const ids=raw.map(v=>v.id)
        ids.splice(idx,0,y.toFixed(5)+','+x.toFixed(5))
        const route=ids.join(' ')
        if(seen.has(route)||route.length>1500)continue
        seen.add(route)
        let points
        try{points=parse(route,db)}catch{continue}
        if(points.at(-1).at>500)continue
        rows.push({points,route,reason,offset,leg:idx,along,fix:ids[idx],label:sign>0?'Left':'Right'})
        if(rows.length===limit)return rows
        break
      }
    }
  }
  return rows
}

// Combine independent detours rather than only addressing one conflict.
export function pairedOffsets(base,options,db){
  const ids=base.route.split(' ')
  if(ids.length>98||options.length<4)return []
  const pairs=[]
  for(const a of options.slice(0,2))for(const b of options.slice(2,4)){
    if(a.leg===b.leg&&Math.abs(a.along-b.along)<5)continue
    const fixes=ids.slice()
    const sorted=[a,b].sort((x,y)=>x.leg-y.leg||x.along-y.along)
    for(const row of sorted.slice().reverse())fixes.splice(row.leg,0,row.fix)
    const route=fixes.join(' ')
    if(route.length>1500)continue
    let points
    try{points=parse(route,db)}catch{continue}
    if(points.at(-1).at<=500)pairs.push({points,route,pair:sorted,label:'Dual offset'})
  }
  return pairs
}

export function assess(r,cfg,fuel,extra,ice,freeze){
  const cost=totals(r,cfg,fuel,extra)
  const iceHits=ice.length?iceWarnings(r.points,ice,r.p):[]
  const bank=turnCheck(r.points,cfg.patternGS)
  const traffic=r.nearby.filter(v=>r.p.altitude(v.at)-v.elevation<2000)
  const air=r.entries.filter(v=>v.entry>0)
  const flags=[]
  const zones=zoneChecks(r.spans||[],r.points,r.p)
  if(zones.some(v=>v.level===2))flags.push('restricted')
  if(zones.some(v=>v.level===1))flags.push('special')
  if(r.alt>=18000)flags.push('classA')
  if(r.negative)flags.push('negative')
  if(r.low<500)flags.push('low')
  if(r.terminalSide<0)flags.push('side')
  if(r.missing||!Number.isFinite(r.low))flags.push('dem')
  if(cost.margin<0)flags.push('fuel')
  if(cost.margin==null)flags.push('unknownFuel')
  if(r.notices.length)flags.push('area')
  if(iceHits.length)flags.push('ice')
  if(freeze!=null&&r.alt>=freeze)flags.push('freeze')
  if(air.length)flags.push('air')
  if(r.close)flags.push('bravo')
  if(r.margins?.[0]?.edge<1)flags.push('lateral')
  if(r.noiseHits?.length)flags.push('polygon')
  if(r.noise.some(v=>v.nm<=2))flags.push('noise')
  if(traffic.length)flags.push('traffic')
  if(r.trafficUnknown)flags.push('noAirports')
  if(r.turns.length||bank>30)flags.push('turn')
  return {...r,cost,zones,iceHits,traffic,flags,bank}
}
export function orderOptions(rows,sort='review'){
  const byRoute=new Map()
  for(const r of rows){
    const flags=[...r.flags]
    if(r.wx.issues.length)flags.push('wx')
    if(r.wx.missing)flags.push('wxGap')
    const has=code=>Number(flags.includes(code))
    // Keep serious concerns ahead of convenience or proximity preferences.
    const side=r.margins?.[0]?.edge??2
    // Only the final arrival at the destination gets the endpoint exemption.
    const unexpected=r.entries.filter((v,i)=>v.entry>0&&
      !(i===r.entries.length-1&&v.label.endsWith(' '+r.points.at(-1).id))).length
    const overlap=(r.noiseHits||[]).reduce((sum,v)=>sum+v.length,0)
    // Quantize DEM and log differences. Small changes in the grid or GPS
    // should not decide a ranking ahead of the major conflict checks.
    const priority=[has('restricted')+has('negative')+has('area')+has('dem')+has('classA'),
      has('negative')+has('dem')+has('fuel')+has('area')+has('ice')+
      Number(r.wx.severity===2)+Number(r.entries.some(v=>v.kind==='B')),
      has('low'),has('turn')+has('wx')+has('wxGap')+has('bravo')+has('freeze')+has('side')+has('special'),
      unexpected,side<.5?2:side<1?1:0,r.traffic.length,
      -Math.floor(Math.min(1000,r.low)/100),-Math.floor(Math.min(1250,r.enroute??Infinity)/250),
      r.noiseHits?.length||0,Math.round(overlap*10),
      -Math.floor(Math.min(1500,r.enroute??Infinity)/250),
      r.noise.filter(v=>v.nm<=2).length,
      Math.round(r.noise.reduce((n,v)=>n+Math.max(0,2-v.nm),0)*10),
      -Math.floor(Math.min(1250,r.downGap??Infinity)/250),
      r.rateChange||0,Math.round((r.history?.fit??0)*2),
      Math.floor(r.peak/500),r.cost.minutes,r.cost.burn]
    const prev=byRoute.get(r.route)
    if(!prev||lex(priority,prev.priority)<0)byRoute.set(r.route,{...r,priority,flags})
  }
  return [...byRoute.values()].sort((a,b)=>sort==='review'?lex(a.priority,b.priority):a.cost[sort]-b.cost[sort])
}
function lex(a,b){
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i]
  return 0
}

// Recheck existing forecast cells at the later scenario times. Playback
// markers retain the unmodified model clock. No new network requests.
export function scenarioWeather(r,grids,departure,now=Date.now()){
  const base=timedWeather(r,grids,departure,now)
  const cost=r.cost
  if(!cost||!(cost.minutes>r.estimate.minutes))return base
  const adjusted={at:d=>{
    const share=d/r.nm
    const [start,end]=cost.bends
    const [early,late]=r.history?r.history.ends.map(e=>e.length):[1,1]
    const delay=start*clamp(d/early,0,1)+end*clamp(1-(r.nm-d)/late,0,1)+cost.extra*share
    return {minutes:r.p.at(d).minutes+delay}
  }}
  const later=timedWeather({...r,p:adjusted},grids,departure,now)
  return {...base,later:later.notes,issues:[...new Set([...base.issues,...later.issues])],
    severity:Math.max(base.severity,later.severity),missing:base.missing||later.missing}
}
