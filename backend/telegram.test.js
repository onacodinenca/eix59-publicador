import test from 'node:test';
import assert from 'node:assert/strict';
import {telegramTest} from './telegram.js';
const env={TELEGRAM_BOT_TOKEN:'123:fake_test_only',TELEGRAM_TEST_CHAT_ID:'-12345'};
test('missing configuration does not send',async()=>{
 assert.equal((await telegramTest({},()=>{throw Error('unexpected network')})).error,'telegram_test_not_configured');
});
test('one explicit quiet message to configured group',async()=>{
 let count=0;
 const r=await telegramTest(env,async(url,options)=>{
  count++;assert.equal(new URL(url).hostname,'api.telegram.org');
  assert.equal(options.method,'POST');assert.equal(options.redirect,'manual');
  const body=JSON.parse(options.body);assert.equal(body.chat_id,'-12345');assert.equal(body.disable_notification,true);
  return Response.json({ok:true,result:{message_id:123}});
 });
 assert.equal(count,1);assert.deepEqual(r,{ok:true,message_id:123});
});
test('uncertain result is not retried and token is not returned',async()=>{
 let count=0;const r=await telegramTest(env,async()=>{count++;throw Error('mock token in exception')});
 assert.equal(count,1);assert.equal(r.ok,false);assert.equal(r.error,'telegram_delivery_uncertain_do_not_retry_automatically');
});
