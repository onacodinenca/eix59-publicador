import {publicationPlan} from './publication-plan.js';
import {madridClock} from './scheduler.js';
export const schedulingEnabled=env=>['EIX59_CRON_ENABLED','EIX59_LIVE_ENABLED','X_SEND_ENABLED','EIX59_SCHEDULING_ENABLED'].every(k=>env[k]==='true');
export async function changeSchedule(env,date,body,actor,instant=Date.now()){
 if(!body||!['schedule','cancel'].includes(body.action)||!Number.isSafeInteger(body.revision)||body.revision<1)return {status:400,error:'Acció o revisió incorrecta'};
 const schedule=body.action==='schedule';
 if(schedule&&!schedulingEnabled(env))return {status:409,error:'Programació real encara no habilitada'};
 const db=env.DB.withSession('first-primary');
 const d=await db.prepare('SELECT * FROM drafts WHERE edition_date=?').bind(date).first();
 if(!d||d.revision!==body.revision||d.status!==(schedule?'draft':'scheduled'))return {status:409,error:'L’edició ha canviat. Torna a carregar.'};
 if(schedule){
  const now=madridClock(instant);
  // Pilot supports the usual fixed broadcast time; reminder windows are fixed too.
  if(d.scheduled_time!=='19:30')return {status:400,error:'Durant el pilot, l’hora de publicació ha de ser les 19:30.'};
  if(date<now.date||(date===now.date&&now.time>='19:30'))return {status:409,error:'L’hora de programació ja ha passat.'};
  try{
   // X weights all HTTP(S) links at its fixed transformed URL length.
   const p=publicationPlan(d,'https://enacast.com/onacodinenca/programs/eix59/episode-preview');
   if(!p.valid||!p.posts.length)return {status:400,error:'Algun tuit és massa llarg. Revisa els titulars o el format del fil.'};
  }catch{return {status:400,error:'No es pot validar l’esborrany.'}}
 }
 const status=schedule?'scheduled':'draft',at=new Date(instant).toISOString();
 const write=db.prepare("UPDATE drafts SET status=?,revision=revision+1,updated_at=?,updated_by=? WHERE edition_date=? AND revision=? AND status=? AND NOT EXISTS(SELECT 1 FROM publications WHERE edition_date=?) AND (?=0 OR EXISTS(SELECT 1 FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE s.edition_date=? AND e.active=1))").bind(status,at,actor,date,body.revision,d.status,date,schedule?1:0,date);
 const log=db.prepare("INSERT INTO event_log(id,edition_date,actor,source,level,action,message,created_at) SELECT ?,?,?,'Portal','info',?,?,? WHERE changes()=1").bind(crypto.randomUUID(),date,actor,schedule?'scheduled':'schedule_cancelled',schedule?'Publicació programada':'Programació cancel·lada',at);
 const r=await db.batch([write,log]);
 if(r[0].meta.changes!==1)return {status:409,error:'Edició bloquejada, modificada o sense torn actiu al calendari.'};
 return {saved:true,draft_status:status,revision:body.revision+1};
}
