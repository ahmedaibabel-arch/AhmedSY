// The Sites gateway authenticates each request. All account records are scoped to that identity.
const api='https://www.strava.com'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
const json=(obj,status=200)=>Response.json(obj,{status,headers})
const back=code=>new Response(null,{status:303,headers:{...headers,Location:'/?connection='+code}})
const encode=new TextEncoder()
const bytes=s=>Uint8Array.from(atob(s),v=>v.charCodeAt(0))
const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u)))
class Problem extends Error{
 constructor(status,message){super(message);this.status=status}
}
async function openStore(env,id,garmin=false,tiles=false){
 const table=tiles?"maptiler_connection":garmin?"garmin_connection":"strava_connection",secret=garmin?env.GARMIN_VAULT_KEY:env.STRAVA_VAULT_KEY
 if(!secret||!env.DB)throw new Problem(503,'Account setup is unavailable. Please retry later.')
 let key=await crypto.subtle.importKey('raw',bytes(secret),'AES-GCM',false,['encrypt','decrypt'])
 let additionalData=encode.encode(tiles?"maptiler:"+id:id)
 let row=await env.DB.prepare(`SELECT vault,revision FROM ${table} WHERE owner=?`).bind(id).first()
 let revision=row?.revision||0,data={}
 if(row){
  let [iv,sealed]=row.vault.split('.')
  data=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData},key,bytes(sealed))))
 }
 return {data,async save(){
  let iv=crypto.getRandomValues(new Uint8Array(12))
  const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,encode.encode(JSON.stringify(data)))
  const vault=b64(iv)+'.'+b64(sealed)
  let q=revision?env.DB.prepare(`UPDATE ${table} SET vault=?,revision=revision+1 WHERE owner=? AND revision=?`).bind(vault,id,revision):env.DB.prepare(`INSERT OR IGNORE INTO ${table}(owner,vault) VALUES(?,?)`).bind(id,vault)
  if(!(await q.run()).meta.changes)throw new Problem(409,'The connection changed. Try again.')
  revision++
 },async clear(){
  if(revision)await env.DB.prepare(`DELETE FROM ${table} WHERE owner=? AND revision=?`).bind(id,revision).run()
 }}
}
async function provider(path,opts={}){
 const res=await fetch(api+path,{...opts,redirect:'error',signal:AbortSignal.timeout(18000)})
 if(res.status===429)throw new Problem(429,'Strava is rate limiting requests. Try again in 15 minutes.')
 if(res.status===401||res.status===403)throw new Problem(401,'Reconnect Strava and allow read access to your activities.')
 if(res.status===404)throw new Problem(404,'Strava has no accessible GPS track for this activity.')
 if(!res.ok)throw new Problem(502,'Strava could not complete this request. Try again later.')
 return res.status===204?{}:res.json()
}
async function exchange(d,fields){
 const obj=await provider('/oauth/token',{method:'POST',body:new URLSearchParams({client_id:d.client,client_secret:d.secret,...fields})})
 if(!obj.access_token||!obj.refresh_token||!obj.expires_at)throw new Problem(401,'Reconnect to Strava.')
 d.token=obj.access_token;d.refresh=obj.refresh_token;d.expires=obj.expires_at
 if(obj.athlete)d.athlete=String(obj.athlete.id)
}
async function connect(req,env,url){
 const id=req.headers.get('oai-authenticated-user-id')
 if(!id)return json({error:'Sign in to AhmedSY first.'},401)
 const action=url.pathname.slice('/api/strava/'.length)
 const callback=action==='return'
 if(callback?req.method!=='GET':req.method!=='POST')return json({},405)
 if(!callback&&(req.headers.get('Origin')!==url.origin||!req.headers.get('content-type')?.startsWith('application/json')))return json({},403)
 let store=await openStore(env,id),d=store.data
 if(callback){
  const q=url.searchParams
  if(!d.nonce||d.nonce!==q.get('state')||Date.now()>d.until)return back('expired')
  delete d.nonce;delete d.until;await store.save()
  if(q.has('error')||!q.get('code'))return back('cancelled')
  if(!q.get('scope')?.split(/[, ]/).some(v=>['activity:read','activity:read_all'].includes(v)))return back('scope')
  try{
   await exchange(d,{code:q.get('code'),grant_type:'authorization_code'})
   if(!d.athlete)return back('failed')
   await store.save();return back('ok')
  }catch{return back('failed')}
 }
 const input=await req.json()
 if(action==='status')return json({configured:!!d.client,connected:!!d.refresh})
 if(action==='start'){
  if(input.client||input.secret){
   if(d.refresh)throw new Problem(409,'Disconnect before changing app details.')
   if(!/^\d{1,14}$/.test(input.client)||typeof input.secret!=='string'||!/^[-A-Za-z0-9_]{16,200}$/.test(input.secret))throw new Problem(400,'Check your API Client ID and Client Secret.')
   d.client=String(input.client);d.secret=input.secret
  }
  if(!d.client||!d.secret)throw new Problem(400,'Set up your API app first.')
  d.nonce=crypto.randomUUID();d.until=Date.now()+900000
  await store.save()
  const params=new URLSearchParams({client_id:d.client,response_type:'code',redirect_uri:url.origin+'/api/strava/return',state:d.nonce,scope:input.private?'activity:read_all':'activity:read',approval_prompt:'force'})
  return json({url:api+'/oauth/authorize?'+params})
 }
 if(action==='forget'&&!d.refresh){await store.clear();return json({ok:true})}
 if(!d.refresh)throw new Problem(401,'Connect your Strava account.')
 async function refresh(){
  await exchange(d,{grant_type:'refresh_token',refresh_token:d.refresh});await store.save()
 }
 if(action==='disconnect'){
  let revoked=false
  try{
   if(d.expires<Date.now()/1000+60)await refresh()
   await provider('/oauth/deauthorize',{method:'POST',body:new URLSearchParams({access_token:d.token})})
   revoked=true
  }catch{}
  await store.clear();return json({revoked})
 }
 if(d.expires<Date.now()/1000+120)await refresh()
 async function read(path,again=true){
  try{return await provider('/api/v3/'+path,{headers:{Authorization:'Bearer '+d.token}})}
  catch(e){if(e.status===401&&again){await refresh();return read(path,false)}throw e}
 }
 const isRun=v=>['Run','TrailRun','VirtualRun'].includes(v.sport_type)||v.type==='Run'
 if(action==='runs'){
  const page=Number(input.page)||1
  if(!Number.isSafeInteger(page)||page<1||page>1000)return json({},400)
  let list=await read('athlete/activities?per_page=30&page='+page)
  return json({runs:list.filter(isRun).map(v=>({id:String(v.id),name:v.name,date:v.start_date_local,distance:v.distance,time:v.moving_time,manual:!!v.manual})),more:list.length>0})
 }
 if(action==='track'&&/^\d{1,18}$/.test(input.id)){
  const path='activities/'+input.id
  const item=await read(path)
  if(String(item.athlete?.id)!==d.athlete||!isRun(item))return json({error:'Choose one of your own runs.'},403)
  const streams=await read(path+'/streams?keys=latlng,time,altitude,heartrate&key_by_type=true')
  let points=streams.latlng?.data
  if(!Array.isArray(points)||points.length<2)throw new Problem(422,'This run has no GPS track. Choose an outdoor run.')
  return json({points,times:streams.time?.data,altitude:streams.altitude?.data,hr:streams.heartrate?.data,name:item.name,distance:item.distance,moving:item.moving_time,elapsed:item.elapsed_time,average:item.average_heartrate})
 }
 return json({error:'Choose a valid action.'},400)
}
export default {async fetch(request,env){
 const url=new URL(request.url)
 if(url.pathname==='/api/maptiler'){
  const id=request.headers.get('oai-authenticated-user-id')
  if(!id)return json({},401)
  if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({},403)
  try{
   const {action,key}=await request.json()
   const store=await openStore(env,id,true,true)
   if(action==='read')return json({key:store.data.key||''})
   if(action==='clear'){await store.clear();return json({ok:true})}
   if(action!=='save'||typeof key!=='string'||!/^[-a-zA-Z0-9_]{10,128}$/.test(key))return json({},400)
   store.data.key=key;await store.save();return json({ok:true})
  }catch{return json({error:'Map settings unavailable. Please retry.'},503)}
 }
 if(url.pathname.startsWith('/api/garmin/')){
  try{return await garminRequest(request,env,url)}
  catch(e){return e instanceof Problem?json({error:e.message},e.status):json({error:'Could not reach Garmin Connect. Try again in a moment.'},503)}
 }
 if(url.pathname.startsWith('/api/strava/')){
  try{return await connect(request,env,url)}
  catch(e){
   if(url.pathname==='/api/strava/return')return back('failed')
   return e instanceof Problem?json({error:e.message},e.status):json({error:'Connection unavailable. Retry in a moment.'},503)
  }
 }
 const asset=assets[url.pathname==='/'?'/index.html':url.pathname]
 if(!asset||!['GET','HEAD'].includes(request.method))return new Response('Not found',{status:404})
 const [type,content]=asset
 return new Response(request.method==='HEAD'?null:bytes(content),{headers:{...headers,'Content-Type':type,'Cache-Control':type.startsWith('image/')?'private,max-age=86400':'private,no-cache','Content-Security-Policy':"default-src 'self'; connect-src 'self' https://tiles.openfreemap.org; img-src 'self' https://api.maptiler.com https://wmts.geo.admin.ch https://tiles.maps.eox.at https://s3.amazonaws.com; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'"}})
}}

const garminOrigin='https://personal.connectapi.garmin.com'
async function garminFetch(path,authorization,method='GET'){
 const response=await fetch(garminOrigin+path,{method,redirect:'error',headers:{Authorization:authorization,Accept:'*/*'},signal:AbortSignal.timeout(25000)})
 if(response.status===429)throw new Problem(429,'Garmin has temporarily limited requests. Please wait before refreshing.')
 if([401,403].includes(response.status)||(method==='POST'&&response.status===400))throw new Problem(401,'Garmin did not accept the key. Check whether it has expired or been revoked.')
 if(response.status===404||response.status===204&&path.startsWith('/download'))throw new Problem(404,'No activity file was available. Choose a different GPS run.')
 if(!response.ok)throw new Problem(502,'Garmin could not load this request. Please retry later.')
 return response
}
async function garminRequest(req,env,url){
 const id=req.headers.get('oai-authenticated-user-id')
 if(!id)return json({error:'Sign in to AhmedSY first.'},401)
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('content-type')?.split(';')[0]!=='application/json')return json({},403)
 const action=url.pathname.slice('/api/garmin/'.length)
 if(!['status','connect','runs','track','disconnect'].includes(action))return json({},404)
 const store=await openStore(env,id,true),data=store.data
 if(action==='status')return json({connected:!!data.key})
 if(action==='disconnect'){await store.clear();return json({connected:false})}
 const input=await req.json()
 if(action==='connect'){
  if(typeof input.key!=='string'||!/^\S{15,4096}$/.test(input.key)||/[^\x21-\x7e]/.test(input.key))throw new Problem(400,'Paste the complete personal key from Garmin Connect.')
  data.key=input.key
 }
 if(!data.key)throw new Problem(401,'Connect Garmin to see your runs.')
 async function renew(){
  const resp=await garminFetch('/personalapitoken-service/personal-api/personal-api-key/token','ApiKey '+data.key,'POST')
  const body=(await resp.text()).trim()
  let token=body
  if(body.startsWith('{')||body.startsWith('"')){
   const value=JSON.parse(body)
   token=typeof value==='string'?value:value.access_token||value.accessToken||value.token
  }
  if(typeof token!=='string'||!/^[-A-Za-z0-9_.~+/=]{16,16384}$/.test(token))throw new Problem(502,'Unexpected response from Garmin. Please try again later.')
  data.token=token;data.until=Date.now()+23*3600*1000
  if(action!=='connect')await store.save()
 }
 const expired=!data.token||Date.now()>=data.until||action==='connect'
 if(expired)await renew()
 async function get(path){
  try{return await garminFetch(path,'Bearer '+data.token)}
  catch(e){
   if(e.status!==401||expired)throw e
   await renew()
   return garminFetch(path,'Bearer '+data.token)
  }
 }
 if(action==='track'){
  if(typeof input.id!=='string'||!/^\d{1,18}$/.test(input.id))return json({error:'Invalid run ID.'},400)
  const response=await get('/download-service/files/activity/'+input.id)
  if(Number(response.headers.get('content-length'))>25000000)throw new Problem(413,'This run is too large to open on this device.')
  return new Response(response.body,{headers:{...headers,'Content-Type':'application/octet-stream'}})
 }
 const page=input.page??1
 if(!Number.isSafeInteger(page)||page<1||page>10000)return json({error:'Invalid page.'},400)
 const size=20
 let response=await get('/activitylist-service/activities/search/activities?activityType=running&start='+((page-1)*size)+'&limit='+size)
 const result=response.status===204?[]:await response.json()
 const list=Array.isArray(result)?result:result.activities
 if(!Array.isArray(list))throw new Problem(502,'Garmin did not return an activity list. Please retry later.')
 const runs=list.filter(v=>/^\d+$/.test(v.activityId)).map(v=>({
  id:String(v.activityId),name:String(v.activityName||'Garmin run').slice(0,100),date:String(v.startTimeLocal||v.startTimeGMT||'').slice(0,10),
  distance:v.distance,time:v.duration,average:v.averageHR,ascent:v.elevationGain,kind:v.activityType?.typeKey,
  indoor:['treadmill_running','indoor_running','virtual_run'].includes(v.activityType?.typeKey)
 }))
 if(action==='connect')await store.save()
 return json({runs,more:list.length===size})
}
