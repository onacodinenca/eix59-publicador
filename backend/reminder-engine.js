// Production reminder delivery. No automatic retry of any claimed message.
import {reminderPlan} from './calendar.js';
const validChat=(s,group)=>typeof s==='string'&&(group?/^-?[1-9]\d{0,15}$/.test(s)&&s.startsWith('-'):/^[1-9]\d{0,15}$/.test(s));
export async function sendReminder(token,chat,text,fetcher=globalThis.fetch){
 try{
  const r=await fetcher('https://api.telegram.org/bot'+token+'/sendMessage',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({chat_id:chat,text,link_preview_options:{is_disabled:true}})
  });
  const body=await r.json().catch(()=>null);
  if(r.ok&&body?.ok===true&&Number.isSafeInteger(body.result?.message_id)&&body.result.message_id>0)return {status:'sent',message_id:String(body.result.message_id)};
  if([400,401,403,404,429].includes(r.status)&&body?.ok===false)return {status:'failed'};
 }catch{}
 return {status:'uncertain'};
}
export async function deliverReminders(env,{date,time},{send=sendReminder}={}){
 if(env.EIX59_CRON_ENABLED!=='true'||env.EIX59_LIVE_ENABLED!=='true'||env.TELEGRAM_REMINDERS_ENABLED!=='true')return [];
 const token=env.TELEGRAM_BOT_TOKEN;
 if(typeof token!=='string'||!/^\d+:[A-Za-z0-9_-]+$/.test(token))return [{outcome:'bot_not_configured'}];
 const db=env.DB.withSession('first-primary');
 const shift=await db.prepare("SELECT e.id,e.name,e.telegram_chat_id FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE s.edition_date=? AND e.active=1").bind(date).first();
 if(!shift)return [];
 const draft=await db.prepare('SELECT status FROM drafts WHERE edition_date=?').bind(date).first();
 const published=await db.prepare("SELECT id FROM publications WHERE edition_date=? AND status='published' LIMIT 1").bind(date).first();
 const delivered=await db.prepare('SELECT kind FROM reminder_deliveries WHERE edition_date=?').bind(date).all();
 const plan=reminderPlan({date,time,shift:{name:shift.name,linked:validChat(shift.telegram_chat_id,false)},draftStatus:draft?.status,published:!!published,delivered:delivered.results.map(r=>r.kind)});
 const results=[];
 for(const m of plan){
  const group=m.destination==='group',chat=group?env.TELEGRAM_ALERT_CHAT_ID:shift.telegram_chat_id;
  if(!validChat(chat,group)){results.push({kind:m.kind,outcome:'destination_not_configured'});continue}
  // Atomic claim rechecks current editor, chat and publication state. No raw chat IDs in audit rows.
  const claim=await db.prepare("INSERT INTO reminder_deliveries(edition_date,kind,destination,status,created_at) SELECT ?,?,?,'pending',? WHERE EXISTS(SELECT 1 FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE s.edition_date=? AND e.active=1 AND e.id=? AND e.name=? AND (?=1 OR e.telegram_chat_id=?)) AND NOT EXISTS(SELECT 1 FROM publications WHERE edition_date=? AND status='published') AND NOT EXISTS(SELECT 1 FROM drafts WHERE edition_date=? AND (status='published' OR (?=0 AND status IN ('scheduled','processing','uncertain')))) ON CONFLICT(edition_date,kind) DO NOTHING").bind(date,m.kind,m.destination,new Date().toISOString(),date,shift.id,shift.name,group?1:0,group?'':chat,date,date,group?1:0).run();
  if(claim.meta.changes!==1){results.push({kind:m.kind,outcome:'already_claimed_or_changed'});continue}
  let result;
  try{result=await send(token,chat,m.text)}catch{result={status:'uncertain'}}
  const status=['sent','failed','uncertain'].includes(result?.status)?result.status:'uncertain';
  const safeStatus=status==='sent'&&!/^[1-9]\d*$/.test(result.message_id||'')?'uncertain':status;
  const now=new Date().toISOString();
  await db.batch([
   db.prepare("UPDATE reminder_deliveries SET status=?,sent_at=?,telegram_message_id=? WHERE edition_date=? AND kind=? AND status='pending'").bind(safeStatus,safeStatus==='sent'?now:null,safeStatus==='sent'?result.message_id:null,date,m.kind),
   db.prepare("INSERT INTO event_log(id,edition_date,actor,source,level,action,message,created_at) VALUES(?,?,'Programador','Telegram',?,?,?,?)").bind(crypto.randomUUID(),date,safeStatus==='sent'?'info':'warning','reminder_'+m.kind,m.kind+': '+safeStatus,now)
  ]);
  results.push({kind:m.kind,outcome:safeStatus});
 }
 return results;
}
