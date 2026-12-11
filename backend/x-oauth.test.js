import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {checkX,getXToken} from './x-oauth.js';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
function fixture(){
 const row={encrypted_tokens:null,refresh_lock:null};
 const db={withSession(){return this},prepare(sql){let args=[];return{
  bind(...v){args=v;return this},
  async first(){return {...row}},
  async run(){
   let changed=0;
   if(sql.includes('SET refresh_lock=?')){
    if(row.refresh_lock===null&&row.encrypted_tokens===args[2]){row.refresh_lock=args[0];changed=1}
   }else if(sql.includes('SET encrypted_tokens=?')){
    if(row.refresh_lock===args[2]){row.encrypted_tokens=args[0];row.refresh_lock=null;changed=1}
   }else throw new Error('Unexpected SQL');
   return {meta:{changes:changed}};
  }
 }}};
 return {row,env:{DB:db,X_CLIENT_ID:'test-client',X_CLIENT_SECRET:'test-secret',X_INITIAL_REFRESH_TOKEN:'test-initial'}};
}
const token=(n=1)=>Response.json({access_token:'access-'+n,refresh_token:'refresh-'+n,expires_in:7200,scope:'tweet.read tweet.write users.read offline.access'});
test('rotate once, persist encrypted, reuse access, rotate using latest refresh',async()=>{
 const {env,row}=fixture(),original=globalThis.fetch;let count=0;
 globalThis.fetch=async(url,opts)=>{
  assert.equal(url,'https://api.x.com/2/oauth2/token');assert.equal(opts.redirect,'manual');count++;
  assert.equal(opts.body.get('refresh_token'),count===1?'test-initial':'refresh-1');
  return token(count);
 };
 try{
  assert.equal(await getXToken(env),'access-1');
  assert.ok(row.encrypted_tokens);assert.ok(!row.encrypted_tokens.includes('refresh-1'));
  assert.equal(row.refresh_lock,null);
  assert.equal(await getXToken(env),'access-1');assert.equal(count,1);
  assert.equal(await getXToken(env,{force:true}),'access-2');assert.equal(count,2);
 }finally{globalThis.fetch=original}
});
test('concurrent renewal makes exactly one remote request',async()=>{
 const {env}=fixture(),original=globalThis.fetch;let count=0;
 globalThis.fetch=async()=>{count++;await new Promise(r=>setTimeout(r,30));return token()};
 try{const results=await Promise.allSettled([getXToken(env),getXToken(env)]);assert.equal(count,1);assert.equal(results.filter(x=>x.status==='fulfilled').length,1)}finally{globalThis.fetch=original}
});
test('uncertain renewal remains locked without retrying original token',async()=>{
 const {env,row}=fixture(),original=globalThis.fetch;let count=0;
 globalThis.fetch=async()=>{count++;throw Error('timeout')};
 try{
  await assert.rejects(getXToken(env),/uncertain/);
  assert.ok(row.refresh_lock);
  await assert.rejects(getXToken(env),/locked/);
  assert.equal(count,1);
 }finally{globalThis.fetch=original}
});
test('identity check never posts and verifies Eix59, no tokens in output',async()=>{
 const {env}=fixture(),original=globalThis.fetch;let calls=[];
 globalThis.fetch=async(url,opts)=>{calls.push(url);return url.endsWith('/oauth2/token')?token():Response.json({data:{id:'123',username:'Eix59'}})};
 try{
  const result=await checkX(env);
  assert.equal(result.body.ok,true);assert.equal(result.body.scope_verified,true);
  assert.equal(result.body.published,false);assert.equal(result.status,200);
  assert.deepEqual(calls,['https://api.x.com/2/oauth2/token','https://api.x.com/2/users/me']);
  assert.ok(!JSON.stringify(result).includes('access-1'));
 }finally{globalThis.fetch=original}
});
test('wrong account is rejected',async()=>{
 const {env}=fixture(),original=globalThis.fetch;
 globalThis.fetch=async(url)=>url.endsWith('/oauth2/token')?token():Response.json({data:{id:'456',username:'other'}});
 try{const result=await checkX(env);assert.equal(result.body.ok,false);assert.equal(result.body.error,'x_wrong_account');assert.equal(result.status,409)}finally{globalThis.fetch=original}
});

test('redirect response is rejected without following or unlocking',async()=>{
 const {env,row}=fixture(),original=globalThis.fetch;let count=0;
 globalThis.fetch=async(url,opts)=>{count++;assert.equal(opts.redirect,'manual');return new Response(null,{status:307,headers:{Location:'https://example.invalid/'}})};
 try{await assert.rejects(getXToken(env),/x_refresh_http_307/);assert.equal(count,1);assert.ok(row.refresh_lock)}finally{globalThis.fetch=original}
});
