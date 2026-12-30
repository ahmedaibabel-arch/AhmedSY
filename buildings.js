import * as T from 'three'
import Pbf from 'pbf'
import {VectorTile,classifyRings} from '@mapbox/vector-tile'
import {clamp} from './track.js'

const origin='https://tiles.openfreemap.org'
const rnd=v=>{const f=Math.sin(v*127.13+311.57)*43758.54;return f-Math.floor(f)}
const key=(x,z)=>x+':'+z
function corridor(r,cell,pad){
 const set=new Set()
 const n=Math.min(8000,Math.max(8,Math.ceil(r.d/(cell*.4))))
 for(let i=0;i<=n;i++){
  let p=r.at(i/n),x=Math.floor(p.X/cell),z=Math.floor(p.Z/cell)
  for(let a=-pad;a<=pad;a++)for(let b=-pad;b<=pad;b++)set.add(key(x+a,z+b))
 }
 return (x,z)=>set.has(key(Math.floor(x/cell),Math.floor(z/cell)))
}
export async function districts(r){
 // Request only tiles around this replay. Use the current tileset revision from TileJSON.
 const tx=16384*r.x,tz=16384*r.y,m=r.scale/16384
 const needed=new Map(),n=clamp(Math.ceil(r.d/(m*.18)),10,1500)
 for(let i=0;i<=n;i++){
  const p=r.at(i/n),x=tx+p.X/m,z=tz+p.Z/m
  const margin=clamp(570/m,.18,.65)
  for(let a=Math.floor(x-margin);a<=x+margin;a++)for(let b=Math.floor(z-margin);b<=z+margin;b++){
   const d=Math.hypot(a+.5-x,b+.5-z)
   let label=key(a,b)
   if(!needed.has(label)||needed.get(label).d>d)needed.set(label,{a,b,d})
  }
 }
 const queue=[...needed.values()].sort((a,b)=>a.d-b.d).slice(0,36)
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),14500)
 try{
  const meta=await (await fetch(origin+'/planet',{signal:ctrl.signal})).json()
  const url=meta.tiles.find(s=>s.startsWith(origin+'/planet/'))
  if(!url)return []
  const result=[]
  async function next(){
   while(queue.length&&!ctrl.signal.aborted){
    const {a,b}=queue.shift()
    try{
     const req=await fetch(url.replace('{z}','14').replace('{x}',(a+16384)%16384).replace('{y}',b),{signal:ctrl.signal})
     if(!req.ok)continue
     const data=new Uint8Array(await req.arrayBuffer())
     const tile=new VectorTile(new Pbf(data))
     result.push({x:(a-tx)*m,z:(b-tz)*m,m,layers:tile.layers})
    }catch{}
   }
  }
  await Promise.all(Array.from({length:5},next))
  result.partial=result.length<needed.size
  return result.sort((a,b)=>a.z-b.z||a.x-b.x)
 }catch{return []}finally{clearTimeout(timer)}
}

// The roof stays registered with the same aerial mosaics as the terrain.
// Wall coordinates are measured in window bays and storeys, not map UVs.
const vertexShader=`
attribute vec4 panel;
attribute vec4 anchor;
attribute vec3 light;
uniform vec3 target;
uniform float relief;
varying vec3 world,lightV;
varying vec4 detailV;
varying vec2 footprint;
varying float depth;
void main(){
 vec2 ray=target.xz-cameraPosition.xz;
 float t=clamp(dot(anchor.xy-cameraPosition.xz,ray)/max(dot(ray,ray),1.),0.,1.);
 float gap=distance(anchor.xy,cameraPosition.xz+ray*t)-anchor.w;
 float clearance=mix(cameraPosition.y,target.y,t)-anchor.z;
 // Sink a whole obstruction smoothly if the line of sight crosses its upper storeys.
 float visible=max(smoothstep(-1.5,2.5,gap),smoothstep(-3.,3.,clearance));
 float farFade=1.-smoothstep(340.,520.,distance(target.xz,anchor.xy));
 float amount=relief*visible*farFade;
 world=position;
 world.y=mix(light.z-.12,position.y,amount);
 detailV=panel;lightV=light;footprint=anchor.xy;
 depth=distance(world,cameraPosition);
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`
const fragmentShader=`
uniform sampler2D detail,nearby;
uniform vec4 clipArea,localArea;
uniform float photo,haze,distanceToFocus;
varying vec3 world,lightV;
varying vec4 detailV;
varying vec2 footprint;
varying float depth;
float hash(vec2 p){
 vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);
}
vec3 imageAt(vec2 x){
 vec2 uv=(x-clipArea.xy)/clipArea.zw;
 vec3 c=texture2D(detail,uv).rgb;
 vec2 v=(x-localArea.xy)/localArea.zw;
 vec2 edge=min(v,1.-v);
 vec4 fine=texture2D(nearby,v);
 return mix(c,fine.rgb,fine.a*photo*smoothstep(0.,.16,min(edge.x,edge.y)));
}
void main(){
 vec3 col;
 float seed=lightV.y;
 if(detailV.w<0.){
  // Sample just inside the eaves to limit grass bleed at slightly offset outlines.
  vec3 roof=imageAt(mix(world.xz,footprint,.032));
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  float daylight=dot(n*sign(n.y),normalize(vec3(-.61,.78,.24)));
  col=roof*(.74+.39*daylight)+vec3(.005,.012,.017);
 }else{
  vec2 uv=detailV.xy,q=fract(uv);
  float style=fract(seed*13.);
  float pane=hash(floor(uv)+floor(footprint));
  float h=detailV.z;
  float shade=lightV.x;
  vec3 roof=imageAt(footprint);
  float grey=dot(roof,vec3(.3,.55,.15));
  vec3 tint=mix(vec3(.61,.58,.53),vec3(.75,.75,.72),seed);
  if(style<.14)tint=vec3(.61,.46,.39);
  if(style>.82)tint=vec3(.46,.50,.51);
  col=mix(tint,clamp(roof,.18,.88),.28)*(.88+.2*grey);
  if(detailV.w>.5&&depth<440.){
   // Sills, lintels, recessed panes, cladding and reflected sky.
   float halfW=mix(.19,.37,style);
   bool shop=uv.y<1.&&uv.y>=0.&&style>.48;
   if(shop)halfW=.44;
   float base=shop?.11:.28;
   float top=.81;
   bool entry=uv.y<1. && uv.x<1. && uv.y>=0.;
   if(entry){halfW=.27;base=.015;}
   vec2 a=abs(vec2(q.x-.5,q.y-(base+top)*.5))-vec2(halfW,(top-base)*.5);
   float aa=clamp(max(fwidth(uv.x),fwidth(uv.y))*.7,.005,.13);
   float box=max(a.x,a.y);
   float window=1.-smoothstep(-aa,aa,box);
   float frame=1.-smoothstep(.02-aa,.02+aa,box);
   vec3 sky=mix(vec3(.064,.095,.11),vec3(.34,.42,.47),.15+.56*pane+.23*q.y);
   sky*=.67+.33*smoothstep(.0,.16,top-q.y);
   sky+=.1*(1.-smoothstep(.0,.012+aa,abs(q.x-.5)));
   if(pane>.94)sky=mix(sky,vec3(.72,.61,.43),.64);
   vec3 wall=col;
   if(style<.32)wall*=.96+.04*smoothstep(.03,.24,fract(uv.y*13.));
   wall*=1.-.12*smoothstep(.955,1.,q.y);
   wall*=1.-.14*step(a.x,.036)*step(base-.074,q.y)*step(q.y,base);
   wall=mix(wall,wall*1.18,frame);
   if(uv.y>=0.)wall=mix(wall,sky,window);
   if(style>.36&&style<.65){
    wall*=1.-.24*step(q.y,.095)*step(.9,uv.y);
    wall+=.082*step(.94,q.y);
   }
   if(style>.74&&uv.y>1.&&q.y<.39&&q.x>.09&&q.x<.91){
    float rail=1.-smoothstep(.04,.18,abs(fract(q.x*12.)-.5));
    wall=mix(wall,vec3(.18),max(rail*.46,step(.35,q.y)*.75));
    wall+=.09*step(q.y,.07);
   }
   if(shop&&q.y>.72&&q.y<.91)wall*=vec3(.6,.66,.7);
   wall*=1.-.15*step(h,.35);
   col=mix(wall,col,smoothstep(135.,430.,depth));
  }
  col*=shade*(.62+.38*smoothstep(-.12,.7,uv.y))*(.68+.32*smoothstep(0.,.54,h));
  col+=.028*(hash(floor(world.xz*11.)+floor(world.y*9.))-.5);
 }
 float fog=smoothstep(distanceToFocus*.94,distanceToFocus+haze,depth);
 gl_FragColor=vec4(mix(col,vec3(.65,.78,.83),fog*.97),1.);
}`

function footprints(r,tiles){
 const near=corridor(r,95,4),inner=corridor(r,65,2)
 const shapes=[],seen=new Set()
 for(const {x,z,m,layers} of tiles){
  const layer=layers.building
  if(!layer)continue
  for(let j=0;j<layer.length;j++){
   const f=layer.feature(j),p=f.properties
   if(p.hide_3d||p.indoor||p.brunnel==='tunnel')continue
   const geom=f.loadGeometry(),unit=m/f.extent
   for(const ring of geom)for(const q of ring){q.x=x+q.x*unit;q.y=z+q.y*unit}
   for(const poly of classifyRings(geom)){
    const ring=poly[0],n=ring.length-1
    if(n<3||n>600)continue
    let cx=0,cz=0
    for(let k=0;k<n;k++){cx+=ring[k].x;cz+=ring[k].y}
    cx/=n;cz/=n
    if(!near(cx,cz)||cx<x||cx>x+m||cz<z||cz>z+m)continue
    const id=key(Math.round(cx*4),Math.round(cz*4))+':'+p.render_height
    if(seen.has(id))continue
    seen.add(id)
    const priority=inner(cx,cz)?0:1
    if(priority&&shapes.length>23000)continue
    shapes.push({cx,cz,poly,h:+p.render_height,min:+p.render_min_height||0,priority})
   }
  }
 }
 return shapes.sort((a,b)=>a.priority-b.priority)
}

export function buildings(r,tiles,ground,scene,shared){
 if(!tiles.length)return null
 const groups=new Map(),meshes=[]
 function sector(x,z){
  const id=key(Math.floor(x/210),Math.floor(z/210))
  if(!groups.has(id))groups.set(id,{position:[],panel:[],light:[],anchor:[],indices:[]})
  return groups.get(id)
 }
 const uniforms={...shared,target:{value:new T.Vector3()},relief:{value:0}}
 const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:T.DoubleSide})
 let count=0,budget=540000
 for(const {cx,cz,poly,h,min} of footprints(r,tiles)){
  if(budget<=0||count>=18500)break
  const rings=poly.map(ring=>ring.slice(0,-1).map(p=>new T.Vector2(p.x,p.y)))
  const outer=rings[0],area=Math.abs(T.ShapeUtils.area(outer))
  if(area<8||min<0)continue
  const seed=rnd(cx*.71+cz*1.37),o=sector(cx,cz)
  const g=ground(cx,cz)
  let peak=g
  for(const q of outer)peak=Math.max(peak,ground(q.x,q.y))
  // Four metres is the usual unspecified height in these tiles.
  const height=h>0&&h!==4?clamp(h,2,475):area<45?3.3:area<135?5.7:area<370?7.7:10.2
  if(height<=min)continue
  const base=g+min,top=Math.max(g+height,peak+Math.min(height*.63,4))
  const levels=Math.max(1,Math.round((top-base)/3.22))
  const radius=Math.sqrt(area)*.5
  const vertex=(q,y,brightness,u=0,v=0,kind=-1)=>{
   const id=o.position.length/3
   o.position.push(q.x,y,q.y)
   o.anchor.push(cx,cz,top,radius)
   o.light.push(brightness,seed,ground(q.x,q.y))
   o.panel.push(u,v,top-y,kind)
   budget--;return id
  }
  for(const ring of rings){
   for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dz=b.y-a.y,len=Math.hypot(dx,dz)
    if(len<.03)continue
    const sun=.61+.46*Math.max(0,(-dz*.8-dx*.44)/len)
    const cols=Math.max(1,Math.round(len/(2.6+.76*seed))),win=len>2&&area>26?1:0
    const lo=min?base:Math.min(base,ground(a.x,a.y),ground(b.x,b.y))-1.7
    const v0=(lo-base)*levels/(top-base)
    const s=vertex(a,lo,sun,0,v0,win)
    vertex(a,top,sun,0,levels,win);vertex(b,top,sun,cols,levels,win);vertex(b,lo,sun,cols,v0,win)
    o.indices.push(s,s+1,s+2,s,s+2,s+3)
   }
  }
  // Gables only for compact, near-rectangular footprints. Preserve real courtyard holes.
  if(outer.length===4&&rings.length===1&&area>24&&area<385&&height<12&&area>.86*outer[0].distanceTo(outer[1])*outer[1].distanceTo(outer[2])){
   const [a,b,c,d]=outer[0].distanceTo(outer[1])<outer[1].distanceTo(outer[2])?outer:[outer[1],outer[2],outer[3],outer[0]]
   const e=a.clone().lerp(b,.5),f=c.clone().lerp(d,.5)
   const ridge=top+Math.min(3.4,a.distanceTo(b)*.26)
   for(const q of [a,d,f,f,e,a,b,c,f,f,e,b])o.indices.push(vertex(q,q===e||q===f?ridge:top,1))
   for(const q of [a,b,e,c,d,f])o.indices.push(vertex(q,q===e||q===f?ridge:top,.8,0,levels,0))
  }else{
   const faces=T.ShapeUtils.triangulateShape(outer,rings.slice(1))
   const ids=rings.flat().map(q=>vertex(q,top,1))
   for(const [a,b,c] of faces)o.indices.push(ids[a],ids[b],ids[c])
  }
  count++
 }
 for(const o of groups.values()){
  const geo=new T.BufferGeometry()
  for(const [name,n] of [['position',3],['anchor',4],['light',3],['panel',4]]){
   geo.setAttribute(name,new T.Float32BufferAttribute(o[name],n));o[name]=null
  }
  geo.setIndex(o.indices);o.indices=null
  geo.computeBoundingSphere()
  const mesh=new T.Mesh(geo,mat)
  mesh.visible=false;meshes.push(mesh);scene.add(mesh)
 }
 groups.clear()
 return {count,partial:tiles.partial||budget<=0||count>=18500,
  update(target,amount){
   uniforms.target.value.copy(target);uniforms.relief.value=amount
   for(const mesh of meshes){
    const sphere=mesh.geometry.boundingSphere
    mesh.visible=amount>.005&&sphere.center.distanceTo(target)<sphere.radius+530
   }
  },
  dispose(){for(const mesh of meshes)mesh.geometry.dispose();mat.dispose()}
 }
}

// During low passes, the route shares the terrain's depth buffer with the walls.
// Expand the strip in screen space so the route stays legible on small displays.
export function streetTrail(path,scene,length){
 const n=path.length-1,vertices=[],directions=[],coords=[],indices=[]
 for(let i=0;i<=n;i++){
  const p=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(i+1,n)]
  for(const side of [-1,1]){
   vertices.push(p.x,p.y+.095,p.z)
   directions.push(b.x-a.x,b.y-a.y,b.z-a.z)
   coords.push(i/n,side)
  }
  if(i<n){let j=i*2;indices.push(j,j+1,j+2,j+2,j+1,j+3)}
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
 g.setAttribute('direction',new T.Float32BufferAttribute(directions,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
 g.setIndex(indices)
 const u={resolution:{value:new T.Vector2()},progress:{value:0},distanceScale:{value:0},opacity:{value:0}}
 const material=new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
  vertexShader:`
   attribute vec3 direction;
   uniform vec2 resolution;
   varying vec2 track;
   void main(){
    vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
    vec4 d=projectionMatrix*modelViewMatrix*vec4(direction,0.);
    vec2 v=(d.xy*p.w-p.xy*d.w)*resolution;
    vec2 outward=vec2(-v.y,v.x)/max(length(v),.00001);
    p.xy+=outward*uv.y*.024*min(resolution.x,resolution.y)/resolution*p.w;
    track=uv; gl_Position=p;
   }`,
  fragmentShader:`
   varying vec2 track;
   uniform float progress,distanceScale,opacity;
   void main(){
    float along=track.x-progress,edge=abs(track.y);
    bool done=along<=.0;
    float fade=1.-smoothstep(1.15,3.1,abs(along)*distanceScale);
    float inside=1.-smoothstep(done?.47:.31,done?.62:.46,edge);
    vec3 c=mix(vec3(.036,.09,.108),done?vec3(.86,1.,.34):vec3(.97,.99,1.),inside);
    float strength=mix(.58,done?1.:.83,inside)*(1.-smoothstep(.72,1.,edge));
    gl_FragColor=vec4(c,strength*fade*opacity);
   }`})
 const mesh=new T.Mesh(g,material)
 mesh.visible=false;scene.add(mesh)
 return {update(w,h,f,range,opacity){
  mesh.visible=opacity>0;u.opacity.value=opacity;u.resolution.value.set(w,h)
  u.progress.value=f;u.distanceScale.value=length/range
 },dispose(){g.dispose();material.dispose()}}
}
