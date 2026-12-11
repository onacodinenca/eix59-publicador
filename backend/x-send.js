// Transport only. Not connected to any Worker route or scheduled handler.
// The caller must durably claim each post before calling send, then record its outcome.
// An uncertain outcome must never be retried automatically.
import twitterText from 'twitter-text';
import {getXToken} from './x-oauth.js';
const {parseTweet}=twitterText;
const EXPECTED_ACCOUNT='4126577181';
const postID=v=>typeof v==='string'&&/^[0-9]{1,19}$/.test(v);
export async function prepareXSender(env,{tokenProvider=getXToken,fetcher=globalThis.fetch}={}){
 if(env.X_SEND_ENABLED!=='true')throw Error('x_sending_disabled');
 const token=await tokenProvider(env);
 const me=await fetcher('https://api.x.com/2/users/me',{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(15000)});
 if(!me.ok)throw Error('x_identity_http_'+me.status);
 const {data}=await me.json();
 if(data?.id!==EXPECTED_ACCOUNT||data?.username?.toLowerCase()!=='eix59')throw Error('x_wrong_account');
 const attempted=new Set();
 return async function send({claimID,text,replyTo=null}){
  if(typeof claimID!=='string'||!claimID||attempted.has(claimID))throw Error('x_claim_invalid_or_already_attempted');
  if(typeof text!=='string'||!parseTweet(text).valid||(replyTo!==null&&!postID(replyTo)))throw Error('x_invalid_post');
  attempted.add(claimID);
  const payload={text,...(replyTo===null?{}:{reply:{in_reply_to_tweet_id:replyTo}})};
  let response;
  try{
   response=await fetcher('https://api.x.com/2/tweets',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  }catch{return {outcome:'uncertain',error:'x_transport_error'}}
  if(response.status===201){
   try{const {data}=await response.json();if(postID(data?.id))return {outcome:'sent',x_post_id:data.id,x_post_url:'https://x.com/Eix59/status/'+data.id}}catch{}
   return {outcome:'uncertain',error:'x_missing_created_id'};
  }
  if([400,401,403,404,422,429].includes(response.status))return {outcome:'rejected',error:'x_http_'+response.status};
  return {outcome:'uncertain',error:'x_http_'+response.status};
 };
}
