export function decode(obs,now=Date.now()){
  const raw=(obs.rawMessage||'').trim().toUpperCase()
  const body=raw.split(/\sRMK\b/)[0]
  const time=Date.parse(obs.timestamp)
  const age=(now-time)/60000
  const stale=!Number.isFinite(time)||age>75||age< -5
  const layers=[]
  for(const m of body.matchAll(/\b(FEW|SCT|BKN|OVC|VV)(\d{3}|\/{3})(?:CB|TCU)?(?=\s|$|=)/g)){
    layers.push({type:m[1],height:m[2]==='///'?null:Number(m[2])*100})
  }
  if(!layers.length&&!/\b(CLR|SKC|NSC)\b/.test(body)){
    for(const l of obs.cloudLayers||[]){
      if(['FEW','SCT','BKN','OVC','VV'].includes(l.amount)&&l.base?.unitCode==='wmoUnit:m'&&Number.isFinite(l.base.value)){
        layers.push({type:l.amount,height:Math.round(l.base.value*3.28084/100)*100})
      }
    }
  }
  const c=layers.filter(l=>['BKN','OVC','VV'].includes(l.type)).sort((a,b)=>(a.height??-1)-(b.height??-1))[0]
  const obscuration=body.match(/\b(?:(?:MI|BC|PR|FZ|VC)?FG|BR)\b/)?.[0]||
    (obs.presentWeather||[]).map(w=>w.rawString||w.weather).find(w=>/FG|BR|fog|mist/i.test(w))
  const vis=body.match(/\b(?:\d+ )?[MP]?(?:\d+\/)?\d+SM\b/)?.[0]||
    (Number.isFinite(obs.visibility?.value)&&obs.visibility.unitCode==='wmoUnit:m'?(obs.visibility.value/1609.344).toFixed(1)+' SM':'VIS unknown')
  const knots=obs.windSpeed?.unitCode==='wmoUnit:km_h-1'&&Number.isFinite(obs.windSpeed.value)?Math.round(obs.windSpeed.value/1.852):null
  const dir=obs.windDirection?.value
  const wind=body.match(/\b(?:VRB|\d{3})\d{2,3}(?:G\d{2,3})?KT\b/)?.[0]||
    (knots===null?'Wind unknown':knots===0?'Calm':(Number.isFinite(dir)?dir+'° ':'')+knots+' kt')
  const sky=body.match(/\b(CLR|SKC|NSC)\b/)?.[0]||(obs.cloudLayers||[]).find(l=>['CLR','SKC','NSC'].includes(l.amount))?.amount
  const temp=obs.temperature?.value,dew=obs.dewpoint?.value
  const thermal=Number.isFinite(temp)&&Number.isFinite(dew)?' · T / Td '+temp.toFixed(1)+' / '+dew.toFixed(1)+' °C':''
  const label=l=>l.type+' '+(l.height==null?'unknown':l.height+' ft')
  return {stale,raw,age,layers,ceiling:c?.height,obscuration,vis,
    stamp:Number.isFinite(time)?new Date(time).toISOString().slice(0,16).replace(' ','T').replace('T',' ')+'Z':'Time unknown',
    title:[obscuration,vis,c?label(c):'CIG not reported'].filter(Boolean).join(' · '),
    text:[wind,layers.length?layers.map(label).join(' / ')+' AGL':sky||'Clouds unknown'].join(' · ')+thermal}
}
