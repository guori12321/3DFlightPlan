import {shelf} from './volumes.mjs?v=dash1'

// In leg coordinates the route is the interval [0,1] on the x axis.
// Pair all crossings of one polygon together: holes toggle parity, whereas
// separate polygons (including overlapping ones) are unioned afterwards.
export function cut(rings,a,b,spans){
  const [x,y]=a.p,dx=b.p[0]-x,dy=b.p[1]-y
  const len2=dx*dx+dy*dy,delta=b.at-a.at
  if(!len2||delta<=0)return
  const crossings=[],eps=1e-12*Math.sqrt(len2)
  function add(start,end){
    const lo=Math.max(0,start),hi=Math.min(1,end)
    if(hi>lo)spans.push([a.at+lo*delta,a.at+hi*delta])
  }
  for(const ring of rings){
    if(ring.length<3)continue
    let prev,side
    for(let i=-1;i<ring.length;i++){
      const p=ring.at(i),u=p[0]-x,v=p[1]-y
      const t=(u*dx+v*dy)/len2,cross=dx*v-dy*u
      const s=Math.abs(cross)<=eps?0:cross
      if(i>=0){
        // A shared edge has length; a single tangent point does not.
        if(!side&&!s)add(Math.min(prev,t),Math.max(prev,t))
        else if((side>0)!==(s>0))crossings.push(s===0?t:prev+(t-prev)*side/(side-s))
      }
      prev=t;side=s
    }
  }
  crossings.sort((x,y)=>x-y)
  for(let i=1;i<crossings.length;i+=2)add(crossings[i-1],crossings[i])
}

// Horizontal intersections only. Preserve each altitude band independently;
// exclusion spans annotate the profile and are not ordinary airspace.
export function sections(points,features){
  const groups=new Map(),out=[]
  for(const {properties:v,geometry:g} of features){
    const id=v.CLASS
    if(!['B','C','D'].includes(id))continue
    const exclusion=v.EXCLUSION=='1'
    const limits=shelf(exclusion?{...v,EXCLUSION:'0'}:v)
    if(!limits)continue
    const {floor,top}=limits
    const band={id,code:v.ICAO_ID||v.IDENT||v.NAME,floor,top,exclusive:v.UPPER_DESC==='TNI'}
    if(exclusion)band.exclusion=true
    const polys=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[]
    let spans
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i]
      if(v.bounds){
        const [w,s,e,n]=v.bounds,[x,y]=a.p,[X,Y]=b.p
        if(Math.max(x,X)<w||Math.min(x,X)>e||Math.max(y,Y)<s||Math.min(y,Y)>n)continue
      }
      if(!spans){
        const key=JSON.stringify(band)
        if(!groups.has(key))groups.set(key,{band,spans:[]})
        spans=groups.get(key).spans
      }
      for(const rings of polys)cut(rings,a,b,spans)
    }
  }
  for(const {band,spans} of groups.values()){
    let last
    for(const [lo,hi] of spans.sort((a,b)=>a[0]-b[0])){
      if(last&&lo<=last.hi+1e-8)last.hi=Math.max(last.hi,hi)
      else {last={lo,hi,...band};out.push(last)}
    }
  }
  return out.sort((a,b)=>a.lo-b.lo||a.hi-b.hi)
}
