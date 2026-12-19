import {crossing,alternatives,weekBounds,variants} from './radio.mjs?v=pattern2'
const $=id=>document.getElementById(id)
const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node}
export function radioPanel(jump,pause){
  const clips=new Map()
  let items=[],current=null,buttons=[]
  function stop(){
    $('player').replaceChildren()
    $('localTracks').querySelectorAll('audio').forEach(a=>a.pause())
  }
  $('bayExample').onchange=()=>{
    stop()
    $('externalVideo').href='https://www.youtube.com/watch?v='+$('bayExample').value
  }
  $('bayExample').onchange()
  $('watch').onclick=()=>{
    stop();pause()
    const frame=document.createElement('iframe')
    frame.title=$('bayExample').selectedOptions[0].text
    frame.src='https://www.youtube-nocookie.com/embed/'+$('bayExample').value
    frame.allowFullscreen=true
    $('player').append(frame)
  }
  $('bayAudio').ontoggle=()=>{if(!$('bayAudio').open)stop()}
  for(const opt of $('clipTag').options)$('filterTag').add(new Option(opt.text,opt.value))
  function loadClip(){
    const list=$('localTracks'),filter=$('filterTag').value
    const [from,to]=weekBounds()
    $('clipDate').max=to
    list.replaceChildren()
    const all=clips.get(current)||[]
    for(const clip of all){
      if(filter&&clip.tag!==filter)continue
      if($('week').checked&&(!clip.date||clip.date<from||clip.date>to))continue
      const audio=el('audio',''),remove=el('button','Remove')
      audio.controls=true;audio.src=clip.url;audio.preload='none'
      audio.onplay=()=>{
        pause();$('player').replaceChildren()
        list.querySelectorAll('audio').forEach(a=>{if(a!==audio)a.pause()})
      }
      remove.onclick=()=>{
        stop();URL.revokeObjectURL(clip.url)
        clips.set(current,all.filter(c=>c!==clip));loadClip()
      }
      list.append(el('div',[clip.date||'Undated',clip.tag,clip.name].join(' · ')),audio,remove)
    }
    if(!list.children.length)list.textContent=$('week').checked?'No matching local recordings this week.':'No matching clips here.'
  }
  $('clip').onchange=e=>{
    if(!current||!$('clipDate').reportValidity())return
    if(!clips.has(current))clips.set(current,[])
    for(const file of e.target.files)clips.get(current).push({url:URL.createObjectURL(file),name:file.name,date:$('clipDate').value,tag:$('clipTag').value})
    e.target.value=''
    loadClip()
  }
  $('week').onchange=$('filterTag').onchange=loadClip
  function show(item){
    if(current===item&&item)return
    stop()
    current=item
    loadClip()
    const card=$('radioNow')
    card.replaceChildren()
    for(const [i,b] of buttons.entries())b.setAttribute('aria-pressed',String(items[i]===item))
    if(!item){
      card.append(el('p','No matched calls. Check the profile or choose another route.'))
      return
    }
    const {at,title,rows,record}=item
    const id=title.match(/^K[A-Z]{3}\b/)?.[0]
    $('listen').href='https://www.liveatc.net/'+(id?'search/?icao='+id:'')
    $('listen').textContent='Find '+(id||'a feed')+' on LiveATC ↗'
    card.append(el('small',(record?'HISTORICAL · OTHER FLIGHT':'SCRIPTED EXAMPLE')+' / '+at.toFixed(1)+' NM'),el('h3',title))
    for(const {text,role} of rows){
      const p=el('p','')
      p.className=role
      p.append(el('strong',role),document.createTextNode(text))
      card.append(p)
    }
    if(record){
      const a=el('a','NTSB transcript ↗')
      a.href='https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=.PDF&FileName='+record.url
      a.target='_blank';a.rel='noopener'
      card.append(el('small',record.stamp+' · airport match only · '),a)
    }else card.append(el('small','Fictional call. Playback never represents a clearance.'))
    const list=el('ul','')
    list.append(...alternatives(item).map(s=>el('li',s)))
    card.append(el('strong','Other possibilities · prompts, not recordings'),list)
    card.append(el('strong','What if? · independent fictional drills'))
    for(const [title,atc,pilot] of variants){
      const box=el('details','')
      box.append(el('summary',title),el('p','ATC · '+atc),el('p','Pilot · '+pilot))
      card.append(box)
    }
    card.append(el('small','Generic examples only. No route, terrain or airspace checks for these hypothetical instructions.'))
    $('radio').scrollTop=0
  }
  return {
    stop,
    stopAt:(d,next)=>!$('radio').hidden&&$('holdCalls').checked?crossing(items,d,next):undefined,
    update(d){
      if($('radio').hidden)return
      if(current&&Math.abs(d-current.at)<1e-6)return
      show(items.findLast(c=>c.at<=d)||items[0])
    },
    reset(next,d){
      stop()
      for(const list of clips.values())for(const clip of list)URL.revokeObjectURL(clip.url)
      clips.clear();items=next;current=null
      buttons=items.map(c=>{
        const b=el('button',c.at.toFixed(1)+' NM · '+c.title)
        if(c.record)b.className='history'
        b.onclick=()=>{jump(c.at);show(c)}
        return b
      })
      $('radioList').replaceChildren(...buttons)
      $('radioControls').hidden=!items.length
      show(items.findLast(c=>c.at<=d)||items[0])
    }
  }
}
