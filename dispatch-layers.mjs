import {decode} from './weather.mjs'
const tiles='https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png'
const attribution='<a href="https://mesonet.agron.iastate.edu/docs/nexrad_composites/">IEM NEXRAD · delayed</a>'
const colors={noise:'#ffbd52',special:'#ef79d2',wx:'#4ed9fa',notice:'#ff695e',divert:'#ffd46f'}
const feature=({pos,title})=>({type:'Feature',properties:{title},geometry:{type:'Point',coordinates:pos}})
export function overlays(state){
  const data={noise:[],special:[],notice:[],wx:[],divert:[]},groups={}
  let radar=false,raster,started=false
  const warn=()=>{document.getElementById('radarStatus').textContent='Radar tiles missing · coverage unknown'}
  const node=text=>{
    const el=document.createElement('div')
    el.className='dispatchPopup';el.textContent=text
    return el
  }
  function leaflet(key){
    const {chart}=state()
    if(!chart)return
    if(groups[key])groups[key].remove()
    const color=colors[key]
    groups[key]=L.geoJSON(data[key],{
      style:{color,weight:2,fillOpacity:.21,bubblingMouseEvents:false},
      pointToLayer:(f,p)=>L.circleMarker(p,{color:'#142633',fillColor:color,fillOpacity:1,weight:2,radius:8,bubblingMouseEvents:false}),
      onEachFeature:(f,layer)=>layer.bindPopup(node(f.properties.title))
    }).addTo(chart)
  }
  function update(key,items){
    const {map}=state(),id='dispatch-'+key
    const features=data[key]=(key==='notice'||key==='special'||key==='noise')?items:items.map(feature)
    const json={type:'FeatureCollection',features}
    if(map.getSource(id))map.getSource(id).setData(json)
    else if(items.length){
      map.addSource(id,{type:'geojson',data:json})
      const color=colors[key]
      const layer=(type,paint,geometry)=>{
        const name=id+type
        map.addLayer({id:name,type,source:id,filter:['==',['geometry-type'],geometry],paint})
        if(type!=='line')map.on('click',name,e=>new maplibregl.Popup().setLngLat(e.lngLat).setDOMContent(node(e.features[0].properties.title)).addTo(map))
      }
      if(key==='notice'||key==='special'||key==='noise'){
        layer('fill',{'fill-color':color,'fill-opacity':.22},'Polygon')
        layer('line',{'line-color':color,'line-width':3},'Polygon')
      }
      layer('circle',{'circle-color':color,'circle-radius':8,'circle-stroke-color':'#142633','circle-stroke-width':2},'Point')
    }
    leaflet(key)
  }
  function chartRadar(){
    const {chart}=state()
    if(!chart||!radar||raster)return
    raster=L.tileLayer(tiles,{zIndex:5,opacity:.6,maxNativeZoom:10,maxZoom:15,attribution}).on('tileerror',warn).addTo(chart)
  }
  function setRadar(enabled){
    const {map}=state()
    radar=enabled
    const tag=document.getElementById('radarStatus')
    tag.hidden=!enabled;tag.textContent='IEM radar · age unknown · gaps possible'
    if(!started){
      map.on('error',e=>{if(radar&&e.sourceId==='iem-radar')warn()})
      started=true
    }
    if(map.getSource('iem-radar')){
      map.removeLayer('iem-radar');map.removeSource('iem-radar')
    }
    raster?.remove();raster=null
    if(enabled){
      map.addSource('iem-radar',{type:'raster',tileSize:256,maxzoom:10,tiles:[tiles],attribution})
      map.addLayer({id:'iem-radar',source:'iem-radar',type:'raster',paint:{'raster-opacity':.6}},'groundHalo')
      chartRadar()
    }
  }
  return {update,setRadar,chartReady(){Object.keys(data).forEach(leaflet);chartRadar()}}
}
export async function json(url){
  const r=await fetch(url,{signal:AbortSignal.timeout(14000)})
  if(!r.ok)throw Error('Service unavailable')
  return r.json()
}
const nws='https://api.weather.gov/'
async function taf(id){
  const latest=(await json(nws+'products/types/TAF/locations/'+id.slice(1)))['@graph']?.[0]
  if(!latest?.id)return
  const {productText,issuanceTime}=await json(nws+'products/'+encodeURIComponent(latest.id))
  if(!new RegExp('\\b'+id+'\\s+\\d{6}Z').test(productText))return
  return {productText,issuanceTime}
}
export async function station(id){
  if(!/^K[A-Z0-9]{3}$/.test(id))throw Error('Use a continental US station, e.g. KSJC.')
  const [report,forecast]=await Promise.allSettled([json(nws+'stations/'+id+'/observations/latest'),taf(id)])
  const obs=report.value?.properties,t=forecast.value
  return {id,obs,t,title:reportTitle({id,obs,t})}
}
export function reportTitle({id,obs,t}){
  const wx=obs&&decode(obs)
  return id+' · '+(wx?(wx.stale?'STALE · ':'')+wx.stamp+'\n'+wx.title+' · '+wx.text+'\n'+(wx.raw||'Raw METAR unavailable'):'METAR unavailable')+
    '\n\n'+(t?'TAF issued '+t.issuanceTime+' · verify validity\n'+t.productText:'TAF unavailable · try a nearby reporting airport')
}
