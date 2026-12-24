'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../assets/js/core/modrinth-releases.js');
const config = {project:'cjX62l2Z',slug:'coretoolsx',cacheMinutes:15};
function release(version='2026.1.0', options={}) {
  return {id:'abc123',project_id:config.project,status:'listed',version_number:version,version_type:'release',
    date_published:'2026-10-02T09:00:00Z',changelog:'**Fixed** configuration',loaders:['paper'],
    files:[{filename:'paper.jar',size:1024,url:'https://cdn.modrinth.com/x.jar',hashes:{sha512:'a'.repeat(128)}}],...options};
}
function snapshot(){return api.makeSnapshot([release()],config,'2026-10-02T08:00:00Z');}
function normalize(...records){return api.normalizeReleases(records,config).releases;}
test('same version on two loaders has distinct Modrinth pages and one shared changelog',()=>{
  const results=normalize(release(),release(undefined,{id:'DEF456',loaders:['velocity']}));
  assert.equal(results.length,1);
  const [r]=results;
  assert.equal(r.paper.path,'https://modrinth.com/plugin/coretoolsx/version/abc123');
  assert.equal(r.velocity.path,'https://modrinth.com/plugin/coretoolsx/version/DEF456');
  assert.equal(r.paper.sha512,'a'.repeat(128));
  assert.equal(r.changelogHtml.match(/Fixed/g).length,1);
  assert.doesNotMatch(JSON.stringify(snapshot()),/cdn.modrinth/);
});
test('distinct notes are escaped and preserved for both loaders',()=>{
  const [r]=normalize(release(),release(undefined,{id:'def',loaders:['velocity'],changelog:'<script>unsafe</script>'}));
  assert.match(r.changelogHtml,/Paper.*Fixed.*Velocity.*unsafe/s);
  assert.doesNotMatch(r.changelogHtml,/<script>/);
});
test('rejects foreign, hidden, invalid and unsupported versions',()=>{
  for(const opts of [{project_id:'other'},{status:'draft'},{status:'unlisted'},{id:'../bad'},{loaders:['forge']},{files:[]}])
    assert.deepEqual(normalize(release(undefined,opts)),[]);
});
test('a single loader has no invented second download',()=>{
  const [r]=normalize(release(undefined,{version_type:'beta'}));
  assert.equal(r.channel,'beta');assert.equal(r.velocity,undefined);
});
test('refresh reads public project metadata without credentials',async()=>{
  await api.fetchAll(config,async(url,o)=>{
    assert.equal(url,'https://api.modrinth.com/v2/project/cjX62l2Z/version');
    assert.equal(o.credentials,'omit');assert.equal(o.headers.Authorization,undefined);return response([release()]);
  });
});
test('invalid API data preserves the last good version',async()=>{
  const c=api.createClient(config,{snapshot:snapshot(),fetch:async()=>response([{}])});
  await c.load();assert.equal(c.getState().error.kind,'response');assert.equal(c.getState().releases.length,1);
});
function response(body, headers={}, status=200) { return {ok:status>=200&&status<300,status,headers:new Headers(headers),json:async()=>body}; }
function storage() {const m = new Map(); return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
test('starts from the matching snapshot and deduplicates concurrent network requests',async()=>{
  let requests=0,resolve;
  const c=api.createClient(config,{snapshot:snapshot(),storage:storage(),fetch:()=>{requests++;return new Promise(r=>{resolve=r;});}});
  assert.equal(c.getState().releases.length,1);
  const first=c.load(),second=c.load();assert.equal(requests,1);resolve(response([release('v2026.4.0')]));await Promise.all([first,second]);
  assert.equal(c.getState().source,'live');assert.equal(c.getState().releases[0].version,'v2026.4.0');
});
test('cache serves repeated visits; an empty response preserves the last good catalog',async()=>{
  const store=storage();let calls=0;const now=Date.parse('2026-10-02T10:00:00Z');
  const c=api.createClient(config,{snapshot:snapshot(),storage:store,now:()=>now,fetch:async()=>{calls++;return response([release()]);}});
  await c.load();await c.load();assert.equal(calls,1);
  const next=api.createClient(config,{snapshot:snapshot(),storage:store,now:()=>now,fetch:async()=>{calls++;return response([]);}});
  await next.load();assert.equal(calls,1);assert.equal(next.getState().source,'cache');
  await next.load({force:true});assert.equal(next.getState().releases.length,1);assert.equal(calls,2);
});
test('missing/corrupt/blocked storage and offline fetch errors do not break rendering',async()=>{
  for(const store of [{getItem:()=>'{broken',setItem:()=>{}},{getItem:()=>{throw Error('blocked');},setItem:()=>{throw Error('blocked');}}]){
    const c=api.createClient(config,{snapshot:snapshot(),storage:store,fetch:async()=>{throw Error('offline');}});
    await c.load();assert.equal(c.getState().source,'snapshot');assert.equal(c.getState().releases.length,1);assert.equal(c.getState().status,'error');
  }
});
test('project identity isolates snapshots and caches',()=>{
  const c=api.createClient({...config,project:'Another1'},{snapshot:snapshot(),storage:storage()});
  assert.equal(c.getState().releases.length,0);
});
test('rate-limit state survives reload without a misleading perpetual loading state',async()=>{
 const store=storage(),now=()=>Date.parse('2026-10-02T10:00:00Z');let calls=0;
 const opts={snapshot:snapshot(),storage:store,now,fetch:async()=>{calls++;return response({}, {'retry-after':'120'},429);}};
 const first=api.createClient(config,opts);await first.load();
 const second=api.createClient(config,opts);await second.load();
 assert.equal(calls,1);assert.equal(second.getState().status,'error');assert.equal(second.getState().error.kind,'rateLimit');
});
test('aborts timed-out HTTP requests without clearing cached data',async()=>{
 const c=api.createClient({...config,requestTimeoutMs:50},{snapshot:snapshot(),storage:storage(),fetch:(_u,o)=>new Promise((_resolve,reject)=>{
  o.signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})));
 })});
 await c.load();assert.equal(c.getState().error.kind,'timeout');assert.equal(c.getState().releases.length,1);
});
test('after a reload and outage the latest successful live data takes priority over older bundled data',async()=>{
  const store=storage(), start=Date.parse('2026-10-02T10:00:00Z');
  const first=api.createClient(config,{storage:store,snapshot:snapshot(),now:()=>start,fetch:async()=>response([release('2026.4.0')])});
  await first.load();
  const next=api.createClient(config,{storage:store,snapshot:snapshot(),now:()=>start+3600000,fetch:async()=>response({}, {},503)});
  await next.load();
  assert.equal(next.getState().status,'error');
  assert.equal(next.getState().source,'cache');
  assert.equal(next.getState().releases[0].version,'2026.4.0');
});

test('a partial response cannot replace the last complete catalog',async()=>{
  const c=api.createClient(config,{snapshot:snapshot(),fetch:async()=>response([release('2027.2.0'),release('2027.1.0',{files:[]})])});
  await c.load();
  assert.equal(c.getState().error.kind,'response');
  assert.equal(c.getState().source,'snapshot');
  assert.equal(c.getState().releases[0].version,'2026.1.0');
});

test('the bundled versions belong to this plugin and carry no binary URLs',()=>{
  const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
  const context=vm.createContext({window:{}});
  for(const file of ['data/site-config','generated/releases']){
    const source=fs.readFileSync(path.join(__dirname,'..','assets','js',file+'.js'),'utf8');
    vm.runInContext(source,context);
  }
  const {COREX_SITE:site,COREX_RELEASES:bundle}=context.window;
  assert.equal(site.releases.project,config.project);
  assert.equal(site.links.modrinth,api.projectURL(config));
  assert.equal(bundle.provider,'modrinth');
  assert.equal(bundle.project,config.project);
  assert.ok(bundle.releases.length);
  assert.doesNotMatch(JSON.stringify(bundle),/cdn\.modrinth\.com|github\.com\/[^" ]+\/releases\/download/i);
  for(const row of bundle.releases){
    const [item]=normalize(row);
    assert.equal(item.version,row.version_number);
    assert.equal(item.paper.path,site.links.modrinth+'/version/'+row.id);
    assert.ok(!item.velocity);
    assert.ok(!row.changelog || item.changelogHtml);
  }
});
