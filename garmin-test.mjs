import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {Encoder,Profile} from '@garmin/fitsdk'
import {zipSync} from 'fflate'
import {decodeFit} from './fit.js'
import {route} from './track.js'
import service from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync(new URL('drizzle/0001_garmin.sql',import.meta.url),'utf8'))
db.exec(readFileSync(new URL('drizzle/0002_maptiler.sql',import.meta.url),'utf8'))
let issued=0,downloads=0
const env={GARMIN_VAULT_KEY:btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),DB:{prepare(sql){
 const q=db.prepare(sql)
 return {bind(...args){return {first:()=>q.get(...args),run:()=>({meta:q.run(...args)})}}}
}}}
export const worker=req=>service.fetch(req,env)
const base='https://local.test',demoKey='GCDC_sample-only-not-a-real-garmin-key'
const send=(action,obj={},id='tester',origin=base)=>worker(new Request(base+'/api/garmin/'+action,{method:'POST',headers:{'Content-Type':'application/json',origin,'oai-authenticated-user-id':id},body:JSON.stringify(obj)}))
function example(outdoor){
 const enc=new Encoder(),time=new Date('2026-10-10T09:00:00Z')
 enc.onMesg(Profile.MesgNum.FILE_ID,{type:'activity',manufacturer:'development',product:1,timeCreated:time})
 const positions=[[37.804,-122.448],[37.805,-122.452],[37.805,-122.463],[37.807,-122.466],[37.81,-122.475],[37.808,-122.481]]
 const semi=v=>Math.round(v*2147483648/180)
 positions.forEach(([lat,lng],i)=>enc.onMesg(Profile.MesgNum.RECORD,{timestamp:new Date(+time+i*185000),...(outdoor?{positionLat:semi(lat),positionLong:semi(lng)}:{}),altitude:25+i,heartRate:140+i}))
 enc.onMesg(Profile.MesgNum.SESSION,{sport:'running',startTime:time,timestamp:new Date(+time+925000),totalTimerTime:900,totalDistance:3110,avgHeartRate:143})
 return enc.close()
}
const fit=example(true),indoor=example(false)
const archive=zipSync({'100_ACTIVITY.fit':fit})
globalThis.fetch=async(addr,opts)=>{
 const url=new URL(addr)
 assert.equal(url.origin,'https://personal.connectapi.garmin.com')
 assert.equal(opts.headers.Accept,'*/*')
 if(url.pathname.endsWith('/personal-api-key/token')){
  assert.equal(opts.method,'POST')
  if(opts.headers.Authorization!=='ApiKey '+demoKey)return new Response(null,{status:401})
  return new Response('test-access-token-'+(++issued))
 }
 if(opts.headers.Authorization!=='Bearer test-access-token-'+issued)return new Response(null,{status:401})
 if(url.pathname.startsWith('/activitylist-service/')){
  assert.equal(url.searchParams.get('activityType'),'running')
  return Response.json([{activityId:100,activityName:'Bay trail run',activityType:{typeKey:'trail_running'},duration:900,distance:3110,startTimeLocal:'2026-10-10 09:00:00'},{activityId:101,activityName:'Treadmill',activityType:{typeKey:'treadmill_running'}}])
 }
 if(url.pathname==='/download-service/files/activity/100'){downloads++;return new Response(archive)}
 if(url.pathname==='/download-service/files/activity/101')return new Response(indoor)
 throw Error('Unexpected Garmin call')
}
if(process.argv[1].endsWith('garmin-test.mjs')){
 const r=route(decodeFit(fit))
 assert(Math.abs(r.a[0].X)>500);assert.equal(r.sec,900);assert.equal(r.heart,143);assert.equal(r.distance,3110)
 assert.throws(()=>decodeFit(indoor),/No GPS/)
 assert.equal((await send('connect',{key:demoKey},'')).status,401)
 assert.equal((await send('connect',{key:demoKey},'tester','https://foreign.test')).status,403)
 assert.equal((await send('connect',{key:'invalid-personal-key'})).status,401)
 assert.equal((await (await send('status')).json()).connected,false)
 let result=await (await send('connect',{key:demoKey})).json()
 assert.equal(result.runs[0].id,'100')
 assert.equal(downloads,0)
 assert.equal((await send('track',{id:'100'},'other')).status,401)
 assert.equal((await send('track',{id:'../'})).status,400)
 const b=await send('track',{id:'100'})
 assert.equal(b.status,200)
 let track=decodeFit(new Uint8Array(await b.arrayBuffer()),result.runs[0])
 assert.equal(track.a.length,6);assert.equal(track.title,'Bay trail run')
 assert.equal(issued,1)
 issued++
 assert.equal((await send('runs')).status,200)
 assert.equal(issued,3)
 assert.equal((await send('connect',{key:'invalid-personal-key'})).status,401)
 assert.equal((await send('runs')).status,200)
 assert(!db.prepare('select vault from garmin_connection').get().vault.includes(demoKey))
 assert.equal((await send('disconnect')).status,200)
 assert.equal((await send('runs')).status,401)
 console.log('Garmin fixture passed: GPS FIT, zipped FIT, indoor workout, key validation, isolation, renewal and disconnect')
}

const tileRequest=(action,key,id='tester',origin=base)=>worker(new Request(base+'/api/maptiler',{method:'POST',headers:{'Content-Type':'application/json',origin,'oai-authenticated-user-id':id},body:JSON.stringify({action,key})}))
const sampleMapKey='fictional-test-api-key'
assert.equal((await tileRequest('save',sampleMapKey,'tester','https://another.test')).status,403)
assert.equal((await tileRequest('save','bad')).status,400)
assert.equal((await tileRequest('save',sampleMapKey)).status,200)
assert.equal((await (await tileRequest('read')).json()).key,sampleMapKey)
assert.equal((await (await tileRequest('read',null,'other')).json()).key,'')
assert.ok(!db.prepare("SELECT vault FROM maptiler_connection").get().vault.includes(sampleMapKey))
assert.equal((await tileRequest('clear')).status,200)
assert.equal((await (await tileRequest('read')).json()).key,'')
console.log('Map key storage, isolation, request checks and removal passed')
