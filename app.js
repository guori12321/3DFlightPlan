import {sections} from './sections.mjs?v=air5'
import {parse} from './route.mjs'
import {controls, courseAt, wrap, frameQueue, motionQuality} from './camera.mjs?v=air6'
import {drawVolumes,palette} from './volumes.mjs?v=air5'
import {airPaths,chaseScale,stations,meters,perspective} from './airpath.mjs?v=air6'
import {drawAircraft} from './aircraft.mjs'
let camera,mode='chase',course=0,airspaceTimer,airspacePopup
import {locationAt,profile,reminders,offset,glide,circuit,join} from './model.mjs?v=air6'
let fields,airspace,runways,original,prof,events=[],labels=[],cfg,runwayPairs=[],miniPath=[]
const collection=features=>({type:'FeatureCollection',features})
const line=coordinates=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates}})
async function load(name){
  const res=await fetch('./'+name+'.gz')
  if(!res.ok)throw Error('Cannot load '+name)
  const bytes=new Uint8Array(await res.arrayBuffer())
  return new Response(bytes[0]===31?new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')):bytes).json()
}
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
let queuedDistance=null
const schedule=frameQueue(tick)
const fullRatio=Math.min(devicePixelRatio,1.6)
const tuneMotion=motionQuality(fullRatio,ratio=>map.setPixelRatio(ratio))
function scrub(distance){
  if(!total)return
  if(playing)pause()
  clearTimeout(airspaceTimer)
  if(airspacePopup?.isOpen())airspacePopup.remove()
  follow=true
  queuedDistance=distance
  schedule()
}
function seek(distance){
  queuedDistance=null
  if(!total)return
  d=Math.min(total,distance)
  const i=points.findLastIndex((v,j)=>v.at<=d&&j<points.length-1)
  const a=points[i],b=points[i+1],f=(d-a.at)/(b.at-a.at)
  const pos=a.p.map((x,k)=>x+(b.p[k]-x)*f)
  course=courseAt(points,d)
  if(!follow||flat||!prof.valid)plane.setLngLat(pos).setRotation(course-90)
  $('leg').textContent=a.id+' → '+b.id
  $('distance').textContent=d.toFixed(1)+' / '+total.toFixed(1)+' NM'
  $('slider').value=10000*d/total
  camera.lock(follow&&!flat)
  if(!follow||flat)releaseHeight()
  if(follow){
    if(flat)map.jumpTo({center:pos,bearing:0,pitch:0,zoom:map.getZoom()})
    else positionCamera(pos)
  }
  updateHUD()
}
function positionCamera(pos){
  const {yaw,pitch,zoom}=camera.state
  const dw=points.find(p=>p.pattern)
  const close=dw?Math.max(0,Math.min(1,(d-dw.at+2)/2))*Math.max(0,Math.min(1,(pitch-22)/45)):0
  const altitude=prof.altitude(d)
  const valid=prof.valid&&Number.isFinite(altitude)
  if(valid)map.setCenterClampedToGround(false)
  else releaseHeight()
  const offset=chaseScale(pos[1],map.getContainer().clientHeight,map.getVerticalFieldOfView(),close)
  camera.limitZoom(16-offset)
  const scale=Math.max(6,Math.min(16,zoom+offset))
  map.jumpTo({center:pos,bearing:course+yaw,pitch,zoom:scale,...(valid?{elevation:meters(altitude)}:{})})
  displayView()
}
function releaseHeight(){
  if(!map.getCenterClampedToGround()){
    map.setCenterClampedToGround(true)
    map.setCenterElevation(map.queryTerrainElevation(map.getCenter())??0)
  }
}
function drawAirPath(){
  if(!total)return
  const {clientWidth:width,clientHeight:height}=map.getContainer()
  if(!width||!height)return
  const center=map.getCenter().toArray()
  const view={center,width,height,zoom:map.getZoom(),pitch:map.getPitch(),
    bearing:map.getBearing(),elevation:map.getCenterElevation(),fov:map.getVerticalFieldOfView()}
  if(airMode==='Ground'||flat)view.bounds=map.getBounds()
  const project=perspective(view)
  const volumes=$('volumes')
  const airborne=follow&&!flat&&prof?.valid&&!map.getCenterClampedToGround()
  const route=airborne?airPaths(project,samples,d,prof):null
  const showAir=view.zoom>=8&&airMode!=='Off'
  volumes.hidden=!showAir
  const tagBoxes=showAir?drawVolumes(volumes,view,project,localAir,activeClasses,p=>{
    const z=map.queryTerrainElevation(p)
    return Number.isFinite(z)?z/.3048:null
  },flat?'Ground':airMode,route?.avoid??[]):[]
  placeLabels(view,route,tagBoxes)
  $('belowPlan').hidden=!(airborne&&prof.altitude(d)<sample(center))
  if(!airborne)return
  const {normal,below,unknown}=route
  $('airOutline').setAttribute('d',normal+below+unknown)
  $('airPlan').setAttribute('d',normal)
  $('airUnknown').setAttribute('d',unknown)
  $('airConflict').setAttribute('d',below)
  const x=width/2,y=height/2
  $('sight').setAttribute('d',mode==='ahead'?'M'+(x-19)+' '+y+'h12m14 0h12M'+x+' '+(y-5)+'v10':'')
  // Use the terrain mesh for the endpoint; the HUD's separate DEM may be coarser.
  const foot=map.project(center),ground=sample(center)
  const show=Number.isFinite(ground)&&Number.isFinite(foot.y)&&Math.abs(foot.y-y)>3
  $('heightGuide').toggleAttribute('hidden',!show)
  if(!show){$('dropLine').removeAttribute('d');return}
  $('heightGuide').classList.toggle('conflict',prof.altitude(d)<ground)
  const line='M'+x+' '+y+'L'+foot.x+' '+foot.y
  for(const id of ['dropLine','dropOutline'])$(id).setAttribute('d',line)
  $('footprint').setAttribute('cx',foot.x)
  $('footprint').setAttribute('cy',foot.y)
}
// Keep the route and aircraft visible. Markers stay anchored to the map;
// only their short caption is shifted, never the actual plan or aircraft.
function placeLabels({width:w,height:h,center},route,boxes){
  const compact=w<700
  if(route)boxes.push([w/2-65,h/2-41,w/2+65,h/2+40])
  boxes.push([0,0,compact?116:159,compact?82:109],[w-(compact?226:262),0,w,100],[w-130,h-118,w,h])
  const nearCenter=p=>Math.abs(p[0]-center[0])+Math.abs(p[1]-center[1])
  const all=[...pins,...ridgePins,...labels].map(mark=>({mark,pos:mark.getLngLat().toArray()}))
  all.sort((a,b)=>nearCenter(a.pos)-nearCenter(b.pos))
  for(const {mark,pos} of all){
    const el=mark.getElement(),{x,y}=map.project(pos),offset=mark.getOffset()
    const half=Math.min(170,el.textContent.length*(compact?3.3:3.8)+8)
    let shift=null
    if(x>0&&x<w&&y>0&&y<h){
      for(const [sx,sy] of [[0,0],[half+9,0],[-half-9,0],[0,-23],[0,23]]){
        const a=x+sx+offset.x,b=y+sy+offset.y
        if(a<half+3||a>w-half-3||b<12||b>h-16)continue
        if(boxes.some(([l,t,r,u])=>a+half>l&&a-half<r&&b+12>t&&b-12<u))continue
        if(route?.avoid.some(([i,j])=>Math.abs(i-a)<half+3&&Math.abs(j-b)<14))continue
        boxes.push([a-half,b-11,a+half,b+11])
        shift=sx+'px '+sy+'px'
        break
      }
    }
    if(el.hidden!==!shift)el.hidden=!shift
    if(shift&&el.style.translate!==shift)el.style.translate=shift
  }
}
let lastAngle,lastPitch,lastMode
function displayView(){
  const locked=follow&&!flat
  const airborne=locked&&prof.valid&&Number.isFinite(prof.altitude(d))
  const chase=airborne&&mode!=='ahead'
  const angle=wrap(map.getBearing()-course),pitch=map.getPitch()
  if(chase&&(lastAngle!==angle||lastPitch!==pitch)){
    drawAircraft($('chasePlane'),angle,pitch)
    lastAngle=angle;lastPitch=pitch
  }
  const yaw=Math.round(angle)
  const where=yaw===0?'Ahead':Math.abs(yaw)+'° '+(yaw>0?'R':'L')
  const label=locked&&!airborne?'Ground trace only':locked?where+' · '+Math.round(90-pitch)+'° down':flat?'North up':'Free map'
  if($('angles').textContent!==label)$('angles').textContent=label
  const key=locked?mode+airborne:flat?'flat':'free'
  if(key===lastMode)return
  const changedFlat=key==='flat'||lastMode==='flat'
  lastMode=key
  if(changedFlat)showAirspace()
  $('chasePlane').toggleAttribute('hidden',!chase)
  $('airPath').toggleAttribute('hidden',!airborne)
  for(const id of ['groundHalo','groundPath'])map.setLayoutProperty(id,'visibility',airborne?'visible':'none')
  for(const id of ['path','outline'])map.setLayoutProperty(id,'visibility',airborne?'none':'visible')
  plane.getElement().hidden=airborne
  if(!airborne)plane.setLngLat(locationAt(points,d)).setRotation(course-90)
  $('panView').textContent=locked?'Free pan':'Rejoin'
  for(const [id,name] of [['follow','chase'],['forward','ahead'],['topView','top']]){
    const on=locked&&name===mode
    $(id).classList.toggle('on',on)
    $(id).setAttribute('aria-pressed',String(on))
  }
  $('overview').classList.toggle('on',!follow&&!flat)
}
function switchCamera(name){
  if(!total)return
  clearTimeout(airspaceTimer)
  airspacePopup?.remove()
  closePane()
  camera.setMode(name,follow&&!flat)
  mode=name;flat=false;follow=true
  $('flat').textContent='2D'
  seek(d)
}
function unlock(){
  follow=false
  camera.lock(false)
  releaseHeight()
  pause()
  queuedDistance=null
  if(total)displayView()
}
function overview(){
  if(!total)return
  unlock()
  map.getSource('pattern').setData(collection([]))
  $('patternInfo').textContent=''
  const bounds=new maplibregl.LngLatBounds()
  for(const v of points)bounds.extend(v.p)
  const mobile=innerWidth<1101||innerHeight<650
  const side=45
  const pad=Math.min(map.getContainer().clientHeight*.18,86)
  map.fitBounds(bounds,{padding:{left:side,right:mobile?35:80,top:mobile?65:75,bottom:pad},maxZoom:13,duration:0,pitch:flat?0:30})
}
function preview(){
  if(!db||!map.getSource('route'))return
  try{
    const next=parse($('route').value,db)
    original=next.map(v=>v.id).join(' ')
    $('trip').textContent=next[0].id+' → '+next.at(-1).id
    resetWX()
    pause()
    clearTimeout(airspaceTimer)
    airspacePopup?.remove()
    lastMode=null
    follow=true
    $('joinRow').hidden=!['KRHV','RHV'].includes(next.at(-1).id)
    const choice=$('join').value
    points=!$('joinRow').hidden&&choice?join(next,circuit(...pairs('KRHV').find(([r])=>r[0]===choice)),choice):next
    total=points.at(-1).at
    $('error').textContent=''
    for(const m of pins)m.remove()
    pins=[]
    $('stops').replaceChildren()
    allBands=sections(points,airspace)
    selectBands()
    trace=stations(points,Math.max(1,total/4000))
    map.getSource('route').setData(line(trace.map(x=>x.p)))
    points.forEach(({id,p,at})=>{
      const button=document.createElement('button')
      button.textContent=id
      button.onclick=()=>{pause();follow=true;seek(at)}
      $('stops').append(button)
      pins.push(marker('pin',id,p,{offset:[0,-21]}))
    })
    plane?.remove()
    plane=marker('plane','✈',points[0].p,{rotationAlignment:'map'})
    setupField(next)
    refresh()
    if(!document.querySelector('section').hidden)$('toggle').click()
    map.getSource('pattern').setData(collection([]))
    $('patternInfo').textContent=''
    if(chart)refreshChart(true)
    seek(0)
  }catch(e){fail(Error(e.message+(total?' Previous preview unchanged.':'')))}
}
function tick(now){
  if(follow&&!flat)tuneMotion(now)
  camera.advance(now)
  if(playing){
    seek(d+Math.max(0,Math.min(100,now-last))*cfg.gs*Number($('speed').value)/3600000)
    last=now
    if(d>=total){pause();updateHUD(true)}
    else schedule()
  }else if(queuedDistance!==null)seek(queuedDistance)
  else if(follow&&!flat&&total)positionCamera(locationAt(points,d))
}
$('plan').onsubmit=e=>{e.preventDefault();preview()}
$('reverse').onclick=()=>{$('route').value=$('route').value.trim().split(/\s+/).reverse().join(' ');preview()}
$('slider').oninput=e=>scrub(total*e.target.value/10000)
$('overview').onclick=overview
$('follow').onclick=()=>switchCamera('chase')
$('forward').onclick=()=>switchCamera('ahead')
$('topView').onclick=()=>switchCamera('top')
$('panView').onclick=()=>{
  if(!total)return
  if(follow&&!flat)unlock()
  else {flat=false;follow=true;$('flat').textContent='2D';seek(d)}
}
$('zoomIn').onclick=()=>camera?.zoom(.45)
$('zoomOut').onclick=()=>camera?.zoom(-.45)
$('resetView').onclick=()=>switchCamera('chase')
$('flat').onclick=()=>{
  if(!total)return
  flat=!flat
  $('flat').textContent=flat?'3D':'2D'
  if(follow){if(flat)map.setZoom(10);seek(d)}
  else overview()
}
$('play').onclick=()=>{
  if(!total)return
  if(playing)return pause()
  clearTimeout(airspaceTimer)
  airspacePopup?.remove()
  follow=playing=true
  if(d>=total)d=0
  $('play').textContent='Ⅱ Pause'
  last=performance.now()
  schedule()
}
async function init(){
  ;[db,fields,airspace,runways]=await Promise.all(['fixes','airports','airspace','runways'].map(load))
  map=new maplibregl.Map({container:'map',center:[-122,37.8],zoom:8,maxZoom:16,maxPitch:80,pixelRatio:fullRatio,maxTileCacheSize:96,attributionControl:false,
    bounds:[[-122.7,37.25],[-121.7,38.35]],maxBounds:[[-132,17],[-59,56]],
    style:{version:8,sources:{
      photo:{type:'raster',tiles:['https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:16,attribution:'USDA / USGS The National Map'},
      dem:{type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],tileSize:256,encoding:'terrarium',maxzoom:13,attribution:'<a href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain / AWS</a> · USGS / NOAA'},
      route:{type:'geojson',data:{type:'FeatureCollection',features:[]}}
    },terrain:{source:'dem',exaggeration:1},layers:[
      {id:'base',type:'background',paint:{'background-color':'#233f51'}},
      {id:'photo',type:'raster',source:'photo',paint:{'raster-fade-duration':0}},
      {id:'groundHalo',type:'line',source:'route',layout:{visibility:'none'},paint:{'line-color':'#302213','line-opacity':.85,'line-width':5}},
      {id:'groundPath',type:'line',source:'route',layout:{visibility:'none'},paint:{'line-color':'#ffda73','line-width':3,'line-dasharray':[2,2]}},
      ...[['outline','#071f30',8],['path','#55ffe2',4]].map(([id,color,width])=>({id,type:'line',source:'route',paint:{'line-color':color,'line-width':width}}))
    ]}})
  camera=controls(map,schedule,()=>switchCamera('chase'))
  map.addControl(new maplibregl.AttributionControl({compact:true}),'bottom-left')
  map.on('error',()=>notice('Some map data unavailable. Check connection or reload.'))
  map.on('render',drawAirPath)
  map.on('dragstart',unlock)
  map.on('rotatestart',e=>{if(e.originalEvent)unlock()})
  map.once('style.load',()=>{
    notice('');setupLayers();preview()
    if(innerWidth>=1101&&innerHeight>=650)toggleChart(true)
    if(total){
      follow=true;seek(Math.min(total*.25,15.3))
      $('viewHint').hidden=false
      setTimeout(()=>$('viewHint').hidden=true,6000)
    }
  })
}
import {sample,warm} from './height.js?v=air6'
import {envelope} from './model.mjs?v=air6'
const airModes=['3D + ground','Ground','3D','Off']
let fitAir=false
$('fitAir').onclick=()=>{
  fitAir=!fitAir
  $('fitAir').setAttribute('aria-pressed',String(fitAir))
  $('fitAir').textContent=fitAir?'Fit terrain':'Fit airspace'
  if(total)plot($('plot'),samples,points,prof,d,total,high,profileRevision,bands,fitAir)
}
let airMode=airModes[0],localAir=[],activeClasses=new Set(),allBands=[],bands=[]
function selectBands(){
  bands=airMode==='Off'?[]:allBands.filter(b=>activeClasses.has(b.id))
  $('bandInfo').hidden=true
  $('fitAir').hidden=!bands.length
}
function showAirspace(){
  const footprint=(flat&&airMode!=='Off')||airMode==='Ground'||airMode===airModes[0]
  activeClasses=new Set(Object.keys(palette).filter(id=>$(id).checked))
  $('limits').textContent=footprint?'Tap ground outlines for limits · ft MSL':'Footprints hidden · choose Ground for limits'
  selectBands()
  if(total&&prof)plot($('plot'),samples,points,prof,d,total,high,profileRevision,bands,fitAir)
  $('airMode').textContent='Air · '+(flat&&footprint?'Ground':airMode)
  for(const id of Object.keys(palette)){
    const on=activeClasses.has(id)&&footprint
    for(const layer of [id,id+'halo',id+'edge'])map.setLayoutProperty(layer,'visibility',on?'visible':'none')
    map.setPaintProperty(id,'fill-opacity',['case',['==',['get','EXCLUSION'],'1'],0,(airMode==='Ground'||flat) ? .21 : .105])
  }
  airspacePopup?.remove()
  clearTimeout(airspaceTimer)
  map.triggerRepaint()
}
function setupLayers(){
  const colors=palette
  for(const id of ['air','ring','pattern'])map.addSource(id,{type:'geojson',data:collection([]),tolerance:.05})
  for(const [id,color] of Object.entries(colors)){
    const filter=['==',['get','CLASS'],id]
    const regular=['all',filter,['!=',['get','EXCLUSION'],'1']]
    map.addLayer({id,type:'fill',source:'air',filter,paint:{'fill-color':color,'fill-opacity':['case',['==',['get','EXCLUSION'],'1'],0,.105]}},'groundHalo')
    for(const halo of [true,false]){
      const width=id==='B'?2.8:2
      map.addLayer({id:id+(halo?'halo':'edge'),type:'line',source:'air',filter:regular,paint:{
        'line-color':halo?'#0a1c38':color,'line-opacity':halo ? .68 : .95,'line-width':width+(halo?2:0),
        ...(id==='D'?{'line-dasharray':[3,2]}:{})}},'groundHalo')
    }
    $(id).onchange=()=>{
      showAirspace()
      showEvents()
      if(chart)refreshChart()
    }
  }
  $('airMode').onclick=()=>{
    airMode=flat?(airMode==='Off'?airModes[0]:'Off'):airModes[(airModes.indexOf(airMode)+1)%airModes.length]
    showAirspace()
  }
  showAirspace()
  for(const [id,color] of [['ring','#ffe488'],['pattern','#ffae45']])map.addLayer({id,type:'line',source:id,paint:{'line-color':color,'line-width':3,'line-dasharray':id==='ring'?[2,2]:[5,1]}})
  map.on('click',e=>{
    clearTimeout(airspaceTimer)
    if(camera.ignoreClick||e.originalEvent.target.closest('.summit,.maplibregl-popup'))return
    const footprints=airMode!=='Off'&&(flat||airMode!=='3D')
    const hits=footprints&&activeClasses.size?map.queryRenderedFeatures(e.point,{layers:[...activeClasses]}):[]
    const lines=hits.map(({properties:v})=>v.NAME+' · '+(v.LOWER_CODE==='SFC'?'SFC':v.LOWER_VAL+' '+v.LOWER_CODE)+' – '+(v.UPPER_DESC==='TNI'?'<':'')+v.UPPER_VAL+' '+v.UPPER_CODE+(v.EXCLUSION=='1'?' exclusion':''))
    if(footprints&&!activeClasses.size)lines.push('No airspace classes selected')
    if(!footprints)lines.push('Footprints hidden · choose Ground for limits')
    $('limits').textContent=[...new Set(lines)].join(' / ')||'No visible footprint here · verify current charts'
    airspaceTimer=setTimeout(async()=>{
      if(camera.ignoreClick)return
      if(playing)pause()
      const pos=e.lngLat.toArray()
      const label=document.createElement('strong')
      const content=document.createElement('div')
      label.textContent='Sampling terrain…'
      content.append(label,document.createElement('br'),[...new Set(lines)].join(' / '))
      airspacePopup?.remove()
      airspacePopup=new maplibregl.Popup({focusAfterOpen:false}).setLngLat(pos).setDOMContent(content).addTo(map)
      await warm(pos,0)
      const h=sample(pos)
      label.textContent=Number.isFinite(h)?'Ground ≈ '+fmt(h)+' ft MSL · DEM':'Ground unavailable'
    },350)
  })
  map.getContainer().addEventListener('pointerdown',()=>{
    clearTimeout(airspaceTimer)
  },true)
  map.getContainer().addEventListener('wheel',()=>{
    clearTimeout(airspaceTimer)
  },{passive:true,capture:true})
  let coverage
  function visibleAir(){
    const box=map.getBounds(),w=box.getWest(),e=box.getEast(),s=box.getSouth(),n=box.getNorth()
    if(coverage&&w>=coverage[0]&&s>=coverage[1]&&e<=coverage[2]&&n<=coverage[3])return
    coverage=[w-.45,s-.45,e+.45,n+.45]
    localAir=airspace.filter(({properties:{bounds:[x,y,X,Y]}})=>X>=coverage[0]&&x<=coverage[2]&&Y>=coverage[1]&&y<=coverage[3])
    map.getSource('air').setData(collection(localAir))
  }
  visibleAir()
  map.on('moveend',visibleAir)
  $('cues').onchange=()=>{showEvents();if(chart)refreshChart()}
  $('glide').onchange=()=>updateHUD(true)
}
function pairs(id){
  const code=runways[id]?id:'K'+id
  return Object.values(runways[code]||{}).filter(p=>p.length===2).flatMap(([a,b])=>[[a,b],[b,a]]).filter(([a])=>['Y','N'].includes(a[3]))
}
function setupField(next){
  const ids=[...new Set(next.map(p=>p.id).filter(id=>pairs(id).length))]
  $('field').replaceChildren(...ids.map(id=>new Option(id,id)))
  $('field').selectedIndex=ids.length-1
  $('field').onchange=()=>{
    runwayPairs=pairs($('field').value)
    $('runway').replaceChildren(...runwayPairs.map(([r],i)=>new Option(r[0]+(r[3]==='Y'?' Right':' Left'),i)))
    if(['KRHV','RHV'].includes($('field').value))$('runway').selectedIndex=Math.max(0,runwayPairs.findIndex(([r])=>r[0]===$('join').value))
    for(const mode of ['departure','arrival','lap'])$(mode).disabled=!runwayPairs.length
    $('patternInfo').textContent=runwayPairs.length?'Select a diagram.':'No paired runway data on this route.'
  }
  $('field').onchange()
  $('runway').onchange=()=>{
    if(!$('joinRow').hidden&&['KRHV','RHV'].includes($('field').value)){
      $('join').value=runwayPairs[$('runway').selectedIndex][0][0]
      preview()
    }
  }
}
for(const mode of ['departure','arrival','lap'])$(mode).onclick=()=>{
  const pair=runwayPairs[$('runway').selectedIndex]
  if(!pair)return
  unlock()
  const path=circuit(...pair),r=pair[0]
  const pts=mode==='lap'?path:mode==='arrival'?path.slice(4):path.slice(0,3)
  map.getSource('pattern').setData(line(pts))
  map.fitBounds(path.reduce((b,p)=>b.extend(p),new maplibregl.LngLatBounds()),{padding:Math.min(160,innerHeight*.18,innerWidth*.15),maxZoom:13})
  closePane()
  $('patternInfo').textContent=$('field').value+' '+r[0]+(r[3]==='Y'?' right':' left')+' · '+(mode==='arrival'?'downwind → base → final':mode==='lap'?'full circuit':'runway extension only')
}
function refresh(){
  if(!total)return
  cfg={}
  for(const el of document.querySelectorAll('#settings input')){
    if(!el.value||!el.checkValidity())el.value=el.defaultValue
    cfg[el.id]=Number(el.value)
  }
  prof=profile(points,fields,cfg)
  $('profile').textContent=!prof.valid?'Profile does not fit · adjust altitude, GS or rate.':(prof.goal==null?'No arrival elevation':('Target '+prof.goal+' ft MSL · TOD '+(total-prof.tod).toFixed(1)+' NM to end'))+' · terrain unchecked'
  scan()
  if(follow&&!flat)schedule()
}
function showEvents(){
  for(const pin of labels)pin.remove()
  labels=[]
  $('list').replaceChildren()
  if(!$('cues').checked)return
  let index=0
  for(const e of events){
    if($(e.kind)&&!$(e.kind).checked)continue
    const b=document.createElement('button')
    b.textContent=e.at.toFixed(1)+' NM · '+e.label+(e.entry!=null?' / boundary ~'+e.entry.toFixed(1):'')
    b.onclick=()=>{pause();follow=true;seek(e.at);closePane()}
    $('list').append(b)
    const terrain=e.kind==='TERRAIN'
    const elevation=terrain?samples.find(s=>s.at===e.at)?.height:null
    const name=terrain?'▲ '+fmt(elevation)+' ft · '+(prof.valid&&prof.altitude(e.at)<elevation?'Above plan':'Low margin'):e.label
    labels.push(marker(terrain?'pin terrainFlag':'pin event',name,locationAt(points,e.at),{offset:[0,terrain?-19:22+22*(index++%2)]}))
  }
  if(!$('list').children.length)$('list').textContent='No displayed cues ≠ clear airspace.'
}
$('settings').onchange=()=>{refresh();updateHUD(true)}
$('join').onchange=preview
$('compact').onclick=()=>{
  const compact=document.body.classList.toggle('focus')
  $('compact').textContent=compact?'Expand':'Focus'
  $('compact').setAttribute('aria-pressed',String(compact))
  if(compact){document.querySelector('section').hidden||$('toggle').click();$('mini').hidden=true}
}
$('copy').onclick=async()=>{
  if(!original)return
  try{await navigator.clipboard.writeText(original);$('copy').textContent='Copied';setTimeout(()=>$('copy').textContent='Copy',1300)}
  catch{ $('route').select() }
}
function closePane(){
  if(!document.querySelector('section').hidden)$('toggle').click()
}
$('toggle').onclick=()=>{
  const pane=document.querySelector('section')
  pane.hidden=!pane.hidden
  if(!pane.hidden&&innerWidth<=1100)toggleChart(false)
  $('toggle').textContent=pane.hidden?'Flight plan':'Close plan'
  $('toggle').setAttribute('aria-expanded',String(!pane.hidden))
}
$('miniToggle').onclick=()=>toggleChart($('chart').hidden)
document.addEventListener('keydown',e=>{
  if(!e.target.closest('input,textarea,select')&&!e.metaKey&&!e.altKey&&!e.ctrlKey){
    if(e.key.toLowerCase()==='r'){switchCamera('chase');return}
    if(['+','=','-'].includes(e.key)){camera?.zoom(e.key==='-'?-.45:.45);return}
  }
  if(e.target.closest('input,textarea,select,button,summary')||e.metaKey||e.ctrlKey)return
  if(e.key==='m')$('miniToggle').click()
  if(e.key===' '){e.preventDefault();$('play').click()}
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){pause();seek(Math.max(0,d+(e.key==='ArrowRight'?1:-1)))}
})
let lastHUD=0,prevRing=0
function updateHUD(force=false){
  if(!total||!prof)return
  const now=performance.now()
  if(!force&&playing&&now-lastHUD<120)return
  lastHUD=now
  const pos=locationAt(points,d),alt=prof.altitude(d),ground=sample(pos)
  const msl=prof.valid?Math.round(alt):'—'
  const leg=points.find(v=>v.at>d)||points.at(-1)
  $('stats').textContent=msl+' ft MSL · '+cfg.gs+' kt · '+Math.round(d/cfg.gs*60)+' min · '+(leg.at-d).toFixed(1)+' NM to '+leg.id
  if(prof.valid&&Number.isFinite(ground)&&d>.1&&total-d>.1&&ground>alt+50)$('stats').textContent+=' · BELOW DEM'
  if(force||!playing||now-prevRing>480){
    prevRing=now
    const show=$('glide').checked&&prof.valid
    const h=show?sample(pos):NaN
    const agl=alt-h
    let path=null
    if(show){
      warm(pos).then(n=>{if(n)updateHUD(true)})
      if(agl>cfg.reserve)path=envelope(pos,alt,cfg,sample)
    }
    const src=map.getSource('ring')
    const arcs=[]
    let arc=[]
    for(const p of path||[]){
      if(p)arc.push(p)
      else{if(arc.length>1)arcs.push(line(arc));arc=[]}
    }
    if(arc.length>1)arcs.push(line(arc))
    if(path||src.hasRing)src.setData(collection(arcs))
    src.hasRing=!!path
    $('range').textContent=!$('glide').checked?'':!prof.valid?'Glide & TOD off · invalid profile':!Number.isFinite(h)?'Glide off · DEM unavailable':Math.round(agl)+' ft AGL · '+(path?(path.includes(null)?'DEM gaps · ':'')+'estimate only · no turns, drift or obstacles':'below reserve · no envelope')
  }
  drawPlots(pos)
  if(chart&&!$('chart').hidden&&dot){
    dot.setLatLng(latlon(pos))
    if(lockChart&&!chart.getBounds().pad(-.2).contains(dot.getLatLng()))chart.panTo(dot.getLatLng(),{animate:false})
  }
}
function drawPlots(pos){
  terrainHUD(pos)
  plot($('plot'),samples,points,prof,d,total,high,profileRevision,bands,fitAir)
  if($('mini').hidden)return
  const c=$('mini').getContext('2d')
  const xs=points.map(v=>v.p[0]),ys=points.map(v=>v.p[1]),x=Math.min(...xs),y=Math.min(...ys)
  const w=Math.max(...xs)-x,h=Math.max(...ys)-y
  const scale=Math.min(430/(w||.0001),310/(h||.0001))
  const xy=([a,b])=>[280+(a-x-w/2)*scale,200-(b-y-h/2)*scale]
  miniPath=points.map(v=>xy(v.p))
  c.clearRect(0,0,560,400)
  c.beginPath();c.strokeStyle='#67e8d2';c.lineWidth=4;c.font='18px monospace'
  miniPath.forEach(([a,b],i)=>{c.lineTo(a,b);c.fillStyle='white';c.fillRect(a-4,b-4,8,8);if(i===0||i===points.length-1||points.length<10&&!points[i].pattern)c.fillText(points[i].id,a-18,b-10)})
  c.stroke();c.fillStyle='#ffbd43';c.beginPath();c.arc(...xy(pos),10,0,7);c.fill()
  c.fillText('N ↑  ROUTE SKETCH',12,26)
}
function readSection(e){
  const at=position($('plot'),e.offsetX,total)
  const rows=bands.filter(b=>b.lo<=at&&b.hi>=at)
  const info=$('bandInfo')
  info.hidden=!rows.length
  if(info.hidden)return
  info.textContent=at.toFixed(1)+' NM · '+rows.map(b=>b.id+' '+b.code+(b.exclusion?' EXCL':'')+' '+(b.floor??'SFC')+'–'+(b.exclusive?'<':'')+b.top).join(' / ')+' ft MSL'
  info.title=info.textContent
}
$('plot').onpointerleave=$('plot').onpointercancel=()=>{$('bandInfo').hidden=true}
$('plot').onpointerdown=e=>{
  if(!total||!e.isPrimary||e.button!==0)return
  readSection(e)
  $('plot').setPointerCapture(e.pointerId)
  scrub(position($('plot'),e.offsetX,total))
}
$('plot').onpointerup=$('plot').onpointermove=e=>{
  readSection(e)
  if($('plot').hasPointerCapture(e.pointerId))scrub(position($('plot'),e.offsetX,total))
}
$('mini').onclick=e=>{
  const x=e.offsetX*560/$('mini').clientWidth,y=e.offsetY*400/$('mini').clientHeight
  let best=Infinity,at=0
  for(let i=1;i<miniPath.length;i++){
    const [a,b]=miniPath[i-1],dx=miniPath[i][0]-a,dy=miniPath[i][1]-b
    const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)))
    const delta=Math.hypot(a+dx*t-x,b+dy*t-y)
    if(delta<best){best=delta;at=points[i-1].at+t*(points[i].at-points[i-1].at)}
  }
  pause();follow=true;seek(at)
}
const vfr='https://tiles.arcgis.com/tiles/ssFJjBXIUyZDrSYZ/arcgis/rest/services/VFR_Sectional/MapServer'
const latlon=p=>[p[1],p[0]]
let trace=[],chart,dot,overlay,lockChart=false,chartPath
function toggleChart(open){
  $('chart').hidden=!open
  $('miniToggle').setAttribute('aria-expanded',String(open))
  document.querySelector('main').classList.toggle('withChart',open)
  if(map)map.resize()
  if(!open)return
  closePane()
  if(!window.L){
    toggleChart(false);$('mini').hidden=false;updateHUD(true)
    notice('Sectional library unavailable · route sketch only');return
  }
  if(!chart){
    chart=L.map('sectional',{minZoom:3,maxZoom:15,zoomSnap:.25})
    overlay=L.layerGroup().addTo(chart)
    const tiles=L.tileLayer(vfr+'/tile/{z}/{y}/{x}',{minZoom:7,minNativeZoom:8,maxNativeZoom:12,maxZoom:15,attribution:'FAA AIS',updateWhenIdle:true}).addTo(chart)
    let edition='Edition unverified',missing=false
    const stamp=()=>$('edition').textContent=(chart.getZoom()<7?'Zoom in to level 7 · sketch only':missing?'Some tiles unavailable':edition)+' · verify current charts'
    tiles.on('tileerror',()=>{missing=true;stamp()})
    chart.on('zoomend',stamp)
    fetch('https://www.arcgis.com/sharing/rest/content/items/6ab79dc5de5743adb3e3b6e3c803aa59?f=json').then(r=>r.json()).then(data=>{
      const date=data.snippet?.match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0]
      if(date)edition='FAA update '+date
      stamp()
    }).catch(()=>{})
    chart.on('dragstart',()=>lockChart=false)
    chart.on('click',e=>{
      let best=Infinity,at=0
      for(let i=1;i<trace.length;i++){
        const a=chart.latLngToLayerPoint(latlon(trace[i-1].p)),b=chart.latLngToLayerPoint(latlon(trace[i].p))
        const c=L.LineUtil.closestPointOnSegment(e.layerPoint,a,b)
        if(c.distanceTo(e.layerPoint)<best){
          best=c.distanceTo(e.layerPoint)
          at=trace[i-1].at+(trace[i].at-trace[i-1].at)*c.distanceTo(a)/(a.distanceTo(b)||1)
        }
      }
      if(best<32){pause();follow=true;seek(at)}
    })
    new ResizeObserver(()=>chart.invalidateSize()).observe($('sectional'))
  }
  chart.invalidateSize();refreshChart(true)
}
function refreshChart(fit=false){
  if(!points.length)return
  overlay.clearLayers()
  chartPath=L.polyline(trace.map(v=>latlon(v.p)),{color:'#022c48',weight:7,interactive:false}).addTo(overlay)
  L.polyline(chartPath.getLatLngs(),{color:'#00ebea',weight:3,interactive:false}).addTo(overlay)
  for(const v of points){
    const node=document.createElement('span');node.textContent=v.id
    L.circleMarker(latlon(v.p),{radius:4,color:'#092a3e',fillColor:'#fff',fillOpacity:1}).bindTooltip(node,{permanent:points.length<12&&!v.pattern,direction:'right',className:'chartFix'}).addTo(overlay)
  }
  for(const e of events)if($('cues').checked&&(!$(e.kind)||$(e.kind).checked)){
    const node=document.createElement('span');node.textContent=e.label
    L.circleMarker(latlon(locationAt(points,e.at)),{radius:5,color:'#532b00',fillColor:'#ffb849',fillOpacity:1}).bindTooltip(node).addTo(overlay)
  }
  dot=L.circleMarker(latlon(locationAt(points,Math.min(d,total))),{radius:8,color:'#10253b',fillColor:'#ffcc37',fillOpacity:1}).addTo(overlay)
  if(fit)$('fitChart').click()
}
$('fitChart').onclick=()=>{lockChart=false;chart.fitBounds(chartPath.getBounds(),{padding:[25,30],maxZoom:12,animate:false})}
$('lock').onclick=()=>{lockChart=true;chart.setView(dot.getLatLng(),11)}
$('closeChart').onclick=()=>toggleChart(false)
import {nearCases,terrainWarnings,bravo,parseIce,iceWarnings} from './risk.mjs?v=air6'
let epoch=0,profileRevision=0, samples=[],ice=[],checked=false,risks=[]
async function scan(){
  const token=++epoch
  const track=stations(points,Math.max(.1,total/20000))
  samples=track;checked=false
  publishRisks()
  // Limit automatic DEM fetches to regional flights.
  if(total>500)return
  for(let i=0;i<track.length;i+=48){
    if(token!==epoch)return
    const group=track.slice(i,i+48)
    await Promise.all(group.map(s=>warm(s.p,0)))
    for(const s of group)s.height=sample(s.p)
    profileRevision++
  }
  if(token!==epoch)return
  checked=true;publishRisks();updateHUD(true);map.triggerRepaint()
}
function publishRisks(){
  updateSummits()
  const {out,missing}=terrainWarnings(samples,prof,total)
  const incomplete=missing||!checked||!prof.valid
  const checks=reminders(points,airspace,prof,cfg.lead).filter(e=>e.kind!=='TOD'||(!incomplete&&!out.length))
  risks=[...out,...bravo(points,airspace,prof,cfg.lead),...nearCases(samples),...iceWarnings(points,ice,prof)]
  if($('freeze').value&&$('freeze').checkValidity()&&prof.valid){
    const start=samples.find(s=>prof.altitude(s.at)>=Number($('freeze').value))
    if(start)risks.push({kind:'WX',at:start.at,label:'Freezing level?',detail:'At/above user-entered level. Check moisture, temperature, PIREPs and icing forecasts.'})
  }
  const b=checks.filter(e=>e.kind==='B')
  const warning=!prof.valid?'Profile invalid · TOD & glide off':out.length?out.length+' low/negative terrain margins':total>500?'DEM off >500 NM':incomplete?'Terrain incomplete':'Centerline only · no obstacles'
  const items=[...risks,...b].sort((a,b)=>a.at-b.at)
  $('alert').textContent=warning+(b.length?' · B review':'')+(ice.length?' · ICE snapshot':' · icing unchecked')+' ↗'
  $('alert').classList.toggle('danger',!!out.length||!prof.valid||!!b.length||risks.some(e=>e.kind==='ICE'))
  $('riskCount').textContent=items.length+' flags'
  $('riskList').replaceChildren(document.createTextNode(warning+'. 500 ft display threshold except within 2 NM of endpoints (only >30 ft below DEM). No alerts ≠ safe.'))
  for(const e of items){
    const btn=document.createElement('button')
    btn.textContent=e.at.toFixed(1)+' NM · '+e.label+' · '+(e.detail||'Verify shelves and clearance before entry.')
    btn.onclick=()=>{pause();follow=true;seek(e.at);closePane()}
    $('riskList').append(btn)
    if(e.report){
      const a=document.createElement('a')
      a.target='_blank';a.rel='noopener';a.textContent='NTSB report ↗'
      a.href='https://data.ntsb.gov/carol-repgen/api/Aviation/ReportMain/GenerateNewestReport/'+e.report+'/pdf'
      $('riskList').append(a)
    }
  }
  events=[...checks,...risks].sort((a,b)=>a.at-b.at)
  if(incomplete||out.length)$('profile').textContent=warning+' · TOD withheld'
  else $('profile').textContent=prof.goal==null?'No destination elevation':('Target '+prof.goal+' ft MSL · TOD '+(total-prof.tod).toFixed(1)+' NM to end · verify independently')
  showEvents()
  if(chart)refreshChart()
}
$('alert').onclick=()=>{
  if(document.querySelector('section').hidden)$('toggle').click()
  $('riskPanel').open=true
  $('riskPanel').scrollIntoView({block:'nearest'})
}
$('freeze').onchange=()=>{if(total)publishRisks()}
$('iceFile').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  ice=[]
  try{
    if(file.size>2000000)throw Error('File too large')
    ice=parseIce(JSON.parse(await file.text()))
    $('iceStatus').textContent='User snapshot · '+ice.length+' polygons · '+ice[0].properties.validTime+' · not live. Check validity!'
  }catch(err){$('iceStatus').textContent='Not loaded: '+err.message}
  if(total)publishRisks()
}
import {decode} from './weather.mjs'
const reports=new Map()
let wxJob=0
function resetWX(){
  wxJob++
  for(const r of reports.values())r.pin?.remove()
  reports.clear()
  $('weather').replaceChildren()
}
$('wx').onclick=()=>{
  if(document.querySelector('section').hidden)$('toggle').click()
  $('wxPanel').open=true
  $('wxPanel').scrollIntoView({block:'start'})
}
function paintWX(){
  $('weather').replaceChildren()
  for(const [id,r] of reports){
    r.pin?.remove()
    const article=document.createElement('article')
    $('weather').append(article)
    if(!r.obs){article.textContent=id+' · '+r.info;continue}
    const wx=decode(r.obs)
    const heading=document.createElement('b')
    heading.textContent=id+' · '+wx.stamp+(wx.stale?' · STALE':'')
    if(wx.stale)heading.className='stale'
    const info=document.createElement('div')
    info.textContent=wx.title+' · '+wx.text
    const raw=document.createElement('code');raw.textContent=wx.raw||'NWS observation · raw METAR unavailable'
    article.append(heading,info,raw)
    if(!wx.stale&&db[id]?.length===1){
      r.pin=marker('pin wxMarker',id+' · '+wx.title,db[id][0],{offset:[0,-46]})
      r.pin.getElement().onclick=()=>{$('wx').click();article.scrollIntoView({block:'nearest'})}
    }
  }
}
async function loadWX(ids){
  const job=++wxJob
  if(!ids.length){$('weather').textContent='No ICAO stations identified. Enter a four-letter ID.';return}
  for(const id of ids){
    reports.get(id)?.pin?.remove()
    reports.set(id,{info:'Loading…'})
  }
  paintWX()
  for(const id of ids){
    if(job!==wxJob)return
    try{
      const res=await fetch('https://api.weather.gov/stations/'+id+'/observations/latest',{signal:AbortSignal.timeout(10000)})
      if(!res.ok)throw Error()
      const obs=(await res.json()).properties
      if(job===wxJob)reports.set(id,{obs,info:'Unavailable'})
    }catch{if(job===wxJob)reports.set(id,{info:'No report · check AWC'})}
    if(job===wxJob)paintWX()
  }
}
$('wxFetch').onclick=()=>loadWX([...new Set(points.filter(p=>/^K[A-Z]{3}$/.test(p.id)&&Object.hasOwn(fields,p.id)).map(p=>p.id))].slice(0,10))
$('wxAdd').onclick=()=>{
  const id=$('station').value.trim().toUpperCase()
  if(/^K[A-Z0-9]{3}$/.test(id))loadWX([id])
  else $('station').placeholder='Use Kxxx'
}
setInterval(()=>{if(reports.size)paintWX()},60000)
import {plot,position,highest,summits,fmt} from './terrain.mjs?v=air7'
let high=null,ridgePins=[],nextRidge=null
for(const id of ['toggle','miniToggle','compact','wx'])$('tools').append($(id))
function jumpToHill(hill){
  if(!hill)return
  closePane();pause();flat=false;follow=true;$('flat').textContent='2D'
  seek(hill.at)
}
$('peak').onclick=()=>jumpToHill(high)
$('ridge').onclick=()=>jumpToHill(nextRidge)
for(const id of ['higher','lower'])$(id).onclick=()=>{
  $('alt').value=Math.max(0,Math.min(18000,Number($('alt').value)+(id==='higher'?500:-500)))
  refresh();updateHUD(true)
}
function updateSummits(){
  for(const pin of ridgePins)pin.remove()
  ridgePins=[]
  high=highest(samples)
  const partial=samples.some(s=>!Number.isFinite(s.height))
  $('peak').textContent=high?(partial?'Partial':'Highest')+' '+fmt(high.height)+' ft · '+high.at.toFixed(1)+' NM ↗':(total>500?'DEM off >500 NM':checked?'No terrain':'Sampling terrain…')
  if(!high)return
  const hills=summits(samples,total)
  if(!hills.includes(high))hills.unshift(high)
  for(const p of hills){
    if(prof.valid&&prof.altitude(p.at)-p.height<500&&$('cues').checked&&p!==high)continue
    const pin=marker('pin summit','▲ '+fmt(p.height)+' ft',p.p,{offset:[0,-46]})
    pin.getElement().onclick=()=>jumpToHill(p)
    pin.getElement().title='Sampled centerline ground MSL · '+p.at.toFixed(1)+' NM'
    ridgePins.push(pin)
  }
}
function terrainHUD(pos){
  if(!follow||flat)displayView()
  const ground=sample(pos),alt=prof.altitude(d)
  $('planAlt').textContent=prof.valid?fmt(alt):'—'
  $('cruise').textContent='CRZ '+fmt(cfg.alt)
  $('surface').textContent='Ground '+fmt(ground)+' ft MSL'
  const gap=alt-ground
  $('heightAGL').textContent=prof.valid&&Number.isFinite(gap)?(gap<0?'Below DEM by '+fmt(-gap)+' ft':fmt(gap)+' ft AGL'):'AGL unavailable'
  $('aglBox').classList.toggle('warn',gap<500)
  nextRidge=highest(samples,d,d+10)
  $('look').textContent='ON ROUTE · NEXT '+Math.min(10,total-d).toFixed(1)+' NM'
  $('nextHeight').textContent=nextRidge?fmt(nextRidge.height)+' ft MSL':'—'
  const diff=nextRidge&&prof.valid?prof.altitude(nextRidge.at)-nextRidge.height:NaN
  $('nextGap').textContent=nextRidge?(nextRidge.at-d).toFixed(1)+' NM · '+(Number.isFinite(diff)?fmt(Math.abs(diff))+' ft '+(diff>=0?'above':'below'):'no profile'):'No sampled ground'
  $('ridge').classList.toggle('warn',diff<500)
}
new ResizeObserver(()=>{if(map&&prof){map.resize();updateHUD(true);if(follow&&!flat)schedule()}}).observe($('map'))
init().catch(e=>{notice('Preview unavailable. Use a modern WebGL 2 browser.');fail(e)})
