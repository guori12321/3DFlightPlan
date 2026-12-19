// Absolute MSL limits, not heights extruded above each terrain vertex.
export const palette={B:'#54b5ff',C:'#ff80d3',D:'#a6adff'}
export function shelf(v){
  if(v.EXCLUSION=='1'||v.UPPER_CODE!=='MSL'||!Number.isFinite(v.UPPER_VAL))return null
  const surface=v.LOWER_CODE==='SFC'
  if(!surface&&(v.LOWER_CODE!=='MSL'||!Number.isFinite(v.LOWER_VAL)||v.LOWER_VAL>=v.UPPER_VAL))return null
  const floor=surface?null:v.LOWER_VAL,top=v.UPPER_VAL
  const text=v.CLASS+' · '+(v.ICAO_ID||v.IDENT||'')+'   '+(surface?'SFC':floor)+'–'+(v.UPPER_DESC==='TNI'?'<':'')+top
  return {floor,top,text}
}
export function nearby(features,[lon,lat],nm){
  const k=60*Math.cos(lat*Math.PI/180),items=[]
  for(const {properties:v,geometry:g} of features){
    const [w,s,e,n]=v.bounds
    const dist=Math.hypot(Math.max(0,w-lon,lon-e)*k,Math.max(0,s-lat,lat-n)*60)
    if(dist>nm)continue
    const limits=shelf(v)
    if(!limits)continue
    const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates
    for(const rings of polys)items.push({...limits,rings,id:v.CLASS,code:v.ICAO_ID||v.IDENT||v.NAME,dist})
  }
  return items.sort((a,b)=>b.dist-a.dist)
}
function stroke(ctx,path,color,size,alpha,dash=[]){
  ctx.strokeStyle=color;ctx.lineWidth=size;ctx.globalAlpha=alpha
  ctx.setLineDash(dash);ctx.stroke(path)
}
function fill(ctx,path,color,alpha){
  ctx.fillStyle=color;ctx.globalAlpha=alpha;ctx.fill(path,'evenodd')
}

// Break edges behind the viewer. Never close a clipped ring across the sky.
export function drawVolumes(canvas,view,project,features,enabled,terrain,mode,avoid,highlight){
  const {center,width:w,height:h,zoom}=view
  const ratio=Math.min(1.5,devicePixelRatio)
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
  }
  const g=canvas.getContext('2d')
  g.setTransform(ratio,0,0,ratio,0,0)
  g.clearRect(0,0,w,h)
  if(!enabled.size||zoom<8||!w||!h)return []
  const [cx,cy]=center,k=60*Math.cos(cy*Math.PI/180)
  const radius=Math.min(30,Math.max(8,16*2**((12-zoom)*.65)))
  const tags=[],groundOnly=mode==='Ground'
  g.lineJoin='round'
  for(const {rings,id,top,floor,text,code} of nearby(features,center,radius)){
    if(!enabled.has(id))continue
    const color=highlight||palette[id]
    if(groundOnly){
      const candidates=[]
      let closest=Infinity
      for(const ring of rings)for(let i=1;i<ring.length;i++){
        const p=ring[i],q=ring[i-1]
        const count=Math.min(64,Math.ceil(Math.hypot((p[0]-q[0])*k,(p[1]-q[1])*60)/.6))
        for(let j=0;j<count;j++){
          const pos=[p[0]+(q[0]-p[0])*j/count,p[1]+(q[1]-p[1])*j/count]
          if(view.bounds&&!view.bounds.contains(pos))continue
          const distance=Math.hypot((pos[0]-cx)*k,(pos[1]-cy)*60)
          if(distance>radius)continue
          const z=terrain(pos)
          const xy=Number.isFinite(z)&&project(pos,z)
          if(!xy)continue
          const [x,y]=xy
          if(x<12||x>w-12||y<22||y>h-40)continue
          closest=Math.min(closest,distance)
          candidates.push({x,y,distance})
        }
      }
      if(candidates.length)tags.push({color,text,code,closest,candidates})
      continue
    }
    const upper=new Path2D(),lower=new Path2D(),posts=new Path2D()
    const walls=new Path2D(),guides=new Path2D(),roof=new Path2D(),base=new Path2D()
    let complete=true,closest=Infinity
    const candidates=[]
    for(const ring of rings){
      let prev,prevPos,post
      const vertex=p=>{
        const distance=Math.hypot((p[0]-cx)*k,(p[1]-cy)*60)
        const a=distance<radius?project(p,top):null
        // A surface vertex is only needed where the projected column can
        // touch the viewport. Keep overscan for interpolation at the edges.
        let bottom=floor
        if(floor===null&&distance<radius){
          const q=project(p,-300)
          const outside=q&&a&&((a[0]<-128&&q[0]<-128)||(a[0]>w+128&&q[0]>w+128)||
            (a[1]<-128&&q[1]<-128)||(a[1]>h+128&&q[1]>h+128))
          if((a||q)&&!outside)bottom=terrain(p)
        }
        const b=distance<radius&&Number.isFinite(bottom)&&bottom<top?project(p,bottom):null
        if(!a||(floor!==null&&!b))complete=false
        if(!prev){
          if(a)roof.moveTo(...a)
          if(b)base.moveTo(...b)
        }else{
          if(a&&prev.a){upper.moveTo(...prev.a);upper.lineTo(...a);roof.lineTo(...a)}
          if(b&&prev.b){lower.moveTo(...prev.b);lower.lineTo(...b);base.lineTo(...b)}
          if(a&&b&&prev.a&&prev.b){
            walls.moveTo(...prev.a);walls.lineTo(...a);walls.lineTo(...b);walls.lineTo(...prev.b);walls.closePath()
          }
        }
        const anchor=floor===null?a:b
        if(anchor){
          const [x,y]=anchor
          if(x>12&&x<w-12&&y>22&&y<h-40){
            closest=Math.min(closest,distance)
            if(!post||Math.hypot(x-post[0],y-post[1])>96){
              post=anchor
              if(a&&b){posts.moveTo(...a);posts.lineTo(...b)}
              if(mode==='3D + ground'&&floor!==null&&b){
                const z=terrain(p),foot=Number.isFinite(z)&&z<floor?project(p,z):null
                if(foot){guides.moveTo(...b);guides.lineTo(...foot)}
              }
              candidates.push({x,y,distance})
            }
          }
        }
        prev={a,b}
      }
      for(const p of ring){
        if(prevPos){
          const len=Math.hypot((p[0]-prevPos[0])*k,(p[1]-prevPos[1])*60)
          const steps=Math.min(128,Math.ceil(len/(floor===null ? .24 : .6)))
          for(let j=1;j<steps;j++)vertex([prevPos[0]+(p[0]-prevPos[0])*j/steps,prevPos[1]+(p[1]-prevPos[1])*j/steps])
        }
        vertex(p);prevPos=p
      }
    }
    if(candidates.length)tags.push({color,text,code,closest,candidates})
    const fade=highlight?1:Math.max(.28,1-closest/radius*.65)
    if(complete){
      fill(g,roof,color,.055*fade)
      if(floor!==null)fill(g,base,color,.09*fade)
    }
    g.globalAlpha=.16*fade;g.fillStyle=color;g.fill(walls)
    stroke(g,posts,'#081c32',2.6,.48*fade)
    stroke(g,posts,color,1.3,.96*fade)
    stroke(g,guides,'#081c32',2.6,.46*fade,[3,4])
    stroke(g,guides,color,1.25,.95*fade,[3,4])
    for(const [edge,strong] of [[upper,floor===null],[lower,floor!==null]]){
      // For surface airspace the draped dashed line already draws this edge.
      if(edge===lower&&floor===null&&mode==='3D + ground')continue
      stroke(g,edge,'#081c32',strong?4:2.5,.7*fade)
      stroke(g,edge,color,highlight?(strong?3.2:2):strong?2.25:1.35,fade)
    }
  }
  return labels(g,tags,w,h,avoid)
}

function labels(g,tags,w,h,avoid){
  const taken=[[w/2-82,h/2-45,w/2+82,h/2+50],[0,0,174,105],[w-276,0,w,108],[0,h-76,w,h]]
  const shown=new Set()
  g.font='bold 11px system-ui'
  const airports=new Set()
  tags.sort((a,b)=>a.closest-b.closest)
  for(const repeat of [false,true])for(const {text,color,candidates,code} of tags){
    if(!repeat&&airports.has(code))continue
    if(shown.has(text)||shown.size>=(w<640?2:4))continue
    const width=Math.ceil(g.measureText(text).width)+18
    for(const {x,y} of candidates.sort((a,b)=>a.distance-b.distance)){
      const left=Math.round(x-width/2),top=Math.round(y-30)
      if(left<6||left+width>w-42||top<6||taken.some(([l,t,r,b])=>left<r&&left+width>l&&top<b&&top+26>t))continue
      if(avoid.some(([a,b])=>a>left-6&&a<left+width+6&&b>top-5&&b<top+26))continue
      g.globalAlpha=1;g.setLineDash([]);g.strokeStyle=color;g.lineWidth=1.4
      g.beginPath();g.moveTo(x,y);g.lineTo(x,top+20);g.stroke()
      g.beginPath();g.roundRect(left,top,width,21,5);g.fillStyle='#071d30f2';g.fill();g.stroke()
      g.fillStyle=color;g.fillText(text,left+9,top+14)
      airports.add(code);shown.add(text);taken.push([left-6,top-5,left+width+6,top+30])
      break
    }
  }
  return taken.slice(4)
}
