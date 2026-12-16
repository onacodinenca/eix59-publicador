import {deliverReminders} from './reminder-engine.js';
// Cron coordinator. Read-only simulation is the default; no real delivery without explicit flags.
import {reminderPlan} from './calendar.js';
import {detectRSS} from './enacast-rss.js';
import {publicationPlan} from './publication-plan.js';
import {publishEdition} from './publication-engine.js';
export function madridClock(instant){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(instant));
 const p=k=>parts.find(x=>x.type===k).value;
 return {date:p('year')+'-'+p('month')+'-'+p('day'),time:p('hour')+':'+p('minute')};
}
export function publicationDue(time,draft,claimed){
 return !!draft&&draft.status==='scheduled'&&!claimed&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(draft.scheduled_time)&&time>=draft.scheduled_time&&time<'20:00';
}
export async function inspectTick(env,{date,time},{detect=detectRSS,plan=publicationPlan,simulateScheduled=false}={}){
 const db=env.DB.withSession('first-primary');
 const shift=await db.prepare("SELECT e.name,CASE WHEN e.telegram_chat_id IS NOT NULL AND e.telegram_chat_id<>'' THEN 1 ELSE 0 END AS linked FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE s.edition_date=? AND e.active=1").bind(date).first();
 if(!shift)return {date,time,shift:null,publication:{outcome:'no_shift'},reminders:[],instagram:{mode:'pending'},simulated:true};
 const stored=await db.prepare('SELECT * FROM drafts WHERE edition_date=?').bind(date).first();
 const draft=simulateScheduled&&stored?.status==='draft'?{...stored,status:'scheduled'}:stored;
 const claim=await db.prepare('SELECT status,thread_state FROM publications WHERE edition_date=? LIMIT 1').bind(date).first();
 const delivery=await db.prepare('SELECT kind FROM reminder_deliveries WHERE edition_date=?').bind(date).all();
 const ig=await db.prepare('SELECT mode FROM instagram_editions WHERE edition_date=?').bind(date).first();
 const reminders=reminderPlan({date,time,shift,draftStatus:draft?.status,published:claim?.status==='published',delivered:delivery.results.map(x=>x.kind)});
 let publication={outcome:claim?'already_claimed':!draft?'no_draft':'not_due'};
 if(publicationDue(time,draft,claim)){
  try{
   const episode=await detect(date);
   if(!episode.found||episode.date!==date)publication={outcome:'episode_pending'};
   else{
    const p=plan(draft,episode.url);
    publication={outcome:p.valid&&p.posts.length?'ready':'invalid_text',episode_url:episode.url,posts:p.posts};
   }
  }catch{publication={outcome:'episode_or_plan_error'}}
 }
 return {date,time,shift,draft_status:stored?.status||null,assumed_scheduled:!!(simulateScheduled&&stored?.status==='draft'),publication,reminders,instagram:{mode:ig?.mode||'pending',delivery:'not_implemented'},simulated:true};
}
// Called by cron only. Re-evaluate the exact revision/time inside the publication engine before claiming.
export async function scheduledTick(env,instant,{inspect=inspectTick,publish=publishEdition,deliver=deliverReminders}={}){
 if(env.EIX59_CRON_ENABLED!=='true')return {outcome:'cron_disabled'};
 const now=madridClock(instant);
 if(now.time<'18:30'||now.time>='20:00')return {outcome:'outside_window',...now};
 const preview=await inspect(env,now);
 if(env.EIX59_LIVE_ENABLED!=='true')return preview;
 let publication=preview.publication,reminderResults=[],attempted=false;
 // Publish first, so a successful X post suppresses the 19:35 group alert.
 if(env.X_SEND_ENABLED==='true'&&publication.outcome==='ready'){
  attempted=true;
  try{publication=await publish(env,now.date,{dueTime:now.time,requireShift:true})}
  catch{publication={outcome:'publication_error_review_required'}}
 }
 if(env.TELEGRAM_REMINDERS_ENABLED==='true'){
  attempted=true;
  try{reminderResults=await deliver(env,now)}catch{reminderResults=[{outcome:'reminder_error_review_required'}]}
 }
 return attempted?{...preview,simulated:false,publication,reminder_results:reminderResults}:preview;
}
