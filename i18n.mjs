import {labels} from './zh.mjs?v=avoid1'

export function initialLanguage(query,saved,browser){
  return [query,saved].find(v=>v==='zh'||v==='en')||(/^zh\b/i.test(browser)?'zh':'en')
}
export function translated(text){
  const value=text.trim()
  if(!value||!/[a-z]/i.test(value))return text
  const replacement=Object.hasOwn(labels,value)?labels[value]:dynamic(value)
  return replacement===value?text:text.replace(value,()=>replacement)
}
function dynamic(value){
  return value
    .replace(/ · withheld/g,' · 暂不显示').replace('TOD withheld','下降点已隐藏')
    .replace(/ (Right|Left)$/,(_,s)=>s==='Right'?' 右':' 左')
    .replace(' · turf',' · 草地').replace(' · avoid Nov–Mar',' · 11 月至 3 月避免使用')
    .replace('Snapshot · ','资料 · ').replace(/right traffic/ig,'右航线').replace(/left traffic/ig,'左航线')
    .replace('illustrative join','加入示例').replace(' · Preview ↗',' · 预演 ↗').replace('Preview · RWY','预演 · RWY')
    .replace('beyond threshold, LDA unlisted','入口后可用距离估算，未列 LDA').replace('LDA unlisted','未列 LDA')
    .replace('displaced ','入口内移 ').replace('% up','% 上坡').replace('% down','% 下坡')
    .replace(' · Takeoff',' · 起飞').replace(' · Landing',' · 着陆').replace(' · Departure',' · 离场').replace(' · Arrival',' · 到场')
    .replace(/^Apply (\d+) kt average$/,'应用平均地速 $1 kt')
    .replace('No takeoff set · using now','未设起飞时间 · 使用当前时间').replace('Takeoff from Flight plan','使用飞行计划起飞时间')
    .replace('. Replace the TAS placeholder. Manual wind applies to all cruise legs.','。请替换 TAS 示例值。手动风适用于所有巡航航段。')
    .replace('. Set takeoff under Flight plan to try another time.','。可在飞行计划中设置其他起飞时间。')
    .replace(/Compare a direct diversion from the selected point, including fuel already used and your (\d+) min reserve. Starting fuel updates Fuel./,'从所选点对比直飞备降，含已用油量及 $1 分钟储备。起始燃油同步至燃油面板。')
    .replace(' min airborne',' 分钟空中时间').replace(' gal used at cursor',' gal 当前位置已用')
    .replace('Taxi ','滑行 ').replace(' · climb ',' · 爬升 ').replace(' · cruise ',' · 巡航 ').replace(' · descent ',' · 下降 ')
    .replace('Trip + reserve: ','航程加储备 ').replace(' reserve)',' 储备)').replace('Enter usable fuel to estimate remaining.','输入可用燃油以估算剩余量。')
    .replace('reserve short by ','储备不足 ').replace('above reserve ','超出储备 ').replace('Trip short by ','航程不足 ').replace('Landing ','着陆剩余 ')
    .replace(/\. Amber ≤500 ft [^\n]+No alerts ≠ safe\./,'。黄色 ≤500 ft / 0.5 NM，红色 ≤100 ft / 0.1 NM。首末 0.6 NM 仅在低于中心地形超过 30 ft 时触发地形提示。侧方负值表示附近地形较高。无警告不代表安全。')
    .replace('Side terrain ','侧方地形 ').replace('Terrain ','地形 ').replace(' NM from start',' NM 距起点')
    .replace('plan minus centerline DEM','计划高度减中心地形').replace('modeled boundary · verify independently','模拟边界 · 请独立核实')
    .replace('highest side sample at ±0.25 or ±0.5 NM; not AGL','两侧 0.25 或 0.5 NM 的最高采样地形，非正下方 AGL')
    .replace('Low DEM margin','地形净空低').replace(' · Start · ',' · 起点 · ').replace(' / boundary',' / 边界')
    .replace('. Distance follows the modeled path to its end. Times from paused position. Tap a point to inspect.','。距离沿模拟航迹算至终点，时间从暂停位置起算。点击查看。')
    .replace(' ft AFE model. Verify applicable TPA, traffic and turn space.',' ft AFE 模型。请核对适用 TPA、交通和转弯空间。')
    .replace(/Tightest turn ≈ (\d+)° bank at (\d+) kt GS in still air\./,'静风地速 $2 kt 时最紧转弯坡度约 $1°。')
    .replace('Model TOD · check terrain','模型下降点 · 复核地形').replace('Level · entry','平飞 · 加入').replace('45° entry','45° 加入')
    .replace(' NM left',' NM 剩余').replace(/ · in ([\d.]+) min/,' · $1 分钟后').replace(' of field',' 相对机场')
    .replace(' footprint',' 水平投影').replace(' · plan ',' · 计划 ').replace('Intersection · ','相交 · ').replace('Above top ','高于上界 ').replace(' · surface base',' · 地表起')
    .replace('Before entry · review weather, then traffic. ','入场前复核天气及交通。').replace(' MHz. Verify current sources.',' MHz。请核对最新资料。')
    .replace(' from departure · practice cue only',' 距起点 · 仅练习提示').replace('Closest pass · ','最近处 · ').replace(' NM lateral',' NM 侧距')
    .replace(' self / $',' 自助 / $').replace(' full per US gal',' 全服务，每美制加仑').replace(' snapshot. Current price unknown. 24-hour island listed, truck hours unverified',' 快照。现价未知。泵岛列为 24 小时，油车时间未核实')
    .replace(/^Inside · /,'已进入 · ').replace(/ NM lateral$/,' NM 侧距')
    .replace(/^Edition unverified/,'版本未核实').replace(/ · verify current charts/,' · 核对最新航图')
    .replace(/^Some tiles unavailable/,'部分图块不可用')
    .replace(/ (right|left) downwind/,(_,side)=>side==='right'?' 右三边':' 左三边')
    .replace(/ · Original route/,' · 原航线').replace(/ climb out$/,' 离场爬升')
    .replace(/ · wind unknown/,' · 风未知').replace(/ · ETA wind/,' · ETA 风')
    .replace(/ · Direct$/,' · 直连').replace(/ · Your route$/,' · 我的航线')
    .replace(/ · (Left|Right) · ([\d.]+) NM offset/,(_,side,n)=>' · '+(side==='Left'?'左':'右')+'偏 '+n+' NM')
    .replace(/fuel short incl\. detour and reserve/,'计入绕行和储备后油量不足')
    .replace(/fuel short incl\. reserve/,'计入储备后油量不足')
    .replace(/weather gaps/,'天气数据不全').replace(/terrain gaps/,'地形数据不全')
    .replace(/below sampled terrain/,'低于采样地形').replace(/low terrain margin/,'地形净空低')
    .replace(/Bravo intersection/,'与 B 空域相交').replace(/near Bravo floor/,'接近 B 空域底界')
    .replace(/^Ground ([-\d,—]+)/,'地面 $1').replace(/^CRZ /,'巡航 ')
    .replace(/^ON ROUTE · NEXT /,'沿线 · 前方 ').replace(/ ft above\b/g,' ft 高于').replace(/ ft below\b/g,' ft 低于')
    .replace(/^Below DEM by /,'低于地形 ').replace(/ · EST$/,' · 估算')
    .replace(/low\/negative terrain margins/g,'处低净空或负净空').replace(/proximity flags/g,'处接近警告')
    .replace(/^(\d+) flags$/,'$1 条提示').replace(/ · icing unchecked/,' · 结冰未检查')
    .replace(/ · B review/,' · 复核 B 空域').replace(/ · ICE snapshot/,' · 结冰快照')
    .replace(/ · set time for hourly forecasts/,' · 设置时间以查看逐小时预报')
    .replace(/^Highest /,'最高点 ').replace(/^Partial /,'局部 ').replace(/^Target /,'目标 ')
    .replace(/ NM to end/,' NM 至终点').replace(/terrain unchecked/,'地形未查')
    .replace(/^(\d+) profiles checked · fixes kept/,'已核对 $1 个剖面 · 保留航点')
    .replace(/^(\d+) profiles checked · best fit per route/,'已核对 $1 个剖面 · 每条航线显示最匹配项')
    .replace(/^Review in 3D · /,'三维预演 · ').replace(/ · SHORT/,' · 油量不足')
    .replace(/ gal trip/,' gal 航程用油').replace(/ incl\. reserve/,' 含储备')
    .replace(/ min total/,' 分钟合计').replace(/ · min gap /,' · 最小余量 ').replace(/^Peak /,'最高点 ')
    .replace(/ NM to /,' NM 至 ').replace(/ · climb · /i,' · 爬升 · ').replace(/ · cruise · /i,' · 巡航 · ')
    .replace(/ · descent · /i,' · 下降 · ').replace(/ · pattern · /i,' · 起落航线 · ')
    .replace(/ · Glide /,' · 滑翔 ').replace('C172S example','C172S 示例').replace('estimate · no obstacles','估算 · 未计障碍物')
    .replace('partial · DEM gaps','部分地形缺失').replace('below reserve','低于预留高度')
    .replace(/ B\/C\/D spans · (\d+) intersect/,' 段 B/C/D · $1 段相交')
    .replace(/ mapped landmarks · check local guidance/,' 处地标 · 核对当地要求')
    .replace(/ · manual wind/,' · 手动风').replace(/^Preview (\d)/,'预演 $1')
    .replace(/^Cruise wind triangle · /,'巡航风三角 · ')
}
export function setupLanguage(onChange){
  const button=document.getElementById('language')
  const key='3dflightplan.language'
  let saved
  try{saved=localStorage.getItem(key)}catch{}
  const query=new URL(location.href).searchParams.get('lang')
  let lang=initialLanguage(query,saved,navigator.language)
  // The bilingual guide and local track report render their own copy.
  // Skip externally sourced text, raw responses, identifiers and editable values.
  const skip='#avoidResults,#language,#guideToggle,#walkthrough,#map,#sectional,#trackResults,#delayResult,#savedRoutes,#radioNow,#localTracks,#player,.briefAnswer,code,textarea,script,style,svg,canvas,option:not([value])'
  const attributes=['aria-label','title','placeholder']
  const originals=new WeakMap()
  function update(node,attr=null){
    const value=attr?node.getAttribute(attr):node.data
    if(!value)return
    const record=originals.get(node)||{}
    const previous=record[attr]
    const source=previous?.shown===value?previous.source:value
    const shown=lang==='zh'?translated(source):source
    if(shown===value)return
    record[attr]={source,shown}
    originals.set(node,record)
    if(attr)node.setAttribute(attr,shown)
    else node.data=shown
  }
  function visit(node){
    if(node.nodeType===3){update(node);return}
    if(node.nodeType!==1||node.matches(skip))return
    for(const attr of attributes)if(node.hasAttribute(attr))update(node,attr)
    for(const child of node.childNodes)visit(child)
  }
  const observer=new MutationObserver(records=>{
    for(const m of records){
      const el=m.target.nodeType===3?m.target.parentElement:m.target
      if(!el?.isConnected||el.closest(skip))continue
      if(m.type==='childList'){for(const node of m.addedNodes)if(node.isConnected)visit(node)}
      else update(m.target,m.attributeName)
    }
  })
  function apply(){
    observer.disconnect()
    document.documentElement.lang=lang==='zh'?'zh-CN':'en'
    button.textContent=lang==='zh'?'EN':'中文'
    button.lang=lang==='zh'?'en':'zh-CN'
    button.title=lang==='zh'?'Switch to English':'切换到中文'
    button.setAttribute('aria-label',button.title)
    visit(document.querySelector('title'))
    visit(document.body)
    if(lang==='zh')observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributeFilter:attributes})
  }
  button.onclick=()=>{
    lang=lang==='zh'?'en':'zh'
    try{localStorage.setItem(key,lang)}catch{}
    const url=new URL(location.href)
    url.searchParams.set('lang',lang)
    history.replaceState(history.state,'',url)
    apply()
    onChange()
  }
  apply()
  return ()=>lang
}
