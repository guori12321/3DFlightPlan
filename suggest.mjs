import {parse} from './route.mjs'
import {profile,reminders,locationAt} from './model.mjs?v=pattern2'
import {decode} from './weather.mjs'
import {stations} from './airpath.mjs?v=warn1'
import {sections} from './sections.mjs?v=dash1'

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
export async function terrainCheck(row,cfg,fields,air,warm,sample,active){
  const {points,nm}=row,p=profile(points,fields,cfg)
  const samples=stations(points,.1)
  let peak=-Infinity,low=Infinity,negative=false,missing=false
  for(let i=0;i<samples.length;i+=40){
    if(!active())throw Error('Cancelled')
    const batch=[]
    for(let j=i;j<Math.min(i+40,samples.length);j++){
      const s=samples[j],a=samples[Math.max(0,j-1)].p,b=samples[Math.min(samples.length-1,j+1)].p
      const k=scale(s.p[1]),len=distance(a,b)||1
      for(const side of [0,-.5,.5]){
        const pos=[s.p[0]-side*(b[1]-a[1])*60/(len*k),s.p[1]+side*(b[0]-a[0])*k/(len*60)]
        batch.push({pos,at:s.at,side})
      }
    }
    await Promise.all(batch.map(s=>warm(s.pos,0)))
    for(const {pos,at,side} of batch){
      const h=sample(pos)
      if(!Number.isFinite(h)){missing=true;continue}
      peak=Math.max(peak,h)
      const margin=p.altitude(at)-h
      if(margin<0&&(!side||Math.min(at,nm-at)>2))negative=true
      if(Math.min(at,nm-at)>2)low=Math.min(low,margin)
    }
  }
  const entries=reminders(points,air,p,0).filter(e=>e.entry!=null)
  const shelves=sections(points,air).filter(b=>!b.exclusion&&b.id==='B'&&b.floor!=null)
  const close=shelves.some(b=>[b.lo,b.hi,p.top,p.tod].some(d=>d!=null&&d>=b.lo&&d<=b.hi&&b.floor-p.altitude(d)>=0&&b.floor-p.altitude(d)<=500))
  return {...row,peak,low,negative,missing,valid:p.valid,close,entries}
}
export function rank(results,obs,now=Date.now()){
  return results.map(r=>{
    const wx=weatherFlags(r,obs,now)
    const cautions=[]
    if(!r.valid)cautions.push('profile does not fit')
    if(r.missing||!Number.isFinite(r.low))cautions.push('terrain gaps')
    if(r.valid&&r.negative)cautions.push('below sampled terrain')
    if(r.valid&&r.low<500)cautions.push('low terrain margin')
    if(r.entries.some(e=>e.kind==='B'))cautions.push('Bravo intersection')
    if(r.close)cautions.push('near Bravo floor')
    if(wx.missing)cautions.push('weather gaps')
    if(wx.issues.length)cautions.push('WX review: '+wx.issues.join(', '))
    const score=r.nm+4*r.entries.filter(e=>e.entry>0).length+Math.max(0,2000-r.low)/100
    return {...r,wx,cautions,score}
  }).sort((a,b)=>Number(!!a.cautions.length)-Number(!!b.cautions.length)||(a.cautions.length?a.nm-b.nm:a.score-b.score))
}
