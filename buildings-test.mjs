import assert from 'node:assert/strict'
import * as T from 'three'
import {buildings,streetTrail} from './buildings.js'
import {route,citySample} from './track.js'
const r=route(citySample()),scene=new T.Scene()
const ground=()=>3
assert.equal(buildings(r,[],ground,scene,{}),null)
function footprint(height,left,hidden=false){
 return {extent:1000,properties:{render_height:height,hide_3d:hidden},
  loadGeometry(){return [[[left,500],[left+19,500],[left+19,527],[left,527],[left,500]].map(([x,y])=>({x,y}))]}}
}
const features=[footprint(21,500),footprint(4,538),footprint(40,580,true),footprint(21,500)]
const tiles=[{x:-500,z:-500,m:1000,layers:{building:{length:features.length,feature:i=>features[i]}}}]
const blocks=buildings(r,tiles,ground,scene,{})
assert.equal(blocks.count,2)
const target=new T.Vector3()
blocks.update(target,1)
assert.ok(scene.children.some(mesh=>mesh.visible))
let max=-Infinity
for(const mesh of scene.children){
 const g=mesh.geometry
 const p=g.attributes.position
 for(let i=0;i<p.count;i++){
  assert.ok(Number.isFinite(p.getY(i)))
  max=Math.max(max,p.getY(i))
 }
 for(const index of g.index.array)assert.ok(index>=0&&index<p.count)
}
assert.equal(max,24)
blocks.update(target,0)
assert.ok(scene.children.every(mesh=>!mesh.visible))
const trail=streetTrail([target,new T.Vector3(10,0,3),new T.Vector3(21,1,7)],scene,22)
trail.update(1080,1920,.5,120,1)
const line=scene.children.at(-1)
assert.equal(line.geometry.index.count,12)
assert.equal(line.material.depthTest,true)
assert.equal(line.visible,true)
trail.dispose();blocks.dispose()
console.log('Verified mapped and estimated heights, duplicate suppression, flat view, missing data and route depth')
