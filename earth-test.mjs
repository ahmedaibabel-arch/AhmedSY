import assert from 'node:assert/strict'
import {citySample,route} from './track.js'
import {earthKML} from './earth.js'
import {woodland} from './trees.js'

const source=citySample()
source.demo=false
source.name='Private <activity>'
source.account='private@example.invalid'
for(const p of source.a)p.hr=167
const full=route(source),trim=route(source,200)
const points=xml=>xml.match(/<coordinates>([^<]+)<\/coordinates>/)[1].split('\n')
const raw=points(earthKML(full))
assert.ok(trim.d<full.d-399)
const phone=earthKML(trim)
assert.doesNotMatch(phone,/gx:|<when>|<TimeStamp>|<ExtendedData>|Private|@example|heart|<hr>/i)
assert.equal(points(phone).length,trim.a.length)
assert.ok(!phone.includes(raw[0])&&!phone.includes(raw.at(-1)))
assert.deepEqual(points(phone),raw.filter((_,i)=>full.a[i].d>=200&&full.a[i].d<=full.d-200))
assert.match(phone,/<altitudeMode>clampToGround<\/altitudeMode>/)
for(const level of [0,1,2]){
 const tour=earthKML(trim,{tour:true,level})
 assert.deepEqual(points(tour),points(phone))
 assert.match(tour,/<gx:Tour><name>Fly the run<\/name>/)
 assert.equal(tour.match(/<gx:FlyTo>/g).length,243)
 assert.doesNotMatch(tour,/NaN|Infinity|undefined|Private|@example|heart|<hr>|<when>/i)
 const views=[...tour.matchAll(/<LookAt><longitude>([^<]+)<\/longitude><latitude>([^<]+)<\/latitude>/g)]
 const coords=v=>v[1]+','+v[2]+',0'
 assert.equal(coords(views[0]),points(phone)[0])
 assert.equal(coords(views.at(-1)),points(phone).at(-1))
 assert.ok(tour.includes('<range>'+[115,240,510][level]+'.0</range>'))
}
const crossing=route({a:[{x:1-.00001,y:.6},{x:1+.00001,y:.6}]})
assert.deepEqual(points(earthKML(crossing)).map(x=>Number(x.split(',')[0])),[179.9964,-179.9964])
assert.throws(()=>earthKML(trim,{level:-1}))
assert.equal(woodland(trim,[]),null)
console.log('Earth route, three tour heights, privacy, trimming, longitude wrapping and no-tree fallback passed')
