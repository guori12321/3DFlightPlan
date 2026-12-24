import {orderOptions} from './avoidance.mjs?v=corr1'
import {matchPlan} from './track.mjs?v=avoid1'
import {stamp} from './forecast.mjs?v=arrival2'

const explanations={
  lateral:['Near B/C/D edge','接近 B/C/D 侧界'],polygon:['Approx. noise area','降噪估算区'],
  restricted:['Restricted or security footprint','禁限飞或安防区域'],special:['Special use / activity','特殊用途或活动区域'],
  classA:['Check Class A','核对 A 类空域'],side:['Higher side terrain near endpoint','起降段侧方地形较高'],negative:['Below sampled terrain','低于采样地形'],low:['Gap <500 ft','净空不足 500 ft'],dem:['Terrain gaps','地形不全'],
  unknownFuel:['Starting fuel unknown','起始油量未知'],fuel:['Fuel short incl. reserve','含储备油量不足'],
  area:['Local annotation','本地标注区'],ice:['Imported ICE footprint','导入的结冰区'],freeze:['At/above entered freezing level','达到所填冻结高度'],
  air:['B/C/D entry','进入 B/C/D'],bravo:['Near B floor','接近 B 底界'],turn:['Sharp turn','急转弯'],
  noise:['Noise landmark','降噪地标'],traffic:['Near another airport','邻近其他机场'],noAirports:['Airport data unavailable','机场数据不可用'],
  wx:['Weather flag','天气提示'],wxGap:['Weather incomplete','天气不全']
}
function sketch(base,row,logs,title){
  const c=document.createElement('canvas')
  c.width=680;c.height=270;c.setAttribute('aria-label',title)
  const ctx=c.getContext('2d'),origin=base.points[0].p
  const xy=([x,y])=>[(x-origin[0])*Math.cos(origin[1]*Math.PI/180),origin[1]-y]
  let x=0,y=0,X=0,Y=0
  const lines=[...logs.map(log=>[log.track,'#6adacc',3]),[base.points,'#c3cfe8',4],[row.points,'#ffba60',5]]
  for(const [path] of lines)for(const {p} of path){
    const [u,v]=xy(p)
    x=Math.min(x,u);y=Math.min(y,v);X=Math.max(X,u);Y=Math.max(Y,v)
  }
  const k=Math.min(605/(X-x),212/(Y-y))
  for(const area of row.polygons){
    ctx.fillStyle='#ffbf5055';ctx.strokeStyle='#ffbf50';ctx.lineWidth=1.5;ctx.beginPath()
    for(const p of area.geometry.coordinates[0]){
      const [u,v]=xy(p)
      ctx.lineTo(340+k*(u-(x+X)/2),135+k*(v-(y+Y)/2))
    }
    ctx.fill();ctx.stroke()
  }
  for(const [path,color,width] of lines){
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.beginPath()
    ctx.setLineDash(width===4?[12,9]:[])
    for(const {p} of path){
      const [u,v]=xy(p)
      ctx.lineTo(340+k*(u-(x+X)/2),135+k*(v-(y+Y)/2))
    }
    ctx.stroke()
  }
  ctx.fillStyle='white';ctx.font='bold 22px system-ui';ctx.fillText('N ↑',12,28)
  return c
}

const f=n=>n.toFixed(1)
const delta=n=>(n>=.05?'+':'')+f(Math.abs(n)<.05?0:n)
export function comparisonPanel(root,{rows,profiles,logs,language,review,weather,departure,zones,count,areas,runway,incomplete}){
  let sort='review',selected,expanded=false
  const base=rows[0],same=logs.filter(log=>matchPlan(log,base.points)==='forward')
  root.id='avoidResults'
  function draw(){
    const t=(en,zh)=>language()==='zh'?zh:en
    const el=(parent,tag,text='',cls='')=>{
      const v=document.createElement(tag)
      v.textContent=text;v.className=cls;parent.append(v);return v
    }
    const label=code=>t(...explanations[code])
    const options=orderOptions(profiles,sort)
    const ref=options.find(v=>v.route===base.route)
    const active=options.find(v=>v.route===selected)||options[0]
    selected=active.route
    const name=r=>{
      if(r.route===base.route)return t('Base','基准')
      if(r.blend)return t('Hybrid ','组合 ')+(rows.filter(v=>v.blend).findIndex(v=>v.route===r.route)+1)
      if(r.corridor)return t('Valley ','走廊 ')+r.corridor
      if(r.pair)return r.pair.map(v=>v.offset>0?t('L','左'):t('R','右')).join(' + ')
      const left=r.label.startsWith('Left')
      return (left?t('Left','左偏'):t('Right','右偏'))+' '+f(Math.abs(r.offset??parseFloat(r.label.split(' · ')[1])))
    }
    root.replaceChildren()
    el(root,'b',t('Detour comparison','综合避让对比')+' · '+options.length+'/'+rows.length+t(' paths · ',' 条航线 · ')+count+t(' profiles',' 个剖面'))
    el(root,'small',t('Drafts only. No live traffic, obstacle, NOTAM or TFR check. Verify all legs.','仅为草案。未核实实时交通、障碍物、NOTAM 或 TFR。请逐段复核。'))
    el(root,zones.status==='snapshot'?'small':'strong',zones.status==='missing'?t('TFR feed unavailable · coverage unknown','TFR 数据不可用 · 覆盖未知'):
      'TFR · '+stamp(Date.parse(zones.asOf))+(zones.status==='old'?t(' · stale, verify',' · 过期，请核实'):t(' · graphic snapshot',' · 图形快照')))
    if(incomplete)el(root,'strong',t('Terrain search incomplete · missing grid samples','部分地形格点缺失，走廊搜索不完整'))
    if(base.points[0].id==='O22')el(root,'small',runway?t('O22 departure demo · RWY ','O22 离场示例 · 跑道 ')+runway+t(' · verify in Pattern',' · 请在本场面板核对'):t('O22 · no runway departure modeled','O22 · 未模拟跑道离场'))
    if(!zones.available)el(root,'strong',t('Special airspace dataset unavailable','特殊空域数据不可用'))
    else if(!zones.valid)el(root,'strong',t('Check chart cycle · preview only','空域数据与计划日期不符 · 仅预演'))
    if(options.every(r=>r.flags.includes('restricted')))el(root,'strong',t('Every path intersects a restricted or security footprint. No clear alternative.','所有路径都涉及禁限飞或安防区域，未找到避开方案。'))
    if(options.every(r=>r.flags.some(f=>['low','dem','negative'].includes(f))))
      el(root,'strong',t('Every path has low, negative or incomplete terrain margins.','所有方案均有低净空、负余量或地形数据不全。'))
    if(options.length<rows.length)el(root,'strong',t('Excluded paths without a fitting profile','剔除无可用剖面的路径')+' · '+(rows.length-options.length))
    if(!ref)el(root,'strong',t('Base profile unavailable. No deltas.','基准剖面不可用，无法计算差值。'))
    if(options.length<2)el(root,'strong',t('Only one path fits. No alternative to compare.','只有一条路径可用，无法对比。'))
    const h=active.history
    if(h)el(root,'div',t('Matched KML','同向实飞')+' × '+h.count+' · '+f(h.nm)+' NM · '+f(h.minutes)+' min','historyLine')
    else el(root,'small',logs.length?t('No usable same-direction match. History excluded.','无可用同向记录，未计入实飞修正。'):t('No KML loaded. Model estimates only.','未导入 KML，仅按模型估算。'))
    const nav=el(root,'div','','compareSort')
    for(const [key,en,zh] of [['review','Review','综合'],['minutes','Time','用时'],['burn','Fuel','油耗']]){
      const b=el(nav,'button',t(en,zh))
      b.setAttribute('aria-pressed',String(sort===key))
      b.onclick=()=>{sort=key;selected=null;expanded=false;draw();root.querySelector('.compareSort [aria-pressed=true]').focus({preventScroll:true})}
    }
    const table=el(root,'div','','compareRows')
    const head=el(table,'div','','compareRow')
    for(const v of [t('Path / NM','路径 / NM'),'min','gal',t('Flags','提示')])el(head,'span',v)
    const shown=expanded?options:options.slice(0,5)
    for(const r of shown){
      const b=el(table,'button','','compareRow')
      b.setAttribute('aria-pressed',String(r===active))
      const path=el(b,'span',name(r)+(options.some(v=>v!==r&&name(v)===name(r))?' · '+(rows.filter(v=>name(v)===name(r)).findIndex(v=>v.route===r.route)+1):''))
      el(path,'em',r.alt+' ft')
      for(const key of ['minutes','burn']){
        const cell=el(b,'span',f(r.cost[key]))
        if(ref&&r!==ref)el(cell,'em',delta(r.cost[key]-ref.cost[key]))
      }
      el(b,'span',String(r.flags.length),'flags')
      b.onclick=()=>{
        selected=r.route
        draw()
        root.querySelector('.compareRow[aria-pressed=true]').focus({preventScroll:true})
        const article=root.querySelector('article')
        if(article.getBoundingClientRect().top>root.closest('#flightPanel').getBoundingClientRect().bottom-120)
          article.scrollIntoView({block:'start'})
      }
    }
    if(options.length>5){
      const more=el(root,'button',expanded?t('Show top 5','只看前 5 名'):t('Show all paths','展开全部航线')+' · '+options.length,'compareMore')
      more.setAttribute('aria-expanded',String(expanded))
      more.onclick=()=>{
        expanded=!expanded
        if(!expanded&&options.indexOf(active)>=5)selected=null
        draw()
        root.querySelector('.compareMore').focus({preventScroll:true})
        if(!expanded)root.scrollIntoView({block:'start'})
      }
    }
    el(root,'small',t('Select a row. Deltas vs base include taxi fuel and allowances, excluding reserve. Sorting never clears warnings.','点行查看。差值相对基准，用油含滑行及额外量，不含储备。排序不消除警告。'))
    const box=el(root,'article'),r=active,c=r.cost
    el(box,'b','#'+(options.indexOf(r)+1)+' '+name(r)+' · '+r.alt+' ft MSL · '+f(r.nm)+' NM')
    el(box,'code',r.route)
    const legend=t('Gold selected · gray base','橙色选中 · 灰色基准')+(same.length?t(' · teal KML',' · 绿色实飞'):'')
    box.append(sketch(base,r,same,legend))
    el(box,'small',legend)
    if(ref&&r!==ref){
      const changes=[]
      if(!r.missing&&!ref.missing&&Number.isFinite(r.peak-ref.peak))changes.push(t('peak ','最高地形 ')+(r.peak>ref.peak?'+':'')+Math.round(r.peak-ref.peak)+' ft')
      if(ref.margins.length&&r.margins.length)changes.push(t('nearest edge ','最近侧界 ')+ref.margins[0].edge.toFixed(2)+' → '+r.margins[0].edge.toFixed(2)+' NM')
      if(r.polygons.length)changes.push(t('noise areas ','降噪区 ')+ref.noiseHits.length+' → '+r.noiseHits.length)
      if(changes.length)el(box,'small',t('vs base · ','对比基准 · ')+changes.join(' / '))
    }
    if(r.blend)el(box,'div',t('Terrain corridor with reduced offset','地形走廊与缩小偏移组合'))
    if(r.corridor)el(box,'div',t('Terrain search · ','地形搜索 · ')+[null,t('both sides','双侧'),t('left side','左侧'),t('right side','右侧')][r.corridor])
    if(h?.fit!=null)el(box,'div',t('Mean KML offset · ','同向实飞平均偏离 · ')+f(h.fit)+' NM','historyLine')
    if(r.pair)el(box,'div',t('Two offsets · ','两段偏移 · ')+r.pair.map(v=>name(v)+' NM').join(' / '))
    if(r.blend&&!r.pair)el(box,'small',t('Reduced offset · ','缩小偏移 · ')+name({...r,blend:false})+' NM')
    if(r.reason)el(box,'div',t('Offset target · ','偏移目标 · ')+({restricted:label('restricted'),special:label('special'),terrain:t('Terrain','地形'),area:label('area'),airspace:t('Airspace','空域'),ice:label('ice'),noise:label('noise'),airport:label('traffic'),offset:t('Midpoint','中点')})[r.reason])
    el(box,'strong',r.flags.length?r.flags.map(label).join(' · '):t('No modeled flags. Unchecked hazards remain.','未触发模型提示，仍有未检查的风险。'))
    const gap=!r.missing&&Number.isFinite(r.low)?Math.round(r.low)+' ft @ '+f(r.lowAt)+' NM':'—'
    el(box,'div',t('Min gap from start · ','最低净空及距起点 · ')+gap)
    if(!r.missing&&Number.isFinite(r.peak))el(box,'small',t('Highest terrain sampled · ','沿途采样最高地形 · ')+Math.round(r.peak)+' ft MSL')
    if(r.rateChange)el(box,'strong',t('Review applies a different descent rate','预演将更改下降率'))
    const descent=el(box,'details')
    el(descent,'summary',t('Descent trial · ','下降试算 · ')+r.fpm+' fpm'+(r.rateChange?t(' · changed',' · 已调整'):''))
    el(descent,'small',t('3D review applies this trial rate and cruise level. Check the profile before reuse.','三维预演将采用此下降率及巡航高度，请在再次使用前核对剖面。'))
    for(const v of profiles.filter(v=>v.route===r.route&&v.alt===r.alt)){
      const gap=v.missing||!Number.isFinite(v.downGap)?'—':Math.round(v.downGap)+' ft'
      const tod=v.missing||v.negative||v.low<1000||v.terminalSide<0||v.p.tod==null?t('withheld','暂不显示'):f(v.nm-v.p.tod)+' NM'
      const interior=v.missing||!Number.isFinite(v.enroute)?'—':Math.round(v.enroute)+' ft'
      el(descent,'div',(v.fpm===r.fpm?'✓ ':'')+v.fpm+' fpm · '+t('TOD to end ','下降点距终点 ')+tod)
      el(descent,'small',t('Descent gap ','下降段余量 ')+gap+t(' · interior ',' · 中段余量 ')+interior+' · '+f(v.cost.minutes)+' min / '+f(v.cost.burn)+' gal')
    }
    el(descent,'small',t('TOD hidden with uncertain terrain, a gap below 1,000 ft or higher endpoint side terrain.','地形不全、余量不足 1,000 ft 或起降段侧方地形更高时隐藏下降点。'))
    el(descent,'small',t('Descent ends at pattern or destination, excluding terminal 2 NM. Interior excludes 5 NM at each end. Wind and obstacles unverified.','下降段试算至起落航线或终点，不含首末 2 NM。中段不含首末 5 NM。未验证风或障碍物。'))
    if(r.margins.length)el(box,'div',t('Lateral · ','空域侧距 · ')+r.margins.map(v=>v.id+' '+v.code+' '+v.edge.toFixed(2)+' NM @ '+f(v.at)).join(' / '))
    if(r.terminalSide<0)el(box,'div',t('Endpoint side gap · ','起降段侧方最小差 · ')+Math.round(r.terminalSide)+' ft')
    el(box,'div','B/C/D · '+([...new Set(r.entries.map(e=>e.label.split(' · ').at(-1)))].join(', ')||t('none modeled','未模拟到穿越')))
    const conflicts=r.zones.filter(z=>z.level)
    if(conflicts.length)el(box,'strong',[...new Set(conflicts.map(z=>z.kind+' · '+z.name))].join(' / '))
    const air=el(box,'details')
    el(air,'summary',t('FAA airspace & TFR details','FAA 空域与临时限制详情')+' · '+r.zones.length)
    el(air,'small',t('Horizontal intersections, NM from start. Times and permissions unknown. Only explicit MSL limits can rule out altitude overlap. Magenta in 3D review marks flagged footprints, not vertical limits.','按距起点 NM 列水平穿越。启用时间和授权未知。仅以明确的 MSL 边界排除高度重叠。三维预演中的紫色表示待查范围，不表示垂直界限。'))
    for(const zone of r.zones){
      const {kind,name,level,lo,hi,limits,separate,feature}=zone
      const row=el(air,'p')
      el(row,level?'strong':'b',kind+' · '+name)
      el(row,'span',f(lo)+'–'+f(hi)+' NM · '+limits)
      el(row,'small',separate?t('Modeled vertical separation','模型高度分离'):level?t('Check NOTAMs and activity','核对 NOTAM 和活动情况'):t('Context only · verify requirements','仅背景资料 · 请核实要求'))
      if(feature.properties.TIMESOFUSE)el(row,'small',feature.properties.TIMESOFUSE)
    }
    if(!r.zones.length)el(air,'small',t('No matches in loaded layers. Coverage incomplete.','已加载图层无匹配，覆盖不完整。'))
    el(air,'small','B/C/D · '+zones.bcd)
    el(air,'small',t('Extended chart cycles · ','扩展空域周期 · ')+zones.cycles.join(' / '))
    el(air,'small',t('Stadium proximity only, no event times. No complete SFRA, FRZ, special rules or NOTAM coverage. E and Mode C footprints are context, not exclusion zones.','体育场仅提示邻近，未核实赛事。SFRA、FRZ、特殊规则和 NOTAM 覆盖不完整。E 类及 Mode C 仅为背景，不按禁区处理。'))
    for(const [name,href] of [['FAA TFR','https://tfr.faa.gov/tfr3/'],['FAA SUA','https://sua.faa.gov/'],['NOTAM','https://notams.aim.faa.gov/notamSearch/']]){
      const a=el(air,'a',name+' ↗  ')
      a.href=href;a.target='_blank';a.rel='noreferrer'
    }
    if(r.polygons.length){
      const area=el(box,'details')
      el(area,'summary',t('O22 · noise areas crossed ','O22 · 穿过降噪估算区 ')+r.noiseHits.length+'/'+r.polygons.length)
      for(const v of r.polygons){
        const hit=r.noiseHits.find(x=>x.name===v.properties.name)
        el(area,'div',v.properties.name+' · '+(hit?f(hit.length)+' NM':t('no modeled overlap','未模拟到重叠')))
      }
      el(area,'small',t('Amber on both maps. Approximate screening shapes, no surveyed limits or altitude clearance.','两张地图均用琥珀色。仅估算范围，非测绘边界，未判定可飞越高度。'))
      const a=el(area,'a',t('County noise map ↗','县方降噪图 ↗'))
      a.href='https://www.tuolumnecounty.ca.gov/DocumentCenter/View/985/Noise-Sensitive-Areas-#page=4'
      a.target='_blank';a.rel='noreferrer'
    }
    if(r.noise.length)el(box,'div',t('Noise · ','降噪 · ')+r.noise.map(v=>v.name+' '+f(v.nm)+' NM').join(' / '))
    else el(box,'small',t('No mapped noise anchors for these endpoints.','起终点无已标注降噪地标。'))
    if(r.traffic.length)el(box,'div',t('Nearby fields · ','邻近机场 · ')+r.traffic.map(v=>v.id+' '+f(v.nm)+' NM').join(', '))
    if(r.notices.length)el(box,'div',t('Annotations · ','标注 · ')+r.notices.map(v=>v.name).join(', '))
    el(box,'div',t('Model · ','剖面模型 · ')+f(r.estimate.minutes)+' min · '+f(r.estimate.burn)+' gal')
    if(h){
      el(box,'div',t('KML allowance · +','实飞修正 · +')+f(c.historyMin)+' min · +'+c.historyGal.toFixed(2)+' gal')
      el(box,'small',t('Unmodeled bends, departure / arrival · ','未计入的离场 / 到场弯路 · ')+h.residual.map(f).join(' / ')+' NM')
    }
    if(c.extra)el(box,'div',t('Manual · +','手动 · +')+c.extra+' min · +'+f(c.burn-r.estimate.burn-c.historyGal)+' gal')
    el(box,'b',t('With reserve · ','含储备 · ')+f(c.required)+' gal'+(c.margin==null?'':t(' · margin ',' · 余量 ')+delta(c.margin)+' gal'))
    if(departure!=null)el(box,'div',t('Adjusted ETA · ','修正 ETA · ')+stamp(departure+c.minutes*60000))
    if(weather){
      const wx=el(box,'details')
      el(wx,'summary',t('Weather · ','天气 · ')+(r.wx.issues.join(', ')||t('details','详情')))
      for(const note of r.wx.notes)el(wx,'p',note)
      if(r.wx.later){
        el(wx,'b',t('With allowances','计入额外时间后'))
        for(const note of r.wx.later)el(wx,'p',note)
      }
    }
    const btn=el(box,'button',t('Review selected path in 3D','三维预演所选航线'))
    btn.onclick=()=>review(r)
    const notes=el(root,'details')
    el(notes,'summary',t('Assumptions & coverage','估算方式与数据范围'))
    el(notes,'small',t('One profile per path. Flags count categories, not severity. Review prioritizes major conflicts and gaps, then airspace, nearby fields and noise. Offsets are trial waypoints, not clearance distances.','每条路径展示一个剖面。提示按类别计数，不表示严重程度。综合排序优先考虑主要冲突和数据缺失，再看空域、机场和降噪。偏移量是试算航点偏移，不是安全间距。'))
    el(notes,'small',t('Minimum gap samples the center and ±0.25/0.5 NM, excluding the first and last 2 NM. Review heuristics only: other airports within 3 NM below 2,000 ft above field, mapped noise anchors and manual pins within 2 NM. All local polygons checked in 2D regardless of visibility or dates. Annotations · ','最低净空采样中心线及两侧 0.25/0.5 NM，不含首末 2 NM。仅作筛查：距其他机场 3 NM 内且低于场高以上 2,000 ft，距降噪地标或标注点 2 NM 内。本地多边形只检查水平穿越，无论是否显示或过期。标注数量 · ')+areas)
    el(notes,'small',t('Lateral samples within 2 NM of non-endpoint B/C/D and within 500 ft vertically. Under 1 NM affects review. @ gives NM from start. These are display thresholds. Same-direction KML shape breaks close ties locally. Mean offsets are capped at 10 NM per sample.','侧距筛查起终点以外的 B/C/D，水平 2 NM 内且垂直差不超过 500 ft，低于 1 NM 影响排序。@ 后为距起点海里数。仅为模型阈值。同向实飞形状仅在条件接近时参与排序，计算平均偏离时单点按最多 10 NM 计。'))
    el(notes,'small',t('KML adds only excess bending near each end at modeled segment time and fuel per mile. Manual minutes stack at cruise burn. No wind correction beyond entered GS. Playback retains the model clock. Timed forecasts also check adjusted times, distributing manual minutes by distance.','KML 仅按起降段每海里模型时间和耗油补计多出的弯路。手动分钟数另按巡航耗油叠加。除输入地速外未修正风。回放按原剖面时间。定时预报也检查修正后的时间，手动分钟按里程分摊。'))
    el(root,'small',!weather?t('Weather off','天气关闭'):departure==null?t('Nearby station observations only','仅附近气象站实况'):t('NWS surface forecasts only','仅 NWS 地面预报'))
  }
  draw()
  return draw
}
