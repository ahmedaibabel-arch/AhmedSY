import * as T from 'three'
import {clamp} from './track.js'

// Rasterize a temporary land-cover mask from the same tiles as the buildings.
// Black is excluded. The red channel distinguishes parkland from woodland.
function mask(tile,route,canvas){
 const {x,z,m,layers}=tile
 if(!layers.landcover)return null
 const size=clamp(Math.ceil(m/1.35),384,1536)
 canvas.width=canvas.height=size
 const ctx=canvas.getContext('2d',{willReadFrequently:true}),k=size/m
 ctx.setTransform(k,0,0,k,0,0)
 ctx.lineJoin=ctx.lineCap='round'
 const park=new Path2D(),forest=new Path2D()
 let hasCover=false
 function drawLayer(name){
  const layer=layers[name];if(!layer)return
  for(let j=0;j<layer.length;j++){
   const feature=layer.feature(j),p=feature.properties,kind=p.class
   const wood=kind==='wood'||kind==='forest'
   if(name==='landcover'&&!wood&&!['park','garden','village_green','scrub','orchard'].includes(p.subclass))continue
   if(name==='landuse'&&!['pitch','track','playground','parking','construction'].includes(kind))continue
   if(name==='transportation'&&p.brunnel==='tunnel')continue
   const path=new Path2D(),scale=m/feature.extent
   for(const ring of feature.loadGeometry()){
    for(let i=0;i<ring.length;i++){
     const u=ring[i].x*scale,v=ring[i].y*scale
     if(i)path.lineTo(u,v);else path.moveTo(u,v)
    }
    if(feature.type===3)path.closePath()
   }
   if(name==='landcover'){
    if(feature.type===3){(wood?forest:park).addPath(path);hasCover=true}
   }else{
    if(feature.type===3)ctx.fill(path,'evenodd')
    ctx.lineWidth=name==='transportation'?({motorway:22,trunk:18,primary:16,secondary:14,tertiary:12,minor:10,service:8,path:5}[kind]||8):4
    ctx.stroke(path)
   }
  }
 }
 drawLayer('landcover')
 if(!hasCover)return null
 ctx.fillStyle='#800000';ctx.fill(park,'evenodd')
 ctx.fillStyle='#ff0000';ctx.fill(forest,'evenodd')
 ctx.fillStyle=ctx.strokeStyle='#000'
 for(const name of ['water','waterway','landuse','transportation','building'])drawLayer(name)
 ctx.setTransform(k,0,0,k,-x*k,-z*k)
 ctx.lineWidth=11;ctx.stroke(route)
 const pixels=ctx.getImageData(0,0,size,size).data
 return (u,v)=>pixels[(Math.floor(v*k)*size+Math.floor(u*k))*4]
}
const hash=(x,z)=>{
 const v=Math.sin(x*91.255+z*17.129)*43758.545
 return v-Math.floor(v)
}
export function treeSites(r,tiles){
 const path=new Path2D(),cells=new Map(),canvas=document.createElement('canvas')
 const n=Math.min(14000,Math.ceil(r.d/6))
 const cell=60
 for(let i=0;i<=n;i++){
  const p=r.at(i/n)
  if(i===0)path.moveTo(p.X,p.Z);else path.lineTo(p.X,p.Z)
  const x=Math.floor(p.X/cell),z=Math.floor(p.Z/cell)
  for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){
   let d=a*a+b*b
   if(d>18)continue
   const id=(x+a)*100000+z+b
   if(!cells.has(id)||d<cells.get(id))cells.set(id,d)
  }
 }
 const out=[]
 for(const tile of tiles){
  const cover=mask(tile,path,canvas);if(!cover)continue
  const {x,z,m}=tile
  for(let a=0;a<m;a+=6.3)for(let b=0;b<m;b+=6.3){
   const u=a+hash(a+1,b)*5.6,v=b+hash(b+2,a)*5.6
   if(u>=m||v>=m)continue
   const value=cover(u,v)
   if(value<115)continue
   const X=x+u,Z=z+v,priority=cells.get(Math.floor(X/cell)*100000+Math.floor(Z/cell))
   if(priority==null)continue
   const wood=value>225
   if(hash(X,Z)>(wood?.83:.165))continue
   const seed=hash(Z,X)
   out.push({X,Z,wood,seed,score:priority+hash(X+12,Z)})
  }
 }
 canvas.width=canvas.height=1
 return out.sort((a,b)=>a.score-b.score).slice(0,13500)
}

// Build layers of sunlit leaf clusters once, reusing the cutout across crowns.
function leaves(){
 const n=128,pixels=new Uint8Array(n*n*4)
 for(let j=0;j<560;j++){
  const a=hash(j,4)*Math.PI*2,r=Math.sqrt(hash(j,18))*.84
  const u=Math.cos(a)*r,v=Math.sin(a)*r
  const cx=(u+1)*64,cy=(v+1)*64,rad=3+hash(j,2)*7
  const sun=.61+.49*hash(j,37)+v*.35-u*.19
  for(let y=Math.floor(cy-rad);y<=cy+rad;y++)for(let x=Math.floor(cx-rad);x<=cx+rad;x++){
   const dx=(x-cx)/rad,dy=(y-cy)/rad,fleck=hash(x,y)
   if(dx*dx+dy*dy>.5+fleck*.51)continue
   const i=4*(y*n+x)
   const l=(.47+.6*fleck+.3*dy-.16*dx)*sun
   pixels[i]=pixels[i+1]=pixels[i+2]=clamp(Math.round(l*224),28,255)
   pixels[i+3]=255
  }
 }
 const tex=new T.DataTexture(pixels,n,n)
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true
 return tex
}

const vs=`
attribute vec4 plant;
attribute vec3 variety;
attribute vec4 lobe;
uniform vec3 focus;
uniform float growth;
varying vec2 leafUV;
varying vec3 colour;
varying float dist;
void main(){
 vec2 ray=focus.xz-cameraPosition.xz;
 float t=clamp(dot(plant.xz-cameraPosition.xz,ray)/max(dot(ray,ray),1.),0.,1.);
 float gap=distance(plant.xz,cameraPosition.xz+ray*t);
 float clear=mix(cameraPosition.y,focus.y,t)-plant.y-plant.w;
 float keep=max(smoothstep(2.,6.,gap),smoothstep(-2.,3.,clear));
 float amount=growth*keep*(1.-smoothstep(156.,248.,distance(focus.xz,plant.xz)));
 if(amount<.012){gl_Position=vec4(2.,2.,2.,1.);return;}
 float h=plant.w*amount,r=variety.x*h;
 vec3 base=plant.xyz;
 vec3 offset=lobe.xyz;
 if(lobe.w<0.){
  vec3 p=base+position*vec3(.14,h,.14);
  leafUV=vec2(-1.);dist=distance(cameraPosition,p);
  colour=vec3(.224,.17,.128);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);return;
 }
 vec2 cs=vec2(cos(variety.y),sin(variety.y));
 offset.xz=mat2(cs.x,cs.y,-cs.y,cs.x)*offset.xz;
 float cone=step(.5,variety.z);
 float roll=sin(variety.y*15.+offset.y*160.);
 offset.y+=.066*roll;
 offset.xz*=mix(1.,1.26-offset.y,cone);
 vec3 center=base+offset*vec3(r,h,r);
 vec4 view=viewMatrix*vec4(center,1.);
 float width=lobe.w*(1.+.18*roll)*mix(1.,1.34-offset.y,cone);
 view.xy+=position.xy*r*width*vec2(1.,1.+cone*.37);
 gl_Position=projectionMatrix*view;
 vec3 tree=mix(vec3(.154,.343,.212),vec3(.438,.573,.269),fract(variety.y*17.));
 tree=mix(tree,vec3(.118,.305,.208),.63*cone);
 float light=.57+.69*offset.y-.33*offset.x+.19*offset.z;
 colour=tree*light;
 leafUV=uv; dist=length(view.xyz);
}`
const fs=`
uniform sampler2D leaves;
uniform float haze,distanceToFocus;
varying vec2 leafUV;
varying vec3 colour;
varying float dist;
void main(){
 vec4 c=leafUV.x<0.?vec4(1.):texture2D(leaves,leafUV);
 if(c.a<.53)discard;
 float fog=smoothstep(distanceToFocus*.94,distanceToFocus+haze,dist);
 gl_FragColor=vec4(mix(colour*(leafUV.x<0.?1.:max(.22,c.r*1.58-.075)),vec3(.65,.78,.83),fog*.97),1.);
}`
export function woodland(r,tiles,height,scene,shared){
 if(!tiles.length)return null
 const sites=treeSites(r,tiles)
 if(!sites.length)return null
 const geo=new T.InstancedBufferGeometry(),pos=[],uv=[],lobes=[],indices=[],plants=[],varieties=[]
 sites.forEach(({X,Z,wood,seed},i)=>{
  const y=height(X,Z),h=(wood?7.3:4.8)+seed*(wood?9.2:5.6)
  const cone=wood&&hash(X+4,Z)>.55
  plants.push(X,y,Z,h);varieties.push((cone?.205:.315)+hash(X,Z+7)*.065,seed*6.283,cone?1:0)
 })
 // Separate crown lobes in world space with a higher central crown.
 for(let i=0;i<8;i++){
  const angle=i*2.4,b=i*4
  const ring=i===7?0:.52,level=i===7?.86:.46+i*.054
  for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
   pos.push(x,y,0);uv.push((x+1)/2,(y+1)/2)
   lobes.push(Math.cos(angle)*ring,level,Math.sin(angle)*ring,i===7?.54:.63)
  }
  indices.push(b,b+1,b+2,b+2,b+1,b+3)
 }
 const start=pos.length/3
 for(let k=0;k<5;k++){
  const a=k*Math.PI*.4,b=start+k*2,c=start+((k+1)%5)*2
  for(const y of [-.065,.72]){
   const w=y<0?1:.42
   pos.push(w*Math.cos(a),y,w*Math.sin(a));uv.push(0,0);lobes.push(0,0,0,-1)
  }
  indices.push(b,b+1,c,c,b+1,c+1)
 }
 geo.setIndex(indices);geo.instanceCount=sites.length
 for(const [name,v,n] of [['position',pos,3],['uv',uv,2],['lobe',lobes,4]])geo.setAttribute(name,new T.Float32BufferAttribute(v,n))
 geo.setAttribute('plant',new T.InstancedBufferAttribute(new Float32Array(plants),4))
 geo.setAttribute('variety',new T.InstancedBufferAttribute(new Float32Array(varieties),3))
 const texture=leaves()
 const uniforms={haze:shared.haze,distanceToFocus:shared.distanceToFocus,focus:{value:new T.Vector3()},growth:{value:0},leaves:{value:texture}}
 const shader=new T.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:fs})
 const crowns=new T.Mesh(geo,shader)
 crowns.frustumCulled=false;crowns.visible=false
 scene.add(crowns)
 return {count:sites.length,update(target,amount){
  crowns.visible=amount>.012
  uniforms.focus.value.copy(target);uniforms.growth.value=amount
 },dispose(){geo.dispose();shader.dispose();texture.dispose();}}
}
