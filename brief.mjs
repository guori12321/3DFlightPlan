import {arrivalPanel,groundPanel} from './arrival-panel.mjs?v=arrival2'
import {renderNearby,renderWind,renderLog} from './navtools.mjs?v=arrival2'
// Local snapshot only. Never infer a clearance, active frequency or ramp position.
const guides={
  O69:['Visitor rows by the terminal and A2; separate single and twin/turbine areas. Avoid tenant rows.','100LL self-service marked next to the terminal and main gate.','City airfield map','https://storage.googleapis.com/proudcity/petalumaca/uploads/2023/08/Airfield-Map-O69.pdf'],
  KRHV:['County surface map (p. 2): look for the transient parking area, separate from tenant spaces.','Self-service island marked on the same map. Confirm approved unleaded grade with the operator.','County surface map','https://files.santaclaracounty.gov/exjcpb1466/migrated/PilotInsert-RHV.pdf#page=2'],
  KHAF:['The county map marks multiple transient areas, including the south end.','Self-service island by the terminal, separate from the south parking area.','County ramp map','https://flysmcfriendly.com/wp-content/uploads/2023/01/HAF-Brochure.pdf'],
  KLVK:['Confirm transient stand with the airport or FBO.','Five Rivers Aviation · contact the FBO for truck service and pump location.','City pilot information','https://www.livermoreca.gov/departments/public-works/airport/pilot-information'],
  KTRK:['Transient tie-downs listed by the airport. Confirm assigned area and overnight arrangements with the FBO.','Airport FBO lists fuel services. Check availability directly.','Airport FBO','https://pilots.truckeetahoeairport.com/services.html']
}
const videos={
  O69:[['w_YJbdamLCs','Petaluma arrival · Landing Patterns'],['RVX_2yMqRNg','Petaluma fly-in · Two Niner Diner']],
  KRHV:[['wUgarMVkwac','Reid-Hillview arrival · Landing Patterns'],['u9LGWUtRLpA','RV-9A · Reid-Hillview 31L']],
  KHAF:[['5RrmLK8VScM','Half Moon Bay · Beech Sierra arrival'],['7jnKX7rCh4E','Oakland to Half Moon Bay · DA40'],['k1sQrF8lHQM','Half Moon Bay · breakfast flight']],
  KLVK:[['f67nX_KL470','Livermore arrival · Landing Patterns']],
  KCCR:[['5bRm0G9Tskw','Buchanan Field · SR22'],['fev9IkVaAGY','Concord arrival · Landing Patterns']],
  KMRY:[['c5I6g1osC7Q','Monterey · 28L arrival'],['jVemdBuLYtk','Monterey · arrival and landing']],
  KTRK:[['IAx8APBGlUE','Truckee Tahoe · Citation approach'],['wCCplHeT24s','Truckee Tahoe · glider landing']],
  KTVL:[['oDiqQhtKZA4','South Lake Tahoe · King Air'],['-a1cesnupkc','South Lake Tahoe · Hawker']]
}
const bay=[['wEUv2tVICX8','San Francisco Bay Tour · C172 + ATC'],['IEJSWc-GlXg','Golden Gate · Sling TSi'],['VT9A2Q3wHEw','San Francisco · 101 transition']]
export function airport(index,id){
  if(!id)return
  const key=id.length===4&&id.startsWith('K')?id.slice(1):id
  if(!Object.hasOwn(index,key))return
  const a=index[key]
  if(key===id||a.id===id)return a
}
export function briefing(index,points,bands,practice){
  const dest=airport(index,practice||points.at(-1)?.id)
  const origin=airport(index,practice||points[0]?.id)
  const list=[],seen=new Set()
  const add=(a,role,at)=>{
    if(!a||seen.has(a.id))return
    list.push({a,role,at});seen.add(a.id)
  }
  if(practice)add(dest,'Pattern',0)
  else{
    add(origin,origin&&origin===dest?'Start / return':'Departure',0)
    for(const p of points.slice(1,-1)){
      const a=airport(index,p.id)
      if(a!==dest&&!p.pattern&&!p.noise)add(a,'Route fix',p.at)
    }
    for(const b of bands){
      const a=airport(index,b.code)
      if(!b.exclusion&&a!==dest)add(a,b.id+' footprint',b.lo)
    }
    add(dest,'Arrival',points.at(-1)?.at)
  }
  list.sort((a,b)=>a.at-b.at)
  const regional=points.some(({p:[x,y]})=>x>=-123.1&&x<=-121.55&&y>=37.15&&y<=38.35)
  return {dest,origin,list,clips:videos[dest?.id]||[],regional:regional?bay:[]}
}
const elt=(tag,text,cls)=>{
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  if(cls)el.className=cls
  return el
}
function link(text,url){
  const a=elt('a',text+' ↗')
  a.target='_blank';a.rel='noopener noreferrer';a.href=url
  return a
}
function sketch(pairs){
  const ends=pairs.filter(row=>row.length===2).flat()
  if(!ends.length)return
  const canvas=elt('canvas')
  canvas.width=720;canvas.height=300
  canvas.setAttribute('aria-label','North-up runway sketch, no taxiways')
  const g=canvas.getContext('2d'),k=Math.cos(ends[0][2]*Math.PI/180)
  const xs=ends.map(p=>p[1]*k),ys=ends.map(p=>-p[2])
  const mid=v=>(Math.min(...v)+Math.max(...v))/2
  const scale=Math.min(550/(Math.max(...xs)-Math.min(...xs)),194/(Math.max(...ys)-Math.min(...ys)))
  if(!Number.isFinite(scale))return
  const coords=ends.map((p,i)=>[360+(xs[i]-mid(xs))*scale,150+(ys[i]-mid(ys))*scale,p[0]])
  g.strokeStyle='#a7bfd2';g.lineWidth=10;g.font='bold 22px system-ui';g.fillStyle='#75e5ce'
  g.fillText('↑ N',18,32)
  g.textAlign='center';g.textBaseline='middle'
  for(let i=0;i<coords.length;i+=2){
    const [x,y]=coords[i],[u,v]=coords[i+1],d=Math.hypot(u-x,v-y)||1
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
    g.fillText(coords[i][2],x+32*(x-u)/d,y+32*(y-v)/d)
    g.fillText(coords[i+1][2],u+32*(u-x)/d,v+32*(v-y)/d)
  }
  return canvas
}
function destination(body,result,runways,fields,tpp,state){
  const a=result.dest
  if(!a){if(state)arrivalPanel(body,state,result);body.append(elt('p','Endpoint not matched to a public airport. Use a supported airport identifier.'));return}
  const guide=guides[a.id],elev=fields[a.id]
  body.append(elt('small',a.state+' · '+(Number.isFinite(elev)?elev+' ft MSL':'Elevation unknown')),elt('h3',a.id+' · '+a.name))
  const panel=state&&arrivalPanel(body,state,result)
  const ground=groundPanel(panel||body,a)
  if(guide)ground.append(link(guide[2],guide[3]))
  if(a.diagram)body.append(link('FAA airport diagram · '+tpp,'https://aeronav.faa.gov/d-tpp/'+tpp+'/'+a.diagram))
  else body.append(elt('small','No FAA airport diagram in this snapshot.'))
  const parking=[a.tie?'Tie-downs':'',a.hangar?'Hangars':''].filter(Boolean).join(' · ')
  for(const [name,value,note] of [['Visitor parking',parking,guide?.[0]],['Fuel · NASR codes',a.fuel.split(',').join(' · '),guide?.[1]]]){
    const card=elt('div',null,'briefCard')
    card.append(elt('small',name),elt('b',value||'Not listed'),elt('p',note||'Position not verified. Contact the airport or FBO.'))
    ground.append(card)
  }
  ground.append(elt('small','Confirm parking, fuel compatibility, availability, hours and fees directly. No stand assignment.'))
  const diagram=sketch(Object.values(runways[a.id]||{}))
  if(diagram)body.append(elt('h4','Runway sketch · not for taxi'),diagram)
  for(const [r,l,w] of a.rw)body.append(elt('div',r+' · '+l+' × '+w+' ft','rwyLine'))
  body.append(link('FAA diagram directory','https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dtpp/'))
}
const freqOrder=['ATIS','AWOS','ASOS','CD/','GND/','LCL/','CTAF','UNICOM','DEP/','APCH']
function order([use]){
  const i=freqOrder.findIndex(k=>use.includes(k))
  return i<0?100:i
}
function frequencies(body,{list}){
  body.append(elt('p','Airport references · MHz. Ordered by route fixes and horizontal B/C/D footprints, regardless of altitude. Not a handoff sequence or an instruction to tune.'))
  body.append(elt('small','LCL = tower · GND = ground · CD = clearance · APCH / DEP = approach / departure. Check runway, sector and tower hours.'))
  if(!list.length)body.append(elt('p','No matching public airport references.'))
  for(const {a,role,at} of list){
    const group=elt('details')
    group.append(elt('summary',a.id+' · '+role+(Number.isFinite(at)?' · '+at.toFixed(1)+' NM':'')))
    group.open=role==='Arrival'||role==='Pattern'||role==='Start / return'
    if(!a.com.length)group.append(elt('p','No matching frequencies.'))
    for(const row of [...a.com].sort((x,y)=>order(x)-order(y))){
      const [use,freq,sector,call,remark]=row
      const line=elt('div',null,'freqRow')
      line.append(elt('b',freq),elt('span',[call,use].filter(Boolean).join(' ')))
      if(sector||remark)line.append(elt('small',[sector,remark].filter(Boolean).join(' · ')))
      group.append(line)
    }
    body.append(group)
  }
}
function clips(body,{origin,dest,clips,regional,list}){
  body.append(elt('p','Historical footage on YouTube. Compare landmarks, not procedures or clearances. Opens only on request.'))
  const used=new Set()
  function group(heading,items){
    const selected=items.filter(([id])=>!used.has(id)).slice(0,3)
    if(!selected.length)return
    body.append(elt('h4',heading))
    for(const [id,label] of selected){
      used.add(id)
      body.append(link('▷  '+label,'https://www.youtube.com/watch?v='+id))
    }
  }
  group('Destination · '+dest?.id,clips)
  if(!clips.length)body.append(elt('p','No curated arrival video for this destination.'))
  group('Along the route · other flights',list.filter(r=>r.role==='Route fix').flatMap(({a})=>videos[a.id]||[]))
  group('Nearby · Bay Area examples, not the exact plan',regional)
  const search=(label,q)=>body.append(link(label,'https://www.youtube.com/results?search_query='+encodeURIComponent(q)))
  if(dest)search('Search YouTube · '+dest.id+' landings',dest.id+' '+dest.name+' landing cockpit')
  if(dest&&origin&&origin!==dest)search('Search YouTube · '+origin.id+' → '+dest.id,origin.id+' to '+dest.id+' VFR flight')
}
export function setupBrief(load,state,pause,closeOthers){
  const $=id=>document.getElementById(id)
  const pane=$('tripBrief'),body=$('briefBody'),button=$('openBrief')
  let request,token=0
  const hide=()=>{
    token++
    pane.hidden=true
    button.setAttribute('aria-expanded','false')
  }
  async function show(view){
    const seq=++token
    for(const b of pane.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===view))
    pane.dataset.view=view
    if(view==='log'||view==='wind'){
      const s=state()
      pane.scrollTop=0;body.replaceChildren()
      if(view==='log')renderLog(body,s,s.jump)
      else renderWind(body,s)
      return
    }
    body.replaceChildren(elt('p','Loading airport snapshot…'))
    pane.scrollTop=0
    let data
    try{data=await (request??=load('brief'))}
    catch{
      request=null
      if(seq===token)body.replaceChildren(elt('p','Airport snapshot unavailable. Reopen to retry.'))
      return
    }
    if(seq!==token)return
    const s=state(),{points,bands,practice,runways,fields}=s
    const result=briefing(data.airports,points,bands,practice)
    body.replaceChildren()
    if(view==='dest')destination(body,result,runways,fields,data.tpp,s)
    if(view==='com')frequencies(body,result)
    if(view==='clips')clips(body,result)
    if(view==='near')renderNearby(body,s,data.airports,a=>{
      const back=elt('button','← Nearby airports')
      back.onclick=()=>show('near')
      pane.scrollTop=0
      body.replaceChildren(back)
      destination(body,{dest:a},runways,fields,data.tpp)
      frequencies(body,{list:[{a,role:'Reference',at:null}]})
    },s.draft)
    body.append(link('FAA NOTAM Search','https://notams.aim.faa.gov/notamSearch/'))
    body.append(link('Check current FAA Chart Supplement','https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/'))
  }
  button.onclick=()=>{
    if(!pane.hidden){hide();return}
    if(!state().points.length)return
    pause();closeOthers()
    pane.hidden=false
    button.setAttribute('aria-expanded','true')
    show('dest')
  }
  $('closeBrief').onclick=()=>{hide();button.focus()}
  for(const b of pane.querySelectorAll('[data-view]'))b.onclick=()=>show(b.dataset.view)
  pane.onkeydown=e=>{if(e.key==='Escape')$('closeBrief').click()}
  return hide
}
