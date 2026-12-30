// Only fetch the photographs visible in the current map. Images stay in the browser.
import * as T from 'three'
import {clamp} from './track.js'
export function photoURL(key,z,x,y){
 return key?('https://api.maptiler.com/tiles/satellite-v2/'+z+'/'+x+'/'+y+'.jpg?key='+encodeURIComponent(key)):
 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/'+z+'/'+x+'/'+y+'.jpeg'
}
export async function image(src){
 const im=new Image();im.crossOrigin='anonymous';im.referrerPolicy='strict-origin';im.src=src
 let timer
 try{await Promise.race([im.decode(),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Tile timed out')),9000))]);return im}finally{clearTimeout(timer)}
}
export function layer(r,img,z,x,y){
 const m=r.scale/2**z
 return {img,rect:new T.Vector4((x-r.x*2**z)*m,(y-r.y*2**z)*m,img.width/256*m,img.height/256*m)}
}
export async function overview(r,key){
 const z=clamp(Math.floor(Math.log2(4*r.scale/r.span)),3,18),n=2**z
 const left=Math.round(r.x*n)-4,top=Math.round(r.y*n)-4
 const canvas=document.createElement('canvas');canvas.width=canvas.height=2048
 const c=canvas.getContext('2d')
 let j=0
 async function next(){
  while(j<64){
   const id=j++,i=id%8,k=id>>3
   try{
    const im=await image(photoURL(key,z,(left+i+n)%n,top+k))
    c.drawImage(im,i*256,k*256,256,256)
   }catch{j=64;throw Error('Satellite unavailable')}
  }
 }
 await nextTile()
 async function nextTile(){
  // Check access before starting additional requests.
  const img=await image(photoURL(key,z,(left+n)%n,top))
  c.drawImage(img,0,0,256,256);j=1
  await Promise.all(Array.from({length:6},next))
 }
 return layer(r,canvas,z,left,top)
}
// Moving 6 x 6 detail window. Reuse overlapping tiles when the view advances.
export function closeups(r,key){
 const standard=Math.round(Math.log2(r.scale/148))
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1536
 const ctx=canvas.getContext('2d'),tex=new T.CanvasTexture(canvas),rect=new T.Vector4(0,0,1,1)
 tex.flipY=false;tex.anisotropy=8
 const cache=new Map()
 let last='',pending=null,stopped=false,failures=0
 function update(p,low){
  const z=clamp(standard+(low?1:0),3,19),n=2**z,m=r.scale/n
  if(stopped||failures>=3)return
  const x=Math.round(r.x*n+p.X/m)-3,y=Math.round(r.y*n+p.Z/m)-3,k=z+' '+x+' '+y
  if(last===k)return
  if(pending)return pending.then(()=>update(p,low))
  const frames=[],queue=[]
  for(let i=0;i<6;i++)for(let j=0;j<6;j++){
   const a=(x+i+n)%n,b=y+j,id=z+' '+a+' '+b
   const img=cache.get(id)
   if(img){cache.delete(id);cache.set(id,img)}else queue.push({a,b,id})
   frames.push({i,j,id})
  }
  async function worker(){
   while(queue.length&&!stopped){
    const {a,b,id}=queue.shift()
    try{cache.set(id,await image(photoURL(key,z,a,b)))}catch{queue.length=0;failures++;return}
   }
  }
  pending=Promise.all(Array.from({length:6},worker)).then(()=>{
   if(stopped)return
   ctx.clearRect(0,0,1536,1536)
   for(const {i,j,id} of frames)if(cache.has(id))ctx.drawImage(cache.get(id),i*256,j*256,256,256)
   rect.copy(layer(r,canvas,z,x,y).rect)
   tex.needsUpdate=true;last=k
   while(cache.size>74)cache.delete(cache.keys().next().value)
  }).finally(()=>{pending=null})
  return pending
 }
 return {tex,rect,update,get loading(){return !!pending},dispose(){stopped=true;cache.clear();tex.dispose()}}
}
