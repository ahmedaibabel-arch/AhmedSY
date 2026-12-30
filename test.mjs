import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import service from './dist/server/index.js'
import {fromStrava,route} from './track.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync(new URL('./drizzle/0000_connection.sql',import.meta.url),'utf8'))
const env={STRAVA_VAULT_KEY:btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),DB:{prepare(sql){
 const q=db.prepare(sql)
 return {bind(...args){return {first:()=>q.get(...args),run:()=>({meta:q.run(...args)})}}}
}}}
export const worker=req=>service.fetch(req,env)
const base='https://local.test'
const send=(name,obj={},owner='tester',origin=base)=>worker(new Request(base+'/api/strava/'+name,{method:'POST',headers:{'content-type':'application/json',origin,'oai-authenticated-user-id':owner},body:JSON.stringify(obj)}))
const ret=state=>worker(new Request(base+'/api/strava/return?state='+state+'&scope=activity:read&code=fake',{headers:{'oai-authenticated-user-id':'tester'}}))
const activity={id:123,athlete:{id:15},sport_type:'TrailRun',name:'Morning run',start_date_local:'2026-04-01T06:00:00',distance:3010,moving_time:930,average_heartrate:151.9}
let refresh=0
globalThis.fetch=async(address,opts)=>{
 const path=new URL(address).pathname
 assert.equal(new URL(address).origin,'https://www.strava.com')
 if(path==='/oauth/token'){
  const fresh=opts.body.get('grant_type')==='refresh_token'
  if(fresh){assert.equal(opts.body.get('refresh_token'),'old-refresh');refresh++}
  return Response.json({athlete:{id:15},access_token:'fake-access',refresh_token:fresh?'rotated':'old-refresh',expires_at:fresh?Date.now()/1000+3600:1})
 }
 if(path==='/oauth/deauthorize')return Response.json({})
 assert.equal(opts.headers.Authorization,'Bearer fake-access')
 if(path.endsWith('/athlete/activities'))return Response.json([activity,{sport_type:'Ride'}])
 if(path.endsWith('/123'))return Response.json(activity)
 if(path.endsWith('/456'))return Response.json({...activity,athlete:{id:17}})
 if(path.endsWith('/streams'))return Response.json({latlng:{data:[[37.804,-122.448],[37.805,-122.452],[37.805,-122.463],[37.807,-122.466],[37.81,-122.475],[37.808,-122.481]]},time:{data:[0,200,400,600,800,930]},altitude:{data:[15,18,32,34,29,31]},heartrate:{data:[122,146,155,168,170,142]}})
 throw Error('unexpected request')
}
export async function login(){
 let auth=await send('start',{client:'12345',secret:'dummy-api-details-for-local-tests'})
 const link=new URL((await auth.json()).url)
 assert.equal(link.searchParams.get('scope'),'activity:read')
 const state=link.searchParams.get('state')
 assert.equal((await ret('incorrect')).headers.get('location'),'/?connection=expired')
 assert.equal((await ret(state)).headers.get('location'),'/?connection=ok')
 assert.equal((await ret(state)).headers.get('location'),'/?connection=expired')
}
if(process.argv[1].endsWith('test.mjs')){
 assert.equal((await send('status',{},'')).status,401)
 assert.equal((await send('start',{},'tester','https://wrong.test')).status,403)
 await login()
 assert.equal((await send('runs',{},'other')).status,401)
 assert.equal((await (await send('runs')).json()).runs.length,1)
 assert.equal((await send('track',{id:'456'})).status,403)
 const track=fromStrava(await (await send('track',{id:'123'})).json())
 const r=route(track)
 assert.equal(r.heart,152);assert.equal(r.distance,3010);assert.equal(r.sec,930)
 assert.equal(refresh,1)
 assert(!db.prepare('select vault from strava_connection').get().vault.includes('dummy'))
 assert.equal((await (await send('disconnect')).json()).revoked,true)
 assert.equal((await (await send('status')).json()).connected,false)
 console.log('Mock Strava checks passed')
}
