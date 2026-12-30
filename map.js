import {woodland} from './trees.js'
import {buildings,districts,streetTrail} from './buildings.js'
import {overview,closeups,image,layer} from './photo.js'
import * as T from 'three'
import {mix,clamp} from './track.js'
const make=(w,h=w)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
async function tiles(r,z,dem){
 const n=2**z,x=Math.floor(r.x*n)-2,y=Math.floor(r.y*n)-2
 const can=make(1024),ctx=can.getContext('2d'),queue=[]
 for(let i=0;i<4;i++)for(let j=0;j<4;j++)queue.push([i,j])
 async function fetchNext(){
  while(queue.length){
   let [i,j]=queue.shift(),a=((x+i)%n+n)%n,b=clamp(y+j,0,n-1)
   let url=dem?'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+z+'/'+a+'/'+b+'.png':'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/'+z+'/'+b+'/'+a+'.jpg'
   try{ctx.drawImage(await image(url),256*i,256*j,256,256)}catch{queue.length=0;throw Error('Map tiles unavailable')}
  }
 }
 await Promise.all(Array.from({length:4},fetchNext))
 return layer(r,can,z,x,y)
}
export async function maps(r,key){
 const [imagery,blocks]=await Promise.all([photos(r,key),districts(r).catch(()=>[])])
 return [...imagery,blocks]
}
async function photos(r,key){
 if(r.demo==='city'){
  const [photo,dem]=await Promise.all([overview(r,'').catch(()=>null),tiles(r,13,true).catch(()=>null)])
  return [photo,null,dem,!!photo]
 }
 if(r.demo){
  let [base,detail,height]=await Promise.all(['valley.jpg','lake.jpg','relief.png'].map(image))
  return [layer(r,base,14,8637,5793),layer(r,detail,16,34556,23183),layer(r,height,13,4318,2896),true]
 }
 const z=clamp(Math.floor(Math.log2(r.scale/r.span)),3,14)
 const [base,sharp,dem]=await Promise.all([tiles(r,z,false).catch(()=>null),
   key?overview(r,key).catch(()=>null):z<14?tiles(r,Math.min(14,z+2),false).catch(()=>null):null,
   tiles(r,Math.min(13,z+1),true).catch(()=>null)])
 return [base||sharp,base&&sharp,dem,!!key&&!!sharp]
}
function sampler(dem){
 if(!dem)return ()=>0
 const {img,rect}=dem,w=img.width,c=make(w).getContext('2d');c.drawImage(img,0,0)
 let data=c.getImageData(0,0,w,w).data,values=new Float32Array(w*w)
 for(let i=0;i<values.length;i++)values[i]=data[i*4]*256+data[i*4+1]+data[i*4+2]/256-32768
 return (x,z)=>{
  let u=clamp((x-rect.x)/rect.z*w-.5,0,w-1.001),v=clamp((z-rect.y)/rect.w*w-.5,0,w-1.001)
  let a=Math.floor(u),b=Math.floor(v),o=b*w+a
  return mix(mix(values[o],values[o+1],u-a),mix(values[o+w],values[o+w+1],u-a),v-b)
 }
}
const vshader=`
varying vec3 pos, norm;
void main(){
 pos=position;norm=normal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fshader=`
uniform sampler2D base,detail,nearby;
uniform vec4 localArea;
uniform float haze,photo;
vec3 enhance(sampler2D tex,vec2 uv){
 vec2 stepUV=1./vec2(textureSize(tex,0));
 vec3 center=texture2D(tex,uv).rgb;
 vec3 edges=texture2D(tex,uv+stepUV).rgb+texture2D(tex,uv-stepUV).rgb+
   texture2D(tex,uv+vec2(-stepUV.x,stepUV.y)).rgb+texture2D(tex,uv+vec2(stepUV.x,-stepUV.y)).rgb;
 return center+clamp((center-edges*.25)*.65,vec3(-.055),vec3(.055));
}
uniform vec4 area,clipArea;
uniform float span, hasMap, distanceToFocus;
varying vec3 pos,norm;
void main(){
 vec2 a=(pos.xz-area.xy)/area.zw;
 vec2 b=(pos.xz-clipArea.xy)/clipArea.zw;
 vec2 edge=min(b,1.-b);
 float blend=smoothstep(0.,.055,min(edge.x,edge.y));
 vec3 col=mix(enhance(base,a),enhance(detail,b),blend);
 if(photo>.0){
  vec2 v=(pos.xz-localArea.xy)/localArea.zw;
  vec2 diff=min(v,1.-v);
  float opacity=smoothstep(.0,.16,min(diff.x,diff.y))*texture2D(nearby,v).a;
  col=mix(col,enhance(nearby,v),opacity*photo);
 }
 float gray=dot(col,vec3(.26,.6,.14));
 float blue=smoothstep(.012,.075,col.b-col.r)*smoothstep(.0,.034,col.b-col.g);
 col=mix(vec3(gray),col,1.14);
 col=col*vec3(.90,1.04,1.03)+vec3(.004,.026,.045);
 col+=blue*vec3(-.045,.13,.15);
 float scale=max(5.,span/125.);
 float v=pos.y/scale;
 float line=1.-smoothstep(.0,max(fwidth(v),.014),abs(fract(v)-.5));
 if(hasMap<.5){
   col=mix(vec3(.065,.19,.23),vec3(.24,.43,.43),clamp(.4+pos.y/span*2.,.0,1.));
   col+=.13*line;
   vec2 grid=pos.xz/(span*.08);
   vec2 g=abs(fract(grid)-.5)/max(fwidth(grid),vec2(.0001));
   col+=.04*(1.-smoothstep(.1,1.,min(g.x,g.y)));
 }
 float light=dot(normalize(norm),normalize(vec3(-.63,.74,.24)));
 col*=.61+.61*light;
 float fog=smoothstep(distanceToFocus*.94,distanceToFocus+haze,distance(cameraPosition,pos));
 gl_FragColor=vec4(mix(col,vec3(.65,.78,.83),fog*.97),1.);
}`
export function world(r,layers,renderer,key){
 const [base,detail,dem,hd]=layers
 let sample=sampler(dem)
 let mid=0;for(let i=0;i<40;i++){let p=r.at(i/40);mid+=sample(p.X,p.Z)/40}
 const stretch=1
 const elevation=(x,z)=>clamp((sample(x,z)-mid)*stretch,-r.span*.48,r.span*.58)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(34,1,r.span*.005,r.span*20)
 const geo=new T.PlaneGeometry(r.span*10,r.span*10,320,320);geo.rotateX(-Math.PI/2)
 const p=geo.attributes.position
 function warp(v){return Math.sign(v)*r.span*(Math.abs(v)*1.9+Math.pow(Math.abs(v),4)*3.1)}
 for(let i=0;i<p.count;i++){
  let x=warp(p.getX(i)/(5*r.span)),z=warp(p.getZ(i)/(5*r.span));p.setXYZ(i,x,elevation(x,z),z)
 }
 geo.computeVertexNormals()
 // Interpolate the triangulated terrain beneath the route.
 const xs=Array.from({length:321},(_,i)=>p.getX(i))
 function atIndex(x){
  let l=0,h=320
  while(h-l>1){const m=(h+l)>>1;if(xs[m]<=x)l=m;else h=m}
  return l
 }
 function height(x,z){
  const i=atIndex(x),j=atIndex(z),a=i+321*j
  const u=clamp((x-xs[i])/(xs[i+1]-xs[i])),v=clamp((z-xs[j])/(xs[j+1]-xs[j]))
  return u+v<1?p.getY(a)*(1-u-v)+p.getY(a+1)*u+p.getY(a+321)*v:p.getY(a+322)*(u+v-1)+p.getY(a+321)*(1-u)+p.getY(a+1)*(1-v)
 }
 const local=hd?closeups(r,r.demo?'':key):null
 renderer.setClearColor(0xa6c7d4)

 function tex(l){
  const t=new T.CanvasTexture(l?.img||make(2));t.flipY=false;t.anisotropy=4;return t
 }
 let bg=tex(base),fg=detail?tex(detail):bg,area=base?.rect||new T.Vector4(0,0,1,1)
 const u={base:{value:bg},detail:{value:fg},area:{value:area},clipArea:{value:detail?.rect||area},span:{value:r.span},hasMap:{value:base?1:0},distanceToFocus:{value:1}}
 Object.assign(u,{photo:{value:0},haze:{value:r.span},nearby:{value:local?.tex||bg},localArea:{value:local?.rect||area}})
 const mat=new T.ShaderMaterial({uniforms:u,vertexShader:vshader,fragmentShader:fshader,side:T.DoubleSide})
 scene.add(new T.Mesh(geo,mat))
 let blocks=null
 try{if(base)blocks=buildings(r,layers[4],height,scene,u)}catch{console.warn('Building layer unavailable')}
 let forest=null
 try{if(base)forest=woodland(r,layers[4],height,scene,u)}catch{console.warn('Vegetation unavailable')}
 let count=clamp(Math.ceil(Math.max(550*r.d/r.span,r.d/2)),900,13000)
 let path=Array.from({length:count+1},(_,i)=>{let p=r.at(i/count);return new T.Vector3(p.X,height(p.X,p.Z)+.22,p.Z)})
 const trail=blocks?.count||forest?.count?streetTrail(path,scene,r.d):null
 let vec=new T.Vector3(),target=new T.Vector3()
 // Average tangents across a moving window, unwrapping north and hairpins.
 const steps=clamp(Math.ceil(r.d/3),240,10000),headings=[]
 const radius=clamp(r.d*.012,20,100)/r.d
 let prev=0
 for(let i=0;i<=steps;i++){
  let v=i/steps,a=r.at(v-radius*.85),b=r.at(v+radius*1.15),dx=b.X-a.X,dz=b.Z-a.Z
  let dir=Math.hypot(dx,dz)<.3?prev:Math.atan2(-dx,-dz)
  if(i)dir=prev+Math.atan2(Math.sin(dir-prev),Math.cos(dir-prev))
  headings.push(dir);prev=dir
 }
 const span=Math.max(2,Math.ceil(steps*radius*.92))
 const smooth=headings.map((_,i)=>{
  let sum=0,weight=0
  for(let j=-span;j<=span;j++){let w=span+1-Math.abs(j);sum+=headings[clamp(i+j,0,steps)]*w;weight+=w}
  return sum/weight
 })
 function bearing(f,values=smooth){
  const i=Math.min(steps-1,Math.floor(f*steps))
  return mix(values[i],values[i+1],f*steps-i)
 }

 return {path,count,cam,height,hd,drone:0,relief:true,trees:forest?.count||0,buildings:blocks?.count||0,hasRelief:!!(blocks?.count||forest?.count),partial:blocks?.partial,hasMap:!!base,hasDEM:!!dem,
  async prepare(f,mode,level){if(mode===3&&local&&f>.035&&f<.965)await local.update(r.at(f),level===0)},
  render(w,h,f,mode,zoom,yaw,pitch,anim,seconds,level,redraw){
   if(renderer.domElement.width!==w||renderer.domElement.height!==h)renderer.setSize(w,h,false)
   let asp=w/h,portrait=asp<.95
   cam.aspect=asp
   let ease=v=>{v=clamp(v);return v*v*(3-2*v)}
   let fly=mode===0&&anim?ease(f/.15)*ease((1-f)/.16):0
   let angle=yaw+.175+(anim?Math.sin(f*6.283)*.47:0)
   if(mode===1)angle+=anim?f*3.14:0
   if(mode===2)angle=yaw
   let tilt=mode===2?1.569:clamp(.85+pitch-.16*fly,.55,1.48)
   if(portrait&&mode!==2)angle-=.66
   const sn=Math.sin(angle),cs=Math.cos(angle),s=Math.sin(tilt),c=Math.cos(tilt)
   let cx=0,cy=0,cz=0,n=0
   for(let i=-12;i<=12;i++){
    let pt=path[Math.round(clamp(f+i*.004)*count)],weight=13-Math.abs(i)
    cx+=pt.x*weight;cz+=pt.z*weight;cy+=pt.y*weight;n+=weight
   }
   cx=cx/n*fly;cy=cy/n*fly;cz=cz/n*fly
   let size=0
   const yTarget=portrait?.383:.397
   for(let i=0;i<=count;i+=5){
    let p=path[i],across=p.x*cs-p.z*sn,depth=p.x*sn+p.z*cs,up=p.y*c-depth*s
    let diff=p.y*s+depth*c
    size=Math.max(size,Math.abs(across)/(.3057*asp*(portrait?.81:.715))+diff,Math.abs(up)/(.3057*(portrait?.37:.455))+diff)
   }
   let distance=mix(size,Math.max(r.span*.72,Math.min(r.span*1.36,r.d*.21)),fly)/zoom
   const drone=mode===3?ease(f/.105)*ease((1-f)/.103):0
   this.drone=drone
   const now=r.at(f)
   target.set(now.X,height(now.X,now.Z)+.08,now.Z)
   if(mode===3){
    // Smoothly descend along the shortest initial arc, then track the forward bearing.
    const start=bearing(0)+yaw,finish=bearing(1)+yaw
    const begin=start+Math.atan2(Math.sin(angle-start),Math.cos(angle-start))
    const end=finish+Math.atan2(Math.sin(angle-finish),Math.cos(angle-finish))
    angle=mix(f<.5?begin:end,bearing(f)+yaw,drone)
    // Distance to the marker and look-down angle are independent of playback speed at low levels.
    const wide=hd?clamp(425+r.d/seconds*.65,430,850):clamp(1600+r.d/seconds,1600,2900)
    const wanted=(hd?[118,255,wide]:[425,850,wide])[level]
    const depression=(hd?[.48,.61,.73]:[.59,.72,.87])[level]
    const chase=Math.min(distance*zoom*.45,wanted)/zoom
    const initial=distance
    distance=Math.exp(mix(Math.log(initial),Math.log(chase),drone))
    const follow=initial>chase?1-(1-drone)*distance/initial:drone
    cx=mix(cx,target.x,follow);cz=mix(cz,target.z,follow);cy=mix(cy,target.y+1.6,follow)
    tilt=mix(tilt,clamp(depression+pitch,.33,1.28),drone)
   }
   this.reach=distance
   const horizontal=distance*Math.cos(tilt)
   const px=cx+Math.sin(angle)*horizontal,pz=cz+Math.cos(angle)*horizontal
   let py=cy+Math.sin(tilt)*distance
   if(drone>.5){
    for(let j=1;j<=20;j++){
     let v=j/20
     py=Math.max(py,cy+(height(mix(cx,px,v),mix(cz,pz,v))-cy+v*8)/v)
    }
   }
   cam.position.set(px,py,pz)
   cam.fov=mix(34,portrait?59:52,drone)
   cam.near=clamp(distance*.012,.25,Math.max(2,r.span*.01))
   cam.far=Math.max(3000,r.span*20,distance*3)
   cam.updateProjectionMatrix()
   cam.lookAt(cx,cy,cz)
   cam.projectionMatrix.elements[9]=2*mix(yTarget,portrait?.54:.58,drone)-1
   cam.updateMatrixWorld()
   u.haze.value=mix(r.span*2,Math.max(1100,distance*2.2),drone)
   if(local&&drone>.25&&redraw&&!local.loading){
    const job=local.update(now,level===0)
    if(job)job.then(redraw)
   }
   u.photo.value=local&&local.rect.z>1?ease((drone-.3)/.6):0
   const lift=mode===3&&this.relief?ease((drone-.48)/.37):0
   blocks?.update(target,lift)
   forest?.update(target,lift)
   this.street=trail?ease((lift-.18)/.8):0
   trail?.update(w,h,f,distance,this.street)
   u.haze.value=mix(u.haze.value,Math.max(425,distance*1.95),lift)
   u.distanceToFocus.value=distance;renderer.render(scene,cam)
   return angle
  },
  point(i,w,h){
   vec.copy(path[i]).project(cam)
   return [(vec.x+1)*w/2,(1-vec.y)*h/2,vec.z>1||vec.z< -1]
  },
  dispose(){forest?.dispose();trail?.dispose();blocks?.dispose();local?.dispose();mat.dispose();geo.dispose();bg.dispose();if(bg!==fg)fg.dispose()}
 }
}
export function engine(){let renderer=new T.WebGLRenderer({antialias:true,alpha:false});renderer.setClearColor(0x93bdce);return renderer}
