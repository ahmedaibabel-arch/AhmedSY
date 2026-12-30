import {earthKML} from './earth.js'
import {image,photoURL} from './photo.js'
import {decodeFit} from './fit.js'
import {route,parse,sample,citySample,clamp,fromStrava} from './track.js'
import {world,engine,maps} from './map.js'
import {Output,BufferTarget,Mp4OutputFormat,CanvasSource,canEncodeVideo} from 'mediabunny'
const $=id=>document.getElementById(id)
const icons={help:'<circle cx="12" cy="12" r="9.5"/><path d="M9.2 9a2.9 2.9 0 1 1 4.6 2.3c-1.5 1-1.8 1.4-1.8 2.4m0 3h.01"/>',plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',camera:'<rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-3v10l-6-3"/>',tune:'<path d="M3 7h3m5 0h10M3 17h9m5 0h4"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',share:'<path d="M12 15V2m-5 5 5-5 5 5M5 10H4a1 1 0 0 0-1 1v8q0 2 2 2h14q2 0 2-2v-8q0-1-1-1h-1"/>',run:'<circle cx="16" cy="4" r="2" fill="currentColor"/><path d="m6 11 2-4 5 1 3 4h4m-7-4-3 6 5 2 1 6M3 18h4l3-4"/>',play:'<path d="M7 4 20 12 7 20Z" fill="currentColor"/>',pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',expand:'<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>'}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[k]+'</svg>'
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)))
const screen=$('view'),sheet=$('sheet'),box=$('box'),lime='#dbff57'
let mapKey="",mapReady=mapSettings("read").then(v=>{mapKey=v.key||""}).catch(()=>{}),fullHD=true,renderer,raw,r,model,t=0,playing=false,last,mode=0,units=0,trim=0,speed=0,aspect=0,zoom=1,yaw=0,pitch=0,busy=false,toastTimer,videoUrl,abort=false,version=0
const levels=['Low','Mid','High']
let altitude=0,relief=true,earthUrl
function releaseEarth(){if(earthUrl)URL.revokeObjectURL(earthUrl);earthUrl=null}
try{relief=localStorage.getItem('ahmedsy-relief')!=='off'}catch{}
try{const value=localStorage.getItem('ahmedsy-height');if(['0','1','2'].includes(value))altitude=Number(value)}catch{}
const speeds=[1,1.5,2,.5],duration=()=>30/speeds[speed],unit=()=>units?1609.344:1000,mi=()=>units?'mi':'km'
const fmt=s=>{s=Math.round(s);return !isFinite(s)?'—':(s>=3600?Math.floor(s/3600)+':':'')+String(Math.floor(s/60)%60).padStart(s>=3600?2:1,'0')+':'+String(s%60).padStart(2,'0')}
function metrics(){
 const vals=[[ (r.distance/unit()).toFixed(2),mi()],[fmt(r.sec),''],[fmt(r.sec/r.distance*unit()),isFinite(r.sec)?'/'+mi():''],[r.alt?Math.round(r.gain*(units?3.28084:1)):'—',r.alt?(units?'ft':'m'):'']]
 ;['distance','time','pace','gain'].forEach((k,i)=>$(k).innerHTML=vals[i][0]+'<i>'+vals[i][1]+'</i>')
 $('title').textContent=raw.title;$('source').textContent=raw.demo?'Sample run':trim?'Trimmed run':raw.garmin?'Garmin Connect':raw.strava?'Powered by Strava':'Run'
 const active=!r.demo&&model.hd
 model.relief=relief
 const raised=mode===3&&relief&&model.hasRelief
 $('mtLogo').hidden=!active
 $('credits').textContent=[active?'© MapTiler':null,model.hasMap?(r.demo?'© swisstopo':active?'EOX':'EOxCloudless 2016'):null,model.hasDEM?(active?'© Mapzen':'Terrain © Mapzen'):null].filter(Boolean).join(' · ')||'Route only'
 if(raised)$('credits').textContent=(active?'© MapTiler · ':r.demo?'© swisstopo · ':'')+'OpenFreeMap · © OpenMapTiles · © OpenStreetMap'
 $('timeLabel').textContent=raw.garmin&&!trim&&raw.timeLabel?raw.timeLabel:raw.strava&&!trim?'Moving time':'Time'
 $('speed').textContent=speeds[speed]+'×';$('total').textContent=fmt(duration())
}
function toast(s,permanent=false){
 clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=!s
 if(!permanent)toastTimer=setTimeout(()=>{$('toast').hidden=true},3600)
}
function modal(title,html,lock=false){
 pause()
 box.innerHTML='<div class="row"><h2>'+title+'</h2>'+(lock?'':'<button class="round" id="close" aria-label="Close">'+icon('close')+'</button>')+'</div>'+html
 if(!lock)$('close').onclick=()=>sheet.close()
 if(!sheet.open)sheet.showModal()
}
sheet.oncancel=e=>{if(busy)e.preventDefault()}
sheet.onclick=e=>{if(e.target===sheet&&!busy)sheet.close()}
sheet.onclose=()=>{releaseEarth();if($('tileKey'))$('tileKey').value='';if($('launchGarmin')||$('gkey'))signInStep('later');if($('gkey'))$('gkey').value='';if($('secret'))$('secret').value='';if(videoUrl){URL.revokeObjectURL(videoUrl);videoUrl=null;box.innerHTML=''}}
const tick=()=>new Promise(ok=>requestAnimationFrame(ok))
async function load(next,cut=0){
 if(busy)return
 pause();busy=true;toast('Loading satellite imagery…',true)
 try{
  const track=route(next,cut)
  if(!renderer)renderer=engine()
  await mapReady
  let layers=await maps(track,mapKey)
  const m=world(track,layers,renderer,mapKey)
  model?.dispose();raw=next;trim=cut;r=track;model=m;t=0;zoom=1;yaw=pitch=0
  metrics();draw();toast('')
  if(mapKey&&!next.demo&&!m.hd)toast('MapTiler unavailable. Check the camera settings.')
  if(!m.hasMap||!m.hasDEM)modal('Partial map', '<p>'+(m.hasMap?'Elevation data could not load. The map is flat.':m.hasDEM?'Satellite imagery could not load. The map shows terrain contours.':'The map service is offline. Only the route is visible.')+' Check your internet connection or continue with this view.</p><button class="primary" id="retry">Retry map</button>')
  if($('retry'))$('retry').onclick=()=>{sheet.close();load(raw,trim)}
 }catch(e){console.error(e);modal('Couldn’t open run','<p id="err"></p><button id="choose">Try another file</button>');$('err').textContent=e.message;$('choose').onclick=pick}
 finally{busy=false}
}
function dot(c,x,y,a,fill,stroke,line=1){
 c.beginPath();c.arc(x,y,a,0,Math.PI*2);c.fillStyle=fill;c.fill()
 if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke()}
}
function progress(v){return clamp((v-.025)/(1-.025-Math.min(.2,3.5/duration())))}
function finishOpacity(v){return clamp((v-1+Math.min(.2,3.5/duration()))*duration()/.38)}
function paint(canvas,f,save=false,finish=0){
 const w=canvas.width,h=canvas.height,c=canvas.getContext('2d',{alpha:false})
 let anim=save||f>0||playing,ang=model.render(w,h,f,mode,zoom,yaw,pitch,anim,duration(),altitude,save?null:()=>{if(!playing&&!busy)draw()})
 if(!save)$('north').firstElementChild.style.transform='rotate('+(-ang)+'rad)'
 c.drawImage(renderer.domElement,0,0)
 let k=save?Math.min(w,h)/410:w/screen.clientWidth*(w<h?.85:1)
 let pts=model.path.map((_,i)=>model.point(i,w,h)),end=Math.round(f*model.count)
 c.save();c.lineCap=c.lineJoin='round'
 function line(i,j,color,width,glow){
  c.beginPath();let start=true
  for(;i<=j;i++){let [x,y,hide]=pts[i];if(hide){start=true;continue}if(start)c.moveTo(x,y);else c.lineTo(x,y);start=false}
  c.strokeStyle=color;c.lineWidth=width*k;c.shadowColor=glow||'transparent';c.shadowBlur=glow?9*k:0;c.stroke()
 }
 let trailStart=0,trailEnd=model.count
 if(model.drone>.62){
  const reach=model.reach
  trailStart=Math.max(0,Math.floor((f-Math.min(2400,reach*2)/r.d)*model.count))
  trailEnd=Math.min(model.count,Math.ceil((f+Math.min(4400,reach*4)/r.d)*model.count))
 }
 c.globalAlpha=1-model.street
 if(model.street<1){
 line(trailStart,trailEnd,'#06181796',8,'#001321')
 if(anim)line(end,trailEnd,'#ffffffc9',3.4)
 line(trailStart,anim?end:trailEnd,lime,5.2,'#cdff5290')
 }
 c.shadowBlur=0
 let seen=[pts[end],pts[0]]
 let step=unit()*Math.max(1,Math.ceil(r.distance/unit()/8))
 for(let d=step;d<r.distance-.12*step;d+=step){
  let i=Math.round(d/r.distance*model.count),[x,y,hide]=pts[i]
  if(hide||i<trailStart||i>trailEnd||seen.some(([a,b])=>Math.hypot(a-x,b-y)<42*k))continue
  seen.push([x,y]);dot(c,x,y,12*k,'#101d24',anim&&i>end?'#ffffffbc':lime,1.5*k)
  c.font='800 '+(12*k)+'px Manrope';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff';c.fillText(Math.round(d/unit()),x,y,20*k)
 }
 c.globalAlpha=1
 let [x,y]=pts[end]
 if(!pts[end][2]){
  dot(c,x,y,20*k,'#dbff573b','#dbff5777',1*k);c.shadowColor='#08181b';c.shadowBlur=7*k;dot(c,x,y,10*k,lime,'white',3.5*k)
 }
 c.restore()
 if(save)hud(c,w,h,f,finish)
}
function hud(c,w,h,f,finish){
 const s=Math.min(w,h)/720,margin=s*40
 c.save()
 const gradient=c.createLinearGradient(0,0,0,h)
 ;[[0,'#03111d77'],[.18,'#03111d00'],[.52,'#03111d00'],[1,'#020f1af8']].forEach(([p,col])=>gradient.addColorStop(p,col))
 c.fillStyle=gradient;c.fillRect(0,0,w,h)
 let p=r.at(f)
 c.font='800 '+s*21+'px Manrope';c.fillStyle=lime;c.fillText(r.demo?'AhmedSY   /   SAMPLE RUN':raw.garmin?'AhmedSY   /   Garmin':raw.strava?'AhmedSY   /   Powered by Strava':'AhmedSY',margin,margin+s*19)
 c.globalAlpha=1-finish
 c.fillStyle='#fff';c.font='italic 700 '+s*68+'px Barlow';c.fillText(raw.title.toUpperCase(),margin,h-148*s,w-2*margin)
 let values=[(f*r.distance/unit()).toFixed(2)+' '+mi()]
 if(isFinite(p.s))values.push(fmt(p.s))
 if(r.alt)values.push(Math.round(p.e*(units?3.28084:1))+(units?' ft':' m'))
 c.font='800 '+34*s+'px Manrope';c.fillText(values.join('   /   '),margin,h-91*s,w-2*margin)
 c.globalAlpha=1
 if(finish)finishCard(c,w,h,s,finish)
 c.fillStyle='#ffffff52';c.fillRect(margin,h-68*s,w-2*margin,5*s)
 c.fillStyle=lime;c.fillRect(margin,h-68*s,(w-2*margin)*f,5*s)
 c.fillStyle='white';c.font='600 '+16*s+'px Manrope'
 if(model.hd&&!r.demo){
  if(!model.hasRelief||!relief||mode!==3)c.fillText('© MapTiler  ·  maptiler.com/copyright',margin,h-43*s,w-2*margin)
  const logo=$('mtImage')
  if(logo.naturalWidth)c.drawImage(logo,w-margin-95*s,h-56*s,95*s,28*s)
 }
 if(mode===3&&model.hasRelief&&relief)c.fillText('OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors',margin,h-43*s,w-2*margin-(model.hd&&!r.demo?110*s:0))
 c.fillText((model.hd&&!r.demo?'© MapTiler · ':'')+(model.hasMap?(r.demo?'© swisstopo':'EOxCloudless · modified Sentinel data 2016 · CC BY 4.0'):'')+(model.hasDEM?'  Terrain © Mapzen':''),margin,h-22*s,w-2*margin-(model.hd&&!r.demo?110*s:0))
 c.restore()
}
function profile(){
 const el=$('profile'),w=el.width=Math.round(el.clientWidth*2),h=el.height=el.clientHeight*2
 const c=el.getContext('2d'),a=Array.from({length:241},(_,i)=>{let p=r.at(i/240);return r.alt?p.e:model.height(p.X,p.Z)})
 const min=Math.min(...a),delta=Math.max(...a)-min
 let x=10+(w-20)*t
 c.beginPath();a.forEach((v,i)=>c.lineTo(10+i*(w-20)/240,h-22-(delta?(v-min)/delta:0)*(h-38)))
 c.strokeStyle='#c7d4dfb0';c.lineWidth=2;c.stroke();c.lineTo(w-10,h-14);c.lineTo(10,h-14);c.closePath()
 c.fillStyle='#e0f3ff30';c.fill();c.save();c.clip();c.fillStyle='#dbff5788';c.fillRect(0,0,x,h);c.restore()
 c.fillStyle='#ffffff55';c.fillRect(10,h-16,w-20,4);c.fillStyle=lime;c.fillRect(10,h-16,x-10,4);c.fillRect(x-1,6,2,h-20);dot(c,x,h-14,10,lime)
}
function draw(){
 if(!model)return
 let ratio=Math.min(3,devicePixelRatio,2560/Math.max(screen.clientWidth,screen.clientHeight))
 let w=Math.round(screen.clientWidth*ratio),h=Math.round(screen.clientHeight*ratio)
 if(screen.width!==w||screen.height!==h){screen.width=w;screen.height=h}
 const end=progress(t)>=1
 if(end||end!==document.body.classList.contains('finished')){
  document.body.classList.toggle('finished',end);metrics()
  if(end){
   $('source').textContent=raw.demo?'Sample complete':raw.garmin?'Run complete · Garmin':raw.strava?'Run complete · Strava':'Run complete'
   $('metricLabel').textContent='Avg HR'
   $('gain').innerHTML=Number.isFinite(r.heart)?r.heart+'<i>bpm</i>':'<span class="absent">Not recorded</span>'
  }else $('metricLabel').textContent='Elev. gain'
 }
 paint(screen,progress(t));profile();$('clock').textContent=fmt(t*duration());$('seek').value=t*1000
}
function pause(){
 playing=false;version++;$('play').innerHTML=icon('play');$('play').ariaLabel='Play replay'
}
function toggle(){
 if(!model||busy)return
 if(playing){pause();return}
 if(t>=1)t=0
 playing=true;let id=++version;last=performance.now()
 $('play').innerHTML=icon('pause');$('play').ariaLabel='Pause replay'
 function frame(now){
  if(!playing||id!==version)return
  t=clamp(t+(now-last)/1000/duration());last=now;draw()
  if(t>=1)pause();else requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
}
$('play').onclick=toggle
$('seek').oninput=e=>{if(!busy){pause();t=e.target.value/1000;draw()}}
$('speed').onclick=()=>{if(!model||busy)return;speed=(speed+1)%4;metrics();draw()}
$('expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('Use Add to Home Screen for full screen.')}}
$('north').onclick=()=>{zoom=1;yaw=pitch=0;draw()}
function changeZoom(v){zoom=clamp(zoom*v,.82,2.7);draw()}
$('closer').onclick=()=>changeZoom(1.18);$('farther').onclick=()=>changeZoom(1/1.18)
screen.onwheel=e=>{e.preventDefault();changeZoom(Math.exp(-e.deltaY*.001))}
let touches=new Map()
const gap=()=>{let [a,b]=touches.values();return Math.hypot(a.x-b.x,a.y-b.y)}
screen.onpointerdown=e=>{touches.set(e.pointerId,e);screen.setPointerCapture(e.pointerId)}
screen.onpointermove=e=>{
 let old=touches.get(e.pointerId);if(!old||busy)return
 let prev=touches.size===2?gap():0;touches.set(e.pointerId,e)
 if(prev)changeZoom(gap()/prev)
 else{yaw-=(e.x-old.x)*.006;pitch=clamp(pitch+(e.y-old.y)*.005,-.26,.52);draw()}
}
screen.onlostpointercapture=screen.onpointercancel=e=>touches.delete(e.pointerId)
window.onresize=()=>{if(!busy)draw()}
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!sheet.open&&!e.target.closest('button,input')){e.preventDefault();toggle()}})
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
function pick(){$('file').value='';$('file').click()}
$('file').onchange=async()=>{
 let file=$('file').files[0];if(!file)return
 sheet.close()
 try{
  if(file.size>25000000)throw Error('Choose a GPS file smaller than 25 MB.')
  await load(/\.(fit|zip)$/i.test(file.name)?decodeFit(new Uint8Array(await file.arrayBuffer()),{name:file.name.replace(/\.[^.]+$/,'')}):parse(await file.text(),file.name))
 }catch(e){modal('Check the file','<p id="err"></p><button id="again">Choose another file</button>');$('err').textContent=e.message;$('again').onclick=pick}
}
$('import').onclick=()=>{if(!busy)garminLinked?garminRuns():importMenu()}
function importMenu(){
 modal('Import run','<button class="primary" id="garmin">My Garmin runs</button><button id="sync">My Strava runs</button><div class="separator">Or import a file</div><button id="pick">Choose FIT, GPX or TCX</button><small>Files are read on this device. Map requests tell OpenFreeMap, EOX, AWS and your connected imagery provider the surrounding area.</small>'+(raw&&!raw.demo?'<button id="sample">Open sample run</button>':''))
 $('garmin').onclick=()=>garminHome();$('sync').onclick=()=>stravaHome();$('pick').onclick=pick
 if($('sample'))$('sample').onclick=()=>{sheet.close();load(sample())}
}
$('help').onclick=()=>modal('Using AhmedSY','<h3>Keep it on your iPhone</h3><p>Open this page in Safari. Tap Share, then Add to Home Screen. Turn on Open as Web App if shown and tap Add.</p><h3>Replay a run</h3><p>Tap Play or scrub the elevation profile. Drag the map to rotate it and pinch to zoom. The compass resets the view. Choose Camera → Drone, then Low, Mid or High. Pinch to fine-tune the distance. The same framing is used for export. Connect MapTiler there for detailed satellite imagery and select 60 seconds for gentler turns.</p><h3>Save a clip</h3><p>Choose Export → Video. For a route in Google Earth, choose Export → Google Earth. Keep the app open, then share the MP4 or save it to Photos.</p><small>Garmin uses the watch timer and reported distance. Strava uses moving time. Files and trimmed runs use GPS distance and elapsed time. The finish screen shows average heart rate when recorded. Separate segments are joined. The sample is an illustrative run.</small>')
$('credits').onclick=()=>modal('Map data','<p>Footprints and vegetation zones via <a href="https://openfreemap.org/" target="_blank">OpenFreeMap</a>, © <a href="https://openmaptiles.org/" target="_blank">OpenMapTiles</a> and © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>. Heights may be estimated. Walls, roofs and trees are modeled. Tree positions are estimated within mapped woodland and green spaces. Roof imagery comes from the aerial layer.</p><p>Optional satellite imagery © <a href="https://www.maptiler.com/copyright/" target="_blank">MapTiler</a>. Map requests reveal the surrounding area. Detail varies by location. The sample route follows <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a> paths under the ODbL.</p><p>Sample aerial photography © <a href="https://www.swisstopo.admin.ch/" target="_blank">swisstopo</a>.</p><p><a href="https://cloudless.eox.at/" target="_blank">EOxCloudless</a> by EOX IT Services GmbH contains modified Copernicus Sentinel data 2016, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>. Imagery is color adjusted and draped over terrain.</p><p>Elevation from Mapzen <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Terrain Tiles and contributors</a>, including EU-DEM and USGS. Terrain follows the elevation grid.</p><a href="licenses.txt" target="_blank">Software licenses</a>')
function group(title,id,labels,sel){
 return '<div><label>'+title+'</label><div class="group" id="'+id+'">'+labels.map((v,i)=>'<button class="'+(sel===i?'chosen':'')+'" aria-pressed="'+(i===sel)+'">'+v+'</button>').join('')+'</div></div>'
}
function bind(id,fn){[...$(id).children].forEach((b,i)=>b.onclick=()=>{for(let child of $(id).children){child.classList.toggle('chosen',b===child);child.setAttribute('aria-pressed',b===child)}fn(i)})}
const cameras=['Flyover','Orbit','Top down','Drone']
async function mapSettings(action,key){
 const res=await fetch('/api/maptiler',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action,key})})
 if(!res.ok)throw Error('Unable to reach your private map settings. Please retry.')
 return res.json()
}
function mapSetup(){
 modal('MapTiler satellite',`<p>Use a browser API key for detailed imagery on your runs. MapTiler receives requests for the area you view. Check your plan’s tile allowance and video rights.</p>
 <a class="btn" href="https://cloud.maptiler.com/account/keys/" target="_blank" rel="noopener noreferrer">Open MapTiler keys</a>
 <small>Create a key for AhmedSY. Set Allowed HTTP origins to the domain below.</small>
 <input id="originName" readonly aria-label="Allowed HTTP origin"><label>MapTiler API key<input type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your browser key" id="tileKey"></label>
 <small id="tileInfo">Saved encrypted in your private account for use on your devices.</small>
 <button class="primary" id="activate">Connect MapTiler</button>`+(mapKey?'<button id="unlinkTiles">Disconnect MapTiler</button>':''))
 $('originName').value=location.hostname
 $('originName').onclick=e=>e.target.select()
 async function replace(key){
  const button=$('activate'),message=$('tileInfo')
  if(key&&!/^[-a-zA-Z0-9_]{10,128}$/.test(key)){message.textContent='Paste only the browser key from MapTiler.';return}
  button.disabled=true;if($('unlinkTiles'))$('unlinkTiles').disabled=true
  message.textContent=key?'Checking satellite access…':'Removing connection…'
  try{
   if(key){
    try{await image(photoURL(key,0,0,0))}catch{throw Error('MapTiler could not load a satellite tile. Check the key, allowed domain and quota.')}
   }
   if(!sheet.open||button!==$('activate'))return
   await mapSettings(key?'save':'clear',key)
   mapKey=key;mapReady=Promise.resolve()
   if(button!==$('activate')||!sheet.open)return
   $('tileKey').value='';sheet.close()
   if(raw&&!raw.demo)await load(raw,trim)
   if(!key)toast('MapTiler disconnected')
   else if(raw.demo)toast('MapTiler connected. Choose a run in My runs.')
   else if(model.hd)toast('MapTiler satellite is on')
  }catch(e){message.textContent=e.message}
  finally{button.disabled=false;if($('unlinkTiles'))$('unlinkTiles').disabled=false}
 }
 $('activate').onclick=()=>{const k=$('tileKey').value.trim();if(k)replace(k);else $('tileInfo').textContent='Paste your MapTiler browser key first.'}
 if($('unlinkTiles'))$('unlinkTiles').onclick=()=>replace('')
}
$('cam').onclick=async()=>{
 if(!model||busy)return
 await mapReady
 const explain=['Follow your progress from above.','Circle the whole route.','See the route from straight above.','Pinch to fly closer. The camera rises over hills.']
 modal('Camera',group('View','modes',cameras,mode)+group('Drone height','altitude',levels,altitude)+group('Buildings & trees','relief',['3D relief','Flat'],relief?0:1)+'<p id="description"></p><small id="coverage"></small><button id="mapSetup"></button><button id="watch" class="primary">Play from start</button>'+(raw.demo?'<button class="quiet" id="switchSample">'+(raw.demo==='city'?'Try St. Moritz loop':'Try Zürich city run')+'</button>':''))
 $('coverage').textContent=raw.demo?'Swiss aerial photography on this sample. '+(mapKey?'MapTiler is connected for your runs.':'Connect MapTiler for detailed imagery on your own runs.'):model.hd?'MapTiler satellite and aerial photography. Detail varies by location.':(mapKey?'MapTiler unavailable. ':'')+(model.hasMap?'Standard satellite imagery can look soft at close range.':'Satellite imagery unavailable. Showing terrain.')
 $('mapSetup').textContent=mapKey?'Manage MapTiler':'Connect MapTiler'
 $('mapSetup').onclick=mapSetup
 const update=()=>{
  $('altitude').parentElement.hidden=mode!==3
  $('relief').parentElement.hidden=mode!==3
  if(!model.hasRelief){
   $('relief').firstElementChild.disabled=true
   Array.from($('relief').children).forEach((b,i)=>{b.classList.toggle('chosen',i===1);b.setAttribute('aria-pressed',i===1)})
  }
  const features=[model.buildings?model.buildings.toLocaleString()+' building shapes':'',model.trees?model.trees.toLocaleString()+' trees':''].filter(Boolean)
  $('description').textContent=mode===3?(!model.hasRelief?'No local 3D data. Showing terrain only.':relief?features.join(' · ')+'. Heights and tree locations are approximate.'+(model.partial?' Partial coverage.':''):explain[mode]):explain[mode]
  metrics();draw()
 }
 bind('relief',i=>{relief=i===0;try{localStorage.setItem('ahmedsy-relief',relief?'on':'off')}catch{}update()})
 bind('altitude',i=>{
  altitude=i;zoom=1;pitch=0
  try{localStorage.setItem('ahmedsy-height',String(i))}catch{}
  update()
 })
 bind('modes',i=>{mode=i;zoom=1;yaw=pitch=0;update()})
 update()
 if($('switchSample'))$('switchSample').onclick=async()=>{
  const next=raw.demo==='city'?sample():citySample()
  sheet.close();mode=3;await load(next)
  if(raw===next&&!sheet.open)toggle()
 }
 $('watch').onclick=()=>{sheet.close();t=0;toggle()}
}
$('settings').onclick=()=>{
 if(!model||busy)return
 let cut=trim,u=units
 modal('Replay settings','<label>Run title<input type="text" maxlength="48" id="name"></label>'+group('Units','units',['Kilometers','Miles'],u)+group('Trim from each end','trim',['Off','200 m','500 m'],[0,200,500].indexOf(cut))+'<small>Trimming removes distance along the route. Check the visible map before sharing, especially near home.</small><button id="apply" class="primary">Apply settings</button>')
 $('name').value=raw.title;bind('units',i=>u=i);bind('trim',i=>cut=[0,200,500][i])
 $('apply').onclick=()=>{
  let next={...raw,title:$('name').value.trim()||raw.title}
  try{route(next,cut)}catch(e){$('trim').parentNode.querySelector('label').textContent=e.message;return}
  units=u;sheet.close()
  if(trim!==cut)load(next,cut);else{raw=next;metrics();draw()}
 }
}
$('export').onclick=()=>{
 if(!model||busy)return
 const menu=()=>{let [w,h]=dims();$('info').textContent=w+' × '+h+'  ·  '+duration()+' seconds  ·  '+cameras[mode]+(mode===3?' · '+levels[altitude]:'')}
 modal('Export',group('Save as','outputType',['Video','Google Earth'],0)+group('Format','format',['Story 9:16','Wide 16:9','Square 1:1'],aspect)+group('Length','length',['15 s','20 s','30 s','60 s'],[2,1,0,3].indexOf(speed))+group('Resolution','resolution',['Full HD','HD'],fullHD?0:1)+'<small id="info"></small><p>Your clip includes the visible route and stats. Check the start and finish before sharing.</p><button id="create" class="primary">Create video</button>')
 bind('outputType',i=>{if(i)earthMenu()})
 bind('resolution',i=>{fullHD=!i;menu()});bind('format',i=>{aspect=i;menu()});bind('length',i=>{speed=[2,1,0,3][i];metrics();menu();draw()});menu();$('create').onclick=encode
}
function earthMenu(){
 let tour=false,level=altitude
 modal('Export',group('Save as','outputType',['Video','Google Earth'],1)+group('Google Earth file','earthType',['iPhone route','Desktop tour'],0)+group('Camera height','flightLevel',levels,level)+'<p id="earthSteps"></p><small id="earthPrivacy">The file contains your visible GPS route, including the start and finish. Trim first if needed. No heart rate or sign-in data is included.</small><a id="downloadEarth" class="btn primary">Save KML</a><button id="shareEarth" hidden>Share file</button><small id="earthNote">Open in Google Earth to see real buildings and trees where Google has 3D coverage. The file contains no video or imagery.</small>')
 function renderFile(){
  releaseEarth()
  const file=new File([earthKML(r,{tour,level})],tour?'AhmedSY-Tour.kml':'AhmedSY-Route.kml',{type:'application/vnd.google-earth.kml+xml'})
  earthUrl=URL.createObjectURL(file)
  const link=$('downloadEarth')
  link.href=earthUrl;link.download=file.name;link.textContent=tour?'Save tour · KML':'Save route · KML'
  $('earthSteps').textContent=tour?'On a computer, open the file in Google Earth Pro. Enable 3D Buildings and double-click “Fly the run” for a one-minute follow shot.':'Save to Files. In Google Earth, tap Local → New → Local KML editor → Open KML/Z from device. Select the file and tap 3D to explore.'
  const share=$('shareEarth')
  share.hidden=!navigator.canShare?.({files:[file]})
  share.onclick=async()=>{try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')$('earthNote').textContent='Sharing is unavailable here. Save the file and open it in Google Earth.'}}
 }
 bind('outputType',i=>{if(!i){releaseEarth();$('export').onclick()}})
 bind('flightLevel',i=>{level=i;renderFile()})
 bind('earthType',i=>{tour=i===1;renderFile()})
 renderFile()
}
const dims=()=>fullHD?[[1080,1920],[1920,1080],[1440,1440]][aspect]:[[720,1280],[1280,720],[960,960]][aspect]
const fps=30
async function encode(){
 busy=true;abort=false
 let [width,height]=dims(),canvas=Object.assign(document.createElement('canvas'),{width,height})
 const length=duration(),frames=length*fps,rate=fullHD?14000000:7500000
 let lock,out
 modal('Creating video','<progress max="1" value="0" id="progress"></progress><p>Keep this window open while the video renders.</p><button id="cancel">Cancel</button>',true)
 $('cancel').onclick=()=>{abort=true}
 function render(f){
  let v=progress(f)
  paint(canvas,v,true,finishOpacity(f));$('progress').value=f
 }
 try{
  try{lock=await navigator.wakeLock?.request('screen')}catch{}
  let blob
  if(await canEncodeVideo('avc',{width,height,bitrate:rate}).catch(()=>false)){
   out=new Output({target:new BufferTarget(),format:new Mp4OutputFormat({fastStart:'in-memory'})})
   let source=new CanvasSource(canvas,{codec:'avc',bitrate:rate,keyFrameInterval:2})
   out.addVideoTrack(source,{frameRate:fps});await out.start()
   for(let i=0;i<frames;i++){
    if(abort){await out.cancel();sheet.close();return}
    const f=i/(frames-1);await model.prepare(progress(f),mode,altitude)
    render(f);await source.add(i/fps,1/fps)
    if(!(i%6))await tick()
   }
   await out.finalize();blob=new Blob([out.target.buffer],{type:'video/mp4'})
  }else{
   let mimeType=['video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp8'].find(m=>window.MediaRecorder?.isTypeSupported(m))
   if(!mimeType)throw Error('No compatible video encoder.')
   render(0)
   const stream=canvas.captureStream(fps),rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:rate})
   let parts=[];rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
   const done=new Promise((ok,no)=>{rec.onstop=ok;rec.onerror=no})
   try{
    rec.start();let start=performance.now(),f=0
    while(f<1&&!abort&&rec.state==='recording'){await tick();f=clamp((performance.now()-start)/(length*1000));model.prepare(progress(f),mode,altitude);render(f)}
    if(rec.state==='recording')rec.stop()
    await done
   }finally{stream.getTracks().forEach(t=>t.stop())}
   if(abort){sheet.close();return}
   blob=new Blob(parts,{type:mimeType.split(';')[0]})
  }
  if(!blob.size)throw Error('No frames received.')
  let file=new File([blob],'AhmedSY.'+blob.type.split('/')[1],{type:blob.type})
  videoUrl=URL.createObjectURL(file)
  let share=!!navigator.canShare?.({files:[file]})
  modal('Video ready','<video id="movie" controls playsinline loop muted></video>'+(share?'<button class="primary" id="share">Share or save to Photos</button>':'')+'<a class="btn '+(share?'':'primary')+'" id="save">Download '+file.type.split('/')[1].toUpperCase()+' · '+(file.size/1e6).toFixed(1)+' MB</a><small id="hint">On iPhone, choose Save Video in the share sheet.</small>')
  $('movie').src=videoUrl;$('save').href=videoUrl;$('save').download=file.name
  if(share)$('share').onclick=async()=>{try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')$('hint').textContent='Download the file and share it from Files.'}}
 }catch(e){
  console.error(e);modal('Export stopped','<p>Try a shorter clip in a recent version of Safari or Chrome. Keep this window open until the export finishes.</p><small id="why"></small>');$('why').textContent=e.message
 }finally{busy=false;lock?.release();canvas.width=1;draw()}
}
let garminLinked=false
const keyPage='https://connect.garmin.com/app/settings/personalApiToken'
function signInStep(value){
 try{
  if(value!==undefined)localStorage.setItem('ahmedsy-garmin-step',value)
  return localStorage.getItem('ahmedsy-garmin-step')
 }catch{return null}
}
$('signin').onclick=()=>{if(!busy)garminHome()}
function welcomeGarmin(){
 if(signInStep()==='key')return garminSetup()
 modal('Connect your runs',`<div class="watchArt" aria-hidden="true"><svg viewBox="0 0 320 88" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M0 56 26 52 45 63 78 30 96 38 113 22 129 28M190 52 206 56 228 32 251 40 274 16 299 27 320 24" opacity=".6"/><path d="M141 20 147 3h26l6 17m0 48-6 17h-26l-6-17" stroke="#fff"/><circle cx="160" cy="44" r="30" stroke="#fff"/><path d="m138 46 11 0 5-10 8 18 5-12h14" stroke-linejoin="round" stroke-linecap="round"/></svg></div><p>Sync your watch, choose a run and make a 3D video. No file downloads needed.</p><a id="launchGarmin" class="btn primary" target="_blank" rel="noopener noreferrer" href="${keyPage}">Sign in with Garmin</a><small>Sign in on Garmin’s site, then bring your Personal API Key back here once to finish connecting.</small><button id="haveKey">I have a Garmin key</button><button id="firstStrava">Connect Strava</button><button class="quiet" id="skip">Continue without connecting</button>`)
 $('launchGarmin').onclick=()=>{
  signInStep('key')
  setTimeout(()=>{if(sheet.open&&$('launchGarmin'))garminSetup()},0)
 }
 $('firstStrava').onclick=()=>{signInStep('later');stravaHome()}
 $('haveKey').onclick=()=>{signInStep('key');garminSetup()}
 $('skip').onclick=()=>sheet.close()
}

if(new URL(location.href).searchParams.has('garmin')){
 history.replaceState({},'',location.pathname)
 load(sample()).then(garminHome)
}else{
 const returning=new URL(location.href).searchParams.has('connection')
 const check=garmin('status').catch(()=>null)
 load(sample()).then(async()=>{
  if(returning)afterLogin()
  const state=await check
  if(!state)return
  setGarmin(state.connected)
  if(!state.connected&&!returning&&!sheet.open&&!playing&&raw?.demo&&t===0&&signInStep()!=='later')welcomeGarmin()
 })
}
document.fonts.ready.then(()=>{if(!busy)draw()})
function finishCard(c,w,h,s,opacity){
 c.save();c.globalAlpha=opacity
 const portrait=w<h,cols=portrait?2:4,x=40*s,top=h-s*(portrait?460:320),cw=(w-x*2)/cols
 let g=c.createLinearGradient(0,top-s*160,0,top+100*s)
 g.addColorStop(0,'#04111a00');g.addColorStop(1,'#04121afa')
 c.fillStyle=g;c.fillRect(0,top-s*160,w,h-top+s*160)
 function label(str,xx,yy,font,color,max){c.fillStyle=color;c.font=font;c.fillText(str,xx,yy,max)}
 label('RUN COMPLETE',x,top,'800 '+21*s+'px Manrope',lime,w-x*2)
 label(raw.title.toUpperCase(),x,top+69*s,'italic 700 '+64*s+'px Barlow','white',w-x*2)
 c.fillStyle='#ffffff45';c.fillRect(x,top+96*s,w-2*x,s)
 const data=[['AVG PACE',fmt(r.sec/r.distance*unit()),isFinite(r.sec)?'/'+mi():''],['DISTANCE',(r.distance/unit()).toFixed(2),mi()],[raw.garmin&&!trim&&raw.timeLabel?raw.timeLabel.toUpperCase():raw.strava&&!trim?'MOVING TIME':'TIME',fmt(r.sec),''],['AVG HR',isFinite(r.heart)?String(r.heart):'Not recorded',isFinite(r.heart)?'bpm':'']]
 data.forEach(([title,value,unit],i)=>{
  let xx=x+(i%cols)*cw,yy=top+(137+Math.floor(i/cols)*129)*s
  label(title,xx,yy,'800 '+21*s+'px Manrope','#bdcbd2',cw-12*s)
  let font='800 '+(value==='Not recorded'?30:49)*s+'px Manrope'
  label(value,xx,yy+56*s,font,'white',cw-(unit?85:14)*s)
  let width=Math.min(c.measureText(value).width,cw-85*s)
  label(unit,xx+width+8*s,yy+56*s,'800 '+23*s+'px Manrope',lime,74*s)
 })
 c.restore()
}
async function strava(action,payload={}){
 let res=await fetch('/api/strava/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'})
 let data=await res.json().catch(()=>({error:'Sign in to AhmedSY again and retry.'}))
 if(!res.ok||data.error)throw Error(data.error||'Strava could not complete the request.')
 return data
}
const linkOptions='<label class="check"><input type="checkbox" id="privateRuns"> Include private runs and hidden map areas</label><small>Read-only access. Keep this off to exclude Only You activities and privacy zones. Map providers receive tile requests for the area.</small>'
function afterLogin(){
 const result=new URL(location.href).searchParams.get('connection')
 if(!result)return
 history.replaceState({},'',location.pathname)
 if(result==='ok')return stravaHome()
 const info={scope:'Allow activity access to show your runs.',cancelled:'No new permissions were granted.',expired:'The link expired. Connect again to get a new one.',failed:'Check the Client ID, Client Secret and callback domain, then try again.'}
 modal('Connection paused','<p id="problem"></p><button class="primary" id="try">Try again</button>')
 $('problem').textContent=info[result]||info.failed;$('try').onclick=()=>stravaHome()
}
async function stravaHome(){
 modal('My Strava runs','<p id="pending">Checking your connection…</p>')
 const active=$('pending')
 try{
  let state=await strava('status')
  if(!active.isConnected)return
  if(state.connected)return recent(1)
  setup(!state.configured)
 }catch(e){if(active.isConnected)failed(e)}
}
function setup(first=false,connected=false){
 const instructions='<p>Register AhmedSY in <a href="https://www.strava.com/settings/api" target="_blank" rel="noopener">Strava API settings</a>. A subscription is required to create an API app. Use these values and the <a href="/icon.png" target="_blank" download="AhmedSY.png">app icon</a>.</p><label>Website<input type="text" id="website" readonly></label><label>Authorization Callback Domain<input type="text" id="domain" readonly></label><label>Client ID<input type="text" autocomplete="off" inputmode="numeric" id="client"></label><label>Client Secret<input type="password" autocomplete="off" id="secret"></label><small>Enter the secret only here. AhmedSY encrypts the app details and access tokens on its private server.</small>'
 modal(first?'One-time setup':'Connect Strava',(first?instructions:'<p>Authorize read access to pick your GPS runs directly in AhmedSY.</p>')+linkOptions+'<small id="warn" hidden></small><button class="primary" id="start">Continue to Strava</button>'+(!first&&!connected?'<button id="change">Edit API app details</button><button id="forget">Forget saved details</button>':''))
 if(first){
  $('website').value=location.origin;$('domain').value=location.hostname
  for(let id of ['domain','website'])$(id).onclick=e=>e.target.select()
 }
 if($('change'))$('change').onclick=()=>setup(true)
 if($('forget'))$('forget').onclick=async()=>{try{await strava('forget');sheet.close();toast('Saved details removed.')}catch(e){failed(e)}}
 $('start').onclick=async e=>{
  let b=e.currentTarget;b.disabled=true
  try{
   const input={private:$('privateRuns').checked}
   if(first){
    input.client=$('client').value.trim();input.secret=$('secret').value.trim()
    if(!input.client||!input.secret)throw Error('Enter both values from Strava API settings.')
   }
   const next=await strava('start',input)
   if(!b.isConnected)return
   if($('secret'))$('secret').value=''
   window.location.assign(next.url)
  }catch(e){if(b.isConnected){b.disabled=false;$('warn').hidden=false;$('warn').textContent=e.message}}
 }
}
function failed(e){
 modal('Strava unavailable','<p id="problem"></p><button class="primary" id="try">Retry</button><button id="manage">Connection settings</button><button id="fileInstead">Choose a file</button>')
 $('problem').textContent=e.message;$('try').onclick=()=>stravaHome();$('manage').onclick=manage;$('fileInstead').onclick=pick
}
function manage(){
 modal('Strava connection','<p>Reconnect to change access. Disconnecting removes saved API details and tokens from AhmedSY and requests revocation at Strava.</p><button id="again">Reconnect</button><button id="disconnect">Disconnect and remove details</button>')
 $('again').onclick=()=>setup(false,true)
 $('disconnect').onclick=async e=>{
  e.currentTarget.disabled=true
  try{
   const d=await strava('disconnect')
   sheet.close()
   if(raw?.strava)await load(sample())
   if(d.revoked)toast('Strava disconnected.')
   else modal('Connection removed','<p>Revocation could not be confirmed. Remove AhmedSY in <a href="https://www.strava.com/settings/apps" target="_blank">Strava’s My Apps</a> as well.</p>')
  }catch(e){failed(e)}
 }
}
async function recent(page){
 modal('My Strava runs','<p id="pending">Loading activities…</p>')
 let active=$('pending')
 try{
  const {runs,more}=await strava('runs',{page})
  if(!active.isConnected)return
  modal('My Strava runs','<small>Choose a GPS run. Distance, time and heart rate will appear in the video if recorded.</small><div id="runs"></div><div class="pages">'+(page>1?'<button id="prev">Newer</button>':'')+'<button id="reload">Refresh</button>'+(more?'<button id="next">Older</button>':'')+'</div><button id="manage">Connection settings</button>')
  const rows=$('runs')
  if(!runs.length)rows.textContent=more?'No runs in this group of activities. Try older activities.':'No more activities.'
  for(const run of runs){
   let row=document.createElement('div'),btn=document.createElement('button'),label=document.createElement('span'),info=document.createElement('small'),link=document.createElement('a')
   label.textContent=run.name
   info.textContent=[run.date?.slice(0,10),(run.distance/unit()).toFixed(2)+' '+mi(),run.manual?'Manual entry':fmt(run.time)].join(' · ')
   btn.append(label,info);btn.disabled=run.manual;link.href='https://www.strava.com/activities/'+run.id;link.textContent='View on Strava';link.target='_blank';link.rel='noopener'
   row.append(btn,link);rows.append(row)
   btn.onclick=async()=>{
    modal('Opening run','<p id="reading">Reading GPS data…</p>')
    const pending=$('reading')
    try{
     const track=fromStrava(await strava('track',{id:run.id}))
     if(!pending.isConnected)return
     sheet.close();await load(track)
    }catch(e){if(pending.isConnected)failed(e)}
   }
  }
  if($('prev'))$('prev').onclick=()=>recent(page-1)
  if($('next'))$('next').onclick=()=>recent(page+1)
  $('reload').onclick=()=>recent(1);$('manage').onclick=manage
 }catch(e){if(active.isConnected)failed(e)}
}

function setGarmin(linked){
 garminLinked=linked
 $('signin').hidden=linked
 if(linked)signInStep('linked')
 $('import').innerHTML=icon(linked?'run':'plus')+(linked?'My runs':'Import run')
}
async function garmin(action,body={}){
 const res=await fetch('/api/garmin/'+action,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body)})
 if(res.ok&&action==='track'&&res.headers.get('Content-Type')?.startsWith('application/octet-stream')){
  const data=new Uint8Array(await res.arrayBuffer())
  return data
 }
 const data=await res.json().catch(()=>({error:'Reopen the hosted AhmedSY app and sign in to continue.'}))
 if(!res.ok||data.error)throw Object.assign(Error(data.error||'Could not connect to Garmin.'),{status:res.status})
 return data
}
function garminSetup(){
 modal('Finish connecting','<p>On <a href="'+keyPage+'" target="_blank" rel="noopener noreferrer">Garmin Connect</a>, choose <b>Create Key</b> and an expiry. Copy the key when it appears, then paste it below.</p><label>Personal API Key<input type="password" id="gkey" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="Paste your personal key"></label><small>Garmin keys can read activity and health data. AhmedSY uses yours only to list runs and open the one you select. It encrypts the key and token on your private site. You can disconnect anytime.</small><small id="warn" role="alert" hidden></small><button class="primary" id="linkGarmin">Connect Garmin</button><button id="other">Other import options</button>')
 const field=$('gkey'),button=$('linkGarmin'),warning=$('warn')
 $('other').onclick=()=>{signInStep('later');importMenu()}
 field.onkeydown=e=>{if(e.key==='Enter')button.click()}
 button.onclick=async()=>{
  const key=field.value.trim()
  if(!key.startsWith('GCDC_')){warning.hidden=false;warning.textContent='Use the personal key starting with GCDC_ from Garmin Connect. Never enter your password here.';field.value='';return}
  field.value='';button.disabled=true;button.textContent='Connecting…';warning.hidden=true
  try{
   const list=await garmin('connect',{key})
   setGarmin(true)
   if(button.isConnected)showGarmin(list,1)
  }catch(e){
   if(!button.isConnected)return
   warning.hidden=false;warning.textContent=e.message;button.disabled=false;button.textContent='Connect Garmin'
  }
 }
}
function garminError(err,page=1){
 modal('Garmin Connect','<p id="gmessage"></p><button class="primary" id="try">Back to runs</button><button id="gmanage">Connection settings</button><button id="other">Other import options</button>')
 $('gmessage').textContent=err.message
 if(err.status===401){$('try').textContent='Enter a new key';$('try').onclick=garminSetup}
 else $('try').onclick=()=>garminRuns(page)
 $('gmanage').onclick=garminManage;$('other').onclick=importMenu
}
async function garminHome(){
 modal('Garmin Connect','<p id="waiting">Checking your connection…</p>')
 const el=$('waiting')
 try{
  const state=await garmin('status')
  if(!el.isConnected)return
  setGarmin(state.connected)
  if(state.connected)await garminRuns()
  else welcomeGarmin()
 }catch(e){if(el.isConnected)garminError(e)}
}
function garminManage(){
 modal('Garmin connection','<p>Replace your key when it expires. Disconnecting removes your key and token from AhmedSY. To revoke the key everywhere, delete it in <a href="'+keyPage+'" target="_blank" rel="noopener">Garmin Connect</a>.</p><button id="replace">Enter a new key</button><button id="remove">Disconnect Garmin</button><button id="back">Back to runs</button>')
 $('replace').onclick=garminSetup;$('back').onclick=()=>garminRuns()
 $('remove').onclick=async e=>{
  e.currentTarget.disabled=true
  try{
   await garmin('disconnect');setGarmin(false);sheet.close()
   if(raw?.garmin)await load(sample())
   toast('Garmin disconnected.')
  }catch(e){garminError(e)}
 }
}
async function garminRuns(page=1){
 modal('My Garmin runs','<p id="waiting">Loading runs from Garmin Connect…</p>')
 const el=$('waiting')
 try{
  const list=await garmin('runs',{page})
  if(!el.isConnected)return
  setGarmin(true);showGarmin(list,page)
 }catch(e){if(el.isConnected)garminError(e,page)}
}
function showGarmin({runs,more},page){
 modal('My Garmin runs','<small>Sync your watch with Garmin Connect, then tap Refresh. Choose an outdoor run to make a video.</small><div id="runs"></div><div class="pages">'+(page>1?'<button id="prev">Newer</button>':'')+'<button id="reload">Refresh</button>'+(more?'<button id="next">Older</button>':'')+'</div><div class="goptions"><button id="gmanage">Connection settings</button><button id="other">Strava or file</button></div><small>Check the start and finish before sharing. OpenFreeMap, EOX and AWS receive map requests for the surrounding area.</small>')
 if(!runs.length)$('runs').textContent=page===1?'Connected. No runs have synced to Garmin Connect yet.':'No older runs.'
 for(const run of runs){
  const row=document.createElement('div'),btn=document.createElement('button'),title=document.createElement('span'),info=document.createElement('small')
  title.textContent=run.name
  info.textContent=[run.date,run.distance>0?(run.distance/unit()).toFixed(2)+' '+mi():'',run.time>0?fmt(run.time):'',run.indoor?'Indoor · GPS may be missing':''].filter(Boolean).join(' · ')
  btn.append(title,info);row.append(btn);$('runs').append(row)
  btn.onclick=async()=>{
   modal('Opening run','<p id="waiting">Reading your watch recording…</p>')
   const pending=$('waiting')
   try{
    const bytes=await garmin('track',{id:run.id})
    if(!pending.isConnected)return
    const track=decodeFit(bytes,run)
    sheet.close();await load(track)
   }catch(e){if(pending.isConnected)garminError(e,page)}
  }
 }
 if($('prev'))$('prev').onclick=()=>garminRuns(page-1)
 if($('next'))$('next').onclick=()=>garminRuns(page+1)
 $('reload').onclick=()=>garminRuns()
 $('gmanage').onclick=garminManage;$('other').onclick=importMenu
}
