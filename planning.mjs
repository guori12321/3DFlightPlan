import {locationAt} from './model.mjs?v=arrival2'
import {components} from './navtools.mjs?v=arrival2'
const rad=Math.PI/180,finite=Number.isFinite

export function windTriangle(course,tas,from,kt){
  if(![course,tas,from,kt].every(finite)||tas<=0||kt<0||from<0||from>360)return null
  const {head,cross}=components(course,from,kt)
  if(Math.abs(cross)>=tas)return null
  const wca=Math.asin(cross/tas)/rad,gs=tas*Math.cos(wca*rad)-head
  return gs>0?{wca,heading:(course+wca+360)%360,gs}:null
}
export const levels=[1000,975,950,925,900,850,800,700,600,500]
export function windAt(hourly,ms,alt){
  const i=hourly.time.findIndex(t=>finite(t)&&Math.abs(t*1000-ms)<=1800000)
  if(i<0)return null
  return levels.map(level=>{
    const get=k=>hourly[k+'_'+level+'hPa']?.[i]
    const m=get('geopotential_height')
    return {level,ms:hourly.time[i]*1000,feet:finite(m)?m/.3048:null,kt:get('wind_speed'),from:get('wind_direction')}
  }).filter(w=>[w.feet,w.kt,w.from].every(finite)&&Math.abs(w.feet-alt)<=2000)
    .sort((a,b)=>Math.abs(a.feet-alt)-Math.abs(b.feet-alt))[0]??null
}

export function balance(stations,arm,density,gal){
  if(![arm,density,gal].every(finite)||gal<0||density<=0||!stations.length)return null
  let weight=gal*density,moment=weight*arm
  for(const [lb,inches] of stations){
    if(!finite(lb)||lb<0||lb>0&&!finite(inches))return null
    if(lb){weight+=lb;moment+=lb*inches}
  }
  return weight>0?{weight,moment,cg:moment/weight}:null
}
// Normal category, C172S Nav III §2. No extrapolation beyond the flight envelope.
export function limits172(weight){
  return weight>0&&weight<=2550?[35+Math.max(0,weight-1950)/100,47.3]:null
}
export function atmosphere(elev,setting,oat){
  if(![elev,setting,oat].every(finite)||setting<25||setting>35||oat< -90||oat>65)return null
  const pa=elev+(29.92-setting)*1000
  return {pa,da:pa+120*(oat-(15-.0019812*pa))}
}
// 172SPHBUS-00 pp 5-15, 5-24: roll / total ft for 0..40°C, every 1000 ft PA.
const takeoff=[
 [860,1465,925,1575,995,1690,1070,1810,1150,1945],
 [940,1600,1010,1720,1090,1850,1170,1990,1260,2135],
 [1025,1755,1110,1890,1195,2035,1285,2190,1380,2355],
 [1125,1925,1215,2080,1310,2240,1410,2420,1515,2605],
 [1235,2120,1335,2295,1440,2480,1550,2685,1660,2880],
 [1355,2345,1465,2545,1585,2755,1705,2975,1825,3205],
 [1495,2605,1615,2830,1745,3075,1875,3320,2010,3585],
 [1645,2910,1785,3170,1920,3440,2065,3730,2215,4045],
 [1820,3265,1970,3575,2120,3880,2280,4225,2450,4615]]
const landing=[
 [545,1290,565,1320,585,1350,605,1380,625,1415],
 [565,1320,585,1350,605,1385,625,1420,650,1450],
 [585,1355,610,1385,630,1420,650,1455,670,1490],
 [610,1385,630,1425,655,1460,675,1495,695,1530],
 [630,1425,655,1460,675,1495,700,1535,725,1570],
 [655,1460,680,1500,705,1535,725,1575,750,1615],
 [680,1500,705,1540,730,1580,755,1620,780,1660],
 [705,1545,730,1585,760,1625,785,1665,810,1705],
 [735,1585,760,1630,790,1670,815,1715,840,1755]]
export function short172(pa,oat,arrival){
  if(![pa,oat].every(finite)||pa<0||pa>8000||oat<0||oat>40)return null
  const grid=arrival?landing:takeoff
  const y=pa/1000,x=oat/10,i=Math.min(7,Math.floor(y)),j=Math.min(3,Math.floor(x))
  return [0,1].map(k=>{
    const mix=r=>grid[r][2*j+k]*(1-x+j)+grid[r][2*j+k+2]*(x-j)
    return Math.ceil(mix(i)*(1-y+i)+mix(i+1)*(y-i)-1e-8)
  })
}

// NOAA fractional-year approximation; use the solar day near the airport, not the device date.
const day=86400000
function sun([lon,lat],ms){
  const year=new Date(ms).getUTCFullYear(),start=Date.UTC(year,0,1)
  const g=2*Math.PI*(ms-start-day/2)/(Date.UTC(year+1,0,1)-start)
  const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g))
  const dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g)
  return {noon:720-4*lon-eq,a:Math.sin(lat*rad)*Math.sin(dec),b:Math.cos(lat*rad)*Math.cos(dec)}
}
export function daylight(p,ms){
  const start=Math.floor(ms/day+p[0]/360)*day
  return [96,90.833,90.833,96].map((zenith,i)=>{
    let t=start+day*(.5-p[0]/360)
    for(let j=0;j<3;j++){
      const {a,b,noon}=sun(p,t),angle=Math.acos((Math.cos(zenith*rad)-a)/b)
      if(!finite(angle))return null
      t=start+60000*(noon+(i<2?-4:4)*angle/rad)
    }
    return t
  })
}
export function darkness(points,prof,ms){
  const total=points.at(-1).at,minutes=prof.at(total).minutes
  let night=0,twilight=0
  if(!finite(minutes)||minutes<=0||minutes>14400)return null
  for(let i=0;i<minutes;i++){
    const dt=Math.min(minutes-i,1),minute=i+dt/2,t=ms+60000*minute
    let lo=0,hi=total
    for(let j=0;j<19;j++){
      const mid=(lo+hi)/2
      if(prof.at(mid).minutes<minute)lo=mid
      else hi=mid
    }
    const {a,b,noon}=sun(locationAt(points,(lo+hi)/2),t)
    const z=a+b*Math.cos((t%day/60000-noon)*rad/4)
    if(z<Math.cos(96*rad))night+=dt
    else if(z<Math.cos(90.833*rad))twilight+=dt
  }
  return {night,twilight,daylight:Math.max(0,minutes-night-twilight)}
}

export function diversion(fuel,used,nm,gs,extra){
  const {cruiseBurn,reserveMin,usable}=fuel
  if(![used,nm,gs,extra,cruiseBurn,reserveMin].every(finite)||gs<=0||extra<0||nm<0||cruiseBurn<=0)return null
  const minutes=60*nm/gs+extra,burn=minutes*cruiseBurn/60
  const required=used+burn+reserveMin*cruiseBurn/60
  return {minutes,burn,required,margin:finite(usable)?usable-required:null}
}
export function notices(input){
  const list=input?.type==='FeatureCollection'?input.features:[input]
  if(!Array.isArray(list)||!list.length||list.length>250)throw Error('Expected 1–250 GeoJSON features.')
  let count=0
  function point(p){
    if(++count>30000||!Array.isArray(p)||!p.slice(0,2).every(finite)||p.length<2||Math.abs(p[0])>180||Math.abs(p[1])>90)throw Error('Check WGS84 coordinates or reduce to 30,000 vertices.')
    return p.slice(0,2)
  }
  function polygon(poly){
    if(!Array.isArray(poly)||!poly.length)throw Error('Missing polygon.')
    return poly.map(r=>{
      if(!Array.isArray(r)||r.length<4||String(point(r[0]))!==String(point(r.at(-1))))throw Error('A polygon ring is not closed.')
      return r.map(point)
    })
  }
  return list.map(f=>{
    const {type,coordinates:c}=f?.geometry??{},p=f?.properties??{}
    if(f?.type!=='Feature'||!Array.isArray(c)||!c.length||!['Point','Polygon','MultiPolygon'].includes(type))throw Error('Use Point, Polygon or MultiPolygon features.')
    const title=[p.name??p.title??p.id??f.id??'Notice',p.description,p.effective,p.expires].filter(x=>typeof x==='string'||finite(x)).join(' · ').slice(0,1200)
    return {type:'Feature',properties:{title},geometry:{type,coordinates:type==='Point'?point(c):type==='Polygon'?polygon(c):c.map(polygon)}}
  })
}

export function customLimits(rows,lb){
  if(rows.length<2||rows.some(([w,f,a,...rest],i)=>rest.length||![w,f,a].every(finite)||w<0||f>a||i&&w<=rows[i-1][0]))return null
  const i=rows.findIndex(([w],j)=>j>0&&w>=lb)
  if(i<1||lb<rows[0][0])return null
  const a=rows[i-1],b=rows[i],k=(lb-a[0])/(b[0]-a[0])
  return [1,2].map(j=>a[j]+k*(b[j]-a[j]))
}
