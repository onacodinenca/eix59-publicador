// X OAuth: encrypted persistent credentials, atomic non-expiring refresh lock.
// No token is ever returned to the browser or written to event logs.
const enc=new TextEncoder(), dec=new TextDecoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
class XError extends Error {constructor(code,status=502){super(code);this.code=code;this.status=status;}}
async function key(env){
 const base=await crypto.subtle.importKey('raw',enc.encode(env.X_CLIENT_SECRET),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('eix59-publicador/v1'),info:enc.encode('x-oauth-state')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(env,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env),enc.encode(JSON.stringify(value)));
 return b64(iv)+'.'+b64(cipher);
}
async function unseal(env,value){
 const [iv,cipher]=value.split('.');
 return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},await key(env),unb64(cipher))));
}
function credentials(env){
 if(!env.X_CLIENT_ID||!env.X_CLIENT_SECRET||!env.X_INITIAL_REFRESH_TOKEN)throw new XError('x_secrets_missing',503);
}
async function readState(db){
 const row=await db.prepare('SELECT encrypted_tokens,refresh_lock FROM x_oauth_state WHERE id=1').first();
 if(!row)throw new XError('x_migration_missing',503);
 return row;
}
const formPart=s=>new URLSearchParams({v:s}).toString().slice(2);
export async function getXToken(env,{force=false}={}){
 credentials(env);
 const db=env.DB.withSession('first-primary');
 let row=await readState(db);
 if(row.refresh_lock)throw new XError('x_refresh_locked_review_required',409);
 let previous=null;
 if(row.encrypted_tokens){
  try{previous=await unseal(env,row.encrypted_tokens)}catch{throw new XError('x_token_decryption_failed_reauthorization_required',409)}
 }
 if(!force&&previous&&previous.expires_at>Date.now()+120000)return previous.access_token;
 const refresh=previous?.refresh_token||env.X_INITIAL_REFRESH_TOKEN;
 const lock=crypto.randomUUID();
 // Compare the entire old encrypted value as well as the lock to prevent stale reads.
 const claimed=await db.prepare('UPDATE x_oauth_state SET refresh_lock=?,locked_at=? WHERE id=1 AND refresh_lock IS NULL AND encrypted_tokens IS ?').bind(lock,new Date().toISOString(),row.encrypted_tokens).run();
 if(claimed.meta.changes!==1)throw new XError('x_refresh_concurrent_retry_later',409);
 // From this point, a network failure or crash could have consumed the old token.
 // Never automatically clear the lock or fall back to the original token.
 let response;
 try{
  response=await fetch('https://api.x.com/2/oauth2/token',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Basic '+btoa(formPart(env.X_CLIENT_ID)+':'+formPart(env.X_CLIENT_SECRET)),'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh})
  });
 }catch{throw new XError('x_refresh_outcome_uncertain_review_required',502)}
 if(!response.ok)throw new XError('x_refresh_http_'+response.status+'_review_required',502);
 let token;
 try{token=await response.json()}catch{throw new XError('x_refresh_invalid_response_review_required',502)}
 if(typeof token.access_token!=='string'||!token.access_token||typeof token.refresh_token!=='string'||!token.refresh_token||!Number.isFinite(token.expires_in)||token.expires_in<=0)throw new XError('x_refresh_incomplete_response_review_required',502);
 const scope=typeof token.scope==='string'?token.scope:previous?.scope||null;
 const next={access_token:token.access_token,refresh_token:token.refresh_token,expires_at:Date.now()+token.expires_in*1000,scope};
 const encrypted=await seal(env,next);
 const saved=await db.prepare('UPDATE x_oauth_state SET encrypted_tokens=?,refresh_lock=NULL,locked_at=NULL,updated_at=? WHERE id=1 AND refresh_lock=?').bind(encrypted,new Date().toISOString(),lock).run();
 if(saved.meta.changes!==1)throw new XError('x_refresh_persistence_uncertain_review_required',502);
 return next.access_token;
}
export async function checkX(env){
 try{
  const access=await getXToken(env);
  const response=await fetch('https://api.x.com/2/users/me',{headers:{Authorization:'Bearer '+access},redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(!response.ok)return {status:502,body:{ok:false,error:'x_identity_http_'+response.status,published:false}};
  const {data}=await response.json();
  if(typeof data?.username!=='string'||!data.id)return {status:502,body:{ok:false,error:'x_identity_invalid_response',published:false}};
  const correct=data.username.toLowerCase()==='eix59';
  const row=await readState(env.DB.withSession('first-primary'));
  const tokens=await unseal(env,row.encrypted_tokens);
  const scopes=tokens.scope?.split(/\s+/)||[];
  const required=['tweet.read','tweet.write','users.read','offline.access'];
  const scopeVerified=!!tokens.scope&&required.every(s=>scopes.includes(s));
  return {status:correct?200:409,body:{ok:correct,username:data.username,account_id:data.id,scope_verified:scopeVerified,published:false, ...(!correct?{error:'x_wrong_account'}:{})}};
 }catch(e){return {status:e instanceof XError?e.status:502,body:{ok:false,error:e instanceof XError?e.code:'x_connection_or_storage_error',published:false}};}
}
