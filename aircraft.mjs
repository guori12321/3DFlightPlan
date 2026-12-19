// A small orthographic aircraft glyph. Its projected aspect follows the orbit,
// not a fixed rear-view icon. It does not represent measured attitude.
export function drawAircraft(canvas,yaw,pitch){
  const ctx=canvas.getContext('2d')
  const az=yaw*Math.PI/180,el=(90-pitch)*Math.PI/180
  const ca=Math.cos(az),sa=Math.sin(az),ce=Math.cos(el),se=Math.sin(el)
  const project=([x,y,z])=>{
    const right=x*ca-y*sa,ahead=x*sa+y*ca
    return [right,-(ahead*se+z*ce),ahead*ce-z*se]
  }
  const faces=[]
  function face(fill,...v){
    const points=v.map(project)
    faces.push({fill,points,depth:points.reduce((t,q)=>t+q[2],0)/points.length})
  }
  const white='#edf6fb',blue='#1a4358',orange='#ff8848',silver='#8db1c7'
  // Nose, windshield, cabin and tapered tail.
  const sections=[[48,3,-3,3],[37,9,-8,7],[20,11,-10,9],[9,12,-10,18],
    [-13,11,-9,17],[-26,8,-6,10],[-61,2,0,4]]
  const frames=sections.map(([y,w,f,r])=>[[-w,y,f],[w,y,f],[w,y,r],[-w,y,r]])
  face(blue,...frames[0])
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],b=frames[i]
    face(silver,a[0],b[0],b[1],a[1])
    face(i===3||i===5?blue:white,a[2],a[3],b[3],b[2])
    for(const s of [-1,1]){
      const side=([y,w,f,r],t)=>[s*w,y,f+(r-f)*t]
      for(const [lo,hi,fill] of [[0,.28,silver],[.28,.46,orange],[.46,1,i===4?blue:white]]){
        face(fill,side(sections[i-1],lo),side(sections[i],lo),side(sections[i],hi),side(sections[i-1],hi))
      }
    }
  }
  for(const s of [1,-1]){
    face(white,[0,14,18],[s*87,10,21],[s*89,-5,21],[0,-11,18])
    face(orange,[s*77,10.5,21],[s*83,10.3,21],[s*84,-5.4,21],[s*78,-5.8,21])
    face(silver,[s*10,3,-8],[s*48,1,20],[s*50,1,20],[s*10,6,-8])
    face(white,[0,-45,4],[s*33,-51,4],[s*33,-62,4],[0,-61,4])
    face(orange,[s*26,-50,4],[s*30,-51,4],[s*30,-62,4],[s*26,-62,4])
  }
  face(orange,[0,-38,5],[0,-55,28],[0,-62,28],[0,-61,4])
  face(white,[0,-47,16],[0,-50,20],[0,-62,20],[0,-62,16])
  ctx.clearRect(0,0,400,300)
  ctx.save()
  ctx.translate(200,150);ctx.scale(2,2)
  ctx.lineWidth=.85;ctx.strokeStyle='#0e273b';ctx.lineJoin='round'
  for(const {points,fill} of faces.sort((a,b)=>b.depth-a.depth)){
    ctx.beginPath()
    for(const [x,y] of points)ctx.lineTo(x,y)
    ctx.closePath();ctx.fillStyle=fill;ctx.fill();ctx.stroke()
  }
  ctx.restore()
}
