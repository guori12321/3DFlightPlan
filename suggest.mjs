import {sideSamples,sideMargins} from './corridor.mjs?v=corr1'
import {parse} from './route.mjs'
import {profile,reminders,locationAt} from './model.mjs?v=arrival2'
import {fuelPlan} from './fuel.mjs?v=plan1'
import {decode} from './weather.mjs'
import {stations} from './airpath.mjs?v=warn1'
import {sections} from './sections.mjs?v=avoid1'

const scale=lat=>60*Math.cos(lat*Math.PI/180)
const distance=([x,y],[u,v])=>Math.hypot((u-x)*scale((y+v)/2),60*(v-y))
export function candidates(text,db,fields){
  const [start,end,...other]=parse(text,db)
  if(other.length||![start,end].every(v=>Number.isFinite(fields[v.id])))throw Error('Use two airport IDs only, e.g. KRHV O69.')
  const len=end.at
  if(len<10||len>250)throw Error('Regional comparison: 10–250 NM direct, lower 48.')
  const a=start.p,b=end.p,k=scale((a[1]+b[1])/2)
  const dx=(b[0]-a[0])*k/len,dy=(b[1]-a[1])*60/len
  const fixes=Object.keys(db).filter(id=>/^VP[A-Z]{3}$/.test(id)&&db[id].length===1)
  const rows=[],used=new Set()
  for(const f of [0,.1,-.1,.22,-.22]){
    const ids=[start.id],span=Math.min(len,125)*f
    if(f)for(const at of [.33,.67]){
      const p=[a[0]+(b[0]-a[0])*at-span*dy/k,a[1]+(b[1]-a[1])*at+span*dx/60]
      let near=null,limit=Math.min(7,Math.abs(span)*.65)
      for(const id of fixes){
        const gap=distance(db[id][0],p)
        if(gap<limit){limit=gap;near=id}
      }
      ids.push(near||p[1].toFixed(5)+','+p[0].toFixed(5))
    }
    ids.push(end.id)
    const route=ids.join(' ')
    if(used.has(route))continue
    let points
    try{points=parse(route,db)}catch{continue}
    used.add(route)
    rows.push({route,points,label:!f?'Direct':(f>0?'Left':'Right')+' · '+Math.abs(span).toFixed(1)+' NM offset',nm:points.at(-1).at})
  }
  return rows
}
// Up to seven station IDs for all alternatives. No coordinates sent to NWS.
export function stationsFor(rows,db,fields){
  const pool=Object.keys(fields).filter(id=>/^K[A-Z]{3}$/.test(id)&&db[id]?.length===1)
  const chosen=new Set()
  const nearest=(p,limit)=>{
    let station
    for(const id of pool){
      const d=distance(p,db[id][0])
      if(d<limit){limit=d;station=id}
    }
    if(station&&!chosen.has(station)&&chosen.size>=7)return
    if(station)chosen.add(station)
    return station
  }
  const route=rows[0].points
  const ends=[route[0],route.at(-1)].map(p=>nearest(p.p,15))
  for(const r of rows){
    const center=locationAt(r.points,r.points.at(-1).at/2)
    const via=nearest(center,25)
    r.wx=[...new Set([ends[0],via,ends[1]].filter(Boolean))]
    r.gaps=!via||ends.includes(undefined)
  }
  return [...chosen]
}
export function weatherFlags(row,obs,now=Date.now()){
  const notes=[],issues=[],unknown=[]
  for(const id of row.wx){
    const value=obs.get(id),w=value&&decode(value,now)
    if(!w||w.stale){unknown.push(id);notes.push(id+' · '+(w?'stale '+w.stamp:'unavailable'));continue}
    const visibility=w.vis.replace(/\s*SM$/,'').replace(/^[MP]/,'')
    const miles=visibility.split(' ').reduce((n,v)=>{const [a,b=1]=v.split('/');return n+Number(a)/Number(b)},0)
    const skyKnown=w.layers.length||/\b(CLR|SKC|NSC)\b/.test(w.text)
    if(!Number.isFinite(miles)||!skyKnown||w.layers.some(l=>l.height==null))unknown.push(id)
    if(w.obscuration||w.ceiling<3000||miles<5||/\b(?:[+-]?(?:VC)?TS\w*|FZ\w+|\d{5}G\d{2,3}KT)\b/.test(w.raw))issues.push(id)
    notes.push(id+' · '+w.stamp+' · '+w.title+' · '+w.text)
  }
  return {notes,issues,missing:row.gaps||unknown.length>0||!row.wx.length}
}
export function planRows(text,mode,db,fields){
  if(mode==='airports')return candidates(text,db,fields)
  const points=parse(text,db),nm=points.at(-1).at
  if(![points[0],points.at(-1)].every(v=>Number.isFinite(fields[v.id])))
    throw Error('Use airports with known elevations at both ends, or choose Preview.')
  if(nm>500)throw Error('Terrain comparison limited to 500 NM. Split the route or choose Preview.')
  return [{points,nm,route:points.map(p=>p.id).join(' '),label:'Your route'}]
}
// Compare a family of illustrative levels, not a determination of legal altitude.
export function levels(cfg,family){
  if(family==='fixed')return [cfg.alt]
  const levels=[]
  for(let h=family==='even'?2500:1500;h<=11500;h+=family==='both'?1000:2000)levels.push(h)
  return levels
}
export async function terrainCheck(row,cfg,fields,air,warm,sample,active){
  return (await compareLevels(row,cfg,[cfg.alt],fields,air,warm,sample,active))[0]
}
// Keep the entered rate first. Alternate rates are comparison-only until
// explicitly applied in 3D. Never extrapolate outside this trial range.
export function trialRates(fpm){
  return [...new Set([fpm,Math.round(fpm*.8),Math.round(fpm*1.2)]
    .filter(x=>x===fpm||x>=300&&x<=700))]
}
export async function compareLevels(row,cfg,alts,fields,air,warm,sample,active,fuel,adaptive=false){
  const {points,nm}=row
  const traces=[]
  const samples=stations(points,.1)
  let peak=-Infinity,missing=false
  for(let i=0;i<samples.length;i+=40){
    if(!active())throw Error('Cancelled')
    const batch=[]
    for(let j=i;j<Math.min(i+40,samples.length);j++){
      const s=samples[j],a=samples[Math.max(0,j-1)].p,b=samples[Math.min(samples.length-1,j+1)].p
      const k=scale(s.p[1]),len=distance(a,b)||1
      for(const side of [0,-.25,.25,-.5,.5]){
        const pos=[s.p[0]-side*(b[1]-a[1])*60/(len*k),s.p[1]+side*(b[0]-a[0])*k/(len*60)]
        batch.push({pos,at:s.at,side})
      }
    }
    await Promise.all(batch.map(s=>warm(s.pos,0)))
    for(const {pos,at,side} of batch){
      const h=sample(pos)
      if(!Number.isFinite(h)){missing=true;continue}
      peak=Math.max(peak,h)
      traces.push({at,side,h})
    }
  }
  const xs=points.map(v=>v.p[0]),ys=points.map(v=>v.p[1])
  const west=Math.min(...xs),east=Math.max(...xs),south=Math.min(...ys),north=Math.max(...ys)
  const local=air.filter(({properties:v})=>{
    if(!v.bounds)return true
    const [w,s,e,n]=v.bounds
    return w<=east+.07&&e>=west-.07&&s<=north+.04&&n>=south-.04
  })
  const shelves=sections(points,local).filter(b=>!b.exclusion&&b.id==='B'&&b.floor!=null)
  const lateral=adaptive?sideSamples(points,samples,local):[]
  const rates=adaptive?trialRates(cfg.fpm):[cfg.fpm]
  const end=points.find(v=>v.pattern)?.at??nm
  return alts.flatMap(alt=>rates.map(fpm=>{
    const p=profile(points,fields,{...cfg,alt,fpm})
    const margins=sideMargins(lateral,p)
    let enroute=Infinity,downGap=Infinity
    let low=Infinity,lowAt,negative=false,terminalSide=Infinity
    for(const {at,side,h} of traces){
      const margin=p.altitude(at)-h,terminal=Math.min(at,nm-at)<=2
      if(margin<(Math.min(at,nm-at)<.6?-30:0)&&(!side||!terminal))negative=true
      if(at>=5&&at<=nm-5)enroute=Math.min(enroute,margin)
      if(!terminal&&at>=p.tod&&at<=end)downGap=Math.min(downGap,margin)
      if(terminal&&side)terminalSide=Math.min(terminalSide,margin)
      if(!terminal&&margin<low){low=margin;lowAt=at}
    }
    const entries=reminders(points,local,p,0).filter(e=>e.entry!=null)
    const close=shelves.some(b=>[b.lo,b.hi,...p.breaks,p.tod,...points.map(v=>v.at)].some(d=>d!=null&&d>=b.lo&&d<=b.hi&&b.floor-p.altitude(d)>=0&&b.floor-p.altitude(d)<=500))
    const estimate=fuel&&fuelPlan(p,nm,cfg.gs,fuel)
    return {...row,alt,p,estimate,peak,low,lowAt,terminalSide,negative,missing,valid:p.valid,close,entries,
      fpm,rateChange:Math.abs(fpm-cfg.fpm),margins,enroute,downGap}
  }))
}
export function rank(results,obs,now=Date.now()){
  return results.map(r=>{
    const wx=r.forecast??weatherFlags(r,obs,now)
    const cautions=[]
    const short=(r.detour||r.estimate)?.margin<0
    if(short)cautions.push(r.detour?'fuel short incl. detour and reserve':'fuel short incl. reserve')
    if(!r.valid)cautions.push('profile does not fit')
    if(r.missing||!Number.isFinite(r.low))cautions.push('terrain gaps')
    if(r.valid&&r.negative)cautions.push('below sampled terrain')
    if(r.valid&&r.low<500)cautions.push('low terrain margin')
    if(r.entries.some(e=>e.kind==='B'))cautions.push('Bravo intersection')
    if(r.close)cautions.push('near Bravo floor')
    if(wx.missing)cautions.push('weather gaps')
    if(wx.issues.length)cautions.push('WX review: '+wx.issues.join(', '))
    const score=r.nm+4*r.entries.filter(e=>e.entry>0).length+Math.max(0,2000-r.low)/100+(r.estimate?.burn??0)+(r.alt??0)/2000
    const penalty=(!r.valid?1e6:0)+(r.missing||!Number.isFinite(r.low)?1e5:0)+(r.negative?50000:0)+
      (short?30000:0)+(r.low<500?20000:0)+(r.entries.some(e=>e.kind==='B')?10000:0)+
      (wx.issues.length?(wx.severity===2?15000:5000):0)+(r.close?2000:0)+(wx.missing?1000:0)
    return {...r,wx,cautions,score:penalty+score}
  }).sort((a,b)=>a.score-b.score)
}
