import {briefAnswers,fieldRange,runwayComparison,columbiaFuel} from './brief-questions.mjs?v=arrival2'
import {closest,inboundAt,localNotes,crossings,cues,turnCheck,shearNotes} from './arrival.mjs?v=arrival2'
import {stamp} from './forecast.mjs?v=arrival2'
const el=(tag,text,cls)=>{
  const e=document.createElement(tag)
  if(text!=null)e.textContent=text
  if(cls)e.className=cls
  return e
}
const n=v=>v.toFixed(1)
const ft=v=>Math.round(v).toLocaleString('en-US')
const dist=at=>n(at)+' NM'
const county='https://www.tuolumnecounty.ca.gov/'
const source=(parent,text,href)=>{
  const a=el('a',text+' ↗')
  a.href=href;a.target='_blank';a.rel='noopener noreferrer'
  parent.append(a)
}
const line=(p,t)=>p.append(el('p',t))
function item(parent,label,sub,action){
  const b=el(action?'button':'div',null,'arrivalItem')
  b.append(el('b',label),el('small',sub))
  if(action){b.type='button';b.onclick=action}
  parent.append(b)
}
function group(parent,topic,title,hint,keywords){
  const d=el('details',null,'arrivalGroup'),head=el('summary',title)
  head.append(el('small',hint))
  d.dataset.topic=topic
  d.dataset.keywords=keywords
  d.append(head);parent.append(d)
  return d
}
function route(parent,s){
  const first=s.points.find(p=>p.pattern),events=cues(s)
  const tod=events.find(e=>e.name==='Start descent')
  const status=!s.prof.valid?'Profile does not fit':!tod?'No cruise descent modeled':s.holdTOD?'Check terrain · TOD marker off':
    'TOD · '+dist(tod.left)+' to end · '+(tod.delta<0?n(-tod.delta)+' min ago':'in '+n(tod.delta)+' min')
  const d=group(parent,'entry','Descent & entry',status,'下降 到达 入场 进场 加入 转向 出发 什么时候 downwind 45 tod pattern descent entry turn')
  line(d,s.terrainStatus+'. Distance follows the modeled path to its end. Times from paused position. Tap a point to inspect.')
  if(!s.prof.valid)return
  if(first){
    line(d,'RWY '+first.runway+' · '+(first.side==='R'?'right':'left')+' traffic · '+(first.canCross?
      (s.prof.level?'midfield +500 ft, then offset descent':'outside offset')+' · compare via Pattern → Opposite side':'illustrative join'))
    line(d,ft(s.prof.goal)+' ft MSL · '+ft(first.patternAFE??s.cfg.target)+' ft AFE model. Verify applicable TPA, traffic and turn space.')
    if(first.patternAFE==null&&s.points.at(-1).id==='O22'&&s.cfg.target!==1000)line(d,'Custom height differs from the FAA general propeller example. Verify the applicable TPA.')
    const angle=turnCheck(s.points,s.cfg.patternGS)
    if(angle!=null)line(d,'Tightest turn ≈ '+Math.round(angle)+'° bank at '+s.cfg.patternGS+' kt GS in still air.'+(angle>30?' Tight geometry · review before relying on the sketch.':''))
  }else line(d,'Original endpoint. Choose a rehearsal runway to add a pattern.')
  for(const e of events){
    const held=e===tod&&s.holdTOD
    const ref=s.db[s.points.at(-1).id]?.[0]
    const where=ref?' · '+fieldRange(ref,e.p)+' of field':''
    const time=e.delta<0?n(-e.delta)+' min ago':'in '+n(e.delta)+' min'
    item(d,(held?'Model TOD · check terrain':e.name)+' · '+dist(e.left)+' left',ft(e.alt)+' ft MSL · '+time+(e.utc?' · '+stamp(e.utc):'')+
      where+' · '+e.p[1].toFixed(3)+', '+e.p[0].toFixed(3),held?null:()=>s.jump(e.at))
  }
  if(first&&!s.points.some(p=>p.id==='45° entry'))line(d,'Direct downwind example. Check tower instructions.')
}
function airspace(parent,s){
  const rows=crossings(s),hits=rows.filter(r=>r.spans.length)
  const g=group(parent,'airspace','Airspace',rows.length+' B/C/D spans · '+(s.prof.valid?hits.length+' intersect':'profile unknown'),'空域 多高 避开 高度 delta bravo charlie')
  line(g,'NM from departure · ft MSL. Tap to inspect. Edges only, no safety buffer. Verify overlapping layers, exclusions, hours and ATC requirements.')
  for(const b of rows){
    const name=b.id+' '+b.code+' · '+(b.floor??'SFC')+'–'+(b.exclusive?'<':'')+ft(b.top)
    const range=n(b.lo)+'–'+dist(b.hi)
    const gap=b.gap==null?'':b.gap===0?'at excluded top':Math.floor(Math.abs(b.gap))+' ft '+(b.gap>0?'above':'below')
    item(g,name,range+' footprint · '+(s.prof.valid?'plan '+ft(b.min)+'–'+ft(b.max)+' ft '+gap:'height unknown'),()=>s.jump(b.lo))
    for(const [a,z] of b.spans)item(g,'Intersection · '+n(a)+'–'+dist(z),
      'Above top '+(b.exclusive?'≥':'>')+ft(b.top)+' ft MSL'+(b.floor!=null?' · below floor <'+ft(b.floor):' · surface base'),()=>s.jump(a))
  }
  line(g,'Delta entry normally requires established two-way communication. A shelf boundary alone does not establish a usable altitude.')
  source(g,'FAA AIM · controlled airspace','https://www.faa.gov/air_traffic/publications/aim_html/chap3_section_2.html')
}
function runways(parent,s,a){
  const {mark,manual,wind,rows}=runwayComparison(s,a)
  const selected=s.points.find(p=>p.pattern)?.runway
  const terrainNote=a.id==='O22'&&['11','29'].includes(selected)?' · turf 800 AFE':''
  const g=group(parent,'runways','Runways & wind',(selected?'Preview '+selected+terrainNote:'Original route')+' · '+(manual?'manual wind':wind?'ETA wind':'wind unknown'),'跑道 选择 哪条 风向 侧风 天气 vasi awos ctaf')
  line(g,(a.tower==='NON-ATCT'?'Non-towered · traffic unknown':a.tower==='ATCT'?'Tower listed · check hours and assignments':'Tower status unknown')+'. No active runway or availability inferred.')
  const radio=a.com.filter(([use])=>/AWOS|ASOS|ATIS|CTAF/.test(use)).map(([u,f])=>u+' '+f)
  if(radio.length)line(g,'Before entry · review weather, then traffic. '+radio.join(' · ')+' MHz. Verify current sources.')
  if(a.tower==='NON-ATCT'&&a.com.some(([use])=>use==='CTAF')){
    const at=inboundAt(s.points,s.db[a.id]?.[0],10)
    if(at!=null)item(g,'Weather & CTAF review · ~10 NM out',dist(at)+' from departure · practice cue only',()=>s.jump(at))
  }
  if(a.id==='O22')line(g,'West patterns · watch for CAL FIRE tankers, helicopters and medical traffic. The conditional 35 landing preference is for jets only. 800 ft AFE is for turf 11/29 only. No 11 departures. 29 and the north turf taxiway are discouraged Nov–Mar.')
  if(a.tpa)line(g,'NASR pattern height · '+a.tpa+' ft AGL. Check aircraft-specific remarks.')
  if(wind)line(g,(manual?'Manual scenario · clear in RWY wind':'NWS surface · '+mark.detail)+' · ~'+wind.from+'°T / '+n(wind.kt)+' kt. Paved first, then by headwind. Recheck shifts and gusts.')
  else line(g,'Set RWY wind for a manual scenario or review a timed plan with hourly weather. Re-plan after changes.')
  if(!rows.length)line(g,'Paired runway data unavailable.')
  for(const r of rows){
    const w=r.wind?.steady
    const summary=w?' · '+(w.head<-.05?'tail ':'head ')+n(Math.abs(w.head))+' / cross '+n(Math.abs(w.cross))+' kt':''
    const slope=a.id==='O22'?({'17':'1% down','35':'1% up','11':'0.9% down','29':'0.9% up'})[r.id]:r.slope?r.slope+'% '+r.grade:'slope unknown'
    const details=[r.surface,r.side+' traffic',slope,r.displaced?'displaced '+r.displaced+' ft':'',
      r.lda?'LDA '+r.lda+' ft':r.displaced?'~'+r.remaining+' ft beyond threshold, LDA unlisted':'LDA unlisted',
      r.aid?(r.aid.startsWith('V')?'VASI ':r.aid+' ')+(r.angle?r.angle+'°':''):''].filter(Boolean)
    const change=s.runwayOptions.includes(r.id)&&selected!==r.id
    item(g,(selected===r.id?'Preview · ':'')+'RWY '+r.id+summary,details.join(' · ')+(change?' · Preview ↗':''),change?()=>s.selectRunway(r.id):null)
  }
  if(a.id==='O22')line(g,'35 VASI unusable beyond 5° either side. The preview does not follow a VASI path.')
  else for(const t of a.limits||[])line(g,t)
  if(a.id==='O22')source(g,'FAA Southwest · 29 Oct – 24 Dec 2026','https://aeronav.faa.gov/afd/29OCT2026/SW_142_29OCT2026.pdf')
  source(g,'FAA · non-towered operations','https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-66C.pdf')
}
function local(parent,s,airports){
  const notes=airports.flatMap(a=>localNotes(a.id,s.runways))
  const shear=shearNotes(s.reports)
  const g=group(parent,'shear','Wind shear & terrain',shear.length?shear.length+' station mentions':airports.some(a=>a.wind)?'Local wind cautions · live status unknown':'Live status unknown','风切 风变 windshear llws turbulence gust')
  line(g,'No live shear detection. Wind variability is a caution, not confirmed shear. Check PIREPs, advisories and current reports.')
  for(const a of airports)for(const t of a.wind||[])line(g,a.id+' · '+t)
  for(const r of shear){
    line(g,r.id+' '+r.kind+' · '+r.time+' · verify valid period and location · '+r.text)
    const pos=s.reports.find(row=>row.id===r.id)?.pos
    if(pos){
      const pass=closest(s.points,pos)
      item(g,r.id+' · station reference',dist(pass.nm)+' from route · station location only, shear extent unknown',()=>s.jump(pass.at))
    }
  }
  if(!shear.length)line(g,'No recent explicit shear text found in loaded WX reports. Coverage may be missing. Load METAR + TAF in WX.')
  for(const m of s.timedMarks)if(['Storm','Wind'].includes(m.summary))item(g,'Surface forecast · '+dist(m.at),m.detail,()=>s.jump(m.at))
  source(g,'Aviation Weather Center · pilot reports','https://aviationweather.gov/gfa/?tab=pirep')
  const h=group(parent,'noise','Noise & landmarks',notes.filter(p=>!p.wind).length+' mapped landmarks · check local guidance','噪音 降噪 噪声 避开 多高 高度 noise abatement')
  for(const a of airports)for(const t of a.noise||[])line(h,a.id+' · '+t)
  if(airports.some(a=>a.id==='O22')){
    line(h,'O22 · east school and park, downtown Sonora and the southwest bridge area. No local altitude exemption verified. Points are approximate, not boundaries.')
    source(h,'County noise guidance',county+'374/Noise-Sensitive-Areas')
  }
  line(h,'AGL is sampled on the route, not over the entire area. Published lateral avoidance may apply at any altitude.')
  if(!airports.some(a=>a.noise))line(h,'No matching endpoint noise remarks in this snapshot. Local limits unknown.')
  for(const p of notes){
    const {at,nm}=closest(s.points,p.p)
    const terrain=s.checked&&s.samples.reduce((a,b)=>!a||Math.abs(b.at-at)<Math.abs(a.at-at)?b:a,null)
    const agl=s.prof.valid&&Number.isFinite(terrain?.height)?' · ~'+ft(s.prof.altitude(at)-terrain.height)+' ft AGL':''
    const z=s.prof.valid?ft(s.prof.altitude(at))+' ft MSL'+agl:'height unknown'
    item(p.wind?g:h,p.text,'Closest pass · '+dist(nm)+' lateral · '+z,()=>s.jump(at))
  }
}
export function arrivalPanel(body,s,{dest,origin}){
  if(s.practice)return
  const box=el('div',null,'arrivalPanel')
  body.append(box)
  const input=el('input')
  input.type='search';input.placeholder='Find in brief · descent, Delta, parking…'
  input.setAttribute('aria-label','Find in airport brief')
  const answers=el('div',null,'briefAnswer')
  answers.setAttribute('role','status')
  answers.hidden=true
  box.append(input,answers)
  route(box,s)
  airspace(box,s)
  if(dest)runways(box,s,dest)
  local(box,s,[...new Set([origin,dest].filter(Boolean))])
  const empty=el('small','No matching topic. Try “fuel” or “wind shear”.')
  empty.hidden=true
  box.append(empty)
  input.oninput=()=>{
    const q=input.value.trim().toLowerCase()
    const replies=briefAnswers(q,s,{dest,origin})
    answers.hidden=!replies.size
    answers.replaceChildren()
    if(replies.size){
      const zh=/[\u3400-\u9fff]/.test(q)
      answers.append(el('small',zh?'本地预演 · 仅供参考':'Local preview · rehearsal only'))
      for(const text of replies.values())line(answers,text)
    }
    let count=0
    for(const d of box.querySelectorAll('details')){
      const words=d.dataset.keywords.split(' ')
      const match=replies.size?replies.has(d.dataset.topic):d.textContent.toLowerCase().includes(q)||words.some(w=>w&&(q.includes(w)||w.includes(q)))
      d.hidden=!match;d.open=!!q&&match
      if(match)count++
    }
    empty.hidden=count>0
  }
  return box
}
export function groundPanel(parent,a){
  const g=group(parent,'ground','Parking, fees & fuel',a.id==='O22'?'Terminal apron · 100LL price snapshot':(a.tie?'Tie-downs listed':'Parking unconfirmed')+' · '+(a.fuel||'fuel unknown'),'停机 停车 收费 免费 价格 加油 油价 多少钱 parking fuel fbo 100ll')
  if(a.id==='O22'){
    line(g,'Visitor report · transient parking in front of the terminal, self-service north of parking on the east side of 17/35. Confirm stand, taxi access and pump with Bald Eagle Aviation. Watch for helicopter and fire operations.')
    const sketch=el('div',null,'rampSketch')
    for(const text of ['↑ N   17','100LL · self-service','Visitor apron · terminal / FBO','35 end · helicopter activity'])sketch.append(el('span',text))
    g.append(sketch,el('small','Relative layout from visitor account · not to scale or for taxi'))
    line(g,'County records show transient fees. Day and overnight rates unknown · county 209-533-5685. Camping only · $20 per aircraft/night including tie-down. Dondero Trail behind terminal toward historic Columbia.')
    line(g,'100LL · $'+columbiaFuel.self+' self / $'+columbiaFuel.full+' full per US gal · AirNav '+columbiaFuel.date+' snapshot. Current price unknown. 24-hour island listed, truck hours unverified · 209-533-4616.')
    source(g,'Bald Eagle · check prices','https://www.airnav.com/airport/O22')
    source(g,'County airport & services',county+'372/Columbia-Airport')
    source(g,'County · transient fee revenue, p. 3',county+'DocumentCenter/View/29476/2025-Rec-All-Enterprise-Funds#page=3')
    source(g,'Camping fees & trail',county+'705/Columbia-Airport-Campground')
    source(g,'Visitor account · historical','https://www.youtube.com/watch?v=EwZh8lmfyH8')
    source(g,'County · helipads near 35, p. 66',county+'DocumentCenter/View/28790/TuolumneCoALUCP_Final_2025#page=66')
    g.append(el('small','County pages reviewed 23 Dec 2026 · tariff effective dates unknown.'))
  }else{
    line(g,'Parking rates, pump prices and hours unverified. Check directly before departure.')
    source(g,'Look up operator & prices','https://www.airnav.com/airport/'+encodeURIComponent(a.id))
  }
  if(a.fee==='Y')line(g,'Landing fee flag · applicability must be checked separately from parking.')
  for(const t of a.service||[])line(g,t)
  return g
}
