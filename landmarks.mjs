export const glyphs='https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'
const ref=['coalesce',['get','ref'],'']
const name=['coalesce',['get','name:en'],['get','name_en'],['get','name'],'']
const highway=['concat',['match',['get','network'],'us-interstate','I-','us-highway','US ','us-state','SR ',''],ref]
const major=['in',['get','class'],['literal',['motorway','trunk']]]
const lakes=['in',['get','class'],['literal',['lake','reservoir']]]
const width=['interpolate',['linear'],['zoom'],7,.65,11,1.7,15,3.5]
const text={'text-font':['Noto Sans Regular'],'text-size':14,'text-padding':14,'text-pitch-alignment':'viewport','text-rotation-alignment':'viewport'}
const layers=[
  ['lakes','water','fill',lakes,{'fill-color':'#0fa6ef','fill-opacity':.24,'fill-outline-color':'#7ce6ff'}],
  ['road-case','transportation','line',major,{'line-color':'#372909','line-opacity':.6,'line-width':['interpolate',['linear'],['zoom'],7,2,11,3.6,15,6]}],
  ['road','transportation','line',major,{'line-color':'#ffed97','line-opacity':.86,'line-width':width}],
  ['water-label','water_name','symbol',['all',['in',['get','class'],['literal',['lake','reservoir','bay']]],['!=',name,'']],
    {'text-color':'#a4efff','text-halo-color':'#052539','text-halo-width':2},
    {...text,'text-field':name,'text-max-width':12}],
  ['highway','transportation_name','symbol',['all',major,['!=',ref,'']],
    {'text-color':'#fff5ae','text-halo-color':'#2d2109','text-halo-width':2},
    {...text,'symbol-placement':'line','symbol-spacing':430,'text-field':highway}]
]
export function landmarks(map,checkbox){
  const toggle=()=>{
    if(checkbox.checked&&!map.getSource('landmarks')){
      map.addSource('landmarks',{type:'vector',url:'https://tiles.openfreemap.org/planet'})
      for(const [id,source,type,filter,paint,layout={}] of layers){
        map.addLayer({id,source:'landmarks','source-layer':source,type,filter,paint,layout,minzoom:8},'groundHalo')
      }
    }
    for(const [id] of layers)if(map.getLayer(id))map.setLayoutProperty(id,'visibility',checkbox.checked?'visible':'none')
  }
  checkbox.onchange=toggle
  toggle()
}
