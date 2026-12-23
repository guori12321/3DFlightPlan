// C172S NAV III 172SPHBUS-00, Fig 5-7, 2550 lb, full throttle, flaps up.
// Columns: KIAS, fpm, cumulative gallons, every 1000 ft.
// Integrate rates rather than differencing the POH's rounded whole minutes.
const table=[
  [74,730,0],[73,695,.4],[73,655,.8],[73,620,1.2],
  [73,600,1.5],[73,550,1.9],[73,505,2.2],[73,455,2.6],
  [72,410,3],[72,360,3.4],[72,315,3.9],[72,265,4.4],[72,220,5]
]
// Archer II: illustrative rounded ISA trend only, not a chart interpolation.
// VB-760 §4.25 (gross Vy), figs 5-9 and 5-27. Fuel comes from editable GPH.
export const archerDefaults={ratio:8,glideSpeed:76,climbRate:500,climbGS:80,gs:115,
  descentGS:105,patternGS:80,fpm:500,climbBurn:15,cruiseBurn:10.5,descentBurn:7.5,taxi:1.5}
const lerp=(a,b,f)=>a+(b-a)*f
function lookup(z,archer){
  if(archer)return [76,660-0.047*z]
  const i=Math.min(11,Math.floor(z/1000))
  return table[i].map((v,j)=>lerp(v,table[i+1][j],z/1000-i))
}
export function climbPlan(start,alt,c){
  const archer=c.climbMode==='archer',poh=c.climbMode==='vy'||archer
  const extra=archer?0:c.hot||0,factor=1+extra/100,wind=c.tailwind||0
  const speed=c.climbGS??c.gs,rate=c.climbRate??500
  if(start==null||alt<=start)return null
  if(poh&&(alt>12000||start<0))return null
  const rows=[]
  let nm=0,minutes=0,burn=0
  for(let z=start;z<alt;){
    const next=poh?Math.min(alt,(Math.floor(z/1000)+1)*1000):alt
    const a=poh?lookup(z,archer):null,b=poh?lookup(next,archer):null
    const fpm=poh?(a[1]+b[1])/2/factor:rate
    const dt=(next-z)/fpm
    // Avoid quantization spikes in GS from differencing rounded whole NM.
    // IAS as CAS proxy; ISA density at the band midpoint, constant along-track wind.
    const theta=1-6.87535e-6*(z+next)/2
    const tas=poh?(a[0]+b[0])/2*Math.sqrt((theta+extra/288.15)/theta**5.256):0
    const distance=(poh?tas+wind:speed)*dt/60
    if(!(dt>0&&distance>0))return null
    const fuel=poh&&!archer?(b[2]-a[2])*factor:0
    rows.push({z,next,nm,end:nm+distance,dt,minutes,burn,fuel,gs:60*distance/dt,fpm})
    minutes+=dt;nm+=distance;burn+=fuel;z=next
  }
  function at(d){
    const r=rows.find(x=>x.end>d)??rows.at(-1)
    const f=Math.max(0,Math.min(1,(d-r.nm)/(r.end-r.nm)))
    const altitude=lerp(r.z,r.next,f)
    return {altitude,minutes:r.minutes+r.dt*f,burn:poh&&!archer?r.burn+r.fuel*f:null,
      gs:r.gs,fpm:r.fpm,ias:poh?lookup(altitude,archer)[0]:null}
  }
  function distanceAt(z){
    const r=rows.find(x=>x.next>=z)??rows.at(-1)
    return lerp(r.nm,r.end,Math.max(0,Math.min(1,(z-r.z)/(r.next-r.z))))
  }
  return {nm,minutes,at,distanceAt,poh,breaks:rows.map(r=>r.end)}
}

export function stagedProfile(points,fields,c){
  const {alt,gs,fpm,descentGS=gs,patternGS=descentGS}=c
  const dest=points.at(-1),end=points.find(v=>v.pattern)||dest,abeam=points.find(v=>v.abeam)||end
  const target=end.patternAFE??c.target
  const start=fields[points[0].id],field=fields[dest.id],goal=field==null?null:field+target
  const climb=climbPlan(start,alt,c),top=climb?.nm??0
  const outside=points.find(v=>v.outside),entry=points.find(v=>v.id==='45° entry')
  const extra=outside?500:0,rate=fpm*60/descentGS
  const tod=goal==null?null:end.at-(alt-goal-extra)/rate
  const level=outside?outside.at+extra*patternGS/(60*fpm):null
  const breaks=[...(climb?.breaks??[])]
  if(outside)breaks.push(outside.at,level)
  const altitude=d=>d>end.at?(d<=abeam.at?
    (outside?goal+Math.max(0,extra-Math.max(0,d-outside.at)*60*fpm/patternGS):goal):field+target*(dest.at-d)/(dest.at-abeam.at)):
    Math.min(d<top?climb.at(d).altitude:alt,goal==null?Infinity:goal+extra+(end.at-d)*rate)
  const gate=points.find(v=>v.gate)
  const unsupported=['vy','archer'].includes(c.climbMode)&&(alt>12000||start<0)
  const valid=!unsupported&&(!gate||altitude(gate.at)>=gate.gate)&&(start==null||alt>=start&&(alt===start||!!climb))&&
    (goal==null||alt>=goal+extra)&&(!outside||level<=entry.at-.1)&&top<=(tod??end.at)&&Math.min(gs,descentGS,patternGS,fpm)>0
  function at(d){
    const up=climb?.at(d),inClimb=d<top,inPattern=d>=end.at&&end!==dest
    const inDescent=tod!=null&&d>=tod
    const climbMin=up?.minutes??0,cruiseMin=Math.max(0,Math.min(d,tod??dest.at)-top)*60/gs
    const downMin=(tod==null?0:Math.max(0,Math.min(d,end.at)-tod)*60/descentGS)+Math.max(0,d-end.at)*60/patternGS
    return {phase:inClimb?'Climb':inPattern?'Pattern':inDescent?'Descent':'Cruise',
      gs:inClimb?up.gs:inPattern?patternGS:inDescent?descentGS:gs,
      ias:inClimb?up.ias:null,climbMin,cruiseMin,downMin,climbGal:up?.burn,
      minutes:climbMin+cruiseMin+downMin}
  }
  return {altitude,valid,tod,goal,top,at,climb,unsupported,breaks,level}
}
