// Deterministic summaries of the same data shown in the Airport panel.
// No network calls, generated procedures or commands to change a route.
import {vector} from './navtools.mjs?v=arrival2'
import {cues,crossings,shearNotes,compareEnds,windFor} from './arrival.mjs?v=arrival2'

export const columbiaFuel={date:'2026-12-14',self:'6.03',full:'6.28'}
const nm=n=>n.toFixed(1)+' NM'
const ft=n=>Math.round(n).toLocaleString('en-US')+' ft MSL'
const directions=['N','NE','E','SE','S','SW','W','NW']
export function fieldRange(ref,p){
  if(!ref)return ''
  const v=vector(ref,p)
  return nm(v.nm)+' '+directions[Math.round(v.course/45)%8]
}
export function runwayComparison(s,a){
  const mark=s.timedMarks.at(-1),manual=s.winds.get(s.points.at(-1).id)
  const wind=manual||windFor(mark)
  return {wind,manual,mark,rows:compareEnds(a,s.runways[a.id]||{},wind)}
}
export function briefAnswers(query,s,{dest:a,origin}){
  const q=query.trim().toLowerCase()
  const zh=/[\u3400-\u9fff]/.test(q)
  const say=(cn,en)=>zh?cn:en
  const results=new Map()
  const first=s.points.find(p=>p.pattern)
  const columbia=a?.id==='O22'
  const entry=/入场|进场|加入|转向|五边|三边|45°?|downwind|pattern entry|straight[- ]?in/.test(q)
  if(entry||/下降|下高|\btod\b|descen[td]/.test(q)){
    const events=cues(s)
    const pt=events.find(e=>entry?e.name.includes('45° entry'):e.name==='Start descent')
    let text=say('没有可用的下降点，请检查高度剖面。','No modeled descent point. Check the profile.')
    if(entry)text=say('当前预演没有 45° 加入点，请核对跑道和高度剖面。','No modeled 45° point. Check the runway and profile.')
    if(pt){
      const range=fieldRange(s.db[a?.id]?.[0],pt.p)
      const label=entry?'RWY '+first.runway+' · 45°':'TOD'
      const time=Math.abs(pt.delta).toFixed(1)
      const timing=pt.delta<0?say('已过 '+time+' 分钟',time+' min ago'):say(time+' 分钟后','in '+time+' min')
      text=[label,timing,nm(pt.left)+say(' 至终点',' to end'),ft(pt.alt),range&&say('相对机场 ','from field ')+range].filter(Boolean).join(' · ')
      if(s.holdTOD)text+=say('。地形检查未通过或数据不全，仅为计算值。','. Terrain flagged or incomplete. Model only.')
    }
    results.set('entry',text)
  }
  if(/空域|delta|bravo|charlie|airspace|class [bcd]\b/.test(q)){
    const id=/delta|class d/.test(q)?'D':/charlie|class c/.test(q)?'C':/bravo|class b/.test(q)?'B':null
    const rows=crossings(s).filter(b=>!id||b.id===id)
    const hit=rows.find(b=>b.spans.length)||rows[0]
    let text=say('快照中未找到相交的水平范围，覆盖可能不完整。','No matching footprint in the snapshot. Coverage may be incomplete.')
    if(hit){
      const span=hit.spans[0]
      const range=span||[hit.lo,hit.hi]
      text=hit.id+' '+hit.code+' · '+(span?say('预演相交','modeled intersection'):say('水平范围','footprint'))+' · '+
        say('距起点 ','from start ')+range[0].toFixed(1)+'–'+nm(range[1])+' · '+say('顶高 ','top ')+ft(hit.top)+
        (hit.exclusive?say('（不含）',' (excluded)'):say('（含）',' (included)'))+say('。需另查上方空域与生效时间。','. Check overlying layers and hours.')
    }
    results.set('airspace',text)
  }
  if(/跑道|侧风|逆风|顺风|runway|\brwy\b|crosswind/.test(q)&&a){
    const {rows,manual,wind}=runwayComparison(s,a)
    const ends=rows.filter(r=>r.wind&&/^(ASPH|CONC)/.test(r.surface))
    let text=say('未知使用中的跑道。','Runway in use unknown.')
    if(wind&&ends.length){
      text+=say(manual?'手动风。':'预计到达时的地面风。',manual?' Manual wind. ':' ETA surface wind. ')
      text+=ends.slice(0,2).map(({id,wind:{steady:w}})=>id+' '+(w.head<-.05?say('顺风','tail '):say('逆风','head '))+
        Math.abs(w.head).toFixed(1)+say('，侧风',' / cross ')+Math.abs(w.cross).toFixed(1)+' kt').join(' · ')
    }else text+=say('请在 RWY wind 输入风况，或用定时计划比较。','Use RWY wind or a timed weather plan to compare.')
    results.set('runways',text)
  }
  if(/风切|风变|wind\s*shear|llws|microburst/.test(q)){
    const reports=shearNotes(s.reports)
    let text=(columbia||origin?.id==='O22')?say('O22 的 17/35 跑道中段有风向、风速变化提示，不能据此确认风切变。','O22 runway 17/35 midpoint has a variable wind caution. Shear is unconfirmed.'):say('实时风切变情况未知。','Live shear status unknown.')
    if(reports.length)text+=say('已加载的报告中有相关字样，请核对时段和位置。',' Check times and locations in the loaded reports.')
    else text+=say('请核对最新通报。',' Check current reports.')
    results.set('shear',text)
  }
  if(/噪|noise|abatement/.test(q)){
    const text=columbia||origin?.id==='O22'?say('O22 敏感区包括东侧学校和历史公园、Sonora 市中心及西南侧 49 号公路桥一带。未核实可豁免绕飞的高度。','O22 includes the school and park to the east, downtown Sonora and the Highway 49 bridge area. No altitude exemption verified.'):
      say('请核对下方机场备注。离地高度不能证明已避开降噪区。','Check local remarks. AGL alone does not establish noise compliance.')
    results.set('noise',text)
  }
  if(/停机|停哪|停放|停车|收费|费用|加油|油价|多少钱|parking|tie.?down|fuel|100ll|fees?|fbo/.test(q)&&a){
    const f=columbiaFuel
    let text=say('请向机场或 FBO 确认停机安排和现价。','Confirm positions and current rates with the airport or FBO.')
    if(columbia)text=say('访客记录标注航站楼前停机，北侧自助加油。普通停机费未知。','Visitor report places parking in front of the terminal with self-service north of it. Ramp rates unknown. ')+
      '100LL · '+f.date+say(' 历史报价，自助 ',' historical quote, self ')+'$'+f.self+say('，全服务 ', ', full ')+'$'+f.full+say(' / 美制加仑。',' / US gal.')
    results.set('ground',text)
  }
  return results
}
