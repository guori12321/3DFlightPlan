// Local sample cache for the optional glide sketch. Never infer sea level on a missing tile.
const cache=new Map()
const rad=Math.PI/180
export function sample([lon,lat]){
  const u=(lon+180)/360*1024,v=(1-Math.asinh(Math.tan(lat*rad))/Math.PI)*512
  const x=Math.floor(u),y=Math.floor(v),tile=cache.get(x+'/'+y)
  if(!tile)return NaN
  const i=4*(Math.floor((u-x)*256)+256*Math.floor((v-y)*256))
  return tile[i+3]?(tile[i]*256+tile[i+1]+tile[i+2]/256-32768)*3.28084:NaN
}
export async function warm(pos,radius=1){
  const [lon,lat]=pos,x=Math.floor((lon+180)/360*1024),y=Math.floor((1-Math.asinh(Math.tan(lat*rad))/Math.PI)*512)
  const pending=[]
  for(let a=x-radius;a<=x+radius;a++)for(let b=y-radius;b<=y+radius;b++){
    const key=a+'/'+b
    if(cache.has(key))continue
    cache.set(key,null)
    pending.push((async()=>{
      const r=await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/'+key+'.png',{signal:AbortSignal.timeout(12000)})
      if(!r.ok)throw Error('No elevation coverage')
      const img=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none'})
      const c=document.createElement('canvas');c.width=c.height=256
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close()
      cache.set(key,ctx.getImageData(0,0,256,256).data)
      if(cache.size>50)cache.delete(cache.keys().next().value)
    })())
  }
  await Promise.allSettled(pending)
  return pending.length
}
