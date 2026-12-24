import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const source=await fs.readFile(new URL('../tools/build-releases.mjs',import.meta.url),'utf8');
const lib=source.includes('export async function buildSnapshot')?await import('../tools/build-releases.mjs'):{};
async function fixture(fn){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'ccx-modrinth-snapshot-'));
 try{
  await fs.mkdir(path.join(root,'assets/js/data'),{recursive:true});
  await fs.writeFile(path.join(root,'assets/js/data/site-config.js'),"window.COREX_SITE={releases:{project:'cjX62l2Z',slug:'coretoolsx'}};");
  await fs.mkdir(path.join(root,'assets/js/generated'),{recursive:true});
  await fn(root,path.join(root,'assets/js/generated/releases.js'));
 }finally{await fs.rm(root,{recursive:true,force:true});}
}
function response(body){return {ok:true,status:200,headers:new Headers(),json:async()=>body};}
test('snapshot builder is explicitly callable and does not execute on import',()=>assert.equal(typeof lib.buildSnapshot,'function'));
test('builds a public snapshot and leaves it byte-identical when content is unchanged',async()=>fixture(async(root,out)=>{
 const options={fetch:async()=>response([{project_id:'cjX62l2Z',id:'abC',version_number:'1.0',loaders:['paper'],status:'listed',version_type:'release',date_published:'2026-10-02T10:00:00Z',files:[{filename:'paper.jar'}]}]),now:()=>new Date('2026-10-02T10:00:00Z')};
 const first=await lib.buildSnapshot(root,options);assert.equal(first.changed,true);
 const bytes=await fs.readFile(out,'utf8');assert.match(bytes,/"schemaVersion": 1/);assert.match(bytes,/cjX62l2Z/);
 const second=await lib.buildSnapshot(root,{...options,now:()=>new Date('2026-10-03T10:00:00Z')});assert.equal(second.changed,false);assert.equal(await fs.readFile(out,'utf8'),bytes);
}));
test('network failure never overwrites the previously saved snapshot',async()=>fixture(async(root,out)=>{
 await fs.writeFile(out,'previous valid snapshot');
 await assert.rejects(lib.buildSnapshot(root,{fetch:async()=>{throw Error('offline');}}));
 await assert.rejects(lib.buildSnapshot(root,{fetch:async()=>response([])}));
 assert.equal(await fs.readFile(out,'utf8'),'previous valid snapshot');
}));
test('does not publish drafts, private author fields, rendered HTML or raw script closing tags',async()=>fixture(async(root,out)=>{
 const r={project_id:'cjX62l2Z',id:'abc123',version_number:'1.0',loaders:['paper'],name:'Release',changelog:'</script><script>bad()</script>',status:'listed',version_type:'release',date_published:'2026-10-02T10:00:00Z',files:[{filename:'paper.jar'}],author:{email:'secret@private.test'},changelogHtml:'<script>bad()</script>'};
 await lib.buildSnapshot(root,{fetch:async()=>response([r,{...r,status:'draft',version_number:'draft-tag'}])});
 const text=await fs.readFile(out,'utf8');assert.doesNotMatch(text,/secret@private|draft-tag|changelogHtml|<\/script>/);assert.match(text,/\\u003c/);
}));
