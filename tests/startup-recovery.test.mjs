import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import vm from 'node:vm'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const html=read('index.html')
const script=html.match(/<script id="bafm-boot-recovery">([\s\S]*?)<\/script>/)[1]
function harness(href,lang='ar'){
 const calls=[],root={childNodes:[],appendChild(n){this.childNodes.push(n)}}
 const doc={readyState:'complete',getElementById:id=>id==='root'?root:null,createElement:tag=>({tag,children:[],style:{},setAttribute(){},append(...n){this.children.push(...n)},addEventListener(){}})}
 let handler
 const loc={href,origin:new URL(href).origin,replace:url=>calls.push(url)}
 vm.runInNewContext(script,{URL,Date,document:doc,localStorage:{getItem:()=>lang},window:{location:loc,addEventListener:(type,fn)=>{if(type==='error')handler=fn}}})
 return {calls,root,fail:(src='/assets/index-stale.js',type='module')=>handler({target:{tagName:'SCRIPT',src,type}})}
}
test('stale startup module triggers one cache-busted retry preserving route and query',()=>{
 const h=harness('https://example.test/corrective?filter=open#details')
 h.fail()
 assert.equal(h.calls.length,1)
 const u=new URL(h.calls[0])
 assert.equal(u.pathname,'/corrective');assert.equal(u.searchParams.get('filter'),'open');assert.ok(u.searchParams.has('__bafm_reload'));assert.equal(u.hash,'#details')
})
test('second failure displays localized retry, not an infinite loop',()=>{
 const h=harness('https://example.test/corrective?__bafm_reload=1')
 h.fail();assert.equal(h.calls.length,0);assert.equal(h.root.childNodes[0].children[0].textContent,'تعذر تحميل البرنامج')
 const en=harness('https://example.test/corrective?__bafm_reload=1','en')
 en.fail();assert.equal(en.root.childNodes[0].children[0].textContent,'Unable to load the application')
})
test('unrelated script or active app never gets reloaded',()=>{
 const h=harness('https://example.test/corrective')
 h.fail('https://third-party.test/assets/index.js');h.fail('/assets/other.js','text/javascript')
 h.root.childNodes.push({});h.fail();assert.equal(h.calls.length,0)
})
test('SPA routing no longer rewrites assets; asset-specific 404 and revalidation are packaged',()=>{
 assert.doesNotMatch(read('public/_redirects'),/^\/\*\s+\/index\.html\s+200/m)
 assert.match(read('public/_headers'),/Cache-Control: no-cache, max-age=0, must-revalidate/)
 assert.ok(existsSync(new URL('../public/assets/404.html',import.meta.url)))
 assert.ok(!existsSync(new URL('../public/404.html',import.meta.url)))
})
