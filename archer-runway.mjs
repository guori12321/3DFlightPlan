// Piper PA-28-181, VB-760, §5. Approximate readings of the six printed
// nomograms, not manufacturer tabular data. Feet throughout. No tailwind model.
// base: 2550 lb, no wind, PA 0/2000/4000 ft; columns 50/60/70/80 °F.
// weight: guide lines read at 2550 / 2300 / 2050 lb. Each line stops at
// the plot boundary; missing weight or wind support is NOT extrapolated.
// wind: plotted no-wind distance -> reduction in feet per kt of headwind.
const charts={
  upRoll:{ // 5-6
    base:[[900,1000,1100,1200],[1250,1360,1470,1570],[1680,1790,1910,2030]],
    weight:[[1000,790,600],[1200,950,720],[1400,1100,820],[1600,1280,975],[1800,1450,1090],[2000,1600,1220],[2200,1790,1380],[2400,1950,1450]],
    wind:[[600,13],[800,16],[1000,17],[1200,20],[1400,22],[1600,24],[1800,27],[2000,30],[2400,35]],floor:400
  },
  upTotal:{ // 5-5
    base:[[1660,1820,2000,2200],[2320,2500,2700,2900],[3090,3340,3600,3860]],
    edges:[[1860,140],[2120,250],[2400,370],[2660,455]],
    weight:[[2950,2260,1700],[3300,2580,1890],[3700,2850,2080],[4050,3100,2330],[4400,3350,2550]],
    wind:[[1800,25],[2200,26],[2600,32],[3000,35],[3400,40],[3800,43],[4400,50]],floor:1600
  },
  shortRoll:{ // 5-8
    base:[[800,870,950,1030],[1100,1190,1280,1370],[1510,1600,1690,1800]],
    weight:[[800,680,560],[1000,820,660],[1200,1000,800],[1400,1150,960],[1600,1310,1040],[1800,1480,1160],[2000,1640,1300],[2200,1800,1400]],
    wind:[[550,12],[800,13],[1000,15],[1150,19],[1400,22],[1700,27],[2000,31],[2400,40]],floor:400
  },
  shortTotal:{ // 5-7
    base:[[1480,1640,1800,1940],[2080,2240,2400,2580],[2710,2940,3160,3380]],
    weight:[[1250,1030],[1450,1160],[1620,1310,1000],[1860,1490,1190],[2100,1680,1300],[2350,1880,1480],[2600,2090,1600],[2900,2320,1810],[3220,2570,2000],[3540,2800,2190],[3840,3090,2400]],
    wind:[[1000,15],[1200,19],[1600,23],[2000,30],[2400,34],[2800,37],[3200,43]],floor:1000
  },
  landRoll:{ // 5-30
    base:[[900,915,935,955],[965,985,1005,1020],[1040,1060,1080,1100]],
    weight:[[860,775,695],[920,830,740],[970,875,785],[1020,915,830],[1090,980,885],[1160,1040,940],[1230,1110,1010]],
    wind:[[690,12],[810,14],[900,15],[1030,16],[1150,17]],floor:500
  },
  landTotal:{ // 5-29
    base:[[1390,1405,1420,1440],[1460,1475,1490,1510],[1530,1550,1570,1590]],
    weight:[[1300,1220,1140],[1350,1260,1175],[1400,1300,1210],[1450,1350,1250],[1500,1390,1300],[1570,1460,1360],[1650,1520,1410],[1720,1590,1470],[1800,1660,1540]],
    wind:[[1100,15],[1200,17],[1300,19],[1400,20],[1500,21],[1600,21],[1700,22],[1800,22]],floor:1000
  }
}

function between(rows,x){
  const i=rows.findIndex(([v])=>v>=x)
  if(i<0||x<rows[0][0])return null
  if(rows[i][0]===x)return rows[i][1]
  const [a,y]=rows[i-1],[b,z]=rows[i]
  return y+(z-y)*(x-a)/(b-a)
}
function read(chart,pa,temp,lb,headwind){
  const ref=between(chart.base.map((row,i)=>[i*2000,between(row.map((v,j)=>[50+j*10,v]),temp)]),pa)
  let calm=ref
  if(lb!==2550){
    const guides=chart.weight.map(row=>[row[0],between(row.map((v,i)=>[i*250,v]),2550-lb)]).filter(([,v])=>v!==null)
    // Some flaps-up curves stop at the 1600 ft axis before the next weight tick.
    if(chart.edges){
      const delta=2550-lb
      const partial=chart.edges.filter(([,end])=>end>=delta)
        .map(([start,end])=>[start, start-(start-chart.floor)*delta/end])
      guides.unshift(...partial)
    }
    calm=between(guides,ref)
  }
  if(calm===null)return null
  const rate=headwind===0?0:between(chart.wind,calm)
  if(rate===null)return null
  const ft=calm-rate*headwind
  return ft<chart.floor?null:Math.ceil(ft/25-1e-9)*25
}
export function archerRunway(pa,oat,lb,headwind,flaps){
  const temp=oat*1.8+32
  if(![pa,oat,lb,headwind].every(Number.isFinite)||pa<0||pa>4000||temp<50||temp>80||
    lb<2050||lb>2550||headwind<0||headwind>15||![0,25,40].includes(flaps))return null
  const key=flaps===40?'land':flaps===25?'short':'up'
  const [roll,total]=['Roll','Total'].map(k=>read(charts[key+k],pa,temp,lb,headwind))
  return roll!==null&&total!==null&&total>=roll?[roll,total]:null
}
