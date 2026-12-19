// One shared clock for the fuel, HUD and playback. Standalone drills use fixed GS.
export function fuelPlan(p,nm,gs,c,d=nm){
  if(!p.valid||!Number.isFinite(gs)||gs<=0||!Number.isFinite(nm)||nm<0)return null
  const values=['taxi','climbBurn','cruiseBurn','descentBurn','reserveMin']
  if(values.some(k=>!Number.isFinite(c[k])||c[k]<0)||Math.min(c.climbBurn,c.cruiseBurn,c.descentBurn)<=0)return null
  const top=Math.min(nm,Math.max(0,p.top??0)),tod=Math.max(top,Math.min(nm,p.tod??nm))
  const at=x=>{
    if(p.at){
      const s=p.at(x)
      const climb=s.climbGal??s.climbMin*c.climbBurn/60
      const cruise=s.cruiseMin*c.cruiseBurn/60,descent=s.downMin*c.descentBurn/60
      return {climb,cruise,descent,burn:c.taxi+climb+cruise+descent}
    }
    const climb=Math.min(x,top)*c.climbBurn/gs
    const cruise=Math.max(0,Math.min(x,tod)-top)*c.cruiseBurn/gs
    const descent=Math.max(0,x-tod)*c.descentBurn/gs
    return {climb,cruise,descent,burn:c.taxi+climb+cruise+descent}
  }
  const full=at(nm),reserve=c.reserveMin*c.cruiseBurn/60,required=full.burn+reserve
  const start=Number.isFinite(c.usable)&&c.usable>=0?c.usable:null
  return {...full,reserve,required,minutes:p.at?.(nm).minutes??nm/gs*60,used:at(Math.max(0,Math.min(nm,d))).burn,
    landing:start==null?null:start-full.burn,margin:start==null?null:start-required}
}
