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
const pacific=new Intl.DateTimeFormat('zh-CN',{timeZone:'America/Los_Angeles',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function clockLabel(start,minutes){
  return start==null?'+'+minutes.toFixed(1)+' 分':pacific.format(start+Math.round(minutes)*60000)
}
const nm=x=>x.toFixed(1)+' NM'
const ft=x=>Math.round(x).toLocaleString('en-US')+' ft'
const county='https://www.tuolumnecounty.ca.gov/'
const faa='https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/'
const weather='https://aviationweather.gov/'
const services='https://www.airnav.com/airport/O22'

export function guideSteps(s){
  const {points,prof,cfg,db,total,fuel,terrain,holdTOD,start}=s
  const pattern=points.find(p=>p.pattern)
  const entry=points.find(p=>p.id==='45° entry'),dw=points.find(p=>p.id.endsWith(' DW'))
  const ref=db.O22[0],r=pattern.runway,side=r==='17'?'右':'左'
  const time=at=>clockLabel(start,prof.at(at).minutes)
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
  const demo=via?'经 '+via.id+' 向北延长爬升段，再向东北越岭。':'直连示例较早转向东侧山脊。'
  const extra=via?'KRHV → '+via.id+' → O22':'KRHV → O22'
  return [
    {title:'出发前核对',at:0,lines:[
      extra+' · PA-28-181 Archer II。'+demo+'离场及起落航线为示意。第 3 步可对比爬升净空。',
      '试算巡航 '+ft(cfg.alt)+' MSL，地速 '+cfg.gs+' kt，无高空风修正。'+(bill?'含滑行约用 '+bill.burn.toFixed(1)+' gal，另计 '+fuel.reserveMin+' 分钟储备 '+bill.reserve.toFixed(1)+' gal。':'油量未计算。')+'需按实机重量、POH、备降与油量复核。',
      '查看两场和沿途的天气、山地遮蔽、结冰层、风、PIREP、NOTAM 和 TFR。确认备降场及返航条件。'],
      links:[['航空天气',weather],['NOTAM','https://notams.aim.faa.gov/notamSearch/'],['TFR','https://tfr.faa.gov/tfr3/']]},
    {title:'离场与空域',at:points.find(p=>p.noise)?.at??0,lines:[
      'KRHV 塔台运行时以 ATIS、地面和塔台指令为准。31R 和 Quiet One 仅示意学校附近降噪，虚拟转弯点不可用作离场指令。',
      '以下是沿示例航迹距起点的范围和空域边界（ft MSL）。核对服务时间、重叠空域和通信要求。边界没有安全余量。'],
      spots:layers.map(b=>[b.code+' '+b.id+' · '+b.lo.toFixed(1)+'–'+nm(b.hi)+' · '+(b.floor??'SFC')+'–'+(b.exclusive?'<':'')+b.top+' · '+(b.spans.length?'相交':'高度分离'),b.lo]),
      links:[['KRHV 降噪图','https://files.santaclaracounty.gov/exjcpb1466/migrated/PilotInsert-RHV.pdf'],['FAA 机场资料',faa]]},
    {title:'爬升越岭',at:segment?.at??worst?.at??5,lines:[
      demo+'巡航仍为 '+ft(cfg.alt)+' MSL。爬升初段还未到巡航高度，单独调高巡航值不能解决这里的净空问题。',
      '复核 KRHV D、邻近的 SJC C 和上方 SFO B。试算未计障碍物、风漂、转弯半径或实机爬升差异，不能据此判断可飞。',
      ...(alerts.length?['两端 2 NM 内仍有地形提示。侧方负值表示旁边地形高于模型，需单独复核。']:[])],
      spots:[
        ...(segment?[['5–10 NM 中心线最低 · '+nm(segment.at)+' · '+ft(segment.center),segment.at],
          ['5–10 NM 侧方最小差 · '+nm(segment.sideAt)+' · '+ft(segment.side),segment.sideAt]]:[]),
        ...(via?[[via.id+' · 起点后 '+nm(via.at)+' · 模拟 '+ft(prof.altitude(via.at))+' MSL',via.at]]:[]),
        ...terrain.map(e=>['低净空 · '+nm(e.at)+' · '+ft(e.gap),e.at]),
        ...alerts.map(e=>[(e.at<2?'离场':'到场')+' · '+(lateral.includes(e)?'侧方高度差':'中心线净空')+' '+ft(e.gap)+' · '+nm(e.at),e.at])
      ],links:[['FAA 航图','https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/vfr/']]},
    {title:'山谷与下降',at:(prof.top+tod)/2,lines:[
      '进入中央谷地前后，对照实际能见度、云底与沿线备降场。留意雾、山麓地形抬升及高空风对到场时间的影响。',
      holdTOD?'地形有警告或采样未完成，暂停显示下降点。请先核对爬升段与到场段，不可按剖面自动下降。':
        '模型下降点 '+time(tod)+'，相对 O22 '+where(tod)+'，沿线余 '+nm(total-tod)+'。按 '+cfg.fpm+' ft/min、'+cfg.descentGS+' kt 试算，须独立复核地形和空域。',
      'AWOS-3 124.65 · 209-536-9384。结合最新风、云底、能见度、气压和交通，重新评估到场与备降。'],
      spots:holdTOD?[]:[['查看模型下降点',tod]],links:[['天气与 PIREP',weather]]},
    {title:'到场与跑道',at:ten??pattern.at,lines:[
      '距场约 10 NM 的复核点。O22 无塔台，CTAF/UNICOM 122.975。监听并观察现有交通，核对风向袋、消防机和直升机活动。没有确认使用中的跑道。',
      '17 右航线，入口内移 598 ft，入口后约 4,075 ft，VASI 4.55°。35 左航线，内移 384 ft，约 4,289 ft，VASI 4.0°，偏离中线左右超过 5° 不可用。',
      '向北上坡 1%。长度为几何估算，需核实可用距离和性能。35 落地偏好针对喷气机。11 禁止起飞，11 月至 3 月不建议用 29 及北侧草地滑行道。'],
      links:[['FAA 机场资料',faa],['县机场信息',county+'372/Columbia-Airport']]},
    {title:'降噪地标',at:notes[0].at,lines:[
      '机场西南的 Highway 49 大桥周边、东侧学校和历史公园、Sonora 市中心都是敏感区。县方建议尽量绕开，未核实有可豁免的高度。',
      '点击查看航迹最近处。数字是到近似地标的水平距离，地图标注不代表区域边界。'],
      spots:notes.slice(0,3).map((v,i)=>[['49 号公路桥','历史公园','Sonora 市中心'][i]+' · '+nm(v.nm),v.at]),
      links:[['县降噪说明',county+'374/Noise-Sensitive-Areas']]},
    {title:'45° 加入',at:entry.at,lines:[
      'RWY '+r+' · 西侧'+side+'航线。先看平飞点与 45° 段，再看如何接入 downwind 中段。示例避免沿来向直接延伸到 final。',
      '模拟高度 '+ft(prof.goal)+' MSL（场高以上 '+ft(cfg.target)+'）。需核实适用 TPA。800 ft AFE 仅用于草地 11/29。',
      '从 45° 点至 downwind 约 '+nm(dw.at-entry.at)+'。'+(angle==null?'':'按 '+cfg.patternGS+' kt 算，最紧转弯约 '+Math.round(angle)+'° 坡度。')+'方位以机场为参照。几何未考虑风漂和其他飞机。'],
      spots:[['模型平飞',pattern.at],['45° 起点',entry.at],['中段 downwind',dw.at]].map(([name,at])=>[name+' · '+time(at)+' · '+where(at),at]),
      links:[['FAA 非塔台机场通告','https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC_90-66C.pdf']]},
    {title:'五边与风变',at:points.find(p=>p.abeam)?.at??dw.at,lines:[
      '对照三边、四边和五边，留意其他航线及直入交通。图中垂直轨迹不模拟 VASI。提前按实机标准评估稳定进近、复飞与备降条件。',
      'FAA 提醒 17/35 中点附近可能因地形出现风速、风向变化。这里只标注可能风变的位置，未确认存在风切变。再查 AWOS、PIREP 和最新通报。'],
      spots:points.filter(p=>!p.curve&&p.at>dw.at&&p.at<total).map(p=>[p.id+' · '+time(p.at),p.at]),links:[['FAA 机场资料',faa],['航空天气',weather]]},
    {title:'停机与加油',at:total,lines:[
      '终点在入口，未画滑行路线。历史访客记录称临时停机在航站楼前，100LL 自助泵在跑道东侧、停机区以北。核实当天机位与滑行路线，留意 35 端直升机及消防区。',
      'Bald Eagle Aviation · 209-533-4616。'+columbiaFuel.date+' 报价每美制加仑自助 $'+columbiaFuel.self+'、全服务 $'+columbiaFuel.full+'。当天价格和服务时间待确认。',
      '日间和过夜停机费待核实，可询县机场 209-533-5685。露营费另计。航站楼后有 Dondero Trail 通往历史小镇。'],
      links:[['油价记录',services],['机场服务',county+'372/Columbia-Airport'],['步道与露营',county+'705/Columbia-Airport-Campground']]}
  ]
}

export function mountGuide({state,jump,hide,prepare,change,forecast,initialVia}){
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
  box.lang='zh-CN'
  let step=initialVia?2:0,busy=false,failed=false
  const visible=()=>!pane.hidden&&pane.dataset.view==='guide'
  const open=()=>{
    prepare()
    pane.dataset.view='guide'
    pane.hidden=false
    select(step)
  }
  const toggle=button(document.getElementById('tools'),'讲解',()=>visible()?hide():open())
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
    if(!visible())return
    const s=state(),{total,prof,start,terrain,checked,holdTOD,marks}=s
    const steps=guideSteps(s),item=steps[step]
    const time=at=>clockLabel(start,prof.at(at).minutes)
    const r=s.points.find(p=>p.pattern).runway
    box.replaceChildren()
    const bar=el('div','',box)
    bar.className='guideBar'
    el('b',s.via?'经 '+s.via:'KRHV → O22',bar)
    for(const id of ['17','35']){
      const b=button(bar,id+(id==='17'?' 右':' 左'),()=>{if(id!==r){failed=false;change(id,s.via);open()}})
      b.setAttribute('aria-pressed',String(r===id))
      b.disabled=busy
    }
    button(bar,'收起',hide)
    el('small',(start==null?'模拟用时 '+time(total):'加州时间 '+time(0)+' → '+time(total))+' · '+nm(total),box)
    const low=terrain.length?Math.min(...terrain.map(e=>e.gap)):null
    const warning=!checked?'地形采样中':terrain.length?terrain.length+' 段低净空 · 最低 '+ft(low)+(s.incomplete?' · 数据不全':''):holdTOD?'地形数据不完整':s.terminalAlerts.length?'起降段仍有地形提示':'未检查障碍物'
    const alert=button(box,warning+' · 仅预演，禁止导航',()=>select(2))
    alert.className='guideWarn'
    const nav=el('div','',box)
    nav.className='guideSteps'
    if(step===2){
      nav.classList.add('onClimb')
      const picker=el('select','',nav)
      picker.setAttribute('aria-label','切换讲解阶段')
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
    button(heading,'定位',()=>select(step))
    button(heading,step===steps.length-1?'重看 ↺':'下一步 →',()=>select((step+1)%steps.length))
    el('small',time(item.at)+' · 起点后 '+nm(item.at)+' · 沿线余 '+nm(total-item.at),box)
    if(step===2){
      const comparison=el('div','',box)
      comparison.className='guideCompare'
      el('small','起点后 5–10 NM · 各航迹分别采样 · 点击切换',comparison)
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
        el('b',via||'原直连',buttonRow)
        el('span','中心 '+(margins?ft(margins.center):'—'),buttonRow)
        el('span','侧方 '+(margins?ft(margins.side):'—'),buttonRow)
      }
      el('small','中心为最低模拟离地高度，侧方为飞机高度减去左右 0.25 和 0.5 NM 处地形高度的最小值。— 表示采样未完成或缺失。',comparison)
    }
    for(const line of item.lines)el('p',line,box)
    for(const [label,at] of item.spots||[])button(box,label+' ↗',()=>jump(at,step!==2&&step!==3)).className='guideSpot'
    if([0,3,4].includes(step)&&start!=null){
      const wx=el('div','',box)
      wx.className='guideWx'
      const b=button(wx,busy?'读取中…':'查看沿途逐小时天气',async()=>{
        busy=true
        render()
        try{failed=!(await forecast())}catch{failed=true}
        finally{busy=false;render()}
      })
      b.disabled=busy
      el('small','点击向 NWS 发送取整至 0.01° 的采样点。仅地面预报，时间为 UTC，缓存 10 分钟。',wx)
      if(failed)el('p','预报读取失败，请核对官方天气。',wx)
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
    el('small','FAA 静态资料 · 2026/11/26 至 12/24 换版。未实时核实交通、NOTAM 和 TFR。',box)
    if(centerClimb&&step===2)jump(item.at,false)
    return item.at
  }
  return {open,render,remove(){if(visible())hide();toggle.remove();box.remove()}}
}
