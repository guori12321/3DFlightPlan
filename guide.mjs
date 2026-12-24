import {closest,crossings,inboundAt,localNotes,turnCheck} from './arrival.mjs?v=arrival2'
import {fieldRange,columbiaFuel} from './brief-questions.mjs?v=arrival2'
import {locationAt} from './model.mjs?v=arrival2'
import {fuelPlan} from './fuel.mjs?v=plan1'

export const guideRoutes=['','VPCAL','VPBAV']
export function guideRoute(via){
  return ['KRHV',guideRoutes.includes(via)?via:'','O22'].filter(Boolean).join(' ')
}

// Compare like distances from the same departure, independent of the
// threshold logic that suppresses terminal alerts in the enroute scan.
export function climbMargins(track,prof){
  const segment=track.filter(s=>s.at>=5&&s.at<=10)
  if(!prof.valid||!segment.length||segment[0].at>5.11||segment.at(-1).at<9.89)return null
  let center=Infinity,side=Infinity,at,sideAt
  for(const [i,s] of segment.entries()){
    const alt=prof.altitude(s.at)
    if(![alt,s.height,s.nearby].every(Number.isFinite)||i&&s.at-segment[i-1].at>.101)return null
    if(alt-s.height<center){center=alt-s.height;at=s.at}
    if(alt-s.nearby<side){side=alt-s.nearby;sideAt=s.at}
  }
  return {center,side,at,sideAt}
}
export function guideOptions(hash){
  const params=new URLSearchParams(hash.slice(1))
  if(params.get('guide')!=='O22')return null
  const utc=params.get('utc')||''
  const time=/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(utc)?Date.parse(utc):NaN
  const via=params.get('via')
  return {via:guideRoutes.includes(via)?via:'',start:Number.isFinite(time)&&new Date(time).toISOString().slice(0,16)+'Z'===utc?time:null}
}
const choice=lang=>(zh,en)=>lang==='en'?en:zh
const english=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const pacific=new Intl.DateTimeFormat('zh-CN',{timeZone:'America/Los_Angeles',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function clockLabel(start,minutes,lang='zh'){
  const t=choice(lang)
  return start==null?'+'+minutes.toFixed(1)+t(' 分',' min'):(lang==='en'?english:pacific).format(start+Math.round(minutes)*60000)
}
const nm=x=>x.toFixed(1)+' NM'
const ft=x=>Math.round(x).toLocaleString('en-US')+' ft'
const county='https://www.tuolumnecounty.ca.gov/'
const faa='https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/'
const weather='https://aviationweather.gov/'
const services='https://www.airnav.com/airport/O22'

export function guideSteps(s,lang='zh'){
  const t=choice(lang)
  const {points,prof,cfg,db,total,fuel,terrain,holdTOD,start}=s
  const pattern=points.find(p=>p.pattern)
  const entry=points.find(p=>p.id==='45° entry'),dw=points.find(p=>p.id.endsWith(' DW'))
  const ref=db.O22[0],r=pattern.runway,side=r==='17'?t('右','right'):t('左','left')
  const time=at=>clockLabel(start,prof.at(at).minutes,lang)
  const where=at=>fieldRange(ref,locationAt(points,at))
  const bill=fuelPlan(prof,total,cfg.gs,fuel)
  const ten=inboundAt(points,ref,10)
  const notes=localNotes('O22',s.runways).map(v=>closest(points,v.p))
  const angle=turnCheck(points,cfg.patternGS)
  const layers=crossings(s).filter(b=>['B','C','D'].includes(b.id))
  const worst=terrain.filter(e=>e.at<=prof.top).sort((a,b)=>a.gap-b.gap)[0]
  const tod=prof.tod
  const via=points.find(p=>guideRoutes.includes(p.id))
  const segment=s.comparisons?.find(row=>row.via===(via?.id||''))?.margins
  const alerts=s.terminalAlerts||[]
  const lateral=alerts.filter(e=>e.label.startsWith('Side terrain'))
  const demo=via?t('经 ','Via ')+via.id+t(' 向北延长爬升段，再向东北越岭。',' the example climbs farther north before crossing the ridge to the northeast. '):t('直连示例较早转向东侧山脊。','The direct example turns toward the eastern ridge earlier. ')
  const extra=via?'KRHV → '+via.id+' → O22':'KRHV → O22'
  return [
    {title:t('出发前核对','Preflight'),at:0,lines:[
      extra+t(' · PA-28-181 Archer II。',' · PA-28-181 Archer II. ')+demo+t('离场及起落航线为示意。第 3 步可对比爬升净空。','Departure and traffic patterns are illustrative. Compare climb margins in step 3.'),
      t('试算巡航 ','Modeled cruise ')+ft(cfg.alt)+t(' MSL，地速 ',' MSL at ')+cfg.gs+t(' kt，无高空风修正。',' kt GS without winds aloft. ')+(bill?t('含滑行约用 ','Estimated burn including taxi is ')+bill.burn.toFixed(1)+t(' gal，另计 ',' gal, plus a ')+fuel.reserveMin+t(' 分钟储备 ',' min reserve of ')+bill.reserve.toFixed(1)+t(' gal。',' gal. '):t('油量未计算。','No fuel estimate. '))+t('需按实机重量、POH、备降与油量复核。','Check actual weight, POH, alternates and fuel.'),
      t('查看两场和沿途的天气、山地遮蔽、结冰层、风、PIREP、NOTAM 和 TFR。确认备降场及返航条件。','Review both airports and the route for weather, mountain obscuration, freezing levels, winds, PIREPs, NOTAMs and TFRs. Review alternates and turnaround criteria.')],
      links:[[t('航空天气','Aviation weather'),weather],['NOTAM','https://notams.aim.faa.gov/notamSearch/'],['TFR','https://tfr.faa.gov/tfr3/']]},
    {title:t('离场与空域','Departure'),at:points.find(p=>p.noise)?.at??0,lines:[
      t('KRHV 塔台运行时以 ATIS、地面和塔台指令为准。31R 和 Quiet One 仅示意学校附近降噪，虚拟转弯点不可用作离场指令。','When KRHV tower is open, review ATIS and follow ground and tower instructions. The 31R Quiet One example illustrates noise considerations near schools. Its turn points are not departure instructions.'),
      t('以下是沿示例航迹距起点的范围和空域边界（ft MSL）。核对服务时间、重叠空域和通信要求。边界没有安全余量。','Ranges are measured along the example route from departure. Airspace limits are in ft MSL without a buffer. Check hours, overlapping layers and communication requirements.')],
      spots:layers.map(b=>[b.code+' '+b.id+' · '+b.lo.toFixed(1)+'–'+nm(b.hi)+' · '+(b.floor??'SFC')+'–'+(b.exclusive?'<':'')+b.top+' · '+(b.spans.length?t('相交','intersects'):t('高度分离','vertically separated')),b.lo]),
      links:[[t('KRHV 降噪图','KRHV noise map'),'https://files.santaclaracounty.gov/exjcpb1466/migrated/PilotInsert-RHV.pdf'],[t('FAA 机场资料','FAA airport data'),faa]]},
    {title:t('爬升越岭','Climb'),at:segment?.at??worst?.at??5,lines:[
      demo+t('巡航仍为 ','Cruise remains at ')+ft(cfg.alt)+t(' MSL。爬升初段还未到巡航高度，单独调高巡航值不能解决这里的净空问题。',' MSL. Raising the cruise altitude alone does not fix low margins early in the climb.'),
      t('复核 KRHV D、邻近的 SJC C 和上方 SFO B。试算未计障碍物、风漂、转弯半径或实机爬升差异，不能据此判断可飞。','Review KRHV D, nearby SJC C and SFO B overhead. This model omits obstacles, drift, turn radius and actual climb variations. It cannot establish feasibility.'),
      ...(alerts.length?[t('两端 2 NM 内仍有地形提示。侧方负值表示旁边地形高于模型，需单独复核。','Terrain flags remain within 2 NM of an endpoint. A negative side margin means nearby terrain rises above the modeled altitude.')]:[])],
      spots:[
        ...(segment?[[t('5–10 NM 中心线最低 · ','5–10 NM center minimum · ')+nm(segment.at)+' · '+ft(segment.center),segment.at],
          [t('5–10 NM 侧方最小差 · ','5–10 NM side minimum · ')+nm(segment.sideAt)+' · '+ft(segment.side),segment.sideAt]]:[]),
        ...(via?[[via.id+t(' · 起点后 ',' · from start ')+nm(via.at)+t(' · 模拟 ',' · modeled ')+ft(prof.altitude(via.at))+' MSL',via.at]]:[]),
        ...terrain.map(e=>[t('低净空 · ','Low margin · ')+nm(e.at)+' · '+ft(e.gap),e.at]),
        ...alerts.map(e=>[(e.at<2?t('离场','Departure'):t('到场','Arrival'))+' · '+(lateral.includes(e)?t('侧方高度差','side margin'):t('中心线净空','center clearance'))+' '+ft(e.gap)+' · '+nm(e.at),e.at])
      ],links:[[t('FAA 航图','FAA charts'),'https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/vfr/']]},
    {title:t('山谷与下降','Descent'),at:(prof.top+tod)/2,lines:[
      t('进入中央谷地前后，对照实际能见度、云底与沿线备降场。留意雾、山麓地形抬升及高空风对到场时间的影响。','Check visibility, ceilings and alternate airports across the Central Valley. Watch for fog, rising foothills and changes in ETA from winds aloft.'),
      holdTOD?t('地形有警告或采样未完成，暂停显示下降点。请先核对爬升段与到场段，不可按剖面自动下降。','Descent point withheld due to terrain flags or missing samples. Review climb and arrival terrain. Do not descend based on this profile.'):
        t('模型下降点 ','Modeled descent at ')+time(tod)+t('，相对 O22 ',' · relative to O22 ')+where(tod)+t('，沿线余 ',' · remaining ')+nm(total-tod)+t('。按 ','. Based on ')+cfg.fpm+t(' ft/min、',' ft/min and ')+cfg.descentGS+t(' kt 试算，须独立复核地形和空域。',' kt. Verify terrain and airspace independently.'),
      t('AWOS-3 124.65 · 209-536-9384。结合最新风、云底、能见度、气压和交通，重新评估到场与备降。','AWOS-3 124.65 · 209-536-9384. Reassess arrival and alternates using current wind, ceiling, visibility, pressure and traffic.')],
      spots:holdTOD?[]:[[t('查看模型下降点','Show modeled descent'),tod]],links:[[t('天气与 PIREP','Weather and PIREPs'),weather]]},
    {title:t('到场与跑道','Runways'),at:ten??pattern.at,lines:[
      t('距场约 10 NM 的复核点。O22 无塔台，CTAF/UNICOM 122.975。监听并观察现有交通，核对风向袋、消防机和直升机活动。没有确认使用中的跑道。','Review at about 10 NM. O22 is non-towered, CTAF/UNICOM 122.975. Listen and look for traffic, check the windsock, firefighting aircraft and helicopters. No active runway confirmed.'),
      t('17 右航线，入口内移 598 ft，入口后约 4,075 ft，VASI 4.55°。35 左航线，内移 384 ft，约 4,289 ft，VASI 4.0°，偏离中线左右超过 5° 不可用。','17 right traffic, 598 ft displacement, about 4,075 ft beyond threshold, VASI 4.55°. 35 left traffic, 384 ft displacement, about 4,289 ft, VASI 4.0° unusable more than 5° either side of centerline.'),
      t('向北上坡 1%。长度为几何估算，需核实可用距离和性能。35 落地偏好针对喷气机。11 禁止起飞，11 月至 3 月不建议用 29 及北侧草地滑行道。','1% uphill northbound. Verify available distances and performance independently of these geometric estimates. The 35 landing preference applies to jets. No takeoffs on 11. Runway 29 and the north turf taxiway are discouraged November–March.')],
      links:[[t('FAA 机场资料','FAA airport data'),faa],[t('县机场信息','County airport'),county+'372/Columbia-Airport']]},
    {title:t('降噪地标','Noise'),at:notes[0].at,lines:[
      t('机场西南的 Highway 49 大桥周边、东侧学校和历史公园、Sonora 市中心都是敏感区。县方建议尽量绕开，未核实有可豁免的高度。','Sensitive areas include the Highway 49 bridge southwest of the field, schools and the historic park to the east, and downtown Sonora. The county asks pilots to avoid them when possible. No exemption altitude verified.'),
      t('点击查看航迹最近处。数字是到近似地标的水平距离，地图标注不代表区域边界。','Select a landmark to see the closest point. Distances are horizontal to approximate locations. Markers do not define boundaries.')],
      spots:notes.slice(0,3).map((v,i)=>[[t('49 号公路桥','Highway 49 bridge'),t('历史公园','Historic park'),t('Sonora 市中心','Downtown Sonora')][i]+' · '+nm(v.nm),v.at]),
      links:[[t('县降噪说明','County noise guidance'),county+'374/Noise-Sensitive-Areas']]},
    {title:t('45° 加入','45° entry'),at:entry.at,lines:[
      'RWY '+r+t(' · 西侧',' · West side, ')+side+t('航线。先看平飞点与 45° 段，再看如何接入 downwind 中段。示例避免沿来向直接延伸到 final。',' traffic. Review level-off and the 45° segment to midfield downwind. The example avoids extending the inbound track straight to final.'),
      t('模拟高度 ','Modeled altitude ')+ft(prof.goal)+t(' MSL（场高以上 ',' MSL (')+ft(cfg.target)+t('）。需核实适用 TPA。800 ft AFE 仅用于草地 11/29。',' above field). Verify the applicable TPA. 800 ft AFE applies only to turf 11/29.'),
      t('从 45° 点至 downwind 约 ','Distance from the 45° point to downwind is about ')+nm(dw.at-entry.at)+t('。','. ')+(angle==null?'':t('按 ','At ')+cfg.patternGS+t(' kt 算，最紧转弯约 ',' kt the tightest turn takes about ')+Math.round(angle)+t('° 坡度。','° of bank. '))+t('方位以机场为参照。几何未考虑风漂和其他飞机。','Directions are relative to the field. Geometry ignores wind drift and traffic.')],
      spots:[[t('模型平飞','Level-off'),pattern.at],[t('45° 起点','Start of 45°'),entry.at],[t('中段 downwind','Midfield downwind'),dw.at]].map(([name,at])=>[name+' · '+time(at)+' · '+where(at),at]),
      links:[[t('FAA 非塔台机场通告','FAA non-towered guidance'),'https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-66C.pdf']]},
    {title:t('五边与风变','Final & wind'),at:points.find(p=>p.abeam)?.at??dw.at,lines:[
      t('对照三边、四边和五边，留意其他航线及直入交通。图中垂直轨迹不模拟 VASI。提前按实机标准评估稳定进近、复飞与备降条件。','Review downwind, base and final in relation to pattern and straight-in traffic. The vertical profile does not simulate VASI. Review stabilized approach, go-around and alternate criteria for the actual aircraft.'),
      t('FAA 提醒 17/35 中点附近可能因地形出现风速、风向变化。这里只标注可能风变的位置，未确认存在风切变。再查 AWOS、PIREP 和最新通报。','The FAA notes possible terrain-related changes in wind speed and direction near midfield on 17/35. This indicates potential variability, not confirmed wind shear. Check AWOS, PIREPs and recent advisories.')],
      spots:points.filter(p=>!p.curve&&p.at>dw.at&&p.at<total).map(p=>[p.id+' · '+time(p.at),p.at]),links:[[t('FAA 机场资料','FAA airport data'),faa],[t('航空天气','Aviation weather'),weather]]},
    {title:t('停机与加油','Parking & fuel'),at:total,lines:[
      t('终点在入口，未画滑行路线。历史访客记录称临时停机在航站楼前，100LL 自助泵在跑道东侧、停机区以北。核实当天机位与滑行路线，留意 35 端直升机及消防区。','The preview ends at the threshold. No taxi route is shown. Past visitors reported transient parking in front of the terminal and a self-service 100LL pump east of the runway, north of parking. Confirm parking and taxi routes locally. Check for helicopters near 35 and firefighting areas.'),
      t('Bald Eagle Aviation · 209-533-4616。','Bald Eagle Aviation · 209-533-4616. ')+columbiaFuel.date+t(' 报价每美制加仑自助 $',' reported US gallon prices · self-service $')+columbiaFuel.self+t('、全服务 $',', full service $')+columbiaFuel.full+t('。当天价格和服务时间待确认。','. Verify current prices and service hours.'),
      t('日间和过夜停机费待核实，可询县机场 209-533-5685。露营费另计。航站楼后有 Dondero Trail 通往历史小镇。','Day and overnight parking fees are unverified. County airport office 209-533-5685. Camping is separate. Dondero Trail behind the terminal leads to the historic town.')],
      links:[[t('油价记录','Fuel record'),services],[t('机场服务','Airport services'),county+'372/Columbia-Airport'],[t('步道与露营','Trail and camping'),county+'705/Columbia-Airport-Campground']]}
  ]
}

export function mountGuide({language,state,jump,hide,prepare,change,forecast,initialVia}){
  const pane=document.getElementById('tripBrief')
  const el=(tag,text,parent)=>{
    const node=document.createElement(tag)
    node.textContent=text
    parent.append(node)
    return node
  }
  const button=(parent,text,fn)=>{
    const b=el('button',text,parent)
    b.type='button'
    b.onclick=fn
    return b
  }
  const box=el('div','',pane)
  box.id='walkthrough'
  const t=(zh,en)=>language()==='en'?en:zh
  let step=initialVia?2:0,busy=false,failed=false
  const visible=()=>!pane.hidden&&pane.dataset.view==='guide'
  const open=()=>{
    prepare()
    pane.dataset.view='guide'
    pane.hidden=false
    select(step)
  }
  const toggle=button(document.getElementById('tools'),t('讲解','Guide'),()=>visible()?hide():open())
  toggle.id='guideToggle'
  toggle.setAttribute('aria-controls','tripBrief')
  toggle.parentNode.prepend(toggle)
  function select(i){
    step=i
    pane.scrollTop=0
    const at=render()
    jump(at,step===1||step>=4)
  }
  function render(centerClimb=false){
    const lang=language()
    box.lang=lang==='en'?'en':'zh-CN'
    toggle.textContent=t('讲解','Guide')
    if(!visible())return
    const s=state(),{total,prof,start,terrain,checked,holdTOD,marks}=s
    const steps=guideSteps(s,lang),item=steps[step]
    const time=at=>clockLabel(start,prof.at(at).minutes,lang)
    const r=s.points.find(p=>p.pattern).runway
    box.replaceChildren()
    const bar=el('div','',box)
    bar.className='guideBar'
    el('b',s.via?t('经 ','Via ')+s.via:'KRHV → O22',bar)
    for(const id of ['17','35']){
      const b=button(bar,id+(id==='17'?t(' 右',' Right'):t(' 左',' Left')),()=>{if(id!==r){failed=false;change(id,s.via);open()}})
      b.setAttribute('aria-pressed',String(r===id))
      b.disabled=busy
    }
    button(bar,t('收起','Hide'),hide)
    el('small',(start==null?t('模拟用时 ','Elapsed ')+time(total):t('加州时间 ','Pacific time ')+time(0)+' → '+time(total))+' · '+nm(total),box)
    const low=terrain.length?Math.min(...terrain.map(e=>e.gap)):null
    const warning=!checked?t('地形采样中','Sampling terrain'):terrain.length?terrain.length+t(' 段低净空 · 最低 ',' low margins · min ')+ft(low)+(s.incomplete?t(' · 数据不全',' · partial data'):''):holdTOD?t('地形数据不完整','Terrain incomplete'):s.terminalAlerts.length?t('起降段仍有地形提示','Endpoint terrain flags'):t('未检查障碍物','Obstacles unchecked')
    const alert=button(box,warning+t(' · 仅预演，禁止导航',' · Rehearsal only · No navigation'),()=>select(2))
    alert.className='guideWarn'
    const nav=el('div','',box)
    nav.className='guideSteps'
    if(step===2){
      nav.classList.add('onClimb')
      const picker=el('select','',nav)
      picker.setAttribute('aria-label',t('切换讲解阶段','Select guide step'))
      steps.forEach(({title},i)=>picker.add(new Option((i+1)+' '+title,i,false,i===step)))
      picker.onchange=()=>select(Number(picker.value))
    }
    steps.forEach(({title},i)=>{
      const b=button(nav,(i+1)+' '+title,()=>select(i))
      b.setAttribute('aria-pressed',String(step===i))
    })
    const heading=el('div','',box)
    heading.className='guideBar'
    el('b',item.title,heading)
    button(heading,t('定位','Locate'),()=>select(step))
    button(heading,step===steps.length-1?t('重看 ↺','Replay ↺'):t('下一步 →','Next →'),()=>select((step+1)%steps.length))
    el('small',time(item.at)+t(' · 起点后 ',' · from start ')+nm(item.at)+t(' · 沿线余 ',' · remaining ')+nm(total-item.at),box)
    if(step===2){
      const comparison=el('div','',box)
      comparison.className='guideCompare'
      el('small',t('起点后 5–10 NM · 各航迹分别采样 · 点击切换','5–10 NM from start · sampled separately · select a route'),comparison)
      for(const {via,margins} of s.comparisons){
        const active=s.via===via
        const buttonRow=button(comparison,'',()=>{
          if(active){select(2);return}
          failed=false
          change(r,via)
          open()
        })
        buttonRow.disabled=busy
        buttonRow.setAttribute('aria-pressed',String(active))
        el('b',via||t('原直连','Direct'),buttonRow)
        el('span',t('中心 ','Center ')+(margins?ft(margins.center):'—'),buttonRow)
        el('span',t('侧方 ','Side ')+(margins?ft(margins.side):'—'),buttonRow)
      }
      el('small',t('中心为最低模拟离地高度，侧方为飞机高度减去左右 0.25 和 0.5 NM 处地形高度的最小值。— 表示采样未完成或缺失。','Center shows the lowest modeled AGL. Side shows the smallest gap above terrain at 0.25 and 0.5 NM on either side. A dash means pending or missing samples.'),comparison)
    }
    for(const line of item.lines)el('p',line,box)
    for(const [label,at] of item.spots||[])button(box,label+' ↗',()=>jump(at,step!==2&&step!==3)).className='guideSpot'
    if([0,3,4].includes(step)&&start!=null){
      const wx=el('div','',box)
      wx.className='guideWx'
      const b=button(wx,busy?t('读取中…','Loading…'):t('查看沿途逐小时天气','Hourly route weather'),async()=>{
        busy=true
        render()
        try{failed=!(await forecast())}catch{failed=true}
        finally{busy=false;render()}
      })
      b.disabled=busy
      el('small',t('点击向 NWS 发送取整至 0.01° 的采样点。仅地面预报，时间为 UTC，缓存 10 分钟。','Sends sample locations rounded to 0.01° to NWS on request. Surface forecasts only, UTC, cached for 10 minutes.'),wx)
      if(failed)el('p',t('预报读取失败，请核对官方天气。','Forecast unavailable. Check official weather.'),wx)
      for(const m of marks)button(wx,nm(m.at)+' · '+m.detail,()=>jump(m.at,false)).className='guideSpot'
    }
    const links=el('div','',box)
    links.className='guideLinks'
    for(const [name,url] of item.links||[]){
      const a=el('a',name+' ↗',links)
      a.href=url
      a.target='_blank'
      a.rel='noopener noreferrer'
    }
    el('small',t('FAA 静态资料 · 2026/11/26 至 12/24 换版。未实时核实交通、NOTAM 和 TFR。','FAA snapshot · 26 Nov to 24 Dec 2026. Traffic, NOTAMs and TFRs have not been checked live.'),box)
    if(centerClimb&&step===2)jump(item.at,false)
    return item.at
  }
  return {open,render,remove(){if(visible())hide();toggle.remove();box.remove()}}
}
