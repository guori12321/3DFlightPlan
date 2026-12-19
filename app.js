import {parse} from './route.mjs'
const $=id=>document.getElementById(id)
let map,db,points=[],pins=[],plane,total=0,d=0,playing=false,follow=false,flat=false,last=0
const fail=e=>$('error').textContent=e.message
const notice=s=>$('notice').textContent=s
const marker=(cls,txt,pos,opts={})=>{
  const element=document.createElement('div')
  element.className=cls
  element.textContent=txt
  return new maplibregl.Marker({element,...opts}).setLngLat(pos).addTo(map)
}
function pause(){
  playing=false
  $('play').textContent='▶ Fly'
}
function seek(distance){
  if(!total)return
  d=Math.min(total,distance)
  const i=points.findLastIndex((v,j)=>v.at<=d&&j<points.length-1)
  const a=points[i],b=points[i+1],f=(d-a.at)/(b.at-a.at)
  const pos=a.p.map((x,k)=>x+(b.p[k]-x)*f)
  plane.setLngLat(pos).setRotation(a.bearing-90)
  $('leg').textContent=a.id+' → '+b.id
  $('distance').textContent=d.toFixed(1)+' / '+total.toFixed(1)+' NM'
  $('slider').value=10000*d/total
  if(follow)map.jumpTo({center:pos,bearing:flat?0:a.bearing,pitch:flat?0:61,zoom:flat?10:11})
}
function overview(){
  if(!total)return
  pause()
  follow=false
  const bounds=new maplibregl.LngLatBounds()
  for(const v of points)bounds.extend(v.p)
  const mobile=innerWidth<681
  const side=mobile?35:Math.min(innerWidth*.34,380)
  const pad=Math.min(map.getContainer().clientHeight*.31,190)
  map.fitBounds(bounds,{padding:{left:side,right:mobile?35:80,top:mobile?pad:70,bottom:pad},maxZoom:13,duration:0})
  map.setPitch(flat?0:40)
}
function preview(){
  if(!db||!map.getSource('route'))return
  try{
    const next=parse($('route').value,db)
    pause()
    follow=false
    points=next
    total=points.at(-1).at
    $('error').textContent=''
    for(const m of pins)m.remove()
    pins=[]
    $('stops').replaceChildren()
    map.getSource('route').setData({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:points.map(x=>x.p)}})
    points.forEach(({id,p,at})=>{
      const button=document.createElement('button')
      button.textContent=id
      button.onclick=()=>{pause();follow=true;seek(at)}
      $('stops').append(button)
      pins.push(marker('pin',id,p,{offset:[0,-21]}))
    })
    plane?.remove()
    plane=marker('plane','✈',points[0].p,{rotationAlignment:'map'})
    overview()
    seek(0)
  }catch(e){fail(Error(e.message+(total?' Previous preview unchanged.':'')))}
}
function tick(now){
  if(!playing)return
  seek(d+Math.min(100,now-last)*.001*2)
  last=now
  if(d>=total)pause()
  else requestAnimationFrame(tick)
}
$('plan').onsubmit=e=>{e.preventDefault();preview()}
$('reverse').onclick=()=>{$('route').value=$('route').value.trim().split(/\s+/).reverse().join(' ');preview()}
$('slider').oninput=e=>{pause();seek(total*e.target.value/10000)}
$('overview').onclick=overview
$('follow').onclick=()=>{follow=true;seek(d)}
$('flat').onclick=()=>{
  flat=!flat
  $('flat').textContent=flat?'3D':'2D'
  if(follow)seek(d)
  else overview()
}
$('play').onclick=()=>{
  if(!total)return
  if(playing)return pause()
  follow=playing=true
  if(d>=total)d=0
  $('play').textContent='Ⅱ Pause'
  last=performance.now()
  requestAnimationFrame(tick)
}
async function init(){
  const res=await fetch('./fixes.gz')
  if(!res.ok)throw Error('Cannot load FAA index.')
  const bytes=new Uint8Array(await res.arrayBuffer())
  db=await new Response(bytes[0]===31?new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')):bytes).json()
  map=new maplibregl.Map({container:'map',center:[-122,37.8],zoom:8,maxZoom:16,maxPitch:70,
    bounds:[[-122.7,37.25],[-121.7,38.35]],maxBounds:[[-132,17],[-59,56]],
    style:{version:8,sources:{
      photo:{type:'raster',tiles:['https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:16,attribution:'USDA / USGS The National Map'},
      dem:{type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],tileSize:256,encoding:'terrarium',maxzoom:13,attribution:'<a href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain / AWS</a> · USGS / NOAA'},
      route:{type:'geojson',data:{type:'FeatureCollection',features:[]}}
    },terrain:{source:'dem',exaggeration:1},layers:[
      {id:'base',type:'background',paint:{'background-color':'#233f51'}},
      {id:'photo',type:'raster',source:'photo'},
      ...[['outline','#071f30',8],['path','#55ffe2',4]].map(([id,color,width])=>({id,type:'line',source:'route',paint:{'line-color':color,'line-width':width}}))
    ]}})
  map.addControl(new maplibregl.NavigationControl())
  map.on('error',()=>notice('Some map data unavailable. Check connection or reload.'))
  map.on('dragstart',()=>{follow=false;pause()})
  map.once('style.load',()=>{notice('');preview()})
}
init().catch(e=>{notice('Preview unavailable. Use a modern WebGL 2 browser.');fail(e)})
