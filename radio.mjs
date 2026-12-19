import {locationAt} from './model.mjs?v=pattern2'
// Short historical extracts. Linked records, not instructions to this flight.
const archive={
  KRHV:{title:'NorCal departure · IFR',stamp:'16 May 2013 · 19:37:17 UTC',url:'ATC+Transcripts-Redacted.PDF&ID=40427804',
    lines:['golden eagle four two one whiskey norcal departure radar contact two miles northwest of reid hillview maintain four thousand','maintain four thousand one whiskey']},
  KLVK:{title:'Livermore · straight-in',stamp:'20 Oct 2013 · 20:54:17 UTC',url:'ATC+Communications+Transcript-Master.PDF&ID=40435412',
    lines:['pitts 15TA livermore tower make straight in runway 25R report a four-mile final','straight in runway 25R report a four mile final 5TA']},
  KCCR:{title:'Concord · frequency change',stamp:'N86AA · transcript p. 3',url:'Transcripts+of+Radio+Communications-Master.PDF&ID=40418014',
    lines:['Concord tower, Cirrus eight six Alpha request frequency change','Six Alpha Alpha, approved as requested, good day sir','Thank you, eight six Alpha Alpha']}
}
const local={KRHV:'Reid Hillview',KCCR:'Concord',KLVK:'Livermore',KSFO:'San Francisco',KSJC:'San Jose',KSQL:'San Carlos',KPAO:'Palo Alto',KOAK:'Oakland',O69:'Petaluma'}
const code=id=>id.length===3&&/^[A-Z]+$/.test(id)?'K'+id:id
const directions=['north','northeast','east','southeast','south','southwest','west','northwest']
function report([x,y],[u,v],alt){
  const east=(x-u)*60*Math.cos(y*Math.PI/180),north=(y-v)*60
  const bearing=directions[(8+Math.round(Math.atan2(east,north)*4/Math.PI))%8]
  const miles=Math.round(Math.hypot(east,north))
  return (miles?miles+' miles '+bearing:'overhead')+', '+Math.round(alt/100)*100
}
const tail='Cessna Three Four Five Sierra Papa'
export function calls(points,prof,checks,db,drill){
  if(!prof.valid)return []
  const total=points.at(-1).at,out=[]
  function add(at,title,lines,controllerFirst=false,record=null){
    const rows=lines.map((text,i)=>({text,role:(i%2===0)===controllerFirst?'ATC':'Pilot'}))
    out.push({at,title,rows,record})
  }
  const origin=drill?.code||points[0].id,dest=drill?.code||points.at(-1).id
  const from=code(origin),to=code(dest)
  const tower=checks.some(c=>c.entry===0&&c.label.endsWith(' '+from))
  if(tower&&drill?.mode!=='arrival'){
    const request=drill?.mode==='lap'?'closed traffic':'VFR departure'
    add(0,from+' · departure',[(local[from]||from)+' Tower, '+tail+', ready for '+request+'.',
      tail+', hold position.','Holding position, '+tail+'.'])
  }
  if(!drill&&total>22){
    const at=Math.min(8,total*.22)
    const where=report(locationAt(points,at),points[0].p,prof.altitude(at))
    add(at,'Flight following · optional',[
      'Approach, '+tail+', VFR request.',tail+', say request.',
      tail+', '+where+' relative to '+(local[from]||origin)+', request flight following to '+(local[to]||dest)+'.'])
  }
  if(!drill)for(const c of checks){
    if(!c.entry||!['B','C','D'].includes(c.kind))continue
    const id=c.label.split(' ').at(-1),field=db[id]?.length===1?db[id][0]:null
    if(!field)continue
    const service=c.kind==='D'?(local[id]||id)+' Tower':'Approach'
    const place=report(locationAt(points,c.at),field,prof.altitude(c.at))
    const request=c.kind==='B'?'request Bravo clearance':id===to?'inbound full stop':'request transition'
    const reply=c.kind==='B'?'remain outside Bravo':'remain outside controlled airspace, standby'
    add(c.at,id+' · '+request,[service+', '+tail+', '+place+' relative to '+(local[id]||id)+', '+request+'.',
      tail+', '+reply+'.','Remaining outside, '+tail+'.'])
  }
  const dw=points.find(p=>p.id.includes('downwind')||p.id.endsWith(' DW'))
  if(dw&&(drill?tower:checks.some(c=>c.label.endsWith(' '+to)))){
    const runway=drill?.r||dw.id.split(' ')[0]
    const side=drill?.name.toLowerCase()||(dw.id.includes(' R ')?'right':'left')
    add(dw.at,to+' · downwind',[(local[to]||to)+' Tower, '+tail+', '+side+' downwind runway '+runway+', full stop.',
      tail+', report turning base.','Wilco, '+tail+'.'])
    const base=points.find(p=>p.id==='Base')
    if(base)add(base.at,to+' · base',[tail+', turning '+side+' base runway '+runway+'.',tail+', continue.'])
  }
  // Listening examples are attached to matched airports, not claimed calls
  // for an overflight or a reconstruction of the archival aircraft's position.
  const used=new Set()
  for(const p of drill?[{id:origin,at:0}]:points){
    const id=code(p.id),record=archive[id]
    if(!record||used.has(id))continue
    used.add(id)
    const at=id==='KRHV'&&p.at===0?Math.min(2,total*.4):id==='KLVK'?Math.max(0,p.at-5):p.at
    add(at,id+' · '+record.title,record.lines,id!=='KCCR',record)
  }
  return out.sort((a,b)=>a.at-b.at)
}
export function crossing(calls,d,next){
  return calls.find(c=>c.at>d+1e-7&&c.at<=next)?.at
}
const scenarios={
  departure:['Hold short · runway assignment','Line up and wait · no takeoff clearance','Takeoff clearance · straight out','Turn or heading restriction','Delay for traffic · wake turbulence','Frequency change or handoff'],
  downwind:['Report abeam or turning base','Extend downwind · tower calls base','Follow traffic · number in sequence','Make a short approach','Change runway or pattern side','Go around · resequence'],
  base:['Continue · not cleared to land','Follow traffic on final','Cleared to land · verify runway','Runway change','Go around · listen for further instructions'],
  arrival:['Enter left or right downwind','Join base or straight-in','Report a landmark or final distance','Remain outside · expect delay','Follow traffic or extend','Change runway or go around'],
  following:['Say position, altitude and destination','Stand by for a code','Discrete code or IDENT request','Traffic advisory · in sight or negative contact','Service unavailable or terminated','Handoff to another facility'],
  transit:['Confirm route, position and altitude','Remain outside · standby','Transit via landmark or assigned heading','Altitude restriction','Transition denied · alternative routing','Handoff or frequency change'],
  bravo:['Remain outside Bravo','Stand by · not a clearance','Explicit Bravo clearance with limits','Vector or altitude restriction','Transition denied or reroute','Handoff · confirm clearance status']
}
export function alternatives(c){
  const s=c.title
  const group=/downwind/.test(s)?'downwind':/· base/.test(s)?'base':
    /Bravo/.test(s)?'bravo':/following|frequency change|NorCal/.test(s)?'following':
    /departure/.test(s)?'departure':/inbound|straight-in/.test(s)?'arrival':'transit'
  return scenarios[group]
}
export function weekBounds(now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
  const {year,month,day}=Object.fromEntries(parts.map(p=>[p.type,p.value]))
  const today=year+'-'+month+'-'+day
  const date=new Date(today+'T12:00:00Z')
  date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7)
  return [date.toISOString().slice(0,10),today]
}
export const variants=[
  ['Reroute','Proceed around the east side of the field, then resume own navigation.','East side of the field, then own navigation, Three Four Five Sierra Papa.'],
  ['Higher','Climb and maintain four thousand five hundred.','Climb and maintain four thousand five hundred, Three Four Five Sierra Papa.'],
  ['Lower','Descend and maintain two thousand five hundred.','Descend and maintain two thousand five hundred, Three Four Five Sierra Papa.'],
  ['Unable','Can you accept a lower altitude?','Unable lower due to terrain, request alternate routing, Three Four Five Sierra Papa.'],
  ['Clarify','Proceed via the freeway.','Confirm which freeway and direction, Three Four Five Sierra Papa.'],
  ['Sequence','Extend downwind, I will call your base.','Extending downwind, you will call base, Three Four Five Sierra Papa.']
]
