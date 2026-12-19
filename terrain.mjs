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
export function plot(canvas,samples,points,prof,d,total,peak,revision=0){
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
      bg.peak!==peak||bg.prof!==prof||bg.revision!==revision){
    const layer=document.createElement('canvas')
    layer.width=canvas.width;layer.height=canvas.height
    const ctx=layer.getContext('2d')
    ctx.scale(scale,scale)
    const {X,Y}=paintProfile(ctx,width,height,samples,points,prof,total,peak)
    bg={layer,width,height,scale,samples,prof,peak,revision,X,Y}
    backgrounds.set(canvas,bg)
  }
  g.drawImage(bg.layer,0,0,width,height)
  g.fillStyle='#fff';g.fillRect(bg.X(d)-1,0,2,height-3)
  if(prof.valid){g.beginPath();g.arc(bg.X(d),bg.Y(prof.altitude(d)),4,0,Math.PI*2);g.fill()}
}
function paintProfile(g,width,height,samples,points,prof,total,peak){
  const h=height-5, w=width-54
  const max=Math.max(peak?.height||0,...points.map(p=>prof.altitude(p.at)),prof.altitude(prof.top||0),500)
  const step=max>6000?2000:max>2500?1000:500
  const ceiling=Math.ceil(max*1.12/step)*step
  const X=t=>44+w*t/total,Y=z=>h-(h-5)*z/ceiling
  g.fillStyle='#182f43';g.fillRect(44,2,w,h-2)
  g.font='10px system-ui';g.textAlign='right'
  for(let z=0;z<=ceiling;z+=step*Math.ceil(17*ceiling/step/Math.max(h-5,1))){
    const y=Y(z)
    g.fillStyle='#acc3d1';g.fillText(fmt(z),38,y+3)
    g.fillStyle='#66889d44';g.fillRect(44,y,w,1)
  }
  for(const p of points){
    g.fillStyle='#82b2c340';g.fillRect(X(p.at),3,1,h)
  }
  let prev=null
  const fill=g.createLinearGradient(0,0,0,h)
  fill.addColorStop(0,'#ffdc9b');fill.addColorStop(1,'#966237')
  const bar=w/Math.max(1,samples.length-1)
  for(const s of samples){
    const x=X(s.at),z=prof.altitude(s.at),y=Y(z)
    if(!Number.isFinite(s.height)){prev=null;g.fillStyle='#495362';g.fillRect(x,2,bar+1,h-2);continue}
    const low=prof.valid&&z-s.height<(Math.min(s.at,total-s.at)<2?-30:500)
    g.fillStyle=low?'#fb7659':fill
    g.fillRect(x,Y(s.height),Math.max(bar+.7,1),h-Y(s.height))
    if(low){g.fillStyle='#ff76584a';g.fillRect(x,2,bar+1,h-2)}
    if(prev&&!low&&prof.valid){
      g.beginPath();g.moveTo(...prev);g.lineTo(x,y);g.strokeStyle='#6bffdd';g.lineWidth=2;g.stroke()
    }
    prev=low?null:[x,y]
  }
  if(peak){
    const x=X(peak.at),y=Y(peak.height)
    g.fillStyle='#ffd486';g.beginPath();g.arc(x,y,3,0,Math.PI*2);g.fill()
    const left=Math.max(45,Math.min(width-77,x-31)),top=Math.max(1,y-21)
    g.fillStyle='#0a1d2ef5';g.fillRect(left,top,66,16)
    g.textAlign='center';g.font='bold 11px system-ui';g.fillStyle='#ffda8b';g.fillText(fmt(peak.height)+' ft',left+33,top+12)
  }
  return {X,Y}
}
