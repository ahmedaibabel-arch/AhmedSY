import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs'
const types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',jpg:'image/jpeg',png:'image/png',woff2:'font/woff2',webmanifest:'application/manifest+json',txt:'text/plain'}
const assets={}
for(const name of readdirSync('public')){
 const type=types[name.split('.').pop()]
 if(type&&!name.startsWith('.'))assets['/'+name]=[type,readFileSync('public/'+name,'base64')]
}
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js',readFileSync('worker/index.js','utf8')+'\nconst assets='+JSON.stringify(assets)+';\n')
