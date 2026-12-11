import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
import {editorJS,threadJS} from './editor-portal.js';
const origin='https://eix59.example.com';
const actor={access:{getIdentity:async()=>({email:'editor@example.com'})}};
const date='2026-12-11';
const payload={heads:['Titular de prova'],breaks:[false],format:'single',editor:'Prova',time:'19:30',status:'draft',revision:0};
function req(path,opts){return new Request(origin+path,opts)}
function put(data=payload,headers={'Content-Type':'application/json','X-Eix59-Editor':'1','Sec-Fetch-Site':'same-origin'}){
 return req('/api/drafts/'+date,{method:'PUT',headers,body:JSON.stringify(data)})
}
test('private portal and scripts require identity and serve valid JavaScript',async()=>{
 for(const path of ['/','/portal','/portal/editor.js','/portal/thread.js']){
  assert.equal((await worker.fetch(req(path),{},{})).status,401);
  const r=await worker.fetch(req(path),{},actor);
  assert.equal(r.status,200);
  assert.equal(r.headers.get('Cache-Control'),'no-store');
 }
 const r=await worker.fetch(req('/'),{},actor);
 assert.match(await r.text(),/Desa l'esborrany compartit/);
 assert.doesNotThrow(()=>new Function(editorJS));
 assert.doesNotThrow(()=>new Function(threadJS));
});
test('draft write rejects missing custom header and cross-site calls',async()=>{
 assert.equal((await worker.fetch(put(payload,{'Content-Type':'application/json'}),{},actor)).status,403);
 assert.equal((await worker.fetch(put(payload,{'Content-Type':'application/json','X-Eix59-Editor':'1','Sec-Fetch-Site':'cross-site'}),{},actor)).status,403);
});
test('real scheduling remains disabled; invalid payload rejected',async()=>{
 assert.equal((await worker.fetch(put({...payload,status:'scheduled'}),{},actor)).status,409);
 assert.equal((await worker.fetch(put({...payload,heads:[]}),{},actor)).status,400);
});
test('draft write binds values and reports conflict without claiming save',async()=>{
 const statements=[];
 const env={DB:{prepare(sql){return {bind(...args){const s={sql,args};statements.push(s);return s}}},async batch(){return [{meta:{changes:1}},{meta:{changes:1}}]}}};
 const r=await worker.fetch(put(),env,actor);
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{saved:true,revision:1});
 assert.ok(statements[0].args.includes('editor@example.com'));
 assert.ok(statements[0].args.includes(JSON.stringify(payload.heads)));
 env.DB.batch=async()=>[{meta:{changes:0}},{meta:{changes:0}}];
 assert.equal((await worker.fetch(put(),env,actor)).status,409);
});
