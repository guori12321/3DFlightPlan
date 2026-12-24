// Historical comparison only. Never pass these coordinates to map or weather APIs.
const distance=([x,y],[a,b])=>60*Math.hypot((x-a)*Math.cos((y+b)*Math.PI/360),y-b)
export function readTrack(xml){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error()
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  const tracks=doc.getElementsByTagNameNS('*','Track')
  if(doc.querySelector('parsererror')||tracks.length!==1)throw Error()
  const times=tracks[0].getElementsByTagNameNS('*','when')
  const coords=tracks[0].getElementsByTagNameNS('*','coord')
  if(times.length!==coords.length||times.length>60000)throw Error()
  return analyzeTrack(Array.from(coords,(el,i)=>({
    p:el.textContent.trim().split(/\s+/).slice(0,2).map(Number),
    t:Date.parse(times[i].textContent.trim())/1000
  })))
}
export function analyzeTrack(samples){
  if(samples.length<3)throw Error()
  let first,last,run
  const path=[]
  for(const [i,{p,t}] of samples.entries()){
    if(!(Math.abs(p[0])<=180&&Math.abs(p[1])<=90&&Number.isFinite(t)))throw Error()
    const dt=i?t-samples[i-1].t:0
    if(i&&(dt<=0||dt>30))throw Error()
    const nm=i?distance(samples[i-1].p,p):0
    const speed=i?nm*3600/dt:0
    // Subsecond GPS timestamps may bunch up. Reject large jumps.
    if(speed>400&&nm>.06)throw Error()
    path.push({p,t,nm:(path.at(-1)?.nm||0)+nm})
    if(speed>=40){
      run??=i-1
      if(t-path[run].t>=8){first??=run;last=i}
    }else run=undefined
  }
  if(!last||path[last].t-path[first].t<60)throw Error()
  const a=path[first],b=path[last]
  const nm=b.nm-a.nm,minutes=(b.t-a.t)/60,direct=distance(a.p,b.p)
  if(direct<3||nm>750)throw Error()
  const track=path.slice(first,last+1)
  const span=Math.min(15,direct/3)
  const out=track.findIndex(v=>distance(a.p,v.p)>=span)
  const back=track.findLastIndex(v=>distance(b.p,v.p)>=span)
  if(out<0||back<=out)throw Error()
  const sections=[a,track[out],track[back],b]
  const parts=sections.slice(1).map((v,i)=>{
    const u=sections[i],leg=v.nm-u.nm
    return {nm:leg,minutes:(v.t-u.t)/60,extra:leg-distance(u.p,v.p)}
  })
  return {track,nm,minutes,direct,span,parts,equivalent:minutes*(nm-direct)/nm}
}
export function matchPlan(log,points){
  if(points.length<2)return false
  const a=log.track[0].p,b=log.track.at(-1).p
  const near=(x,y)=>distance(x,points[0].p)<2&&distance(y,points.at(-1).p)<2
  return near(a,b)?'forward':near(b,a)?'reverse':false
}
export function budget(estimate,extra,gph){
  if(!estimate||!Number.isFinite(extra)||extra<0||extra>180||!(gph>0))return null
  const fuel=gph*extra/60
  return {fuel,minutes:estimate.minutes+extra,required:estimate.required+fuel,
    margin:estimate.margin==null?null:estimate.margin-fuel}
}
function plot(log,plan,label){
  const canvas=document.createElement('canvas')
  canvas.width=700;canvas.height=320
  canvas.setAttribute('aria-label',label)
  const c=canvas.getContext('2d')
  const a=log.track[0].p,b=log.track.at(-1).p
  const xy=([x,y])=>[(x-a[0])*Math.cos(a[1]*Math.PI/180),a[1]-y]
  let x=0,y=0,X=0,Y=0
  for(const {p} of [...log.track,...plan]){
    const [u,v]=xy(p)
    x=Math.min(x,u);X=Math.max(X,u);y=Math.min(y,v);Y=Math.max(Y,v)
  }
  const k=Math.min(650/(X-x),270/(Y-y))
  const pos=p=>xy(p).map((v,i)=>i?160+k*(v-(y+Y)/2):350+k*(v-(x+X)/2))
  function draw(list,color,dash){
    c.strokeStyle=color;c.lineWidth=4;c.setLineDash(dash);c.beginPath()
    for(const {p} of list)c.lineTo(...pos(p))
    c.stroke()
  }
  draw([{p:a},{p:b}],'#9baec1',[10,9])
  draw(log.track,'#70e5cd',[])
  draw(plan,'#ffbd68',[14,6])
  c.fillStyle='#ffffff';c.font='bold 23px sans-serif'
  c.fillText('N ↑',12,30)
  for(const [i,p] of [a,b].entries()){
    const [u,v]=pos(p)
    c.fillText(i?'B':'A',u-7,v>40?v-10:v+25)
  }
  return canvas
}
export function trackPanel(state,language,changed){
  const $=id=>document.getElementById(id)
  let logs=[],generation=0
  function render(){
    const body=$('trackResults'),zh=language()==='zh'
    body.replaceChildren()
    const {points,estimate,gph,extra}=state()
    const b=budget(estimate,extra,gph)
    const f=n=>n.toFixed(1),signed=n=>(n>0?'+':'')+f(n)
    const add=(parent,tag,en,cn)=>{
      const el=document.createElement(tag)
      el.textContent=zh?cn:en
      parent.append(el)
      return el
    }
    const box=$('delayResult')
    box.replaceChildren()
    if(extra!==0){
      if(!b)add(box,'small','Check minutes, fuel and profile.','请检查分钟数、油量和飞行剖面。')
      else{
        const margin=b.margin==null?'':(zh?' · 储备后余量 ':' · margin ')+signed(b.margin)+' gal'
        const t=f(b.minutes)+' min · +'+f(b.fuel)+' gal'
        add(box,'b',t+' · '+f(b.required)+' gal incl. reserve'+margin,t+' · 含储备共 '+f(b.required)+' gal'+margin)
        box.classList.toggle('short',b.margin<0)
      }
    }
    $('clearTracks').hidden=!logs.length
    for(const [i,log] of logs.entries()){
      const item=add(body,'article','','')
      if(!log){
        add(item,'small','Cannot read track '+(i+1)+'. Use one continuous, timed gx:Track per KML (≤10 MB).','无法读取航迹 '+(i+1)+'。每份 KML 需有一条连续、带时间的 gx:Track（≤10 MB）。')
        continue
      }
      const match=matchPlan(log,points)
      const title=match?(match==='forward'?points[0].id+' → '+points.at(-1).id:points.at(-1).id+' → '+points[0].id):'#'+(i+1)
      add(item,'b',title+' · '+f(log.nm)+' NM · '+f(log.minutes)+' min',title+' · '+f(log.nm)+' NM · '+f(log.minutes)+' 分钟')
      const legend=zh?'实飞（绿） · 直线（灰）':'Track (teal) · direct (gray)'
      const hint=match?(zh?' · 预演（橙）':' · preview (gold)'):''
      item.append(plot(log,match?points:[],legend+hint))
      add(item,'small',legend+hint,legend+hint)
      const diff=signed(log.nm-log.direct)+' NM'
      add(item,'p',diff+' vs direct · ≈'+f(log.equivalent)+' min at mean GS','相比直线 '+diff+' · 按平均地速折算约多 '+f(log.equivalent)+' 分钟')
      if(match==='forward'){
        const delta=signed(log.nm-points.at(-1).at)+' NM'+(estimate?' · '+signed(log.minutes-estimate.minutes)+' min':'')
        add(item,'p','Vs active preview '+delta,'相比当前预演 '+delta)
      }else if(match)add(item,'small','Reverse direction. Preview shown for shape only.','方向相反，仅对照航线形状。')
      else add(item,'small','Endpoints differ. Preview the matching route to overlay.','起终点不符。预演对应航线后可叠加对照。')
      const span=f(log.span)+' NM'
      add(item,'small','First / last '+span+' radius · distance above each segment’s chord','首末段半径 '+span+' · 各段里程与该段直线之差')
      for(const [j,row] of log.parts.entries()){
        const v=f(row.minutes)+' min · '+signed(row.extra)+' NM'
        add(item,'div',['Start','Middle','End'][j]+' · '+v,['起点附近','中段','终点附近'][j]+' · '+v)
      }
    }
  }
  $('trackInput').onchange=async e=>{
    const files=[...e.target.files].slice(0,2),key=++generation
    e.target.value=''
    logs=[];render();changed(false)
    const next=await Promise.all(files.map(async file=>{
      try{if(file.size<=10485760)return readTrack(await file.text())}catch{/* invalid or discontinuous */}
      return null
    }))
    if(key===generation){logs=next;render();changed(next.some(Boolean))}
  }
  $('clearTracks').onclick=()=>{generation++;logs=[];render();changed(false)}
  render.logs=()=>logs.filter(Boolean)
  return render
}
