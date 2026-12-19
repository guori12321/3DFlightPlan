export function parse(text,db){
  const ids=text.trim().toUpperCase().split(/\s+/).filter(x=>x&&x!=='DCT')
  if(ids.length<2||ids.length>100)throw Error('Enter 2–100 fixes, including origin and destination.')
  let total=0
  const points=[]
  for(const id of ids){
    const pair=/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(id)
    const found=pair?[id.split(',').map(Number).reverse()]:Object.hasOwn(db,id)?db[id]:[]
    if(found.length!==1)throw Error((found.length?'Ambiguous':'Unknown')+' fix: '+id+'. Use decimal lat,lon or expand the leg.')
    const [x,y]=found[0]
    if(x < -125||x > -66||y<24||y>50)throw Error('Outside preview bounds: '+id)
    const last=points.at(-1)
    if(last){
      const a=(x-last.p[0])*Math.cos((y+last.p[1])*Math.PI/360), b=y-last.p[1]
      const nm=Math.hypot(a,b)*60
      if(nm<0.001)throw Error('Duplicate location: '+id)
      total+=nm
      last.bearing=Math.atan2(a,b)*180/Math.PI
    }
    points.push({id,p:[x,y],at:total})
  }
  return points
}
