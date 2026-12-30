export const clamp=(n,l=0,h=1)=>Math.max(l,Math.min(h,n)), mix=(a,b,t)=>a+(b-a)*t
const R=6371008.8,rad=Math.PI/180
export const project=(lat,lon)=>[(lon+180)/360,(1-Math.asinh(Math.tan(lat*rad))/Math.PI)/2]
// Illustrative Bahnhofstrasse route, adapted from OpenStreetMap (ODbL).
export function citySample(){
 const [x,y]=project(47.373,8.539),scale=2*Math.PI*R*Math.cos(47.373*rad)
 const way=[[636,927],[631,890],[617,823],[600,779],[554,594],[551,576],[549,552],[545,421],[546,413],[547,403],[552,388],[592,280],[641,138],[660,86],[677,48]]
 const a=[]
 let d=0
 for(let i=1;i<way.length;i++){
  let [u,v]=way[i-1],[w,h]=way[i],len=Math.hypot(w-u,h-v),steps=Math.ceil(len/3)
  for(let j=i===1?0:1;j<=steps;j++){
   const l=d+j/steps*len
   a.push({x:x+(mix(u,w,j/steps)-600)/scale,y:y+(mix(v,h,j/steps)-500)/scale,e:410+4*Math.sin(l*.005),hr:Math.round(139+15*l/900),t:l*.31})
  }
  d+=len
 }
 return {a,title:'Zürich City',demo:'city'}
}
export function sample(){
 // Sample path follows mapped OpenStreetMap paths around the lake (ODbL).
 const path=[[515,189.8],[517.3,189.3],[523.5,188.9],[524.8,188.4],[546.5,176.4],[558.3,172.1],[585.3,161.6],[592.1,158.4],[596,156.5],[599.8,154.1],[603.4,151.4],[603.3,152.9],[612.4,157.5],[613,157.9],[612.1,158.9],[609.3,161.4],[605.3,165.5],[603.6,168],[602.5,170.9],[602.3,174],[603.5,181.8],[604.3,184],[605.8,186.5],[607.9,188],[610.3,188.8],[612.6,188.6],[614.9,188.1],[623.1,185.9],[630.4,184.3],[639.3,183.4],[648.1,183],[662.9,183.3],[668.8,183.9],[677.1,184.3],[689.4,183.6],[695.6,183.9],[701.9,183.3],[706.8,183],[715.5,184.3],[719.8,184.4],[725.4,183.5],[730.6,183.5],[741.1,185],[751.6,185.8],[770.4,185.9],[778.8,186.9],[798.6,192.5],[802.3,194.8],[805,197.8],[809.1,208.8],[811,216.4],[811,223.4],[809.5,235.6],[809.6,237.4],[810.5,247.1],[810,249.5],[807.9,253.4],[806.1,257.3],[805.3,261.9],[804.5,268.9],[804.5,271.3],[804.4,278.1],[805.3,294.3],[801.9,299.1],[797.1,301.9],[777.3,306.4],[748.9,315.5],[726.4,316.8],[715.8,320.4],[689.5,319.4],[684.6,320],[664,324.4],[629.6,333.5],[619.9,336.5],[597.4,340.8],[583.1,343.8],[564.6,352.6],[548.5,359],[530.5,363],[515,366.9],[511.9,368.4],[503.3,376],[477.9,389.8],[468.5,397.5],[460.9,405],[455.5,411.9],[450.6,419],[446.5,423.9],[436.8,433.6],[434.4,437.5],[433.3,438.6],[432.4,439.6],[430.5,441.4],[428.5,442.5],[413.1,446.9],[404.5,450.9],[401.9,450],[398,448.3],[395.9,446.4],[397.5,437.8],[398,423.4],[397.4,422.5],[393.8,419.6],[385.5,410.9],[374.8,402.5],[364,399.4],[353,396.8],[343.4,393],[342.5,392.1],[341.3,391],[338.6,388.5],[333.6,379.4],[325.8,363.8],[324.6,363.3],[322.3,363],[326.8,328.8],[330.4,317.3],[334.5,307.6],[336.9,303.3],[339.6,299],[345.1,292.6],[348.1,295.4],[354.1,287.6],[360.1,283.9],[367.9,282.4],[375.8,280],[385.8,276.5],[400.8,274.9],[404.3,274.8],[407.9,274.1],[412.9,272.6],[416.9,271.1],[420,269.4],[426,264.4],[431,256.6],[430.9,254.4],[431.3,250.6],[432.8,244.4],[434.3,239.6],[439.6,228],[442,225.3],[446.8,221.5],[450.9,216.5],[453,214.3],[455.1,212.6],[457.6,211.1],[464.3,207.8],[473.4,201],[475,200.4],[480.3,198.1],[494.9,194.9],[498.8,193.8],[509.3,191.5],[515,189.8]]
 let a=[],dist=0
 for(let i=1;i<path.length;i++){
  let [x,y]=path[i-1],[u,v]=path[i],len=Math.hypot(u-x,v-y),n=Math.ceil(len/2)
  for(let j=0;j<n;j++){
   let l=dist+len*j/n
   a.push({x:(34556+mix(x,u,j/n)/128)/65536,y:(23183+mix(y,v,j/n)/128)/65536,e:1771+4*Math.sin(l*.015)+3*Math.cos(l*.039)+.6*Math.sin(l*.11)+12*Math.exp(-(((l-870)/85)**2)),hr:Math.round(149+9*Math.sin(l*.02)+l*.007),t:l*.98+5*Math.sin(l*.011)})
  }
  dist+=len
 }
 a.push({...a[0],t:dist*.98+5*Math.sin(dist*.011)})
 return {a,title:'St. Moritz Loop',demo:true}
}
export function parse(s,name){
 if(/<!DOCTYPE/i.test(s))throw Error('Choose a GPX or TCX file without a document type.')
 const xml=new DOMParser().parseFromString(s,'application/xml')
 if(xml.querySelector('parsererror'))throw Error('This file is not valid GPS XML. Try Export GPX on Strava.')
 const all=(p,t)=>[...p.getElementsByTagNameNS('*',t)], val=(p,t)=>p.getElementsByTagNameNS('*',t)[0]?.textContent?.trim()
 let nodes=all(xml,'trkpt'),tcx=false
 if(!nodes.length)nodes=all(xml,'rtept')
 if(!nodes.length){nodes=all(xml,'Trackpoint');tcx=true}
 let a=[]
 for(let p of nodes){
  let lat=tcx?val(p,'LatitudeDegrees'):p.getAttribute('lat'),lon=tcx?val(p,'LongitudeDegrees'):p.getAttribute('lon')
  if(!lat||!lon||!(Math.abs(lat)<=85.05&&Math.abs(lon)<=180))continue
  let [x,y]=project(+lat,+lon)
  if(a.length)x+=Math.round(a.at(-1).x-x)
  let e=val(p,tcx?'AltitudeMeters':'ele'), t=Date.parse(val(p,tcx?'Time':'time'))/1000
  const hr=Number(tcx?(p.getElementsByTagNameNS('*','HeartRateBpm')[0]?val(p.getElementsByTagNameNS('*','HeartRateBpm')[0],'Value'):undefined):val(p,'hr'))
  a.push({x,y,hr,e:e?Number(e):NaN,t})
 }
 const trk=all(xml,'trk')[0]||all(xml,'rte')[0]
 return {a,title:((trk&&val(trk,'name'))||name.replace(/\.[^.]+$/,'')||'My run').slice(0,48),demo:false}
}
export function route(raw,trim=0){
 let a=[],d=0
 const lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y)))
 for(let p of raw.a){
  if(a.length){
   let b=a.at(-1),step=Math.hypot(b.x-p.x,b.y-p.y)*2*Math.PI*R*Math.cos(lat((b.y+p.y)/2))
   if(step<.15)continue
   d+=step
  }
  a.push({...p,d})
 }
 if(d<20+2*trim)throw Error(trim?'This run is too short for that trim.':'Choose a GPX or TCX with at least 20 m of GPS movement.')
 if(trim){a=a.filter(p=>p.d>=trim&&p.d<=d-trim);if(a.length<2)throw Error('Too few points after trimming.');let start=a[0].d;for(let p of a)p.d-=start;d=a.at(-1).d}
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 for(let p of a){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y)}
 let x=(x0+x1)/2,y=(y0+y1)/2,scale=2*Math.PI*R*Math.cos(lat(y)),span=Math.max(150,(x1-x0)*scale,(y1-y0)*scale)
 if(span>400000)throw Error('Choose a run covering less than 400 km across.')
 let timed=a.every((p,i)=>isFinite(p.t)&&(!i||p.t>=a[i-1].t))&&a.at(-1).t>a[0].t
 let alt=a.every(p=>isFinite(p.e)),gain=0,last=a[0].e
 for(let p of a){
  if(Math.abs(p.e-last)>2){gain+=Math.max(0,p.e-last);last=p.e}
  p.X=(p.x-x)*scale;p.Z=(p.y-y)*scale
 }
 const recorded=timed?a.at(-1).t-a[0].t:NaN
 const summary=!trim&&(raw.strava||raw.garmin)
 const distance=summary&&raw.distance>0?raw.distance:d
 const sec=summary&&raw.moving>0?raw.moving:recorded
 let heartSum=0,heartN=0
 for(const p of a)if(p.hr>0&&p.hr<300){heartSum+=p.hr;heartN++}
 const heart=Math.round(summary&&raw.average>0?raw.average:heartSum/heartN)
 function at(f){
  let l=0,h=a.length-1,target=clamp(f)*d
  while(h-l>1){let m=(l+h)>>1;if(a[m].d<=target)l=m;else h=m}
  let p=a[l],q=a[h],u=(target-p.d)/(q.d-p.d)
  return {X:mix(p.X,q.X,u),Z:mix(p.Z,q.Z,u),e:mix(p.e,q.e,u),s:timed?mix(p.t,q.t,u)-a[0].t:NaN}
 }
 return {a,x,y,scale,span,d,distance,sec,heart,gain:summary&&Number.isFinite(raw.ascent)?raw.ascent:alt?gain:NaN,alt,at,demo:raw.demo}
}
export function fromStrava(v){
 const a=[]
 for(let i=0;i<v.points.length;i++){
  const [lat,lon]=v.points[i]||[]
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85.05||Math.abs(lon)>180)continue
  let [x,y]=project(lat,lon)
  if(a.length)x+=Math.round(a.at(-1).x-x)
  a.push({x,y,e:v.altitude?.[i]??NaN,t:v.times?.[i]??NaN,hr:v.hr?.[i]})
 }
 return {a,title:String(v.name||'My run').slice(0,48),strava:true,distance:v.distance,moving:v.moving,average:v.average}
}
