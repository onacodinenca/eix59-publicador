import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareXSender} from './x-send.js';
const env={X_SEND_ENABLED:'true'};
function fixture(response,identity={id:'4126577181',username:'Eix59'}){
 const calls=[];
 const opts={tokenProvider:async()=> 'mock-token',fetcher:async(url,request)=>{
  calls.push({url,request});
  return url.endsWith('/users/me')?Response.json({data:identity}):response();
 }};
 return {calls,opts};
}
test('sending disabled before accessing X or token provider',async()=>{
 const opts={tokenProvider:()=>{throw Error('unexpected token access')},fetcher:()=>{throw Error('unexpected network')}};
 await assert.rejects(prepareXSender({},opts),/sending_disabled/);
});
test('wrong account cannot send',async()=>{
 const {calls,opts}=fixture(()=>{throw Error('unexpected post')},{id:'1',username:'other'});
 await assert.rejects(prepareXSender(env,opts),/wrong_account/);assert.equal(calls.length,1);
});
test('send exact text, attach previous post ID for reply, retain returned IDs',async()=>{
 let id=100;
 const {calls,opts}=fixture(()=>Response.json({data:{id:String(++id)}},{status:201}));
 const send=await prepareXSender(env,opts);
 const first=await send({claimID:'one',text:'Titular 1'});
 const second=await send({claimID:'two',text:'Titular 2',replyTo:first.x_post_id});
 assert.equal(first.outcome,'sent');assert.equal(second.x_post_id,'102');
 assert.deepEqual(JSON.parse(calls[1].request.body),{text:'Titular 1'});
 assert.deepEqual(JSON.parse(calls[2].request.body),{text:'Titular 2',reply:{in_reply_to_tweet_id:'101'}});
 assert.equal(calls[2].request.redirect,'manual');
 await assert.rejects(send({claimID:'one',text:'Titular 1'}),/already_attempted/);
 assert.equal(calls.length,3);
});
test('invalid length or reply rejected before posting',async()=>{
 const {calls,opts}=fixture(()=>{throw Error('unexpected post')});
 const send=await prepareXSender(env,opts);
 await assert.rejects(send({claimID:'one',text:'x'.repeat(300)}),/invalid_post/);
 await assert.rejects(send({claimID:'two',text:'hola',replyTo:'bad'}),/invalid_post/);
 assert.equal(calls.length,1);
});
test('timeout, server errors and missing IDs are uncertain; no automatic retry',async()=>{
 for(const reply of [()=>{throw Error('timeout')},()=>new Response(null,{status:503}),()=>Response.json({data:{}},{status:201})]){
  const {calls,opts}=fixture(reply);
  const send=await prepareXSender(env,opts);
  assert.equal((await send({claimID:'one',text:'hola'})).outcome,'uncertain');
  await assert.rejects(send({claimID:'one',text:'hola'}),/already_attempted/);
  assert.equal(calls.length,2);
 }
});
test('explicit 403 and 429 rejections are not success',async()=>{
 for(const status of [403,429]){
  const {opts}=fixture(()=>new Response(null,{status}));
  const send=await prepareXSender(env,opts);
  assert.deepEqual(await send({claimID:'one',text:'hola'}),{outcome:'rejected',error:'x_http_'+status});
 }
});
