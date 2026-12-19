// Share downloads between the profile, HUD and glide sketch. Missing data is never sea level.
const cache=new Map(),inFlight=new Map(),retries=new Map()
function remember(entries,key,value){
  entries.delete(key)
  entries.set(key,value)
  if(entries.size>50)entries.delete(entries.keys().next().value)
}
const rad=Math.PI/180
export function sample([lon,lat]){
  const u=(lon+180)/360*1024,v=(1-Math.asinh(Math.tan(lat*rad))/Math.PI)*512
  const x=Math.floor(u),y=Math.floor(v),tile=cache.get(x+'/'+y)
  if(!tile)return NaN
  const i=4*(Math.floor((u-x)*256)+256*Math.floor((v-y)*256))
  return tile[i+3]?(tile[i]*256+tile[i+1]+tile[i+2]/256-32768)*3.28084:NaN
}
async function readTile(key){
  const r=await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/'+key+'.png',{signal:AbortSignal.timeout(12000)})
  if(!r.ok)throw Error('No elevation coverage')
  const img=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none'})
  try{
    const c=document.createElement('canvas');c.width=c.height=256
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0)
    return ctx.getImageData(0,0,256,256).data
  }finally{img.close()}
}
export async function warm(pos,radius=1){
  const [lon,lat]=pos,x=Math.floor((lon+180)/360*1024),y=Math.floor((1-Math.asinh(Math.tan(lat*rad))/Math.PI)*512)
  const pending=[]
  for(let a=x-radius;a<=x+radius;a++)for(let b=y-radius;b<=y+radius;b++){
    const key=a+'/'+b
    if(cache.has(key)){remember(cache,key,cache.get(key));continue}
    const retry=retries.get(key)
    if(retry&&Date.now()<retry.after)continue
    if(!inFlight.has(key)){
      const request=readTile(key).then(tile=>{
        retries.delete(key)
        remember(cache,key,tile)
        return 1
      },()=>{
        // Retry only on a later request, never from a failed glide refresh.
        const delay=Math.min(60000,(retry?.delay??2500)*2)
        remember(retries,key,{delay,after:Date.now()+delay})
        return 0
      }).finally(()=>inFlight.delete(key))
      inFlight.set(key,request)
    }
    pending.push(inFlight.get(key))
  }
  return (await Promise.all(pending)).reduce((sum,n)=>sum+n,0)
}
