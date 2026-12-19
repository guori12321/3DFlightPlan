import {palette} from './volumes.mjs?v=near1'
export const fmt=n=>Number.isFinite(n)?Math.round(n).toLocaleString('en-US'):'—'
export function highest(track,start=0,end=Infinity){
  let high=null
  for(const p of track){
    if(p.at<start)continue
    if(p.at>end)break
    if(Number.isFinite(p.height)&&(!high||p.height>high.height))high=p
  }
  return high
}
export function summits(track,total){
  const peaks=track.filter((p,i)=>p.height>0&&p.height>=track[i-1]?.height&&p.height>track[i+1]?.height)
  const chosen=[]
  for(const p of peaks.sort((a,b)=>b.height-a.height)){
    if(chosen.every(q=>Math.abs(p.at-q.at)>Math.max(2,total*.135)))chosen.push(p)
    if(chosen.length>=5)break
  }
  return chosen
}
export function position(canvas,x,total){
  return Math.max(0,Math.min(1,(x-44)/Math.max(1,canvas.clientWidth-54)))*total
}
// Cache the stationary profile; scrubbing only moves the cursor.
const backgrounds=new WeakMap()
export function plot(canvas,samples,points,prof,d,total,peak,revision=0,bands=null,fitAir=false){
  const width=canvas.clientWidth,height=canvas.clientHeight
  if(!height||!width)return
  const scale=Math.min(2,devicePixelRatio)
  if(canvas.width!==Math.round(width*scale)||canvas.height!==Math.round(height*scale)){
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale)
  }
  const g=canvas.getContext('2d')
  g.setTransform(scale,0,0,scale,0,0)
  g.clearRect(0,0,width,height)
  let bg=backgrounds.get(canvas)
  if(!bg||bg.width!==width||bg.height!==height||bg.scale!==scale||bg.samples!==samples||
      bg.fitAir!==fitAir||bg.bands!==bands||bg.peak!==peak||bg.prof!==prof||bg.revision!==revision){
    const layer=document.createElement('canvas')
    layer.width=canvas.width;layer.height=canvas.height
    const ctx=layer.getContext('2d')
    ctx.scale(scale,scale)
    const {X,Y}=paintProfile(ctx,width,height,samples,points,prof,total,peak,bands,fitAir)
    bg={layer,width,height,scale,samples,prof,peak,revision,bands,fitAir,X,Y}
    backgrounds.set(canvas,bg)
  }
  g.drawImage(bg.layer,0,0,width,height)
  g.fillStyle='#fff';g.fillRect(bg.X(d)-1,0,2,height-3)
  if(prof.valid){g.beginPath();g.arc(bg.X(d),bg.Y(prof.altitude(d)),4,0,Math.PI*2);g.fill()}
}
function drawSections(g,bands,X,Y,h,ceiling){
  g.save()
  const labels=[]
  for(const {lo,hi,id,code,floor,top,exclusion,exclusive,highlight} of bands){
    if(floor>=ceiling||top<=0)continue
    const x=X(lo),w=X(hi)-x,y=Y(Math.min(ceiling,top)),bottom=Y(Math.max(0,floor??0))
    if(bottom<=y)continue
    const color=exclusion?'#f1b47e':highlight||palette[id]
    g.fillStyle=color;g.strokeStyle=color
    g.globalAlpha=.16;g.fillRect(x,y,w,bottom-y)
    g.globalAlpha=.9;g.lineWidth=1
    g.setLineDash(exclusion?[2,3]:[])
    g.beginPath();g.moveTo(x,y);g.lineTo(x,bottom);g.lineTo(x+w,bottom);g.lineTo(x+w,y);g.stroke()
    if(top<=ceiling){
      g.setLineDash(exclusive?[3,3]:[])
      g.beginPath();g.moveTo(x,y);g.lineTo(x+w,y);g.stroke()
    }
    if(h<56||bottom-y<15||w<17)continue
    const name=exclusion?'EXCL':w>51?id+' '+code:id
    g.font='bold 10px system-ui'
    const half=g.measureText(name).width/2+3
    const cx=x+w/2
    if(half>w/2||labels.some(([a,b,c])=>cx+half>a&&cx-half<b&&Math.abs(y-c)<12))continue
    labels.push([cx-half,cx+half,y])
    g.textAlign='center';g.fillStyle=color;g.fillText(name,cx,y+11)
  }
  g.restore()
}
export function axisCeiling(max,bands,fitAir){
  const cap=fitAir?(bands||[]).reduce((z,b)=>Math.max(z,b.top),max):max
  const step=cap>6000?2000:cap>2500?1000:500
  return {step,ceiling:Math.ceil(Math.max(max*1.12,cap)/step)*step}
}
function paintProfile(g,width,height,samples,points,prof,total,peak,bands,fitAir){
  const h=height-5, w=width-54
  const max=Math.max(peak?.height||0,...points.map(p=>prof.altitude(p.at)),prof.altitude(prof.top||0),500)
  const {step,ceiling}=axisCeiling(max,bands,fitAir)
  const above=bands?.filter(b=>b.floor>=ceiling)??[]
  const strip=above.length&&height>=60?15:0
  const X=t=>44+w*t/total,Y=z=>h-(h-5-strip)*z/ceiling
  if(strip){
    g.save();g.font='bold 10px system-ui'
    g.fillStyle='#9ac3dd';g.textAlign='right';g.fillText('ABOVE',39,11)
    g.textAlign='center'
    for(const b of above){
      const x=X(b.lo),width=Math.max(1,X(b.hi)-x),color=b.exclusion?'#fdba74':b.highlight||palette[b.id]
      g.fillStyle=color+'35';g.fillRect(x,1,width-1,13)
      g.fillStyle=color;g.fillRect(x,13,width-1,1)
      const text=b.exclusion?'EXCL':b.id+' '+fmt(b.floor)
      if(width>g.measureText(text).width+2)g.fillText(text,x+width/2,11)
      else if(width>12)g.fillText(b.id,x+width/2,11)
    }
    g.restore()
  }
  g.fillStyle='#182f43';g.fillRect(44,2+strip,w,h-2-strip)
  g.font='10px system-ui';g.textAlign='right'
  for(let z=0;z<=ceiling;z+=step*Math.ceil(17*ceiling/step/Math.max(h-5-strip,1))){
    const y=Y(z)
    g.fillStyle='#acc3d1';g.fillText(fmt(z),38,y+3)
    g.fillStyle='#66889d44';g.fillRect(44,y,w,1)
  }
  for(const p of points){
    g.fillStyle='#82b2c340';g.fillRect(X(p.at),3+strip,1,h-strip)
  }
  if(bands)drawSections(g,bands,X,Y,h,ceiling)
  let prev=null
  const fill=g.createLinearGradient(0,0,0,h)
  fill.addColorStop(0,'#ffdc9b');fill.addColorStop(1,'#966237')
  for(const [i,s] of samples.entries()){
    const x=X(s.at),z=prof.altitude(s.at),y=Y(z)
    const bar=i+1<samples.length?X(samples[i+1].at)-x:0
    if(!Number.isFinite(s.height)){
      prev=null
      const next=samples[i+1]
      if(next&&prof.valid&&Math.floor((x-44)/5)%2===0){
        g.beginPath();g.moveTo(x,y);g.lineTo(X(next.at),Y(prof.altitude(next.at)))
        g.strokeStyle='#d0dbea';g.lineWidth=2;g.stroke()
      }
      continue
    }
    const low=prof.valid&&z-s.height<(Math.min(s.at,total-s.at)<2?-30:500)
    g.fillStyle=low?'#fb7659':fill
    g.fillRect(x,Y(s.height),Math.max(bar+.7,1),h-Y(s.height))
    if(low){g.fillStyle='#ff76584a';g.fillRect(x,2+strip,bar+1,h-2-strip)}
    if(prev&&!low&&prof.valid){
      g.beginPath();g.moveTo(...prev);g.lineTo(x,y);g.strokeStyle='#6bffdd';g.lineWidth=2;g.stroke()
    }
    prev=low?null:[x,y]
  }
  // Mark gaps without painting over the independently known plan or shelves.
  let missingStart=null
  for(let i=0;i<=samples.length;i++){
    const s=samples[i]
    if(s&&!Number.isFinite(s.height)){
      if(missingStart==null)missingStart=X(s.at)
    }else if(missingStart!=null){
      const end=s?X(s.at):X(total)
      g.save();g.beginPath();g.rect(missingStart,strip+3,end-missingStart,h-strip-3);g.clip()
      g.strokeStyle='#adbcca45';g.lineWidth=1;g.beginPath()
      for(let x=missingStart-h;x<end;x+=9){g.moveTo(x,h);g.lineTo(x+h,0)}
      g.stroke();g.restore()
      missingStart=null
    }
  }
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],level=Math.max(a.level||0,b.level||0)
    if(!level)continue
    g.fillStyle=level===2?'#ff5a56':'#ffb14a'
    g.fillRect(X(a.at),h-4,Math.max(1,X(b.at)-X(a.at)+.6),4)
  }
  if(peak){
    const x=X(peak.at),y=Y(peak.height)
    g.fillStyle='#ffd486';g.beginPath();g.arc(x,y,3,0,Math.PI*2);g.fill()
    const left=Math.max(45,Math.min(width-77,x-31)),top=Math.max(1+strip,y-21)
    g.fillStyle='#0a1d2ef5';g.fillRect(left,top,66,16)
    g.textAlign='center';g.font='bold 11px system-ui';g.fillStyle='#ffda8b';g.fillText(fmt(peak.height)+' ft',left+33,top+12)
  }
  return {X,Y}
}
