// Coarse search on a public terrain lattice. The network-facing search never
// receives logs. Promoted paths go through the full five-point terrain scan.
import {parse} from './route.mjs'
import {closest} from './arrival.mjs?v=arrival2'
import {footprint} from './nearest.mjs?v=corr1'
import {shelf} from './volumes.mjs?v=dash1'
import {cut} from './sections.mjs?v=avoid1'

const scale=y=>60*Math.cos(y*Math.PI/180)
const mix=(a,b,f)=>a.map((x,i)=>x+(b[i]-x)*f)
const fix=p=>p[1].toFixed(5)+','+p[0].toFixed(5)
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))

// Search multiple continuous paths, not just an offset at one bottleneck.
// Each edge pays for length, slope changes, sustained elevation and crest.
async function lattice(a,b,warm,sample,active){
  const len=b.at-a.at,n=clamp(Math.ceil(len/5),2,9)
  const step=len/n,angle=a.bearing*Math.PI/180
  const pitch=Math.min(2,step*.37)
  const point=(i,j)=>{
    const [x,y]=mix(a.p,b.p,i/n)
    return [x-j*pitch*Math.cos(angle)/scale(y),y+j*pitch*Math.sin(angle)/60]
  }
  const layers=[]
  let missing=false
  for(let i=0;i<=n;i++){
    const layer=[]
    for(const j of i&&i<n?[-3,-2,-1,0,1,2,3]:[0]){
      const p=point(i,j)
      if(p[0]<-125||p[0]>-66||p[1]<24||p[1]>50)continue
      layer.push({j,p,edges:[]})
    }
    layers.push(layer)
  }
  for(let i=1;i<=n;i++){
    if(!active())throw Error('Cancelled')
    const probes=[]
    for(const end of layers[i])for(const start of layers[i-1]){
      const shift=(end.j-start.j)*pitch
      if(Math.abs(shift)>step)continue
      const length=Math.hypot(step,shift),count=Math.ceil(length/.45)
      const edge={start,length,slope:shift/step,crest:0,mean:0}
      end.edges.push(edge)
      for(let k=0;k<=count;k++){
        const p=mix(start.p,end.p,k/count)
        probes.push({p,edge,count})
      }
    }
    await Promise.all(probes.map(({p})=>warm(p,0)))
    for(const {p,edge,count} of probes){
      const h=sample(p)
      if(!Number.isFinite(h)){edge.mean=Infinity;missing=true;continue}
      edge.crest=Math.max(edge.crest,h)
      edge.mean+=Math.max(0,h)/(count+1)
    }
  }
  const drafts=[0,1,-1].map(side=>{
    const origin=layers[0][0]
    origin.best={cost:0,slope:0,path:[origin]}
    for(const layer of layers.slice(1))for(const node of layer){
      node.best=null
      if(side*node.j<0)continue
      for(const e of node.edges){
        const prev=e.start.best
        if(!prev||!Number.isFinite(e.mean))continue
        const relief=(e.mean+e.crest)*e.length/(side?5500:10000)
        const bend=(prev.slope-e.slope)**2
        const cost=prev.cost+e.length+relief+bend+.06*Math.abs(node.j)
        if(!node.best||cost<node.best.cost)node.best={cost,slope:e.slope,path:[...prev.path,node]}
      }
    }
    const path=layers.at(-1)[0].best?.path
    if(!path)return null
    return path.slice(1,-1).filter((v,i)=>2*v.j!==path[i].j+path[i+2].j).map(v=>fix(v.p))
  })
  return {drafts,missing}
}

export async function corridors(base,db,warm,sample,active){
  const raw=parse(base.route,db),paths=[[],[],[]],out=[]
  let incomplete=false
  for(let i=1;i<raw.length;i++){
    const a=raw[i-1],b=raw[i]
    const {drafts,missing}=b.at-a.at>=6?await lattice(a,b,warm,sample,active):{drafts:[[],[],[]]}
    if(missing)incomplete=true
    drafts.forEach((via,k)=>{
      if(!via)incomplete=true
      paths[k].push(a.id,...(via||[]))
    })
  }
  const seen=new Set([base.route])
  for(const [i,path] of paths.entries()){
    const route=[...path,raw.at(-1).id].join(' ')
    if(route.length>1500||seen.has(route))continue
    seen.add(route)
    let points
    try{points=parse(route,db)}catch{continue}
    if(points.at(-1).at<=500)out.push({points,route,corridor:i+1})
  }
  return {out,incomplete}
}

// Distance-weighted shape learned from same-direction records in this tab.
// Sample by mileage so slow areas and dense GPS bursts have no extra vote.
export function corridorFit(same,points){
  const total=points.at(-1).at
  if(!same.length||total<8)return null
  const scores=[]
  for(const {track,nm} of same){
    if(nm<8)continue
    let j=1,sum=0,count=0
    for(let d=2;d<nm-2;d+=.5){
      const at=track[0].nm+d
      while(j<track.length-1&&track[j].nm<at)j++
      const a=track[j-1],b=track[j]
      const p=mix(a.p,b.p,(at-a.nm)/(b.nm-a.nm||1))
      sum+=Math.min(10,closest(points,p).nm)
      count++
    }
    if(count)scores.push(sum/count)
  }
  return scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null
}

// Separate horizontal proximity from actual entries. Cache polygon work once
// per path, then apply the vertical test separately for every descent profile.
export function sideSamples(points,samples,features){
  const ends=new Set([points[0].id,points.at(-1).id].flatMap(id=>[id,'K'+id]))
  const hits=[]
  for(const {properties:v,geometry:g} of features){
    const code=v.ICAO_ID||v.IDENT||v.NAME
    if(ends.has(code)||!['B','C','D'].includes(v.CLASS))continue
    const limits=shelf(v)
    if(!limits)continue
    const [w,s,e,n]=v.bounds
    const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates
    for(const {at,p} of samples){
      const [x,y]=p,k=scale(y)
      if(Math.max(w-x,x-e)*k>2||Math.max(s-y,y-n)*60>2)continue
      let edge=Infinity
      for(const rings of polys){
        const hit=footprint(rings,p,k)
        if(hit.over){edge=Infinity;break}
        edge=Math.min(edge,hit.edge)
      }
      if(edge<=2)hits.push({at,edge,code,id:v.CLASS,floor:limits.floor,top:limits.top})
    }
  }
  return hits
}
export function sideMargins(hits,prof){
  const best=new Map()
  for(const hit of hits){
    const z=prof.altitude(hit.at)
    if(z<(hit.floor??-Infinity)-500||z>hit.top+500)continue
    const id=hit.id+' '+hit.code
    if(!best.has(id)||best.get(id).edge>hit.edge)best.set(id,hit)
  }
  return [...best.values()].sort((a,b)=>a.edge-b.edge)
}

// The county names three neighborhoods but publishes no surveyed vertices.
// These are deliberately labeled screening shapes centered on public landmarks.
export function noiseAreas(notes){
  const areas=[]
  for(const {p,text} of notes){
    const spec=text.startsWith('Hwy 49')?['Hwy 49',1.5,1.5]:
      text.startsWith('Historic')?['Columbia park / school',.4,.65]:
      text.startsWith('Sonora')?['Sonora',1.1,1.1]:null
    if(!spec)continue
    const [name,rx,ry]=spec
    const offsets=rx!==ry?[[-1,-1],[1,-1],[1,1],[-1,1]]:
      Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16)])
    const ring=offsets.map(([x,y])=>[p[0]+x*rx/scale(p[1]),p[1]+y*ry/60])
    ring.push(ring[0])
    areas.push({type:'Feature',properties:{name,title:name+' · Approximate noise area / 降噪估算区'},
      geometry:{type:'Polygon',coordinates:[ring]}})
  }
  return areas
}
export function noiseSpans(points,areas){
  const hits=[]
  for(const area of areas){
    const spans=[]
    for(let i=1;i<points.length;i++)cut(area.geometry.coordinates,points[i-1],points[i],spans)
    if(spans.length)hits.push({name:area.properties.name,at:spans[0][0],
      length:spans.reduce((sum,[a,b])=>sum+b-a,0)})
  }
  return hits
}

// A broad offset may squeeze the opposite airspace boundary. Keep shorter
// trials and splice a valley path only onto legs not already being changed.
export function blends(base,offsets,pairs,paths,db){
  const raw=parse(base.route,db),rows=[],seen=new Set()
  const legs=new Map()
  if(paths.length){
    let leg=1
    for(const v of paths[0].points.slice(1)){
      if(v.id===raw[leg]?.id){leg++;continue}
      if(!legs.has(leg))legs.set(leg,[])
      legs.get(leg).push(v.id)
    }
  }
  for(const option of [...pairs,...offsets]){
    const parts=option.pair||[option]
    if(!parts.some(v=>v.reason==='terrain'||v.reason==='airspace'))continue
    const shorter=parts.map(v=>{
      if(!['terrain','airspace'].includes(v.reason))return v
      const a=raw[v.leg-1],b=raw[v.leg]
      const center=mix(a.p,b.p,v.along/(b.at-a.at))
      const p=v.fix.split(',').map(Number).reverse()
      return {...v,fix:fix(mix(center,p,.5)),offset:v.offset/2}
    })
    for(const useValley of [false,true]){
      const ids=[raw[0].id]
      for(let j=1;j<raw.length;j++){
        const chosen=shorter.filter(v=>v.leg===j)
        ids.push(...(chosen.length?chosen.map(v=>v.fix):useValley?legs.get(j)||[]:[]),raw[j].id)
      }
      const route=ids.join(' ')
      if(seen.has(route)||route.length>1500)continue
      seen.add(route)
      let points
      try{points=parse(route,db)}catch{continue}
      if(points.at(-1).at<=500)rows.push({...(shorter.length===1?shorter[0]:{pair:shorter}),
        points,route,blend:useValley})
      if(rows.length>=10)return rows
    }
  }
  return rows
}
