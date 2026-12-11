// Manual pilot pairing. Never expose bot token, updates or private chat IDs.
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const usernameOK=s=>typeof s==='string'&&/^[a-z0-9_]{5,32}$/.test(s);
const codeOK=s=>typeof s==='string'&&/^link_[a-f0-9]{32}$/.test(s);
async function api(env,method,body,fetcher){
 if(!env.TELEGRAM_BOT_TOKEN)throw Error('Bot no configurat');
 let r,b;
 try{r=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});b=await r.json()}catch{throw Error('No es pot consultar Telegram')}
 if(!r.ok||!b.ok)throw Error('Telegram HTTP '+r.status);
 return b.result;
}
export function inspectPrivateChat(updates,username,code,created,expires){
 const ids=new Set();
 let codeSeen=false,privateSeen=false,nameSeen=false,timeSeen=false,plainStart=false;
 for(const u of updates){
  const m=u.message;
  if(!m)continue;
  const privateUser=m.chat?.type==='private'&&m.from?.is_bot===false;
  const sameName=m.from?.username?.toLowerCase()===username;
  const within=Number.isFinite(m.date)&&m.date>=created&&m.date<=expires;
  if(privateUser&&sameName&&within&&typeof m.text==='string'&&/^\/start(?:@[a-zA-Z0-9_]+)?\s*$/.test(m.text))plainStart=true;
  const match=typeof m.text==='string'&&/^\/start(?:@[a-zA-Z0-9_]+)?\s+(link_[a-f0-9]{32})\s*$/.exec(m.text);
  if(!match||match[1]!==code)continue;
  codeSeen=true;
  if(!privateUser)continue;
  privateSeen=true;
  if(!sameName)continue;
  nameSeen=true;
  if(!within)continue;
  timeSeen=true;
  if(Number.isSafeInteger(m.chat.id)&&m.chat.id>0&&m.chat.id===m.from.id)ids.add(String(m.chat.id));
 }
 const reason=ids.size>1?'ambiguous':ids.size===1?'matched':updates.length>=100?'queue_full':!codeSeen?(plainStart?'missing_code':'code_not_received'):!privateSeen?'not_private':!nameSeen?'username_mismatch':!timeSeen?'outside_window':'invalid_chat';
 return {chat:ids.size===1?[...ids][0]:null,reason};
}
export function findPrivateChat(updates,username,code,created,expires){
 return inspectPrivateChat(updates,username,code,created,expires).chat;
}
export async function beginLink(env,actor,username,fetcher=globalThis.fetch){
 if(!usernameOK(username))throw Error('Usuari incorrecte');
 const db=env.DB.withSession('first-primary'),id='tg:'+username;
 const editor=await db.prepare("SELECT name,telegram_chat_id FROM editors WHERE id=? AND active=1").bind(id).first();
 if(!editor)throw Error('Usuari no trobat al calendari');
 if(editor.telegram_chat_id)return {linked:true};
 const bot=await api(env,'getMe',{},fetcher);
 if(!bot.is_bot||!usernameOK(bot.username?.toLowerCase()))throw Error('Bot incorrecte');
 const code='link_'+crypto.randomUUID().replaceAll('-',''),now=Math.floor(Date.now()/1000);
 await db.prepare("INSERT INTO telegram_link_requests(editor_id,actor,code_hash,created_at,expires_at) VALUES(?,?,?,?,?) ON CONFLICT(editor_id) DO UPDATE SET actor=excluded.actor,code_hash=excluded.code_hash,created_at=excluded.created_at,expires_at=excluded.expires_at").bind(id,actor,await hash(code),now,now+600).run();
 return {linked:false,code,bot_url:'https://t.me/'+bot.username+'?start='+code,expires_in:600};
}
export async function finishLink(env,actor,username,code,fetcher=globalThis.fetch){
 if(!usernameOK(username)||!codeOK(code))throw Error('Dades incorrectes');
 const db=env.DB.withSession('first-primary'),id='tg:'+username,codeHash=await hash(code),now=Math.floor(Date.now()/1000);
 const req=await db.prepare("SELECT created_at,expires_at FROM telegram_link_requests WHERE editor_id=? AND actor=? AND code_hash=? AND expires_at>=?").bind(id,actor,codeHash,now).first();
 if(!req)throw Error('Codi caducat o substituït. Genera’n un de nou.');
 // Do not acknowledge/discard other updates. This is a manual pilot, not a polling daemon.
 const updates=await api(env,'getUpdates',{limit:100,timeout:0,allowed_updates:['message']},fetcher);
 if(!Array.isArray(updates))throw Error('Resposta Telegram incorrecta');
 const {chat,reason}=inspectPrivateChat(updates,username,code,req.created_at,req.expires_at);
 if(!chat)return {linked:false,pending:true,reason};
 const result=await db.batch([
  db.prepare("UPDATE editors SET telegram_chat_id=? WHERE id=? AND active=1 AND telegram_chat_id IS NULL AND NOT EXISTS(SELECT 1 FROM editors WHERE telegram_chat_id=? AND id<>?) AND EXISTS(SELECT 1 FROM telegram_link_requests WHERE editor_id=? AND actor=? AND code_hash=? AND expires_at>=?)").bind(chat,id,chat,id,id,actor,codeHash,Math.floor(Date.now()/1000)),
  db.prepare("DELETE FROM telegram_link_requests WHERE editor_id=? AND actor=? AND code_hash=? AND EXISTS(SELECT 1 FROM editors WHERE id=? AND telegram_chat_id=?)").bind(id,actor,codeHash,id,chat)
 ]);
 if(result[0].meta.changes!==1)throw Error('No s’ha pogut vincular: revisa si ja existeix una vinculació.');
 return {linked:true};
}
