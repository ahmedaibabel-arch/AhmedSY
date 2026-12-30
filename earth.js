// Both exports use only the visible, already-trimmed track. No imagery, tokens,
// device metadata, timestamps or health measurements are written to KML.
import {clamp} from './track.js'
const rad=Math.PI/180
function position(x,y){
 const longitude=((x*360)%360+360)%360-180
 const latitude=Math.atan(Math.sinh(Math.PI*(1-2*y)))/rad
 return [longitude.toFixed(7),latitude.toFixed(7)]
}
function camera(r,f,tilt,range){
 const p=r.at(f),delta=clamp(r.d*.012,22,95)/r.d
 const a=r.at(f-delta),b=r.at(f+delta)
 const heading=(Math.atan2(b.X-a.X,a.Z-b.Z)/rad+360)%360
 const [x,y]=position(r.x+p.X/r.scale,r.y+p.Z/r.scale)
 return `<LookAt><longitude>${x}</longitude><latitude>${y}</latitude><altitude>1</altitude><heading>${heading.toFixed(2)}</heading><tilt>${tilt.toFixed(1)}</tilt><range>${range.toFixed(1)}</range><altitudeMode>relativeToGround</altitudeMode></LookAt>`
}
function flight(r,level,seconds){
 const range=[115,240,510][level],tilt=[65,54,43][level]
 const wide=clamp(r.span*.95,range*2.5,20000)
 const move=(sec,view,mode='smooth')=>`<gx:FlyTo><gx:duration>${sec}</gx:duration><gx:flyToMode>${mode}</gx:flyToMode>${view}</gx:FlyTo>`
 const steps=clamp(Math.round(seconds*4),60,480)
 const playlist=[move(3,camera(r,0,24,wide),'bounce'),'<gx:Wait><gx:duration>2</gx:duration></gx:Wait>',move(3,camera(r,0,tilt,range))]
 for(let i=1;i<=steps;i++)playlist.push(move((seconds/steps).toFixed(3),camera(r,i/steps,tilt,range)))
 playlist.push(move(4,camera(r,1,26,wide)))
 return '<gx:Tour><name>Fly the run</name><gx:Playlist>'+playlist.join('\n')+'</gx:Playlist></gx:Tour>'
}
export function earthKML(r,{tour=false,level=0,seconds=60}={}){
 if(![0,1,2].includes(level)||!Number.isFinite(seconds))throw Error('Invalid flight settings')
 const points=r.a.length<25000?r.a:Array.from({length:25000},(_,i)=>{
  const p=r.at(i/24999)
  return {x:r.x+p.X/r.scale,y:r.y+p.Z/r.scale}
 })
 const coords=points.map(p=>position(p.x,p.y).join(',')+',0').join('\n')
 const view=camera(r,0,[65,54,43][level],[115,240,510][level])
 return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"${tour?' xmlns:gx="http://www.google.com/kml/ext/2.2"':''}>
<Document><name>AhmedSY · ${r.demo?'Sample route':'Run'}</name>
${r.demo?'<description>Illustrative route adapted from © OpenStreetMap contributors. https://www.openstreetmap.org/copyright</description>':''}
${view}
<Style id="trail"><LineStyle><color>ff57ffdb</color><width>5</width></LineStyle></Style>
<Placemark><name>Run route</name>${view}<styleUrl>#trail</styleUrl>
<LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>${coords}</coordinates></LineString>
</Placemark>
${tour?flight(r,level,clamp(seconds,15,120)):''}
</Document></kml>`
}
