import {archerRunway} from './archer-runway.mjs?v=arch1'
import {navlog,nearby} from './navtools.mjs?v=arrival2'
import {fuelPlan} from './fuel.mjs?v=plan1'
import {locationAt,offset} from './model.mjs?v=arrival2'
import {windTriangle,windAt,levels,balance,customLimits,limits172,atmosphere,short172,daylight,darkness,diversion,notices} from './planning.mjs?v=arrival2'
import {overlays,json,station,reportTitle} from './dispatch-layers.mjs?v=corr1'

const $=id=>document.getElementById(id),finite=Number.isFinite
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const n=(v,d=0)=>finite(v)?v.toFixed(d):'—'
const signed=v=>finite(v)?(v>=0?'+':'')+n(v,1):'—'
const stamp=t=>finite(t)?new Date(t).toISOString().slice(0,16).replace('T',' ')+'Z':'—'
const num=id=>$(id).value!==''&&$(id).checkValidity()?Number($(id).value):NaN
const field=(id,name,v='',min=0,max=99999)=>`<label>${name}<input type="number" id="${id}" min="${min}" max="${max}" step="any" value="${finite(v)?v:''}"></label>`
const grid=(...items)=>'<div class="dGrid">'+items.join('')+'</div>'
const metrics=(...pairs)=>'<div class="dStats">'+pairs.map(([name,val,bad])=>`<div><small>${name}</small><b class="${bad?'bad':''}">${val}</b></div>`).join('')+'</div>'
const table=(labels,rows)=>'<div class="dTable"><table><thead><tr>'+labels.split('|').map(l=>'<th>'+l+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
const warn=text=>'<p class="bad">'+esc(text)+'</p>'
const poh='<a href="https://calaero.edu/wp-content/uploads/2023/05/Cessna_172SP_NavIII_POH_opt.pdf#page=169" target="_blank" rel="noopener">172S POH ↗</a>'
const tabs=['Aloft','Balance','Runway','Notices','Daylight','Divert fuel','Weather']
export function setupDispatch(load,state){
  const layers=overlays(state),modal=$('dispatch'),body=$('prepContent')
  let tab=0,token=0,airportData,aircraft,cache={},items=[],reports=[],radar=false,wx=true,shown=true
  const view=[winds,weights,runway,bulletins,light,alternates,weather]
  $('prepNav').innerHTML=tabs.map((t,i)=>'<button id="prep'+i+'">'+t+'</button>').join('')
  tabs.forEach((_,i)=>$('prep'+i).onclick=()=>show(i))
  function remember(){
    for(const el of body.querySelectorAll('input[type=number],input[type=text],select,textarea'))if(el.id!=='dFuel'&&el.id!=='dAt')cache[el.id]=el.value
  }
  const along=$('wxAlong')
  function show(i){
    if(modal.open&&i===tab)return
    const s=state()
    if(!s.total)return
    s.pause()
    if(modal.open)remember()
    if(aircraft!==s.aircraftName){cache={};aircraft=s.aircraftName}
    tab=i
    tabs.forEach((_,j)=>$('prep'+j).setAttribute('aria-pressed',String(i===j)))
    $('prepRoute').textContent=s.points[0].id+' → '+s.points.at(-1).id+'  /  '+n(s.total,1)+' NM  /  '+s.aircraftName
    const seq=++token
    if(body.contains(along)){along.hidden=true;modal.append(along)}
    body.replaceChildren()
    view[i](s,()=>seq===token&&modal.open)
    body.scrollTop=0
    if(!modal.open){s.showMap();modal.showModal()}
  }
  function render(html){
    body.innerHTML=html
    for(const el of body.querySelectorAll('input,select,textarea'))if(Object.hasOwn(cache,el.id))el.value=cache[el.id]
    body.oninput=null
  }
  modal.onkeydown=e=>e.stopPropagation()
  modal.onclose=()=>{remember();token++}
  $('openPrep').onclick=()=>show(tab)
  $('wx').onclick=$('radarStatus').onclick=()=>show(6)
  $('closePrep').onclick=()=>{modal.close();state().showMap()}
  const trip=s=>fuelPlan(s.prof,s.total,s.cfg.gs,s.fuel)
  const clock=s=>finite(s.time)?s.time:Date.now()
  const timeNote=s=>finite(s.time)?'Takeoff from Flight plan':'No takeoff set · using now'
  function startFuel(s){
    return field('dFuel','Starting usable · US gal',s.fuel.usable)
  }
  function syncFuel(s){
    $('usable').value=$('dFuel').value
    $('usable').dispatchEvent(new Event('input',{bubbles:true}))
    s.fuel=state().fuel
  }

  function winds(s,current){
    const legs=navlog(s).filter(r=>r.phase==='Cruise'&&r.distance>.001)
    const f=trip(s),time=clock(s)
    if(!legs.length||!f)return render(warn('No usable cruise segment. Check the profile, fuel and route.'))
    const nm=legs.reduce((a,r)=>a+r.distance,0)
    render(`<h3>Cruise wind triangle · ${n(s.cfg.alt)} ft MSL</h3>
    <p>${timeNote(s)} · ${stamp(time)}. Replace the TAS placeholder. Manual wind applies to all cruise legs.</p>
    ${grid(field('dTas','Cruise TAS · kt',s.cfg.gs,1,500),field('dFrom','Wind from · °T',0,0,360),field('dWind','Speed · kt',0,0,300))}
    <div class="dActions"><button id="dFetch">Fetch winds aloft</button><button id="dManual" disabled>Use manual wind</button><button id="applyWind" disabled>Apply cruise GS</button></div>
    <p>Apply replaces cruise GS and clears timed forecasts. Climb and descent unchanged.</p>
    <p>On request: up to 8 rounded cruise positions to <a href="https://open-meteo.com/en/docs" target="_blank" rel="noopener">Open-Meteo ↗</a> · CC BY 4.0. Nearest pressure level within 2,000 ft and hour within 30 min of planned midpoint ETA.</p>
    <div id="windSource"></div><div id="dOut"></div>`)
    let data,job=0
    function calc(){
      const tas=num('dTas')
      const rows=legs.map((r,i)=>{
        const w=data?.[i]??{from:num('dFrom'),kt:num('dWind')}
        const v=windTriangle(r.course,tas,w.from,w.kt)
        return {r,w,v,minutes:v?r.distance*60/v.gs:NaN}
      })
      const mins=rows.reduce((sum,x)=>sum+x.minutes,0),gs=60*nm/mins
      const delta=mins-nm*60/s.cfg.gs,gal=f.burn+delta*s.fuel.cruiseBurn/60
      $('dOut').innerHTML=(finite(gs)?metrics(['Cruise GS',n(gs,1)+' kt'],['Trip ETE',n(f.minutes+delta,1)+' min'],['Trip fuel',n(gal,1)+' gal'],['vs plan',signed(Math.abs(delta)<1e-6?0:delta)+' min']):
        warn('Check TAS and wind. A turn or unachievable ground track cannot be solved.'))+
        table('To|TC °T|From / kt|WCA °|TH °T|GS kt|Min'+(data?'|Level ft / UTC':''),rows.map(({r,w,v,minutes})=>[
          r.to,n(r.course),n(w.from)+' / '+n(w.kt),signed(v?.wca),v?n(Math.round(v.heading)%360):'—',n(v?.gs,1),n(minutes,1),...(data?[n(w.feet)+' / '+stamp(w.ms)]:[])]))+
        (finite(gs)&&(gs<30||gs>400)?warn('Outside the 30–400 kt profile range.'):'' )
      $('applyWind').disabled=!(gs>=30&&gs<=400)
      $('applyWind').textContent='Apply '+n(gs)+' kt average'
      $('applyWind').onclick=()=>{
        modal.close();$('gs').value=n(gs);$('gs').dispatchEvent(new Event('change',{bubbles:true}))
      }
    }
    function manual(){job++;data=null;$('dManual').disabled=true;$('windSource').textContent='Manual scenario';calc()}
    $('dManual').onclick=manual
    body.oninput=e=>e.target.id==='dTas'&&data?calc():manual()
    manual()
    $('dFetch').onclick=async()=>{
      const id=++job
      data=null
      $('dManual').disabled=false
      $('applyWind').disabled=true
      $('applyWind').textContent='Apply cruise GS'
      $('windSource').textContent='Requesting forecast…';$('dOut').replaceChildren()
      const count=Math.min(8,legs.length),ids=legs.map((_,i)=>Math.floor(i*count/legs.length))
      const samples=Array.from({length:count},(_,j)=>{
        const r=legs[ids.indexOf(j)]
        return locationAt(s.points,r.at-r.distance/2)
      })
      const hourly=levels.flatMap(l=>['wind_speed','wind_direction','geopotential_height'].map(k=>k+'_'+l+'hPa'))
      try{
        const query=new URLSearchParams({latitude:samples.map(p=>n(p[1],2)),longitude:samples.map(p=>n(p[0],2)),hourly,wind_speed_unit:'kn',timeformat:'unixtime',forecast_days:7})
        const response=await json('https://api.open-meteo.com/v1/forecast?'+query)
        if(!current()||job!==id)return
        const datasets=[response].flat()
        const winds=legs.map((r,i)=>windAt(datasets[ids[i]].hourly,time+60000*(r.elapsed-r.minutes/2),s.cfg.alt))
        if(winds.some(w=>!w))throw Error()
        data=winds;$('windSource').textContent='Forecast · '+count+' sites · '+winds.map(w=>w.level).filter((v,i,a)=>a.indexOf(v)===i).join(', ')+' hPa'
        calc()
      }catch{
        if(current()&&job===id){data=null;$('dOut').replaceChildren();$('windSource').innerHTML=warn('Forecast unavailable or outside time / height range. Use manual wind.')}
      }
    }
  }

  function weights(s){
    const example=s.preset==='172'
    const labels=['Basic empty','Front seats','Rear seats','Baggage A','Baggage B']
    render('<h3>Weight & balance · lb / in</h3><p>Enter aircraft records and actual arms from a common datum. Combine occupants only at the same arm. Starting fuel updates the main Fuel panel.</p>'+
      grid(startFuel(s),field('dDensity','Fuel · lb/gal',6,1,12),field('dArm','Fuel arm · in','',-999))+
      '<div class="dLoads"><b>Station</b><b>Weight · lb</b><b>Arm · in</b>'+labels.map((l,i)=>'<strong>'+l+'</strong>'+field('lb'+i,l+' lb',i>1?0:'')+field('arm'+i,l+' arm','',-999)).join('')+'</div>'+
      (example?'<p>172S normal category example · 2,558 lb ramp, 2,550 lb flight · '+poh+'</p>':
        grid(field('dRamp','Ramp limit lb'),field('dMax','Takeoff limit lb'),field('dLand','Landing limit lb'))+
        '<label>CG limits · one row per breakpoint: lb, forward in, aft in<textarea id="dLimits" placeholder="Enter POH rows in ascending weight order"></textarea></label>')+
      '<div id="dOut"></div><p>Single constant fuel arm. Takeoff subtracts the entire start/taxi/TO allowance; check actual brake-release weight separately. No in-flight envelope, compartment or structural approval.</p>')
    function calc(){
      const loads=labels.map((_,i)=>[num('lb'+i),num('arm'+i)])
      const gal=num('dFuel'),f=trip(s)
      const stages=[gal,gal-s.fuel.taxi,f?gal-f.burn:NaN]
      const limits=example?[2558,2550,2550]:['dRamp','dMax','dLand'].map(num)
      const rows=stages.map(g=>balance(loads,num('dArm'),num('dDensity'),g))
      if(!rows[0]||!(loads[0][0]>0)||!(loads[1][0]>0)){
        $('dOut').textContent='Enter empty and front seat weights, fuel and all loaded arms.';return
      }
      const cgRows=example?null:$('dLimits').value.trim().split('\n').map(line=>line.trim().split(/[,\s]+/).map(Number))
      const alerts=[]
      if(f?.margin<0)alerts.push('Not enough starting fuel for trip plus selected reserve.')
      if(limits.some(v=>!finite(v)))alerts.push('Missing weight limits · not fully checked.')
      if(example&&(gal>53||loads[3][0]+loads[4][0]>120||loads[4][0]>50))alerts.push('Check 172S usable fuel or baggage limits.')
      $('dOut').innerHTML=table('Stage|Fuel gal|lb|CG in|Moment lb·in|CG range|Weight left lb',rows.map((r,i)=>{
        const stage=['Ramp','Takeoff*','Landing'][i]
        if(!r){alerts.push(stage+': insufficient fuel or missing trip data.');return [stage,'—','—','—','—','—','—']}
        const range=i===0?null:example?limits172(r.weight):customLimits(cgRows,r.weight)
        if(r.weight>limits[i])alerts.push(stage+' overweight')
        if(i&&(!range||r.cg<range[0]||r.cg>range[1]))alerts.push(stage+(range?' outside CG limits':' CG not checked'))
        return [stage,n(stages[i],1),n(r.weight,1),n(r.cg,2),n(r.moment),range?range.map(v=>n(v,2)).join('–'):'—',signed(limits[i]-r.weight)]
      }))+alerts.map(warn).join('')
    }
    body.oninput=e=>{if(e.target.id==='dFuel')syncFuel(s);calc()};calc()
  }

  function runway(s){
    const example=s.preset==='172',archer=s.preset==='archer'
    const ends=[s.points[0],s.points.at(-1)]
    const source='https://www.squadron2.com/wp-content/uploads/2025/03/PA-28-181-Archer-II-POH-.pdf'
    const link=(page,label)=>'<a href="'+source+'#page='+page+'" target="_blank" rel="noopener">'+label+' ↗</a>'
    const mode=archer?'<label>Distance source<select id="dSource"><option value="chart">Archer II · VB-760 curves</option><option value="manual">My corrected POH distances</option></select></label>':''
    const notes=archer?'<div id="archerNotes"><p>Approximate chart readings · not tail-specific. Dry, paved, level. Enter each gross weight separately; defaults are 2,550 lb, not linked to Balance.</p>'+
      '<p>PA 0–4,000 ft · 50–80°F (10–26.66°C) · 2,050–2,550 lb · 0–15 kt headwind only. Some combinations fall off the plot. Rounded up to 25 ft.</p></div>':''
    function end({id},i){
      const conditions=i?'40° flaps · power off · 76 mph IAS · full stall touchdown · maximum braking.':'Full throttle before brake release.'
      return '<div class="runEnd"><h4>'+esc(id)+(i?' · Landing':' · Takeoff')+'</h4>'+
        grid(field('elev'+i,'Elevation ft',s.fields[id],-1500),field('setting'+i,'Altimeter inHg',29.92,25,35),field('oat'+i,'OAT °C',15,-90,65),field('len'+i,'Available ft'))+
        (archer?'<div id="curve'+i+'">'+grid(field('gross'+i,'Gross lb',2550,2050,2550),field('hw'+i,'Headwind kt',0,0,15),
          i?'':'<label>Takeoff flaps<select id="dFlaps"><option value="0">Up · 0°</option><option value="25">25°</option></select></label>')+
          '<p>'+conditions+' <span id="fig'+i+'"></span></p></div>':'')+
        (example?'':'<div id="manual'+i+'">'+grid(field('roll'+i,'POH roll ft'),field('total'+i,'POH over 50 ft'))+'</div>')+
        '<div id="rOut'+i+'" aria-live="polite"></div></div>'
    }
    render('<h3>Runway performance · ft</h3>'+grid(mode,field('dMargin','Extra distance buffer %',0,0,500))+notes+
      '<p>Replace example pressure and OAT. Enter verified available feet, not physical runway length.</p>'+
      ends.map(end).join('')+
      (example?'<p>'+poh+' · pp 5-15, 5-24 · interpolated fixed 2,550 lb short field, 10° takeoff / full flap landing, dry level pavement, zero wind. Not adjusted for Balance inputs. PA 0–8,000 ft, 0–40°C only.</p>':
      '<p id="manualNote">Use your POH distances already corrected for actual weight, conditions, wind and surface. Re-enter after any change.</p>'))
    function calc(){
      const curves=archer&&$('dSource').value==='chart'
      if(archer){
        $('archerNotes').hidden=!curves
        $('manualNote').hidden=curves
      }
      for(const i of [0,1]){
        const oat=num('oat'+i),a=atmosphere(num('elev'+i),num('setting'+i),oat)
        const flap=archer?(i?40:num('dFlaps')):null
        if(archer){
          $('curve'+i).hidden=!curves
          $('manual'+i).hidden=curves
          $('fig'+i).innerHTML=i?link(88,'Fig 5-29 / 30'):flap===25?link(76,'Fig 5-7 / 8'):link(74,'Fig 5-5 / 6')
        }
        const values=example?short172(a?.pa,oat,i):curves?archerRunway(a?.pa,oat,num('gross'+i),num('hw'+i),flap):[num('roll'+i),num('total'+i)]
        const available=num('len'+i),buffer=num('dMargin')
        const valid=a&&values&&values[0]>0&&values[1]>=values[0]
        const adjusted=valid?Math.ceil(values[1]*(100+buffer)/100):NaN
        const missing=curves?'Outside digitized curves. Check weight, headwind, PA and OAT or use manual POH distances.':example?'Outside table · no extrapolation':'Enter corrected distances.'
        $('rOut'+i).innerHTML=metrics(['PA',n(a?.pa)],['DA',n(a?.da)],['Roll',valid?n(values[0]):'—'],['Over 50 ft',valid?n(values[1]):'—'],['Buffered',n(adjusted)],['Remaining',signed(available-adjusted),available<adjusted])+
          (!a?warn('Check pressure, temperature and elevation.'):!valid?warn(missing):!finite(adjusted)?warn('Check buffer.'):!finite(available)?'Available distance not checked.':available<adjusted?warn('Buffered distance exceeds available runway. Verify the actual POH.'):'')
      }
    }
    body.oninput=e=>{
      if(!example&&/^(oat|setting|elev|gross|hw)/.test(e.target.id)){
        const i=e.target.id.at(-1);$('roll'+i).value=$('total'+i).value=''
      }
      calc()
    };calc()
  }

  function light(s){
    const time=clock(s),valid=s.prof.valid&&s.prof.at
    const duration=valid?s.prof.at(s.total).minutes:null
    const split=valid?darkness(s.points,s.prof,time):null
    render(`<h3>Daylight along the route</h3>
    <p>${timeNote(s)} · ${stamp(time)}. Set takeoff under Flight plan to try another time.</p>
    ${split?metrics(['Daylight',n(split.daylight,1)+' min'],['Civil twilight',n(split.twilight,1)+' min'],['Night',n(split.night,1)+' min',split.night>0]):warn('Route time unavailable.')}
    ${[s.points[0],s.points.at(-1)].map(({id,p},i)=>{
      if(i&&!finite(duration))return ''
      const ms=time+(i?duration*60000:0)
      return '<h4>'+esc(id)+(i?' · ETA ':' · Takeoff ')+stamp(ms)+'</h4>'+
        table('Event|UTC|Device · '+esc(Intl.DateTimeFormat().resolvedOptions().timeZone),daylight(p,ms).map((t,j)=>[
          ['Civil dawn','Sunrise','Sunset','Civil dusk'][j],stamp(t),finite(t)?new Date(t).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—']))
    }).join('')}
    <p>Approximate solar events · flat horizon, no terrain or altitude correction. One-minute samples along the preview; night below −6°. Not a logbook, light-use or passenger currency determination.</p>`)
  }

  async function alternates(s,current){
    render('<h3>Diversion fuel</h3><p>Compare a direct diversion from the selected point, including fuel already used and your '+n(s.fuel.reserveMin)+' min reserve. Starting fuel updates Fuel.</p>'+
      '<label id="dAnchor" for="dAt"></label><input type="range" id="dAt" min="0" max="10000" step="1">'+
      '<div class="dActions"><button id="dHere">Aircraft</button><button id="dEnd">Destination</button><button id="dJump">View on map</button></div>'+
      grid(startFuel(s),field('dMin','Min runway ft',2000),field('dDivGs','Direct GS kt',s.cfg.gs,1,500),field('dExtra','Extra min',10,0,600))+
      '<label><input type="checkbox" id="dGrade"> Listed 100LL only</label> <label><input type="checkbox" id="dPins"> Gold map pins</label>'+
      '<div id="dOut">Loading FAA airport snapshot…</div><p>Up to eight matches within 100 NM, excluding the destination. Constant cruise burn including extra time. No routing, terrain, pattern, weather, airport suitability or availability check. Confirm grade and supply.</p>')
    const anchor=()=>Number($('dAt').value)/10000*s.total
    $('dAt').value=Math.round(s.d/s.total*10000)
    layers.update('divert',[])
    body.oninput=e=>{if(e.target.id==='dFuel')syncFuel(s)}
    try{airportData??=await load('brief')}
    catch{if(current())$('dOut').innerHTML=warn('Airport snapshot unavailable.');return}
    if(!current())return
    function calc(){
      const at=anchor(),min=num('dMin'),gs=num('dDivGs'),extra=num('dExtra')
      const f=fuelPlan(s.prof,s.total,s.cfg.gs,s.fuel,at)
      $('dAnchor').textContent=n(at,1)+' NM from start · '+n(f?.used,1)+' gal used · '+n(s.fuel.cruiseBurn,1)+' GPH'
      const list=nearby(airportData.airports,s.db,locationAt(s.points,at),min,$('dGrade').checked?'100LL':'',s.points.at(-1).id)
      let short=false
      const rows=list.map(({airport:a,nm,course,longest})=>{
        const x=diversion(s.fuel,f?.used,nm,gs,extra)
        if(x?.margin<0)short=true
        return [a.id,n(course),n(nm,1),longest[1],a.fuel||'Unknown',n(x?.minutes,1),n(x?.burn,1),n(x?.required,1),signed(x?.margin)]
      })
      $('dOut').innerHTML=(rows.length?table('Airport|°T|NM|RWY ft|Fuel|Min|Divert gal|Start req.|vs reserve',rows):warn('No matches. Check filter and available snapshot.'))+
        (!f||!finite(gs)||!finite(extra)?warn('Fuel estimate unavailable.'):!finite(s.fuel.usable)?warn('Add starting fuel for reserve margin.'):short?warn('Negative margins use reserve or exceed available fuel.'):'' )
      layers.update('divert',$('dPins').checked?list.map(({pos,airport:a})=>({pos,title:a.id+' · '+a.name+' · diversion candidate only'})):[])
    }
    $('dHere').onclick=()=>{$('dAt').value=Math.round(s.d/s.total*10000);calc()}
    $('dEnd').onclick=()=>{$('dAt').value=10000;calc()}
    $('dJump').onclick=()=>{const at=anchor();modal.close();s.jump(at)}
    body.oninput=e=>{if(e.target.id==='dFuel')syncFuel(s);calc()};calc()
  }

  function bulletins(s,current){
    render(`<h3>TFR & NOTAM overlays</h3>
    ${warn('Local annotations only · no live FAA feed. No check of dates, altitude or activation. Missing overlays do not mean clear.')}
    <p><a href="https://tfr.faa.gov/tfr3/" target="_blank" rel="noopener">FAA TFR map ↗</a> · <a href="https://notams.aim.faa.gov/notamSearch/" target="_blank" rel="noopener">FAA NOTAM Search ↗</a></p>
    <label><input id="dShow" type="checkbox" ${shown?'checked':''}> Show coral overlays on both maps</label>
    <div id="dList"></div>
    <h4>Plot a published location</h4>
    <label>Notice ID, validity, limits<input id="dTitle" type="text" maxlength="500"></label>
    ${grid(field('dLat','Lat °N','',-90,90),field('dLon','Lon °E (west −)','',-180,180),field('dRadius','Radius NM · 0 pin',0,0,100))}
    <button id="dPin">Add annotation</button>
    <h4>Import GeoJSON · WGS84</h4>
    <p>Point, Polygon or MultiPolygon features · 2 MB max. Include name, description, effective and expires in properties. Local session only.</p>
    <input type="file" id="dFile" accept=".geojson,.json">
    <textarea aria-label="Paste GeoJSON" id="dGeo" placeholder="Paste GeoJSON here" maxlength="2000000"></textarea>
    <button id="dImport">Add GeoJSON</button> <button id="dClear">Clear overlays</button>
    <div id="dErr" role="alert"></div>`)
    function draw(){
      layers.update('notice',shown?items:[])
      $('dList').innerHTML='<p>'+items.length+' local annotations</p>'+items.map(f=>'<p>'+esc(f.properties.title)+'</p>').join('')
      $('dErr').textContent=''
    }
    function add(input){
      try{
        const next=notices(input)
        if(items.length+next.length>250)throw Error('Clear overlays first · 250 maximum.')
        items.push(...next);s.annotationsChanged();shown=$('dShow').checked=true;draw()
      }catch(e){$('dErr').textContent=e.message}
    }
    $('dPin').onclick=()=>{
      const p=[num('dLon'),num('dLat')],r=num('dRadius'),title=$('dTitle').value.trim()
      if(!title||!p.every(finite)||!finite(r)){$('dErr').textContent='Enter ID, coordinates and radius.';return}
      const ring=Array.from({length:96},(_,i)=>offset(p,i*Math.PI/48,r))
      add({type:'Feature',properties:{title},geometry:r?{type:'Polygon',coordinates:[[...ring,ring[0]]]}:{type:'Point',coordinates:p}})
    }
    $('dImport').onclick=async()=>{
      const file=$('dFile').files[0]
      if(file?.size>2000000){$('dErr').textContent='File too large.';return}
      try{
        const input=JSON.parse(file?await file.text():$('dGeo').value)
        if(current()){add(input);$('dFile').value=''}
      }catch{if(current())$('dErr').textContent='Cannot read GeoJSON.'}
    }
    $('dClear').onclick=()=>{items=[];s.annotationsChanged();draw()}
    $('dShow').onchange=e=>{shown=e.target.checked;draw()};draw()
  }

  function weather(s,current){
    render(`<h3>Weather layers</h3>
    <label><input id="dRadar" type="checkbox" ${radar?'checked':''}> IEM NEXRAD · both maps</label>
    <p>Requests map tiles from Iowa State. Latest mosaic on load, not a forecast. Age unknown, delayed or missing coverage. Toggle off/on to request again. Never use for storm avoidance.</p>
    <h4>Station reports · METAR + TAF</h4>
    <p>Request up to ten K-prefixed station IDs from NWS. Latest reports, not matched to ETA. TAF not issued at every station. Verify issue and valid times.</p>
    <label>US stations<input type="text" id="dIcao" maxlength="64" placeholder="KSJC KLVK" value="${esc([...new Set(s.points.filter(p=>Object.hasOwn(s.fields,p.id)).map(p=>p.id==='O22'?'KO22':p.id).filter(id=>/^K[A-Z0-9]{3}$/.test(id)))].slice(0,10).join(' '))}"></label>
    <div class="dActions"><button id="dRequest">Load METAR + TAF</button><button id="dReset">Clear reports</button></div>
    <label><input id="dWx" type="checkbox" ${wx?'checked':''}> Cyan station pins · tap to read</label>
    <p>Cloud bases ft AGL. VV = vertical visibility, not fog depth. Reports over 75 min marked stale. <a href="https://aviationweather.gov/gfa/?tab=clouds" target="_blank" rel="noopener">AWC cloud guidance ↗</a></p>
    <div id="dOut" role="status"></div>`)
    body.prepend(along);along.hidden=false
    let job=0
    function paint(){
      updateReports()
      $('dOut').innerHTML=reports.map(r=>'<pre>'+esc(r.title)+(r.pos?'':'\nNo unique map position')+'</pre>').join('')
    }
    $('dRadar').onchange=e=>{radar=e.target.checked;layers.setRadar(radar)}
    $('dWx').onchange=e=>{wx=e.target.checked;paint()}
    $('dReset').onclick=()=>{job++;reports=[];paint()}
    $('dRequest').onclick=async()=>{
      const ids=[...new Set($('dIcao').value.trim().toUpperCase().split(/[ ,]+/))]
      if(ids.length>10||ids.some(id=>!/^K[A-Z0-9]{3}$/.test(id))){job++;reports=[];paint();$('dOut').innerHTML=warn('Enter 1–10 station IDs, e.g. KSJC KLVK.');return}
      const ticket=++job;reports=[];paint();$('dOut').textContent='Checking NWS…'
      const result=await Promise.all(ids.map(station))
      if(!current()||job!==ticket)return
      reports=result.map(r=>({...r,pos:r.id==='KO22'?s.db.O22?.[0]:s.db[r.id]?.length===1?s.db[r.id][0]:null}));paint()
    }
    paint()
  }
  function updateReports(){
    for(const r of reports)r.title=reportTitle(r)
    layers.update('wx',wx?reports.filter(r=>r.pos&&(r.obs||r.t)):[])
  }
  setInterval(()=>{
    if(!reports.length)return
    updateReports()
    if(modal.open&&tab===6){
      const list=body.querySelectorAll('pre')
      reports.forEach((r,i)=>{if(list[i])list[i].textContent=r.title+(r.pos?'':'\nNo unique map position')})
    }
  },60000)
  return {showNoise:items=>layers.update('noise',items),showZones:items=>layers.update('special',items),annotations:()=>items.slice(),reports:()=>reports,chartReady:layers.chartReady,resetWeather(){
    reports=[];updateReports()
  },refresh(){
    $('openPrep').disabled=$('wx').disabled=false
    layers.update('divert',[])
    if(aircraft!==state().aircraftName)cache={}
    else for(const key of Object.keys(cache))if(/^(elev|setting|oat|len|roll|total|hw|gross|dIcao|dDivGs)/.test(key))delete cache[key]
    if(modal.open)modal.close()
  }}
}
