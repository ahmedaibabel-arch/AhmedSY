import {Decoder,Stream} from '@garmin/fitsdk'
import {unzipSync} from 'fflate'
import {project} from './track.js'

export function decodeFit(bytes,info={}){
 const limit=25000000
 if(bytes.byteLength>limit)throw Error('Choose a run smaller than 25 MB.')
 if(bytes[0]===80&&bytes[1]===75){
  let seen=false
  const files=unzipSync(bytes,{filter:f=>{
   if(seen||f.originalSize>limit||!f.originalSize||!/(^|\/)(?!\.)[^/]+\.fit$/i.test(f.name)||f.name.includes('__MACOSX'))return false
   seen=true;return true
  }})
  bytes=Object.values(files)[0]
  if(!bytes)throw Error('No FIT recording found. Choose an outdoor run recorded on your watch.')
 }
 const decoder=new Decoder(Stream.fromByteArray(bytes))
 if(!decoder.isFIT()||!decoder.checkIntegrity())throw Error('This recording is incomplete or unreadable. Try another Garmin run.')
 const {messages,errors}=decoder.read({convertDateTimesToDates:true,applyScaleAndOffset:true})
 if(errors.length)throw Error('Could not decode the FIT recording. Please try another run.')
 const a=[],scale=180/2147483648
 for(const rec of messages.recordMesgs||[]){
  if(!Number.isFinite(rec.positionLat)||!Number.isFinite(rec.positionLong))continue
  const lat=rec.positionLat*scale,lon=rec.positionLong*scale
  if(Math.abs(lat)>85.05||Math.abs(lon)>180)continue
  let [x,y]=project(lat,lon)
  if(a.length)x+=Math.round(a.at(-1).x-x)
  a.push({x,y,t:rec.timestamp instanceof Date?rec.timestamp.getTime()/1000:NaN,e:rec.enhancedAltitude??rec.altitude??NaN,hr:rec.heartRate})
 }
 if(a.length<2)throw Error('No GPS route was recorded. Choose an outdoor run with GPS enabled.')
 const session=messages.sessionMesgs?.length===1?messages.sessionMesgs[0]:{}
 const duration=session.totalTimerTime||info.time
 return {a,title:(info.name||'Garmin run').slice(0,48),garmin:true,distance:info.distance||session.totalDistance,
  moving:duration,timeLabel:duration?'Time':'Elapsed time',average:info.average||session.avgHeartRate,ascent:info.ascent??session.totalAscent}
}
