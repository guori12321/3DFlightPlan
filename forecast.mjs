import {locationAt} from './model.mjs?v=arrival2'

// Each alternative has its own path; fetch a point once, then match each
// cruise profile to the forecast valid at that point's simulated ETA.
export function checkpoints(row){
  const count=Math.min(8,Math.max(2,Math.ceil(row.nm/20)))
  return Array.from({length:count+1},(_,i)=>{
    const at=row.nm*i/count,pos=locationAt(row.points,at)
    return {at,pos,key:pos[1].toFixed(2)+','+pos[0].toFixed(2)}
  })
}
const cache=new Map()
async function forecast(key,signal){
  const prior=cache.get(key)
  if(prior?.expires>Date.now())return prior.data
  const json=async url=>{
    const res=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(7000)])})
    if(!res.ok)throw Error('Forecast unavailable')
    return (await res.json()).properties
  }
  const {forecastHourly}=await json('https://api.weather.gov/points/'+key)
  if(!forecastHourly?.startsWith('https://api.weather.gov/gridpoints/'))throw Error('No hourly grid')
  const data=await json(forecastHourly)
  if(!Array.isArray(data.periods))throw Error('Missing forecast')
  if(cache.size>=80)cache.delete(cache.keys().next().value)
  cache.set(key,{data,expires:Date.now()+600000})
  return data
}
export async function loadForecasts(rows,signal,onProgress){
  const keys=new Set()
  for(const row of rows){
    row.checkpoints=checkpoints(row)
    for(const pt of row.checkpoints)keys.add(pt.key)
  }
  const queue=[...keys],result=new Map()
  async function worker(){
    while(queue.length&&!signal.aborted){
      const key=queue.shift()
      try{result.set(key,await forecast(key,signal))}
      catch{result.set(key,null)}
      if(!signal.aborted)onProgress(result.size,keys.size)
    }
  }
  await Promise.all([worker(),worker(),worker()])
  return result
}
export const stamp=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ')+'Z'
export function matchPeriod(data,eta,now=Date.now()){
  const updated=Date.parse(data?.updateTime)
  const gap=reason=>({eta,level:-1,summary:reason,detail:stamp(eta)+' · '+reason})
  if(eta<now)return gap('Past ETA')
  if(!data||!Number.isFinite(updated))return gap('No forecast')
  if(now-updated>12*3600000||updated>now+300000)return gap('Old / invalid forecast')
  const p=data.periods?.find(period=>Date.parse(period.startTime)<=eta&&eta<Date.parse(period.endTime))
  if(!p)return gap('Outside forecast')
  const text=p.shortForecast?.trim()||''
  const speed=p.windSpeed||''
  const wind=/mph/i.test(speed)?Math.max(...(String(speed).match(/\d+/g)||[]))*.868976:NaN
  const pop=p.probabilityOfPrecipitation?.value
  let level=0,summary=''
  if(/thunder|t-storm|tstorm|lightning|tornado|hurricane|hail/i.test(text)){level=2;summary='Storm'}
  else if(/freezing|ice pellets|sleet|blizzard|snow/i.test(text)){level=2;summary='Winter WX'}
  else if(/fog|mist|haze|smoke|dust/i.test(text)){level=2;summary='Visibility'}
  else if(wind>=20||/windy|gust/i.test(text)){level=1;summary='Wind'}
  else if(/rain|shower|drizzle/i.test(text)||pop>=40){level=1;summary='Precip'}
  if(!level&&(!text||!Number.isFinite(wind)))return gap('Partial forecast')
  return {eta,level,summary,updated,direction:p.windDirection,kt:wind,detail:stamp(eta)+' · '+text+' · '+(p.windDirection||'')+' '+speed+
    (Number.isFinite(pop)?' · precip '+Math.round(pop)+'%':'')+' · updated '+stamp(updated)}
}
export function timedWeather(row,grids,departure,now=Date.now()){
  const marks=row.checkpoints.map(pt=>({...pt,...matchPeriod(grids.get(pt.key),departure+row.p.at(pt.at).minutes*60000,now)}))
  const notes=marks.map(m=>m.at.toFixed(1)+' NM · '+m.detail)
  const issues=[...new Set(marks.filter(m=>m.level>0).map(m=>m.summary))]
  return {marks,notes,issues,missing:marks.some(m=>m.level<0),severity:Math.max(...marks.map(m=>m.level))}
}
