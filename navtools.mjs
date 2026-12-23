import {fuelPlan} from './fuel.mjs?v=plan1'
import {locationAt} from './model.mjs?v=arrival2'
import {parse} from './route.mjs'

export function vector([x,y],[u,v]){
  const east=(u-x)*Math.cos((y+v)*Math.PI/360),north=v-y
  return {nm:60*Math.hypot(east,north),course:(Math.atan2(east,north)*180/Math.PI+360)%360}
}
export function navlog({points,prof,cfg,fuel,departureUTC,samples=[],checked=false}){
  if(!prof?.valid||!prof.at)return []
  const nm=points.at(-1).at
  const stops=points.filter(p=>!p.curve).map(({at,id})=>({at,id}))
  for(const [at,id] of [[prof.top,'TOC'],[prof.tod,'TOD']]){
    if(at==null||at<=0||at>=nm)continue
    const stop=stops.find(s=>Math.abs(s.at-at)<.001)
    if(stop)stop.id+=' / '+id
    else stops.push({at,id})
  }
  stops.sort((a,b)=>a.at-b.at)
  const rows=[]
  let previous=fuelPlan(prof,nm,cfg.gs,fuel,0)
  for(let i=1;i<stops.length;i++){
    const a=stops[i-1],b=stops[i],mid=prof.at((a.at+b.at)/2)
    const trip=fuelPlan(prof,nm,cfg.gs,fuel,b.at)
    const duration=prof.at(b.at).minutes-prof.at(a.at).minutes
    const distance=b.at-a.at
    const curved=points.some(p=>p.curve&&a.at<p.at&&p.at<b.at)
    const course=curved?null:vector(locationAt(points,a.at),locationAt(points,b.at)).course
    const terrain=checked?samples.filter(s=>s.at>=a.at&&s.at<=b.at):[]
    const gap=terrain.length&&terrain.every(s=>Number.isFinite(s.height))?
      terrain.reduce((min,s)=>Math.min(min,prof.altitude(s.at)-s.height),Infinity):null
    rows.push({from:a.id,to:b.id,phase:mid.phase,at:b.at,distance,course,gap,
      altitude:prof.altitude(b.at),gs:distance*60/duration,minutes:duration,
      elapsed:prof.at(b.at).minutes,eta:departureUTC==null?null:departureUTC+prof.at(b.at).minutes*60000,
      burn:trip?trip.used-previous.used:null,left:trip&&Number.isFinite(fuel.usable)?fuel.usable-trip.used:null})
    previous=trip
  }
  return rows
}
const n=(value,d=0)=>Number.isFinite(value)?value.toFixed(d):'—'
const columns=['From','To','Phase','Course °T','Leg NM','Total NM','End ft MSL','Avg GS kt','Leg min','Total min','ETA UTC','US gal','Left gal','Min sampled AGL ft']
const cells=r=>[r.from,r.to,r.phase,r.course==null?'Turn':String(Math.round(r.course)%360).padStart(3,'0'),
  n(r.distance,1),n(r.at,1),n(r.altitude),n(r.gs),n(r.minutes,1),n(r.elapsed,1),
  r.eta==null?'—':new Date(r.eta).toISOString().slice(0,16).replace('T',' ')+'Z',n(r.burn,2),n(r.left,1),n(r.gap)]
export function logCSV(rows){
  return [columns,...rows.map(cells)].map(row=>row.map(s=>{
    const v=/^[=+@-]/.test(s)&&!Number.isFinite(Number(s))?"'"+s:s
    return '"'+v.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')+'\r\n'
}
export function nearby(index,db,anchor,minLength=0,grade='',omit=''){
  const list=[]
  for(const airport of Object.values(index)){
    const entry=db[airport.id]
    if(airport.id===omit||entry?.length!==1||grade&&!airport.fuel.split(',').includes(grade))continue
    const longest=airport.rw.filter(row=>Number(row[1])>=minLength).sort((a,b)=>Number(b[1])-Number(a[1]))[0]
    if(!longest)continue
    const offset=vector(anchor,entry[0])
    if(offset.nm>.05&&offset.nm<=100)list.push({...offset,airport,longest,pos:entry[0]})
  }
  return list.sort((a,b)=>a.nm-b.nm).slice(0,8)
}
export function components(axis,from,kt){
  const angle=(from-axis)*Math.PI/180
  return {head:kt*Math.cos(angle),cross:kt*Math.sin(angle)}
}
export function runwayWinds(pairs,from,kt,gust=kt){
  if(![from,kt,gust].every(Number.isFinite)||from<0||from>360||kt<0||gust<kt||gust>200)return []
  const rows=[]
  for(const pair of pairs){
    if(pair.length!==2||!pair.every(a=>a.slice(1,3).length===2&&a.slice(1,3).every(Number.isFinite)))continue
    for(const i of [0,1]){
      const {course,nm}=vector(pair[i].slice(1,3),pair[1-i].slice(1,3))
      if(nm>.01)rows.push({runway:pair[i][0],course,steady:components(course,from,kt),peak:components(course,from,gust)})
    }
  }
  return rows
}
export function gpx(text,db){
  const pts=parse(text,db)
  const xml=pts.map(({id,p:[lon,lat]})=>{
    const name=id.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    return '    <rtept lat="'+lat+'" lon="'+lon+'"><name>'+name+'</name></rtept>'
  }).join('\n')
  return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="3DFlightPlan" xmlns="http://www.topografix.com/GPX/1/1">\n  <rte><name>Rehearsal only</name>\n'+xml+'\n  </rte>\n</gpx>'
}
export function download(file,type,contents){
  const url=URL.createObjectURL(new Blob([contents],{type}))
  const a=document.createElement('a')
  a.href=url;a.download=file;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export function coordinatesToRoute(items,db){
  const ids=items.map(({id,lat,lon},i)=>{
    if(![lat,lon].every(v=>v!=null&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(v).trim())&&Number.isFinite(Number(v))))throw Error('Missing or invalid coordinates at point '+(i+1))
    const p=[Number(lon),Number(lat)]
    const key=String(id||'').trim().toUpperCase()
    if(/^[A-Z0-9]+$/.test(key)&&db[key]?.length===1&&vector(p,db[key][0]).nm<=.005)return key
    return p[1].toFixed(7)+','+p[0].toFixed(7)
  })
  const text=ids.join(' ')
  if(text.length>1500)throw Error('Imported route exceeds 1,500 characters. Split the route.')
  parse(text,db)
  return text
}
export function importRoute(xml,db){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML declarations with external definitions are not supported.')
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  const root=doc.documentElement
  const children=(node,tag)=>[...node.children].filter(el=>el.localName===tag)
  const value=(node,tag)=>children(node,tag)[0]?.textContent.trim().toUpperCase()
  if(doc.querySelector('parsererror'))throw Error('Invalid route XML.')
  if(root.localName==='gpx'&&children(root,'rte').length===1&&!children(root,'trk').length){
    return coordinatesToRoute(children(children(root,'rte')[0],'rtept').map(el=>({
      id:value(el,'name'),lat:el.getAttribute('lat'),lon:el.getAttribute('lon')
    })),db)
  }
  if(root.localName!=='flight-plan'||children(root,'route').length!==1||children(root,'waypoint-table').length!==1)
    throw Error('Choose one GPX route (not a track) or one Garmin XML FPL route.')
  const table=children(children(root,'waypoint-table')[0],'waypoint')
  const legs=children(children(root,'route')[0],'route-point')
  if(legs.length>100||table.length>3000)throw Error('Too many waypoints.')
  return coordinatesToRoute(legs.map(el=>{
    const id=value(el,'waypoint-identifier')
    const matches=table.filter(p=>id&&value(p,'identifier')===id&&['type','country-code'].every(k=>{
      const ref=value(el,'waypoint-'+k)
      return !ref||value(p,k)===ref
    }))
    if(matches.length!==1)throw Error('Missing or ambiguous waypoint: '+(id||'?'))
    return {id,lat:value(matches[0],'lat'),lon:value(matches[0],'lon')}
  }),db)
}
const el=(tag,text,cls)=>{
  const e=document.createElement(tag)
  if(text!=null)e.textContent=text
  if(cls)e.className=cls
  return e
}
const action=(name,handler)=>{
  const b=el('button',name)
  b.type='button';b.onclick=handler
  return b
}
export function renderLog(body,s,jump){
  const rows=navlog(s)
  if(!rows.length){body.append(el('p','Preview a route with a valid profile first. Standalone pattern drills have no navlog.'));return}
  const last=rows.at(-1)
  const trip=fuelPlan(s.prof,last.at,s.cfg.gs,s.fuel)
  body.append(el('h3',s.points[0].id+' → '+last.to+' · '+n(last.at,1)+' NM'),
    el('p',s.aircraftName+' · '+n(last.elapsed)+' min · '+(trip?n(trip.burn,1)+' gal trip / '+n(trip.required,1)+' with reserve':'No fuel estimate')),
    el('small','Snapshot · true course, not heading. End altitudes in ft MSL. Leg fuel excludes start/taxi; fuel left includes it. '+(s.departureUTC==null?'Plan with a time to add UTC ETAs.':'ETAs in UTC.')),
    el('small','Minimum sampled centerline AGL includes runway proximity. Not obstacle clearance. Verify current charts, weather, NOTAMs and POH.'))
  if(!s.checked)body.append(el('p','Terrain incomplete or loading. Reopen Navlog to update.'))
  const tools=el('div',null,'toolRow')
  tools.append(action('Download CSV',()=>download('rehearsal-navlog.csv','text/csv;charset=utf-8','\ufeff'+logCSV(rows))),
    action('Print / PDF',()=>window.print()))
  body.append(tools)
  const table=el('table',null,'paperLog'),head=table.createTHead().insertRow(),tbody=table.createTBody()
  for(const col of columns)head.append(el('th',col))
  for(const r of rows){
    const values=cells(r),tr=tbody.insertRow()
    for(const v of values)tr.insertCell().textContent=v
    const card=el('button',null,'logLeg')
    card.append(el('b',r.from+' → '+r.to),el('span',r.phase+' · '+values[4]+' NM'),
      el('span',(r.course==null?'Curved':values[3]+'°T')+' · '+values[7]+' kt GS · '+values[6]+' ft MSL'),
      el('span',values[8]+' min · '+values[11]+' gal · '+values[12]+' gal left'),
      el('small',values[5]+' NM total · '+(r.eta==null?values[9]+' min elapsed':values[10])+' · min AGL '+values[13]+' ft'))
    card.onclick=()=>jump(r.at)
    body.append(card)
  }
  body.append(table)
}
export function renderNearby(body,s,index,details,draft){
  const ref=el('select'),length=el('select'),grade=el('select'),list=el('div')
  const dest=s.points.at(-1)
  const controls=el('div',null,'toolRow')
  for(const [name,sel,choices] of [
    ['From',ref,[['Cursor','cursor'],['Destination','dest']]],
    ['Min ft',length,[['Any','0'],...['2000','2500','3000','4000','5000','6000'].map(v=>[v,v])]],
    ['Fuel',grade,[['All',''],['100LL','100LL'],['Jet A','A'],['UL94','UL94'],['G100UL','G100UL']]]
  ]){
    const label=el('label',name)
    for(const [title,val] of choices)sel.add(new Option(title,val))
    label.append(sel);controls.append(label)
  }
  body.append(el('h3','Nearby airports'),controls,el('p','Up to 8 public fields within 100 NM. Straight-line estimates, not glide range or suitable alternates. Check runway surface, closures, fuel, terrain and weather.'),list)
  function update(){
    const end=ref.value==='dest'
    const anchor=end?dest.p:locationAt(s.points,s.d)
    const matches=nearby(index,s.db,anchor,Number(length.value),grade.value,end?dest.id:'')
    list.replaceChildren(el('small',end?'From '+dest.id:'From '+n(s.d,1)+' NM along preview'))
    if(!matches.length)list.append(el('p','No matching airports in this snapshot.'))
    for(const {airport:a,course,nm,longest} of matches){
      const card=el('div',null,'briefCard')
      const hours=nm/s.cfg.gs
      card.append(el('b',a.id+' · '+n(nm,1)+' NM · '+Math.round(course)%360+'°T'),
        el('p',a.name+' · '+a.state),
        el('small','RWY '+longest[0]+' · '+longest[1]+' × '+longest[2]+' ft · '+(a.fuel||'fuel unknown')),
        el('small',n(hours*60)+' min / '+n(hours*s.fuel.cruiseBurn,1)+' gal at cruise only'))
      const buttons=el('div',null,'toolRow')
      buttons.append(action('Details',()=>details(a)))
      const start=end?dest.id:s.points[0].id
      if(!s.practice&&start!==a.id&&Number.isFinite(s.fields[start])&&Number.isFinite(s.fields[a.id])){
        buttons.append(action('Compare '+start+' → '+a.id,()=>draft(start,a.id)))
      }
      card.append(buttons);list.append(card)
    }
  }
  ref.onchange=length.onchange=grade.onchange=update
  update()
}
export function renderWind(body,s){
  const choose=el('select'),controls=el('div',null,'toolRow'),out=el('div')
  for(const id of new Set(s.points.map(p=>p.id).reverse())){
    if(s.runways[id]||s.runways['K'+id])choose.add(new Option(id,id))
  }
  if(!choose.length){body.append(el('p','Runway coordinates unavailable.'));return}
  choose.setAttribute('aria-label','Airport for wind components')
  const fields=['From °T','Wind kt','Gust kt'].map((name,i)=>{
    const label=el('label',name),input=el('input')
    input.type='number';input.placeholder=i===2?'Optional':'Required';input.min=0;input.max=i===0?360:200
    label.append(input);controls.append(label)
    return input
  })
  body.append(el('h3','Runway wind components'),choose,el('p','Enter wind FROM true north, not magnetic. Axes estimated from runway coordinates. Fixed direction at gust speed. Not a runway selection or limit check.'),controls,out)
  function update(){
    const id=choose.value
    const [from,kt,gust]=fields.map(x=>x.value&&x.checkValidity()?x.valueAsNumber:NaN)
    const rows=runwayWinds(Object.values(s.runways[id]||s.runways['K'+id]),from,kt,fields[2].value?gust:kt)
    s.saveWind?.(id,rows.length?{from,kt,gust:fields[2].value?gust:kt}:null)
    out.replaceChildren()
    if(!rows.length){out.append(el('p','Enter wind direction and speed; gust must be at least steady speed.'));return}
    for(const r of rows){
      const card=el('div',null,'briefCard')
      const format=({head,cross})=>(head<-.05?'Tail ':'Head ')+n(Math.abs(head),1)+' kt · Cross '+n(Math.abs(cross),1)+' kt'+(Math.abs(cross)<.05?'':cross>0?' from right':' from left')
      card.append(el('b','RWY '+r.runway+' · ~'+Math.round(r.course)%360+'°T'),el('p',format(r.steady)))
      if(gust>kt)card.append(el('small','Gust: '+format(r.peak)))
      out.append(card)
    }
  }
  const restore=()=>{
    const w=s.winds?.get(choose.value)
    fields.forEach((f,i)=>f.value=[w?.from,w?.kt,w?.gust][i]??'')
  }
  restore()
  choose.onchange=()=>{restore();update()}
  controls.oninput=update
  update()
}

export function setupLibrary(db,edit){
  const $=id=>document.getElementById(id),status=$('fileStatus')
  const key='3dflightplan.routes.v1'
  const get=()=>{
    const rows=JSON.parse(localStorage.getItem(key)||'[]')
    if(!Array.isArray(rows))throw Error('Cannot read saved routes')
    return rows
  }
  const run=fn=>async()=>{
    try{await fn()}catch(e){status.textContent=e.message||'Route storage unavailable.'}
  }
  function populate(){
    const list=$('savedRoutes')
    list.replaceChildren()
    for(const {route,name} of get())list.add(new Option(name+' · '+route,route))
    $('restoreRoute').disabled=$('forgetRoute').disabled=!list.length
    if(!list.length)list.add(new Option('No saved routes',''))
  }
  $('library').ontoggle=run(()=>{if($('library').open)populate()})
  $('routeName').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('saveRoute').click()}}
  function readXML(xml){
    if(xml.length>2000000)throw Error('Route XML exceeds 2 MB.')
    const text=importRoute(xml,db())
    edit(text)
    status.textContent='Draft loaded. Check all fixes before preview. Nonmatching fixes use coordinates. Altitudes not imported.'
  }
  $('route').addEventListener('paste',e=>{
    const text=e.clipboardData?.getData('text/plain')?.trim()
    if(!text?.startsWith('<'))return
    e.preventDefault()
    $('library').open=true
    run(()=>readXML(text))()
  })
  $('importFile').onchange=run(async()=>{
    const file=$('importFile').files[0]
    if(!file)return
    $('importFile').value=''
    if(file.size>2000000)throw Error('File exceeds 2 MB.')
    readXML(await file.text())
  })
  $('exportFile').onclick=run(()=>{
    download('rehearsal-route.gpx','application/gpx+xml',gpx($('route').value,db()))
    status.textContent='Route only · no altitude, pattern, noise demo or weather.'
  })
  $('saveRoute').onclick=run(()=>{
    const ids=parse($('route').value,db()).map(p=>p.id)
    const route=ids.join(' '),name=$('routeName').value.trim()||ids[0]+' → '+ids.at(-1)
    const rows=get()
    if(rows.some(r=>r.route===route))throw Error('This route is already saved.')
    if(rows.length>=50)throw Error('50 routes saved. Remove one first.')
    localStorage.setItem(key,JSON.stringify([{name,route},...rows]))
    populate();status.textContent='Route saved on this browser only.'
  })
  $('restoreRoute').onclick=run(()=>{
    const text=$('savedRoutes').value
    parse(text,db());edit(text);status.textContent='Draft loaded. Check your aircraft, time and altitude.'
  })
  $('forgetRoute').onclick=run(()=>{
    const text=$('savedRoutes').value
    if(!confirm('Remove this local saved route?\n'+text))return
    localStorage.setItem(key,JSON.stringify(get().filter(r=>r.route!==text)))
    populate();status.textContent='Removed local saved route.'
  })
}
