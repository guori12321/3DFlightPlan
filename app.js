import {corridors,blends} from './corridor.mjs?v=corr1'
import {zoneData,zoneOverlay} from './zones.mjs?v=avoid1'
import {alternatives,pairedOffsets,assess,surroundings,scenarioWeather} from './avoidance.mjs?v=corr1'
import {comparisonPanel} from './compare-panel.mjs?v=corr1'
import {setupLanguage} from './i18n.mjs?v=corr1'
import {trackPanel,budget} from './track.mjs?v=avoid1'
import {guideOptions,guideRoutes,guideRoute,climbMargins,mountGuide} from './guide.mjs?v=lang1'
let guide
import {localNotes} from './arrival.mjs?v=arrival2'
const winds=new Map()
let terrainStatus='Sampling terrain',holdTOD=true
import {setupDispatch} from './dispatch.mjs?v=corr1'
import {setupLibrary} from './navtools.mjs?v=arrival2'
import {archerDefaults} from './performance.mjs?v=arrival2'
import {setupBrief} from './brief.mjs?v=arrival2'
import {fuelPlan} from './fuel.mjs?v=plan1'
import {flank,evaluateProximity,groupAlerts,nextAlert} from './proximity.mjs?v=corr1'
import {editor} from './edit-route.mjs?v=bay4'
let routeEditor
import {planRows,levels,stationsFor,compareLevels,rank,weatherFlags} from './suggest.mjs?v=corr1'
import {landmarks,glyphs} from './landmarks.mjs?v=near3'
import {calls} from './radio.mjs?v=arrival2'
import {radioPanel} from './radio-panel.mjs?v=arrival2'
import {pattern,withArrival,withDeparture,demoRunway} from './pattern.mjs?v=corr1'
let drill=null,returnAt=0
import {nearest,tone,tones,readout,sameLayer} from './nearest.mjs?v=corr1'
import {sections} from './sections.mjs?v=avoid1'
import {parse} from './route.mjs'
import {controls, courseAt, wrap, frameQueue, motionQuality} from './camera.mjs?v=north1'
import {drawVolumes,palette} from './volumes.mjs?v=dash1'
import {airPaths,chaseScale,stations,meters,perspective} from './airpath.mjs?v=warn1'
import {drawAircraft} from './aircraft.mjs'
let camera,mode='chase',course=0,airspaceTimer,airspacePopup
import {locationAt,profile,reminders,offset,glide} from './model.mjs?v=arrival2'
let fields,airspace,runways,original,prof,events=[],labels=[],cfg,runwayPairs=[],miniPath=[]
const collection=features=>({type:'FeatureCollection',features})
const line=coordinates=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates}})
async function load(name){
  const res=await fetch('./'+name+'.gz'+(name==='brief'?'?v=arrival2':name==='zones'?'?v=avoid1':''))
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
const radio=radioPanel(at=>{pause();follow=true;seek(at)},pause)
const hideBrief=setupBrief(load,()=>({points,bands:allBands,practice:drill?.code,runways,fields,db,d,prof,cfg,fuel,departureUTC,samples,checked,aircraftName,
  terrainStatus,holdTOD,timedMarks,reports:prep.reports(),winds,
  saveWind:(id,w)=>w?winds.set(id,w):winds.delete(id),
  runwayOptions:!drill&&$('draftNotice').hidden?[...$('join').options].map(o=>o.value):[],
  selectRunway:r=>{$('join').value=r;$('join').onchange()},
  jump:at=>{
    hideBrief();pause();follow=true;seek(at)
    if(chart&&!$('chart').hidden){
      setFollow(true)
      chart.setView(latlon(locationAt(points,d)),Math.max(11,chart.getZoom()),{animate:false})
    }
  },
  draft:(start,end)=>{
    hideBrief();if($('flightPanel').hidden)$('toggle').click()
    chooseMode(true);$('airportFrom').value=start;$('airportTo').value=end
    $('departureTime').value='';updateTime();$('airportFrom').focus()
  }
}),pause,()=>{
  closePane()
  if(!$('radio').hidden)showRadio(false)
  if(innerWidth<=1100)toggleChart(false)
})
let restoreChart=false
function showRadio(open){
  const main=document.querySelector('main')
  if(open){
    if(!total)return
    hideBrief();pause();closePane()
    restoreChart=!$('chart').hidden
    toggleChart(false)
  }else radio.stop()
  $('radio').hidden=!open
  $('atc').setAttribute('aria-expanded',String(open))
  main.classList.toggle('withChart',open||!$('chart').hidden)
  if(open)radio.update(d)
  else if(restoreChart)toggleChart(true)
  map?.resize()
}
$('atc').onclick=()=>showRadio($('radio').hidden)
$('radioClose').onclick=()=>showRadio(false)
let queuedDistance=null
const schedule=frameQueue(tick)
const fullRatio=Math.min(devicePixelRatio,1.6)
const tuneMotion=motionQuality(fullRatio,ratio=>map.setPixelRatio(ratio))
function scrub(distance){
  if(!total)return
  if(playing)pause()
  radio.stop()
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
  radio.update(d)
  const i=points.findLastIndex((v,j)=>v.at<=d&&j<points.length-1)
  const a=points[i],b=points[i+1],f=(d-a.at)/(b.at-a.at)
  const pos=a.p.map((x,k)=>x+(b.p[k]-x)*f)
  course=courseAt(points,d)
  if(!follow||flat||!prof.valid)plane.setLngLat(pos).setRotation(course-90)
  const from=points.findLast(v=>!v.curve&&v.at<=d)||a
  const to=points.find(v=>!v.curve&&v.at>d)
  $('leg').textContent=to?from.id+' → '+to.id:from.id+' · End'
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
  const {pitch,zoom}=camera.state
  const dw=points.find(p=>p.pattern)
  const close=drill?Math.min(1,Math.max(0,(pitch-20)/35)):dw?Math.max(0,Math.min(1,(d-dw.at+2)/2))*Math.max(0,Math.min(1,(pitch-22)/45)):0
  const altitude=prof.altitude(d)
  const valid=prof.valid&&Number.isFinite(altitude)
  if(valid)map.setCenterClampedToGround(false)
  else releaseHeight()
  const offset=chaseScale(pos[1],map.getContainer().clientHeight,map.getVerticalFieldOfView(),close)
  camera.limitZoom(16-offset)
  const scale=Math.max(6,Math.min(16,zoom+offset))
  map.jumpTo({center:pos,bearing:camera.bearing(course),pitch,zoom:scale,...(valid?{elevation:meters(altitude)}:{})})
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
  const tagBoxes=showAir?drawVolumes(volumes,view,project,shownAir,activeClasses,p=>{
    const z=map.queryTerrainElevation(p)
    return Number.isFinite(z)?z/.3048:null
  },flat?'Ground':airMode,route?.avoid??[],$("nearestOnly").checked?accent:null):[]
  placeLabels(view,route,tagBoxes)
  $('belowPlan').hidden=!(airborne&&prof.altitude(d)<sample(center))
  if(!airborne)return
  const {normal,below,unknown,warn}=route
  $('airOutline').setAttribute('d',normal+below+unknown+warn)
  $('airWarn').setAttribute('d',warn)
  $('airPlan').setAttribute('d',normal)
  $('airUnknown').setAttribute('d',unknown)
  $('airConflict').setAttribute('d',below)
  const x=width/2,y=height/2
  $('sight').setAttribute('d',mode==='ahead'&&!camera.northUp?'M'+(x-19)+' '+y+'h12m14 0h12M'+x+' '+(y-5)+'v10':'')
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
  boxes.push([0,0,compact?116:159,compact?82:109],[w-(compact?226:262),0,w,100],[w-130,h-118,w,h],[w-51,0,w,174])
  if(!$('tripBrief').hidden&&$('tripBrief').dataset.view==='dest'){
    const hud=$('aglBox').getBoundingClientRect(),mapBox=$('instruments').getBoundingClientRect()
    boxes.push([hud.left-mapBox.left,hud.top-mapBox.top,hud.right-mapBox.left,hud.bottom-mapBox.top])
  }
  const nearCenter=p=>Math.abs(p[0]-center[0])+Math.abs(p[1]-center[1])
  const all=[...wxPins,...pins,...ridgePins,...labels].map(mark=>({mark,pos:mark.getLngLat().toArray()}))
  all.sort((a,b)=>Number(wxPins.includes(b.mark))-Number(wxPins.includes(a.mark))||nearCenter(a.pos)-nearCenter(b.pos))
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
function updateCompass(){
  const button=$('northUp'),bearing=map.getBearing()
  $('compassNeedle').style.transform='rotate('+(-bearing)+'deg)'
  const active=flat?Math.abs(bearing)<.01:camera.northUp
  if(button.getAttribute('aria-pressed')!==String(active)){
    button.setAttribute('aria-pressed',String(active))
    button.title=active?'Return to aircraft orientation (N)':'North up · match the FAA chart (N)'
  }
  button.disabled=flat&&active
}
let lastAngle,lastPitch,lastMode
function displayView(){
  const locked=follow&&!flat
  const airborne=locked&&prof.valid&&Number.isFinite(prof.altitude(d))
  updateCompass()
  const chase=airborne&&(mode!=='ahead'||camera.northUp)
  const angle=wrap(map.getBearing()-course),pitch=map.getPitch()
  if(chase&&(lastAngle!==angle||lastPitch!==pitch)){
    drawAircraft($('chasePlane'),angle,pitch)
    lastAngle=angle;lastPitch=pitch
  }
  const yaw=Math.round(angle)
  const where=camera.northUp?'North up':yaw===0?'Ahead':Math.abs(yaw)+'° '+(yaw>0?'R':'L')
  const label=locked&&!airborne?'Ground trace only':locked?where+' · '+Math.round(90-pitch)+'° down':flat?'North up':'Free map'
  if($('angles').textContent!==label)$('angles').textContent=label
  const key=locked?mode+airborne+camera.northUp:flat?'flat':'free'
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
    const on=locked&&name===mode&&(!camera.northUp||name==='top')
    $(id).classList.toggle('on',on)
    $(id).setAttribute('aria-pressed',String(on))
  }
  $('overview').classList.toggle('on',!follow&&!flat)
}
function switchCamera(name,keepNorth=false){
  if(!total)return
  clearTimeout(airspaceTimer)
  airspacePopup?.remove()
  closePane()
  if(!keepNorth)camera.setNorthUp(false)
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

  const bounds=new maplibregl.LngLatBounds()
  for(const v of points)bounds.extend(v.p)
  const mobile=innerWidth<1101||innerHeight<650
  const side=45
  const pad=Math.min(map.getContainer().clientHeight*.18,86)
  map.fitBounds(bounds,{padding:{left:side,right:mobile?35:80,top:mobile?65:75,bottom:pad},maxZoom:13,duration:0,pitch:flat?0:30})
}
function selectedRunway(id,control){
  if(control.dataset.airport===id)return control.value
  // O22 uses the same editable runway 17 example for both ends.
  return demoRunway(id)
}
function terminalLegs(next,settings){
  const start=next[0].id,dest=next.at(-1).id
  const out=pairs(start).find(([r])=>r[0]===selectedRunway(start,$('outRunway')))
  const join=pairs(dest).find(([r])=>r[0]===selectedRunway(dest,$('join'))&&['Y','N'].includes(r[3]))
  const outbound=out?withDeparture(next,out,fields[start],settings):next
  return join?withArrival(outbound,join,join[0][3]==='Y'?'R':'L', $('join').dataset.airport===dest?$('entryMode').value:'offset'):outbound
}
function drawGeometry(){
  total=points.at(-1).at
  $('entryRow').hidden=!!drill||!points.find(p=>p.pattern)?.canCross
  if($('entryRow').hidden&&!drill)$('entryMode').value='offset'
  $('error').textContent=''
  for(const m of pins)m.remove()
  pins=[]
  $('stops').replaceChildren()
  allBands=sections(points,airspace)
  selectBands()
  trace=stations(points,Math.max(1,total/4000))
  map.getSource('route').setData(line(trace.map(x=>x.p)))
  points.forEach(({id,p,at,curve,noise,pattern})=>{
    if(curve)return
    const button=document.createElement('button')
    button.textContent=id==='Quiet One · demo'?'Quiet One':id==='Ocala · approx'?'Ocala':id
    if(button.textContent!==id)button.title=id
    if(noise||pattern)button.className='terminal'
    button.onclick=()=>{pause();follow=true;seek(at)}
    $('stops').append(button)
    pins.push(marker('pin',id,p,{offset:[0,-21]}))
  })
}
function preview(practice=null){
  if(!db||!map.getSource('route'))return
  clearComparison()
  try{
    const next=practice===true?[...drill.points]:parse($('route').value,db)
    if(practice!==true){
      drill=null
      original=next.map(v=>v.id).join(' ')
      $('trip').textContent=next[0].id+' → '+next.at(-1).id
      setupField(next)
    }
    hideBrief()
    if(practice!=='edit')routeEditor?.reset()
    $('editRoute').hidden=!!drill
    $('backRoute').hidden=!drill
    document.body.classList.toggle('practice',!!drill)
    prep.resetWeather()
    prep.showZones([])
    prep.showNoise([])
    pause()
    clearTimeout(airspaceTimer)
    airspacePopup?.remove()
    lastMode=null
    follow=true
    if(drill&&document.body.classList.contains('focus'))$('compact').click()
    points=drill?next:terminalLegs(next,readSettings())
    d=0
    drawGeometry()
    plane?.remove()
    plane=marker('plane','✈',points[0].p,{rotationAlignment:'map'})
    refresh()
    if(!document.querySelector('section').hidden)$('toggle').click()
    map.getSource('pattern').setData(collection([]))

    if(chart)refreshChart(practice!=='edit')
    seek(0)
  }catch(e){fail(Error(e.message+(total?' Previous preview unchanged.':'')))}
}
function tick(now){
  if(follow&&!flat)tuneMotion(now)
  camera.advance(now)
  if(playing){
    const next=d+Math.max(0,Math.min(100,now-last))*(prof.valid&&prof.at?prof.at(d).gs:cfg.gs)*(drill?10:Number($('speed').value))/3600000
    const call=radio.stopAt(d,next)
    if(call!=null)pause()
    seek(call??next)
    last=now
    if(d>=total){pause();updateHUD(true)}
    else schedule()
  }else if(queuedDistance!==null)seek(queuedDistance)
  else if(follow&&!flat&&total)positionCamera(locationAt(points,d))
}
$('previewOnly').onclick=()=>preview()
$('reverse').onclick=()=>{$('route').value=$('route').value.trim().split(/\s+/).reverse().join(' ');preview()}
$('slider').oninput=e=>scrub(total*e.target.value/10000)
$('overview').onclick=overview
$('follow').onclick=()=>switchCamera('chase')
$('forward').onclick=()=>switchCamera('ahead')
$('topView').onclick=()=>switchCamera('top',true)
$('northUp').onclick=()=>{
  if(!total)return
  if(!flat)camera.setNorthUp(!camera.northUp)
  if(follow&&!flat)positionCamera(locationAt(points,d))
  else {
    map.jumpTo({bearing:flat?0:camera.bearing(course)})
    updateCompass()
  }
}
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
  if(routeEditor?.active)routeEditor.close()
  clearTimeout(airspaceTimer)
  airspacePopup?.remove()
  radio.stop()
  follow=playing=true
  if(d>=total)d=0
  $('play').textContent='Ⅱ Pause'
  last=performance.now()
  schedule()
}
const nextCycle=Date.parse('2026-12-24T09:01Z')
const nextBCD=Date.now()>=nextCycle
async function init(){
  ;[db,fields,airspace,runways]=await Promise.all(['fixes','airports',nextBCD?'airspace-261224':'airspace','runways'].map(load))
  map=new maplibregl.Map({container:'map',center:[-122,37.8],zoom:8,maxZoom:16,maxPitch:80,pixelRatio:fullRatio,maxTileCacheSize:96,attributionControl:false,
    bounds:[[-122.7,37.25],[-121.7,38.35]],maxBounds:[[-132,17],[-59,56]],
    style:{version:8,glyphs,sources:{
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
  // MapLibre 5.15 opens compact credits when the first source arrives.
  // Collapse once, then leave the native disclosure entirely to the user.
  const credits=$('map').querySelector('details.maplibregl-ctrl-attrib')
  if(credits){
    const initial=new MutationObserver(collapseCredits)
    function collapseCredits(){
      if(!credits.classList.contains('maplibregl-compact-show'))return
      initial.disconnect()
      credits.open=false
      credits.classList.remove('maplibregl-compact-show')
    }
    initial.observe(credits,{attributes:true,attributeFilter:['class']})
    collapseCredits()
  }
  map.on('error',e=>e.sourceId==='landmarks'?$('landmarkNote').hidden=false:notice('Some map data unavailable. Check connection or reload.'))
  map.on('render',drawAirPath)
  map.on('dragstart',unlock)
  map.on('rotate',updateCompass)
  map.on('rotatestart',e=>{
    if(e.originalEvent){camera.setNorthUp(false);unlock()}
  })
  map.once('style.load',()=>{
    notice('');setupLayers()
    const options=guideOptions(location.hash)
    if(options){
      $('route').value=guideRoute(options.via)
      $('usePA').click()
      $('alt').value=5500
      $('timeZone').value='utc'
      $('departureTime').value=options.start==null?'':new Date(options.start).toISOString().slice(0,16)
      updateTime()
    }
    preview()
    if(innerWidth>=1101&&innerHeight>=650)toggleChart(true)
    if(options&&prof?.valid&&points.at(-1)?.id==='O22'){startGuide(options.via);return}
    if(total){
      follow=true;seek(Math.min(total*.25,18.5))
      $('viewHint').hidden=false
      setTimeout(()=>$('viewHint').hidden=true,6000)
    }
  })
}
import {sample,warm} from './height.js?v=air6'
import {envelope} from './model.mjs?v=arrival2'
const airModes=['3D + ground','Ground','3D','Off']
let fitAir=false
$('fitAir').onclick=()=>{
  fitAir=!fitAir
  $('fitAir').setAttribute('aria-pressed',String(fitAir))
  $('fitAir').textContent=fitAir?'Fit terrain':'Fit airspace'
  if(total)plot($('plot'),samples,points,prof,d,total,high,profileRevision,bands,fitAir)
}
let airMode=airModes[0],localAir=[],activeClasses=new Set(),allBands=[],bands=[]
let accent=tones.far,shownAir=[],selected=null,displayFeatures=null
function updateNearest(pos,force=false){
  if(!total||!prof)return
  const only=$('nearestOnly').checked
  const visible=airMode!=='Off'&&activeClasses.size
  const hit=visible&&prof.valid?nearest(airspace,pos,prof.altitude(d),activeClasses):null
  const box=$('nearestBox')
  box.hidden=!visible
  box.title=(only?'Show all enabled layers':'Focus nearest layer')+' · estimated B/C/D only, exclusions not subtracted'
  $('airName').textContent=hit?hit.id+' · '+hit.code+' · EST':'B/C/D · EST'
  $('airDelta').textContent=hit?readout(hit):prof.valid?'No match':'No altitude'
  const color=tone(hit,prof.altitude(d)),changed=color!==accent
  if(changed){
    accent=color
    if(only)for(const id of activeClasses){
      map.setPaintProperty(id,'fill-color',accent)
      map.setPaintProperty(id+'edge','line-color',accent)
    }
  }
  box.style.color=accent
  if(!force&&displayFeatures===localAir&&selected?.rings===hit?.rings){
    if(changed&&only)selectBands()
    return
  }
  selected=hit
  displayFeatures=localAir
  shownAir=!only?localAir:hit?[{...hit.feature,geometry:{type:'Polygon',coordinates:hit.rings}}]:[]
  map.getSource('air').setData(collection(shownAir))
  selectBands()
}
$('nearestBox').onclick=()=>{
  $('nearestOnly').checked=!$('nearestOnly').checked
  showAirspace()
}
$('nearestOnly').onchange=showAirspace
function selectBands(){
  bands=airMode==='Off'?[]:allBands.filter(b=>activeClasses.has(b.id))
  if($('nearestOnly').checked)bands=bands.map(b=>sameLayer(b,selected)?{...b,highlight:accent}:b)
  $('bandInfo').hidden=true
  $('fitAir').hidden=!bands.length
}
function showAirspace(){
  const footprint=(flat&&airMode!=='Off')||airMode==='Ground'||airMode===airModes[0]
  activeClasses=new Set(Object.keys(palette).filter(id=>$(id).checked))
  $('limits').textContent=footprint?'Tap dashed ground outlines for limits · ft MSL':'Footprints hidden · choose Ground for limits'
  if(total&&prof)updateNearest(locationAt(points,d),true)
  else selectBands()
  if(total&&prof)plot($('plot'),samples,points,prof,d,total,high,profileRevision,bands,fitAir)
  $('airMode').textContent='Air · '+(flat&&footprint?'Ground':airMode)
  for(const id of Object.keys(palette)){
    const on=activeClasses.has(id)&&footprint
    for(const layer of [id,id+'halo',id+'edge'])map.setLayoutProperty(layer,'visibility',on?'visible':'none')
    const only=$('nearestOnly').checked
    map.setPaintProperty(id,'fill-color',only?accent:palette[id])
    map.setPaintProperty(id+'edge','line-color',only?accent:palette[id])
    const width=only?3.5:id==='B'?2.8:2
    map.setPaintProperty(id+'edge','line-width',width)
    map.setPaintProperty(id+'halo','line-width',width*1.5)
    map.setPaintProperty(id,'fill-opacity',['case',['==',['get','EXCLUSION'],'1'],0,(airMode==='Ground'||flat) ? .21 : .105])
  }
  airspacePopup?.remove()
  clearTimeout(airspaceTimer)
  map.triggerRepaint()
}
function setupLayers(){
  landmarks(map,$("landmarks"))
  const colors=palette
  for(const id of ['air','ring','pattern','proximity','glideArea','wxPoints'])map.addSource(id,{type:'geojson',data:collection([]),tolerance:.05})
  for(const [id,color] of Object.entries(colors)){
    const filter=['==',['get','CLASS'],id]
    const regular=['all',filter,['!=',['get','EXCLUSION'],'1']]
    map.addLayer({id,type:'fill',source:'air',filter,paint:{'fill-antialias':false,'fill-color':color,'fill-opacity':['case',['==',['get','EXCLUSION'],'1'],0,.105]}},'groundHalo')
    for(const halo of [true,false]){
      const width=id==='B'?2.8:2
      map.addLayer({id:id+(halo?'halo':'edge'),type:'line',source:'air',filter:regular,paint:{
        // Dash lengths scale with stroke width. Keep both passes in phase.
        'line-color':halo?'#0a1c38':color,'line-opacity':halo ? .68 : .95,
        'line-width':width*(halo?1.5:1),'line-dasharray':halo?[4,2]:[6,3]}},'groundHalo')
    }
    $(id).onchange=()=>{
      showAirspace()
      showEvents()
      if(chart)refreshChart()
    }
  }
  map.addLayer({id:'glideArea',type:'fill',source:'glideArea',paint:{'fill-color':'#b6f790','fill-opacity':.095}},'groundHalo')
  map.addLayer({id:'wxPoints',type:'circle',source:'wxPoints',paint:{'circle-radius':8,
    'circle-stroke-color':'#101b2a','circle-stroke-width':2,'circle-color':['get','color']}})
  map.addLayer({id:'proximity',type:'line',source:'proximity',paint:{'line-width':4,'line-color':['case',['==',['get','level'],2],'#ff4f58','#ffb044']}})
  $('airMode').onclick=()=>{
    airMode=flat?(airMode==='Off'?airModes[0]:'Off'):airModes[(airModes.indexOf(airMode)+1)%airModes.length]
    showAirspace()
  }
  showAirspace()
  for(const [id,color] of [['ring','#c3ff8d'],['pattern','#ec4885']])map.addLayer({id,type:'line',source:id,paint:{'line-color':color,'line-width':3,'line-dasharray':id==='ring'?[2,2]:[5,1]}})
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
    if(total&&prof&&!$('nearestOnly').checked)updateNearest(locationAt(points,d))
  }
  visibleAir()
  map.on('moveend',visibleAir)
  $('cues').onchange=()=>{showEvents();if(chart)refreshChart()}
  $('glide').onchange=()=>updateHUD(true)
}
function pairs(id){
  const code=runways[id]?id:'K'+id
  return Object.values(runways[code]||{}).filter(p=>p.length===2).flatMap(([a,b])=>[[a,b],[b,a]]).filter(([a,b])=>[a[1],a[2],b[1],b[2]].every(Number.isFinite))
}
function setupField(next){
  const ids=[...new Set(next.map(p=>p.id).filter(id=>pairs(id).length))]
  const dest=next.at(-1).id
  const start=next[0].id,join=$('join'),out=$('outRunway')
  if(join.dataset.airport!==dest)$('entryMode').value='offset'
  $('columbia').hidden=![start,dest].includes('O22')
  for(const [control,id,arrival] of [[out,start,false],[join,dest,true]]){
    const available=pairs(id).filter(([a])=>Number.isFinite(fields[id])&&(!arrival||['Y','N'].includes(a[3]))&&!(id==='O22'&&!arrival&&a[0]==='11'))
    const saved=selectedRunway(id,control)
    control.dataset.airport=id
    const label=([r,,,side])=>id+' '+r+(arrival?(side==='Y'?' right':' left')+' downwind':
      r==='31R'&&['KRHV','RHV'].includes(id)?' Quiet One':id==='O69'?' straight to 1,500 MSL':' climb out')
    control.replaceChildren(new Option(id+' · Original route',''),...available.map(([a])=>{
      const turf=id==='O22'&&['11','29'].includes(a[0])
      return new Option(label(a)+(turf?(a[0]==='29'?' · turf · avoid Nov–Mar':' · turf'):''),a[0])
    }))
    control.value=available.some(([a])=>a[0]===saved)?saved:''
    control.disabled=!available.length
  }
  $('noiseChoice').hidden=!(['KRHV','RHV'].includes(start)&&out.value==='31R')
  $('petNote').hidden=![start,dest].includes('O69')
  $('endsInfo').textContent=[out,join].some(el=>el.disabled)?'Missing runway or side data · original endpoint retained.':
    !out.value||!join.value?'Select a runway to add legs. No automatic runway outside reviewed examples.':'Preview defaults are editable. Copy keeps only original fixes.'
  $('field').replaceChildren(...ids.map(id=>new Option(id,id)))
  $('field').selectedIndex=ids.length-1
  $('field').onchange=()=>{
    runwayPairs=pairs($('field').value)
    $('runway').replaceChildren(...runwayPairs.map(([r],i)=>new Option(r[0]+({Y:' Right',N:' Left'}[r[3]]||' ?'),i)))
    const index=runwayPairs.findIndex(([r])=>r[0]===($('field').value===dest&&join.value||$('field').value===start&&out.value||demoRunway($('field').value)))
    if(index>=0)$('runway').selectedIndex=index
    $('runway').onchange()
  }
  $('runway').onchange=()=>{
    const r=runwayPairs[$('runway').selectedIndex]?.[0]
    $('side').value=({Y:'R',N:'L'}[r?.[3]]||'')
    $('quiet').hidden=!(['KRHV','RHV'].includes($('field').value)&&r?.[0]==='31R')
    $('side').onchange()
  }
  $('side').onchange=()=>{
    const r=runwayPairs[$('runway').selectedIndex]?.[0],side=$('side').value
    for(const mode of ['departure','arrival','lap'])$(mode).disabled=!r||!side||($('field').value==='O22'&&r[0]==='11'&&mode!=='arrival')
    if(r&&$('field').value==='O22'&&['11','29'].includes(r[0])){
      $('patternInfo').textContent='Turf · 800 ft AFE overrides demo height. No 11 departures. 29 discouraged Nov–Mar.'
      return
    }
    $('patternInfo').textContent=!r?'No paired runway data here.':!side?'Side unavailable · choose a demo side':
      (({Y:'R',N:'L'}[r[3]]===side)?'Snapshot':'Manual demo')+' · '+r[0]+(side==='R'?' right':' left')+' traffic'
  }
  $('field').onchange()
  syncDraft()
}
$('patterns').onclick=()=>{
  if(!total)return
  pause()
  if(document.querySelector('section').hidden)$('toggle').click()
  $('patternPanel').open=true
  const target=drill?$('patternPanel'):!$('draftNotice').hidden?$('plan'):$('routeEnds')
  $('flightPanel').scrollTop+=target.getBoundingClientRect().top-$('flightPanel').getBoundingClientRect().top-58
}
for(const mode of ['departure','arrival','lap'])$(mode).onclick=()=>{
  const pair=runwayPairs[$('runway').selectedIndex]
  const code=$('field').value,field=fields[code]??fields['K'+code]
  if(!pair||!$('side').value||!$('patternHeight').reportValidity())return
  if(!Number.isFinite(field)||!Number($('patternHeight').value)){
    $('patternInfo').textContent='Need field elevation and a demo height.';return
  }
  if(!drill)returnAt=d
  try{drill={...pattern(pair,$('side').value,mode,field,Number($('patternHeight').value),code),code}}
  catch(e){$('patternInfo').textContent=e.message;return}
  $('trip').textContent=code+' '+drill.r+' · '+drill.name+' traffic'
  preview(true)
  switchCamera('top',true)
  if(chart)refreshChart(true)
}
$('backRoute').onclick=()=>{
  const draft=$('route').value
  $('route').value=original
  preview()
  $('route').value=draft
  syncDraft()
  switchCamera('chase')
  seek(Math.min(total,returnAt))
}
function readSettings(){
  const cfg={climbMode:$('climbMode').value}
  for(const el of document.querySelectorAll('#settings input')){
    if(!el.value||!el.checkValidity())el.value=el.defaultValue
    cfg[el.id]=Number(el.value)
  }
  return cfg
}
function refresh(){
  if(!total)return
  guide?.remove();guide=null
  clearTimed()
  hideBrief()
  const prev=cfg
  cfg=readSettings()
  if(drill)cfg.gs=80
  const rebuild=!drill&&points.some(p=>p.gate)&&['climbMode','climbGS','climbRate','tailwind','hot'].some(k=>prev?.[k]!==cfg[k])
  if(rebuild){
    routeEditor?.close()
    pause()
    points=terminalLegs(parse(original,db),cfg)
    drawGeometry()
    d=Math.min(d,total)
    if(chart)refreshChart(true)
  }
  prof=drill?.profile||profile(points,fields,cfg)
  renderTracks()
  prep.refresh()
  $('profile').textContent=!prof.valid?'Profile does not fit · adjust altitude, GS or rate.':(prof.goal==null?'No arrival elevation':('Target '+prof.goal+' ft MSL · TOD '+(total-prof.tod).toFixed(1)+' NM to end'))+' · terrain unchecked'
  radio.reset(calls(points,prof,reminders(points,airspace,prof,cfg.lead),db,drill),d)
  scan()
  if(rebuild)seek(d)
  if(follow&&!flat)schedule()
}
function routeNotes(){
  const ids=drill?[drill.code]:[points[0]?.id,points.at(-1)?.id]
  return [...new Set(ids)].flatMap(id=>localNotes(id,runways))
}
function showEvents(){
  for(const pin of labels)pin.remove()
  labels=[]
  $('list').replaceChildren()
  if(!$('cues').checked)return
  for(const {text,p,wind} of routeNotes()){
    const pin=marker('pin localNote'+(wind?' windNote':''),text,p,{offset:[0,wind?36:19]})
    labels.push(pin)
  }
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
$('settings').onchange=e=>{
  if(e.target.id==='speed')return
  climbUI();clearComparison();refresh();updateHUD(true)
}
function viewEnd(arrival){
  const p=arrival?points.find(v=>v.pattern):points[0]
  if(!p||drill)return
  pause()
  switchCamera('top',true)
  seek(p.at)
  setFollow(true)
  if(chart&&!$('chart').hidden)chart.setView(latlon(p.p),12,{animate:false})
}
$('jumpOut').onclick=()=>viewEnd(false)
$('jumpIn').onclick=()=>viewEnd(true)
for(const el of [$('join'),$('outRunway'),$('entryMode')])el.onchange=()=>{
  preview()
  if(el.value&&!$('error').textContent)viewEnd(el!==$('outRunway'))
}
$('compact').onclick=()=>{
  const compact=document.body.classList.toggle('focus')
  $('compact').textContent=compact?'Expand':'Focus'
  $('compact').setAttribute('aria-pressed',String(compact))
  if(compact){hideBrief();document.querySelector('section').hidden||$('toggle').click();$('mini').hidden=true}
}
$('copy').onclick=async()=>{
  if(!$('route').value.trim())return
  try{await navigator.clipboard.writeText($('route').value.trim());$('copy').textContent='Copied';setTimeout(()=>$('copy').textContent='Copy',1300)}
  catch{ $('route').select() }
}
matchMedia('(max-width:460px)').addEventListener('change',e=>{
  if(e.matches&&document.body.classList.contains('focus'))$('compact').click()
})
function closePane(){
  if(!document.querySelector('section').hidden)$('toggle').click()
}
$('toggle').onclick=()=>{
  hideBrief()
  const pane=document.querySelector('section')
  pane.hidden=!pane.hidden
  if(!pane.hidden&&!$('radio').hidden){restoreChart=false;showRadio(false)}
  if(!pane.hidden&&innerWidth<=1100)toggleChart(false)
  if(!pane.hidden)pane.scrollTop=0
  $('toggle').setAttribute('aria-expanded',String(!pane.hidden))
}
$('hidePlan').onclick=()=>{closePane();$('toggle').focus()}
$('miniToggle').onclick=()=>toggleChart($('chart').hidden)
document.addEventListener('keydown',e=>{
  if(!e.target.closest('input,textarea,select')&&!e.metaKey&&!e.altKey&&!e.ctrlKey){
    if(e.key.toLowerCase()==='n'&&!e.repeat){$('northUp').click();return}
    if(e.key.toLowerCase()==='r'){switchCamera('chase');return}
    if(['+','=','-'].includes(e.key)){camera?.zoom(e.key==='-'?-.45:.45);return}
  }
  if(e.target.closest('input,textarea,select,button,summary')||e.metaKey||e.ctrlKey)return
  if(e.key==='m')$('miniToggle').click()
  if(e.key===' '){e.preventDefault();$('play').click()}
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){pause();seek(Math.max(0,d+(e.key==='ArrowRight'?1:-1)))}
})
let lastHUD=0,prevRing=0,glideLayer
function paintRing(arcs,path){
  const closed=path&&!path.includes(null)
  map.getSource('glideArea').setData(closed?{type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[path]}}:collection([]))
  if(!chart)return
  if(!glideLayer)glideLayer=L.layerGroup().addTo(chart)
  glideLayer.clearLayers()
  const style={color:'#2d713c',weight:2.5,dashArray:'6 4',fillColor:'#a6eb71',fillOpacity:.15,interactive:false}
  if(closed)L.polygon(path.map(latlon),style).addTo(glideLayer)
  else for(const arc of arcs)L.polyline(arc.geometry.coordinates.map(latlon),style).addTo(glideLayer)
}
let preset='172',aircraftName='C172S example'
const aircraftFields=['ratio','glideSpeed','climbRate','climbGS','gs','descentGS','patternGS','fpm','climbBurn','cruiseBurn','descentBurn','taxi']
for(const id of aircraftFields){
  const el=$(id),input=el.cloneNode(false),label=document.createElement('label')
  input.id='custom-'+id;input.value='';input.required=true
  label.textContent=el.parentNode.firstChild.textContent;label.append(input);$('airInputs').append(label)
  el.addEventListener('input',()=>{aircraftName='Edited example';$('airLabel').textContent=aircraftName})
}
for(const key of ['use172','usePA','useCustom'])$(key).onclick=()=>{
  const custom=key==='useCustom',pa=key==='usePA'
  if(custom&&aircraftFields.some(id=>!$('custom-'+id).reportValidity()))return
  for(const id of aircraftFields)$(id).value=custom?$('custom-'+id).value:pa?archerDefaults[id]:$(id).defaultValue
  for(const opt of $('climbMode').options){
    opt.hidden=opt.disabled=opt.value!=='manual'&&(custom||opt.value!==(pa?'archer':'vy'))
  }
  $('climbMode').value=custom?'manual':pa?'archer':'vy'
  $('airDesc').textContent=custom?'Your GS and fuel settings.':pa?
    'PA-28-181 Archer II · Vy 76 KIAS · glide ~8:1 at 76 KIAS · 115 kt cruise GS · 15 / 10.5 / 7.5 GPH examples.':
    'C172S · Vy table · 9:1 at 68 KIAS · 110 kt cruise GS · 9 / 7 GPH cruise / descent.'
  $('hot').value=$('tailwind').value=0
  climbUI()
  preset=custom?'custom':pa?'archer':'172'
  aircraftName=custom?($('airNameInput').value.trim()||'Custom')+' · demo':pa?'PA-28-181 Archer II':'C172S example'
  $('airLabel').textContent=aircraftName
  $('usable').value=''
  $('airNote').textContent='Applied. Set starting usable fuel in Fuel. Verify reserve and POH.'
  fuel=fuelInputs();clearComparison();refresh();updateHUD(true)
}
$('range').onclick=()=>{
  if(document.querySelector('section').hidden)$('toggle').click()
  $('aircraft').open=true
  $('flightPanel').scrollTop=0
}
const fuelInputs=()=>Object.fromEntries([...document.querySelectorAll('#fuelPanel input')].map(e=>[e.id,e.value&&e.checkValidity()?Number(e.value):NaN]))
let fuel=fuelInputs()
let redrawComparison
const language=setupLanguage(()=>{guide?.render();renderTracks();redrawComparison?.()})
const extraMinutes=()=>$('extraMinutes').checkValidity()?$('extraMinutes').valueAsNumber:NaN
const renderTracks=trackPanel(()=>({
  points:drill?[]:points,extra:extraMinutes(),gph:fuel.cruiseBurn,
  estimate:prof&&total?fuelPlan(prof,total,cfg.gs,fuel):null
}),language,loaded=>{
  if(loaded){$('avoidance').checked=true;$('avoidHint').hidden=false}
  clearComparison()
})
$('extraMinutes').oninput=()=>{clearComparison();renderTracks()}
$('fuelPanel').oninput=()=>{fuel=fuelInputs();clearComparison();renderTracks();updateHUD(true)}
function showFuel(){
  const f=fuelPlan(prof,total,cfg.gs,fuel,d)
  const box=$('fuelDetails')
  $('burnTotal').textContent=f?f.burn.toFixed(1)+' gal trip':'check inputs / profile'
  box.classList.toggle('short',f?.margin<0)
  if(!f){box.textContent='Estimate unavailable.';return}
  const gal=n=>n.toFixed(1)
  box.textContent=Math.round(f.minutes)+' min airborne · '+gal(f.used)+' gal used at cursor\nTaxi '+gal(fuel.taxi)+' · climb '+gal(f.climb)+' · cruise '+gal(f.cruise)+' · descent '+gal(f.descent)+'\nTrip + reserve: '+gal(f.required)+' gal ('+gal(f.reserve)+' reserve)\n'+
    (f.margin==null?'Enter usable fuel to estimate remaining.':(f.landing<0?'Trip short by '+gal(-f.landing):'Landing '+gal(f.landing))+' gal · '+(f.margin<0?'reserve short by ':'above reserve ')+gal(Math.abs(f.margin))+' gal')
}
function updateHUD(force=false){
  if(!total||!prof)return
  const now=performance.now()
  if(!force&&playing&&now-lastHUD<120)return
  lastHUD=now
  const pos=locationAt(points,d),alt=prof.altitude(d),ground=sample(pos)
  updateNearest(pos)
  showFuel()
  const alert=nextAlert(samples,d)
  $('alert').textContent=alert?(alert.at-d>.1?(alert.at-d).toFixed(1)+' NM · ':'Now · ')+alert.label+' ↗':baseAlert
  $('alert').classList.toggle('critical',alert?.level===2)
  $('alert').classList.toggle('caution',alert?.level===1)
  const msl=prof.valid?Math.round(alt):'—'
  const leg=points.find(v=>!v.curve&&v.at>d)||points.at(-1)
  const stage=prof.valid&&prof.at?prof.at(d):null
  const pace=stage?stage.phase+' · '+(stage.ias?Math.round(stage.ias)+' KIAS · ':'')+Math.round(stage.gs)+' kt GS':cfg.gs+' kt GS'
  $('stats').textContent=prof.valid?msl+' ft MSL · '+pace+' · '+Math.round(stage?.minutes??d/cfg.gs*60)+' min · '+(leg.at-d).toFixed(1)+' NM to '+leg.id:'Profile unavailable · check Flight plan'
  if(stage&&departureUTC!=null)$('stats').textContent+=' · '+stamp(departureUTC+stage.minutes*60000).slice(-6)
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
    if(path||src.hasRing){src.setData(collection(arcs));paintRing(arcs,path)}
    src.hasRing=!!path
    $('range').textContent=aircraftName+' · '+(!$('glide').checked?'Glide off':!prof.valid?'Glide off · invalid profile':!Number.isFinite(h)?'Glide · DEM unavailable':'Glide '+cfg.ratio+':1 · '+cfg.glideSpeed+' KIAS · '+(path?(path.includes(null)?'partial · DEM gaps':'estimate · no obstacles'):'below reserve'))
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
  if(open&&innerWidth<=1100)hideBrief()
  if(open&&!$('radio').hidden){restoreChart=false;showRadio(false)}
  $('chart').hidden=!open
  $('miniToggle').setAttribute('aria-expanded',String(open))
  document.querySelector('main').classList.toggle('withChart',open)
  if(map)map.resize()
  if(!open){routeEditor?.close();return}
  if(innerWidth<=1100)closePane()
  if(!window.L){
    toggleChart(false);$('mini').hidden=false;updateHUD(true)
    notice('Sectional library unavailable · route sketch only');return
  }
  if(!chart){
    chart=L.map('sectional',{minZoom:3,maxZoom:15,zoomSnap:.25})
    overlay=L.layerGroup().addTo(chart)
    prep.chartReady()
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
    routeEditor=editor(chart,()=>({points,trace,original}), (text,index)=>{
      parse(text,db)
      $('route').value=text
      preview('edit')
      follow=true
      seek(points[Math.min(points.length-1,index+points.filter(p=>p.noise).length)].at)
    },path=>map.getSource('pattern').setData(path?line(path):collection([])),()=>{
      pause();setFollow(false);closePane()
    })
    chart.on('dragstart',()=>setFollow(false))
    chart.on('click',e=>{
      if(routeEditor.active)return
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
  chart.invalidateSize();refreshChart(!lockChart);updateHUD(true)
  if(lockChart&&dot)chart.setView(dot.getLatLng(),12,{animate:false})
}
function refreshChart(fit=false){
  if(!points.length)return
  overlay.clearLayers()
  chartPath=L.polyline(trace.map(v=>latlon(v.p)),{color:'#022c48',weight:7,interactive:false}).addTo(overlay)
  L.polyline(chartPath.getLatLngs(),{color:'#00ebea',weight:3,interactive:false}).addTo(overlay)
  for(const {level,path} of danger.lines)L.polyline(path.map(latlon),{color:level===2?'#ff4f58':'#ffad33',weight:4,interactive:false}).addTo(overlay)
  for(const v of points){
    if(v.curve)continue
    const node=document.createElement('span');node.textContent=v.id
    L.circleMarker(latlon(v.p),{radius:4,color:'#092a3e',fillColor:'#fff',fillOpacity:1}).bindTooltip(node,{permanent:drill?['Crosswind','Base','Final'].includes(v.id):!v.noise&&(!v.pattern||v===points.at(-1)),direction:'right',className:'chartFix'}).addTo(overlay)
  }
  if($('cues').checked)for(const {text,p,wind} of routeNotes()){
    L.circleMarker(latlon(p),{radius:6,weight:2,color:'#352918',fillColor:wind?'#ffa58c':'#ffe093',fillOpacity:1})
      .bindTooltip(node('span',text)).addTo(overlay)
  }
  for(const e of events)if($('cues').checked&&(!$(e.kind)||$(e.kind).checked)){
    const node=document.createElement('span');node.textContent=e.label
    L.circleMarker(latlon(locationAt(points,e.at)),{radius:5,color:'#532b00',fillColor:'#ffb849',fillOpacity:1}).bindTooltip(node).addTo(overlay)
  }
  for(const m of timedMarks){
    if(!m.level)continue
    const tip=node('span','WX · '+m.detail)
    const color=wxColor(m)
    L.circleMarker(latlon(m.pos),{radius:8,weight:2,color:'#121b28',fillColor:color,fillOpacity:1})
      .bindTooltip(tip).addTo(overlay)
  }
  dot=L.circleMarker(latlon(locationAt(points,Math.min(d,total))),{radius:8,color:'#10253b',fillColor:'#ffcc37',fillOpacity:1}).addTo(overlay)
  if(fit)$('fitChart').click()
}
function setFollow(on){
  lockChart=on
  $('lock').setAttribute('aria-pressed',String(on))
}
$('fitChart').onclick=()=>{setFollow(false);chart.fitBounds(chartPath.getBounds(),{padding:[25,30],maxZoom:12,animate:false})}
$('lock').onclick=()=>{setFollow(!lockChart);if(lockChart)chart.setView(dot.getLatLng(),11)}
$('closeChart').onclick=()=>{toggleChart(false);$('miniToggle').focus()}
import {nearCases,terrainWarnings,bravo,parseIce,iceWarnings} from './risk.mjs?v=arrival2'
let danger={events:[],lines:[]},baseAlert="",flankMissing=false
let epoch=0,profileRevision=0, samples=[],ice=[],checked=false,risks=[]
async function scan(){
  const token=++epoch
  const track=stations(points,Math.max(.1,total/20000))
  const xs=track.map(s=>s.p[0]),ys=track.map(s=>s.p[1])
  const w=Math.min(...xs)-.1,e=Math.max(...xs)+.1,south=Math.min(...ys)-.1,north=Math.max(...ys)+.1
  const nearbyAir=airspace.filter(({properties:{bounds:[x,y,X,Y]}})=>X>=w&&x<=e&&Y>=south&&y<=north)
  samples=track;checked=false;flankMissing=false
  publishRisks()
  // No remote DEM beyond 500 NM. Airspace is checked independently.
  if(!prof.valid||total>500){
    if(prof.valid)for(const s of track){
      s.alerts=evaluateProximity(s,prof.altitude(s.at),total,nearbyAir)
      s.level=s.alerts[0]?.level
    }
    if(total>500){profileRevision++;publishRisks();return}
  }
  for(let i=0;i<track.length;i+=48){
    if(token!==epoch)return
    const group=track.slice(i,i+48)
    const sides=group.map((s,j)=>flank(track,i+j))
    await Promise.all([...group.map(s=>s.p),...sides.flat()].map(p=>warm(p,0)))
    if(token!==epoch)return
    for(const [j,s] of group.entries()){
      s.height=sample(s.p)
      const heights=sides[j].map(sample).filter(Number.isFinite)
      if(heights.length<4)flankMissing=true
      s.nearby=heights.length?Math.max(...heights):NaN
      s.alerts=evaluateProximity(s,prof.valid?prof.altitude(s.at):NaN,total,nearbyAir)
      s.level=s.alerts[0]?.level
    }
    profileRevision++
  }
  if(token!==epoch)return
  checked=true;publishRisks();updateHUD(true);map.triggerRepaint()
}
function publishRisks(){
  updateSummits()
  const {out,missing}=terrainWarnings(samples,prof,total)
  const incomplete=missing||flankMissing||!checked||!prof.valid
  const checks=reminders(points,airspace,prof,cfg.lead).filter(e=>e.kind!=='TOD'||(!incomplete&&!out.length))
  danger=groupAlerts(samples)
  map.getSource('proximity').setData(collection(danger.lines.map(({path,level})=>({...line(path),properties:{level}}))))
  risks=[...danger.events,...bravo(points,airspace,prof,cfg.lead),...nearCases(samples),...iceWarnings(points,ice,prof)]
  if($('freeze').value&&$('freeze').checkValidity()&&prof.valid){
    const start=samples.find(s=>prof.altitude(s.at)>=Number($('freeze').value))
    if(start)risks.push({kind:'WX',at:start.at,label:'Freezing level?',detail:'At/above user-entered level. Check moisture, temperature, PIREPs and icing forecasts.'})
  }
  const b=checks.filter(e=>e.kind==='B')
  const gate=points.find(v=>v.gate)
  const reason=prof.unsupported?'Vy table: sea level to 12,000 ft only · use manual':gate&&prof.altitude(gate.at)<gate.gate?'Climb gate not met · check altitude & rates':
    cfg.alt<Math.max(fields[points[0].id]??0,prof.goal??0)?'Cruise below field or target · edit profile':'Climb and descent do not fit · edit profile'
  const warning=!prof.valid?reason:out.length?out.length+' low/negative terrain margins':total>500?'DEM off >500 NM':incomplete?'Terrain incomplete':danger.events.length?danger.events.length+' proximity flags':'Sampled only · no obstacles'
  const items=[...risks,...b].sort((a,b)=>a.at-b.at)
  baseAlert=warning+(b.length?' · B review':'')+(ice.length?' · ICE snapshot':' · icing unchecked')+' ↗'
  $('alert').textContent=baseAlert
  $('alert').classList.toggle('danger',!prof.valid)
  $('riskCount').textContent=items.length+' flags'
  $('riskList').replaceChildren(document.createTextNode(warning+'. Amber ≤500 ft / 0.5 NM · red ≤100 ft / 0.1 NM. First and last 0.6 NM: terrain only if >30 ft below centerline DEM. Negative side gap = higher terrain nearby. No alerts ≠ safe.'))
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
  if(!drill&&!incomplete&&!out.length&&prof.top>0)checks.push({at:prof.top,label:'TOC · plan',kind:'TOC'})
  terrainStatus=warning
  holdTOD=incomplete||out.length>0
  phaseCard(holdTOD)
  events=[...checks,...risks.filter(e=>e.kind!=='PROX'),...out].sort((a,b)=>a.at-b.at)
  if(drill)$('profile').textContent=drill.code+' · '+drill.name+' '+drill.r+' · '+drill.afe+' ft AFE demo'
  else if(!prof.valid)$('profile').textContent=reason+' · TOD & glide off'
  else if(incomplete||out.length)$('profile').textContent=warning+' · TOD withheld'
  else $('profile').textContent=prof.goal==null?'No destination elevation':('Target '+prof.goal+' ft MSL · TOD '+(total-prof.tod).toFixed(1)+' NM to end · verify independently')
  guide?.render()
  showEvents()
  if(chart)refreshChart()
}
$('alert').onclick=()=>{
  if(document.querySelector('section').hidden)$('toggle').click()
  $('riskPanel').open=true
  $('riskPanel').scrollIntoView({block:'nearest'})
}
$('freeze').onchange=()=>{clearComparison();if(total)publishRisks()}
$('iceFile').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  clearComparison()
  ice=[]
  try{
    if(file.size>2000000)throw Error('File too large')
    ice=parseIce(JSON.parse(await file.text()))
    $('iceStatus').textContent='User snapshot · '+ice.length+' polygons · '+ice[0].properties.validTime+' · not live. Check validity!'
  }catch(err){$('iceStatus').textContent='Not loaded: '+err.message}
  clearComparison()
  if(total)publishRisks()
}
let compareJob=0
function clearComparison(){
  redrawComparison=null
  compareJob++
  forecastJob?.abort()
  $('results').replaceChildren()
  $('compare').disabled=false
}
function syncDraft(){
  const draft=$('route').value.trim().toUpperCase().split(/\s+/).filter(x=>x!=='DCT').join(' ')
  const dirty=!!original&&original!==draft
  $('draftNotice').hidden=!dirty
  $('routeEnds').inert=dirty
  $('patternPanel').inert=dirty&&!drill
  for(const el of [$('outRunway'),$('join')])el.disabled=dirty||el.options.length<2
  $('jumpOut').disabled=dirty||!$('outRunway').value
  $('jumpIn').disabled=dirty||!$('join').value
}
$('route').oninput=()=>{guide?.remove();guide=null;clearComparison();syncDraft()}
$('useReports').onchange=clearComparison
$('avoidance').onchange=()=>{clearComparison();$('avoidHint').hidden=!$('avoidance').checked}
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el}
import {loadForecasts,timedWeather,stamp} from './forecast.mjs?v=arrival2'
let forecastJob,wxPins=[],timedMarks=[],departureUTC=null
function takeoff(){
  const t=$('departureTime').value
  return t?Date.parse(t+($('timeZone').value==='utc'?'Z':'')):null
}
function updateTime(){
  guide?.remove();guide=null
  clearComparison()
  const t=takeoff()
  if(departureUTC!==null&&t!==departureUTC){clearTimed();if(chart)refreshChart();updateHUD(true)}
  const zone=$('timeZone').value==='utc'?'UTC':Intl.DateTimeFormat().resolvedOptions().timeZone
  $('timeHint').textContent=zone+(Number.isFinite(t)?' · '+stamp(t):' · set time for hourly forecasts')
  $('wxMode').textContent=t==null?'Check nearby station reports':'Check surface forecast at each ETA'
  $('wxPrivacy').textContent=t==null?'Up to 7 station IDs sent to NWS. Not a forecast.':'Sends rounded route samples (0.01°) to NWS on Plan. No winds aloft or flight-level forecast.'
}
function clearTimed(){
  for(const pin of wxPins)pin.remove()
  wxPins=[];timedMarks=[];departureUTC=null
  map?.getSource('wxPoints')?.setData(collection([]))
  $('wxAlong').replaceChildren()
  $('wx').textContent='WX'
}
const wxColor=m=>m.level<0?'#97a2b3':m.level===2?'#ff4753':'#ffad33'
function useTimed(row,t){
  clearTimed()
  if(t==null||!prof.valid)return
  departureUTC=t
  const panel=$('wxAlong')
  timedMarks=row.wx.marks??[]
  const flags=timedMarks.filter(m=>m.level!==0)
  map.getSource('wxPoints').setData(collection(flags.map(m=>({type:'Feature',
    geometry:{type:'Point',coordinates:m.pos},properties:{color:wxColor(m)}}))))
  $('wx').textContent='WX'+(flags.length?' · '+flags.length:'')
  panel.append(node('b','In view · '+stamp(t)+' → '+stamp(t+prof.at(total).minutes*60000)))
  panel.append(node('p',timedMarks.length?'NWS hourly surface forecast · sampled at ETA. Red: storms, winter or visibility. Amber: wind or precipitation. Gray: unknown. Not a briefing.':'Hourly forecasts off.'))
  for(const m of timedMarks){
    const button=node('button',m.at.toFixed(1)+' NM · '+m.detail)
    button.className='forecast severity'+m.level
    button.onclick=()=>{$('dispatch').close();pause();closePane();follow=true;seek(m.at)}
    panel.append(button)
    if(!m.level)continue
    const pin=marker('pin wxMarker severity'+m.level,'WX · '+m.summary,m.pos,{offset:[0,-29]})
    pin.getElement().title=m.detail
    pin.getElement().onclick=()=>{$('wx').click();button.scrollIntoView({block:'nearest'})}
    wxPins.push(pin)
  }
  if(chart)refreshChart()
  updateHUD(true)
}
for(const id of ['departureTime','timeZone'])$(id).oninput=updateTime
updateTime()
let plannerMode='route'
function chooseMode(pair){
  clearComparison()
  plannerMode=pair?'airports':'route'
  $('ownRoute').setAttribute('aria-pressed',!pair)
  $('twoFields').setAttribute('aria-pressed',pair)
  $('ownInputs').hidden=$('route').disabled=pair
  $('pairInputs').hidden=$('airportFrom').disabled=$('airportTo').disabled=!pair
  $('planHint').textContent=pair?'Compare direct and offset routes · 10–250 NM.':'Keep your fixes. Compare cruise levels on this route.'
  $('compare').textContent=pair?'Build flight plans':'Plan my route'
  if(pair){
    $('avoidance').checked=true
    $('avoidHint').hidden=false
    const ids=$('route').value.trim().split(/\s+/)
    $('airportFrom').value=ids[0]
    $('airportTo').value=ids.at(-1)
  }
}
setupLibrary(()=>db,text=>{
  chooseMode(false)
  $('route').value=text
  $('error').textContent=''
  syncDraft()
})
$('ownRoute').onclick=()=>chooseMode(false)
$('twoFields').onclick=()=>chooseMode(true)
for(const id of ['airportFrom','airportTo','levelFamily'])$(id).oninput=clearComparison
function climbUI(){
  const vy=$('climbMode').value==='vy',archer=$('climbMode').value==='archer'
  for(const id of ['climbRate','climbGS'])$(id).parentElement.hidden=vy||archer
  $('climbBurn').parentElement.hidden=vy
  $('tailwind').parentElement.hidden=!vy&&!archer
  $('hot').parentElement.hidden=!vy
  $('archerNote').hidden=!archer
  $('vyNote').hidden=!vy
}
climbUI()
function climbSummary(p){
  if(!p.climb)return 'No climb modeled'
  const first=p.at(0),last=p.climb.at(p.top)
  const speed=p.climb.poh?'Vy '+Math.round(first.ias)+(Math.round(last.ias)===Math.round(first.ias)?'':' → '+Math.round(last.ias))+' KIAS':Math.round(first.gs)+' kt GS'
  return speed+' · '+Math.round((p.altitude(p.top)-p.altitude(0))/p.climb.minutes)+' fpm avg'
}
function phaseCard(hold){
  const card=$('phaseCard')
  card.hidden=!!drill||!prof.valid
  if(card.hidden)return
  const trip=prof.at(total)
  const line=(title,text)=>{const el=node('div','');el.append(node('b',title),node('span',text));return el}
  card.replaceChildren(line('In view',points[0].id+' → '+points.at(-1).id+' · '+Math.round(trip.minutes)+' min'),
    line('Climb',climbSummary(prof)),line('Cruise',fmt(cfg.alt)+' ft · '+cfg.gs+' kt GS'),
    line('Descent',prof.tod==null?'No target':cfg.descentGS+' kt GS · '+cfg.fpm+' fpm'))
  const links=node('div','')
  for(const [label,dist] of [['TOC',prof.top],['TOD',prof.tod]]){
    if(dist==null||dist<=0||dist>=total)continue
    const btn=node('button',label+(hold?' · withheld':' · '+dist.toFixed(1)+' NM'))
    btn.disabled=hold
    btn.onclick=()=>{pause();closePane();follow=true;seek(dist)}
    links.append(btn)
  }
  card.append(links,node('small',hold?'Check terrain in Risk review.':'Distances from departure · simulated, no takeoff roll.'))
}
$('plan').onsubmit=async e=>{
  e.preventDefault()
  if(!db||!map?.getSource('route')){ $('results').textContent='Still loading. Try again in a moment.';return }
  pause()
  clearComparison()
  const job=compareJob,active=()=>job===compareJob,results=$('results')
  $('compare').disabled=true
  try{
    $('error').textContent=''
    const text=plannerMode==='route'?$('route').value:$('airportFrom').value.trim()+' '+$('airportTo').value.trim()
    const combined=$('avoidance').checked
    const rows=planRows(text,plannerMode,db,fields)
    for(const input of document.querySelectorAll('#settings input,#fuelPanel input')){
      if(input.parentElement.hidden)continue
      if((input.id!=='usable'&&!input.value)||!input.checkValidity())throw Error('Check Flight profile and Fuel inputs.')
    }
    const extra=extraMinutes()
    if(!Number.isFinite(extra))throw Error('Use 0–180 whole extra minutes.')
    const settings=readSettings(),alts=levels(settings,$('levelFamily').value)
    for(const row of rows){
      row.points=terminalLegs(row.points,settings)
      row.nm=row.points.at(-1).at
      if(row.nm>500)throw Error('Over 500 NM with terminal legs. Split the trip.')
    }
    const departure=takeoff(),timed=departure!=null,weather=$('useReports').checked
    if(timed&&(!Number.isFinite(departure)||departure<Date.now()-60000))throw Error('Choose a future takeoff or clear the time for current reports.')
    const measured=[]
    let count=0
    const evaluate=async row=>{
      const profiles=await compareLevels(row,settings,alts,fields,airspace,warm,sample,active,fuel,combined)
      count+=profiles.length
      return combined?profiles.filter(r=>r.valid&&r.estimate).map(r=>assess(r,settings,fuel,extra,ice,
        $('freeze').value&&$('freeze').checkValidity()?Number($('freeze').value):null)):profiles
    }
    let context
    if(combined){
      results.textContent='Scanning base route…'
      const [airports,zones]=await Promise.all([load('brief').then(data=>data.airports).catch(()=>null),zoneData(load,departure)])
      if(!active())return
      zones.bcd=nextBCD?'24 Dec 2026':'29 Oct 2026'
      if(!nextBCD&&(departure??Date.now())>=nextCycle)zones.valid=false
      context={items:prep.annotations(),runways,airports,zones,db,fields,logs:renderTracks.logs()}
      const base=rows[0]
      context.runway=selectedRunway(base.points[0].id,$('outRunway'))
      Object.assign(base,surroundings(base.points,context))
      measured.push(...await evaluate(base))
      if(!active())return
      const offsets=alternatives(base,measured,db)
      const pairs=plannerMode==='route'?pairedOffsets(base,offsets,db):[]
      results.textContent='Searching terrain corridors…'
      const search=await corridors(base,db,warm,sample,active)
      if(!active())return
      context.incomplete=search.incomplete
      const refined=blends(base,offsets,pairs,search.out,db)
      for(const row of [...offsets,...pairs,...search.out,...refined]){
        if(rows.some(v=>v.route===row.route))continue
        row.points=terminalLegs(row.points,settings)
        row.nm=row.points.at(-1).at
        if(row.nm<=500)rows.push(row)
      }
      for(const row of rows.slice(1))Object.assign(row,surroundings(row.points,context))
    }
    const ids=timed?[]:stationsFor(rows,db,fields),obs=new Map()
    // Baseline profiles predate station selection for the entire comparison.
    if(combined&&!timed)for(const r of measured){r.wx=rows[0].wx;r.gaps=rows[0].gaps}
    const reports=weather&&!timed?Promise.all(ids.map(async id=>{
      try{
        const res=await fetch('https://api.weather.gov/stations/'+id+'/observations/latest',{signal:AbortSignal.timeout(8500)})
        if(res.ok)obs.set(id,(await res.json()).properties)
      }catch{/* Missing reports are explicit review flags. */}
    })):Promise.resolve()
    for(const [i,row] of rows.entries()){
      if(combined&&!i)continue
      if(!active())return
      results.textContent='Checking '+(i+1)+' / '+rows.length+' · terrain & airspace…'
      measured.push(...await evaluate(row))
    }
    if(!active())return
    if(timed){
      forecastJob=new AbortController()
      const timeout=AbortSignal.timeout(24000)
      results.textContent='Matching hourly forecasts to flight times…'
      const grids=weather?await loadForecasts(rows,AbortSignal.any([forecastJob.signal,timeout]),(n,count)=>{
        if(active())results.textContent='Checking NWS surface forecasts · '+n+' / '+count
      }):null
      if(!active())return
      for(const r of measured)if(r.valid){
        r.checkpoints=rows.find(v=>v.route===r.route).checkpoints
        r.forecast=grids?(combined?scenarioWeather:timedWeather)(r,grids,departure):{issues:[],missing:true,notes:[]}
      }
    }else{
      results.textContent='Checking station reports…'
      await reports
    }
    if(!active())return
    if(!combined&&extra)for(const r of measured)r.detour=budget(r.estimate,extra,fuel.cruiseBurn)
    const ranked=combined?measured.map(r=>({...r,wx:r.forecast??weatherFlags(r,obs)})):rank(measured.filter(r=>r.valid),obs)
    if(!ranked.length)throw Error('No level fits the climb, descent and runway gates. Check the profile, cruise filter or trip length.')
    function review(r){
      chooseMode(false)
      $('alt').value=r.alt
      if(combined)$('fpm').value=r.fpm
      $('route').value=r.route
      $('flightPanel').scrollTop=0
      preview()
      if(total&&!$('error').textContent){
        overview()
        if(combined){
          prep.showZones(zoneOverlay(r))
          prep.showNoise(r.polygons)
        }
        useTimed(r,departure)
      }
    }
    if(combined){
      const root=node('div','')
      results.replaceChildren(root)
      redrawComparison=comparisonPanel(root,{rows,profiles:ranked,logs:context.logs,language,review,
        weather,departure,zones:context.zones,count,areas:context.items.length,runway:context.runway,incomplete:context.incomplete})
      results.scrollIntoView({block:'start'})
      return
    }
    const seen=new Set()
    const options=ranked.filter(r=>{
      if(plannerMode==='route')return true
      if(seen.has(r.route))return false
      seen.add(r.route);return true
    })
    results.replaceChildren(node('b',measured.length+' profiles checked · '+(plannerMode==='route'?'fixes kept':'best fit per route')))
    results.append(node('small','Drafts only · verify magnetic course, VFR altitude and cloud clearance per leg. Min gap: center and ±0.25 / 0.5 NM, excluding first & last 2 NM. No obstacles, TFR or winds aloft. '+(!weather?'WX off.':timed?'NWS hourly surface forecasts only.':'Nearby stations may substitute.')))
    if(options.every(r=>r.cautions.length))results.append(node('strong','All drafts have flags or gaps. No recommendation.'))
    for(const r of options){
      const card=node('article','')
      const title=node('b',fmt(r.alt)+' ft MSL · '+r.nm.toFixed(1)+' NM · '+r.label)
      card.append(title,node('code',r.route),node('div',climbSummary(r.p)))
      if(!r.missing&&r.low>=500&&!r.negative)card.append(node('div','TOC '+r.p.top.toFixed(1)+' · TOD '+r.p.tod.toFixed(1)+' NM from start'))
      const estimate=r.estimate
      if(estimate)card.append(node('div',Math.round(estimate.minutes)+' min · '+estimate.burn.toFixed(1)+' gal trip · '+estimate.required.toFixed(1)+' incl. reserve'+(estimate.margin<0?' · SHORT':'')))
      if(r.detour){
        const b=r.detour
        const line=node(b.margin<0?'strong':'div','+'+extra+' min · '+Math.round(b.minutes)+' min total · '+b.required.toFixed(1)+' gal incl. reserve'+(b.margin<0?' · SHORT':'')+(timed?' · ETA '+stamp(departure+b.minutes*60000):''))
        card.append(line)
      }
      card.append(node('div','Peak '+fmt(r.peak)+' ft MSL · min gap '+(r.valid?fmt(r.low):'—')+' ft'))
      card.append(node('div','B/C/D: '+([...new Set(r.entries.map(e=>e.label.split(' · ').at(-1)))].join(', ')||'none modeled')))
      if(timed)card.append(node('div','ETA '+stamp(departure+r.p.at(r.nm).minutes*60000)))
      if(r.cautions.length)card.append(node('strong',r.cautions.join(' · ')))
      if($('useReports').checked){
        const details=node('details','')
        details.append(node('summary',(timed?'Forecast at ETA · ':'Station reports · ')+(r.wx.notes.length||'none')))
        for(const note of r.wx.notes)details.append(node('p',note))
        card.append(details)
      }
      const button=node('button','Review in 3D · '+fmt(r.alt)+' ft')
      button.onclick=()=>review(r)
      card.append(button);results.append(card)
    }
    results.scrollIntoView({block:'start'})
  }catch(e){if(active())results.textContent=e.message}
  finally{if(active())$('compare').disabled=false}
}
import {plot,position,highest,summits,fmt} from './terrain.mjs?v=dash1'
let high=null,ridgePins=[],nextRidge=null


function jumpToHill(hill){
  if(!hill)return
  closePane();pause();flat=false;follow=true;$('flat').textContent='2D'
  seek(hill.at)
}
$('peak').onclick=()=>jumpToHill(high)
$('ridge').onclick=()=>jumpToHill(nextRidge)
for(const id of ['higher','lower'])$(id).onclick=()=>{
  clearComparison()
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
  $('cruise').textContent=drill?drill.r+' · '+drill.name:'CRZ '+fmt(cfg.alt)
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
const prep=setupDispatch(load,()=>({map,chart,points,prof,cfg,fields,total,d,fuel,db,preset,aircraftName,time:takeoff(),pause,
  annotationsChanged:clearComparison,
  showMap(){closePane();hideBrief()},
  jump(at){closePane();hideBrief();follow=true;seek(at)}
}))
init().catch(e=>{notice('Preview unavailable. Use a modern WebGL 2 browser.');fail(e)})


matchMedia('(max-width:1100px)').addEventListener('change',e=>{
  if(e.matches&&guide&&!$('tripBrief').hidden&&$('tripBrief').dataset.view==='guide')toggleChart(false)
})
function startGuide(initialVia){
  let via=initialVia
  // Use the same 0.1 NM stations and four flank offsets as scan(). Only
  // the common departure window needs sampling for the other examples.
  let comparisons=[]
  async function compareClimbs(){
    const current=prof
    const rows=guideRoutes.map(id=>{
      const route=terminalLegs(parse(guideRoute(id),db),cfg)
      const path=profile(route,fields,cfg)
      const track=stations(route,.1).filter(v=>v.at<10.2)
      const segment=track.map((v,i)=>({...v,sides:flank(track,i)})).filter(s=>s.at>=5&&s.at<=10)
      return {via:id,segment,path}
    })
    comparisons=rows.map(({via})=>({via}))
    await Promise.all(rows.flatMap(row=>row.segment.flatMap(s=>[s.p,...s.sides].map(p=>warm(p,0)))))
    if(guide!==instance||prof!==current)return
    comparisons=rows.map(({via,path,segment})=>{
      for(const s of segment){
        s.height=sample(s.p)
        s.nearby=Math.max(...s.sides.map(sample))
      }
      return {via,margins:climbMargins(segment,path)}
    })
    instance.render(d===5&&follow&&!playing)
  }
  const start=takeoff()
  const brief=$('openBrief'),normalBrief=brief.onclick
  brief.onclick=()=>{
    if($('tripBrief').dataset.view==='guide')hideBrief()
    normalBrief()
  }
  function resetClock(){
    useTimed({wx:{marks:[]}},start)
    updateHUD(true)
  }
  resetClock()
  const instance=mountGuide({language,
    initialVia,
    state:()=>({via,comparisons,points,prof,cfg,db,total,fuel,runways,bands:allBands,holdTOD,checked,start,marks:timedMarks,
      terminalAlerts:checked?danger.events.filter(e=>(e.at<2||e.at>total-2)&&/^(Side terrain|Terrain) /.test(e.label)).map(e=>{
        const point=samples.find(p=>p.at===e.at)
        return {...e,gap:prof.altitude(e.at)-(e.label.startsWith('Side')?point.nearby:point.height)}
      }):[],
      incomplete:flankMissing||!checked||samples.some(p=>!Number.isFinite(p.height)),
      terrain:events.filter(e=>e.kind==='TERRAIN').map(e=>{
        const sample=samples.find(p=>p.at===e.at)
        return {at:e.at,gap:prof.altitude(e.at)-sample.height}
      })}),
    hide:hideBrief,
    prepare(){
      hideBrief();closePane();pause()
      if(!$('radio').hidden)showRadio(false)
      if(innerWidth<=1100)toggleChart(false)
    },
    jump(at,top){
      pause();switchCamera(top?'top':'chase',true)
      seek(at)
      if(chart&&!$('chart').hidden){
        setFollow(true)
        chart.setView(latlon(locationAt(points,at)),top?12:10,{animate:false})
      }
    },
    change(id,nextVia){
      guide=null
      via=nextVia
      $('route').value=guideRoute(via)
      const hash=new URLSearchParams(location.hash.slice(1))
      if(via)hash.set('via',via)
      else hash.delete('via')
      history.replaceState(null,'','#'+hash)
      $('join').value=id
      preview()
      resetClock()
      guide=instance
      compareClimbs()
    },
    async forecast(){
      const row={points,nm:total,p:prof}
      const grids=await loadForecasts([row],AbortSignal.timeout(25000),()=>{})
      if(guide!==instance||prof!==row.p)return false
      const wx=timedWeather(row,grids,start)
      useTimed({wx},start)
      if(chart)refreshChart()
      updateHUD(true)
      return wx.marks.some(m=>m.level>=0)
    }
  })
  guide=instance
  compareClimbs()
  guide.open()
}
