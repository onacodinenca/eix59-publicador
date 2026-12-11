// Internal publication engine. No route, cron or production flag is enabled.
// A claimed edition or a sending post is NEVER retried automatically.
import {publicationPlan} from './publication-plan.js';
import {detectRSS} from './enacast-rss.js';
import {prepareXSender} from './x-send.js';
const at=()=>new Date().toISOString();
const changes=r=>r.meta.changes;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export async function publishEdition(env,date,{detect=detectRSS,plan=publicationPlan,prepareSender=prepareXSender,dueTime=null,requireShift=false}={}){
 if(env.X_SEND_ENABLED!=='true')return {outcome:'disabled'};
 if(!validDate(date))return {outcome:'invalid_date'};
 const db=env.DB.withSession('first-primary');
 const draft=await db.prepare("SELECT * FROM drafts WHERE edition_date=? AND status='scheduled'").bind(date).first();
 if(!draft)return {outcome:'not_scheduled'};
 if(dueTime!==null&&(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(dueTime)||dueTime<draft.scheduled_time||dueTime>='20:00'))return {outcome:'not_due'};
 if(requireShift&&!await db.prepare('SELECT s.edition_date FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE s.edition_date=? AND e.active=1').bind(date).first())return {outcome:'no_shift'};
 if(await db.prepare('SELECT id FROM publications WHERE edition_date=? LIMIT 1').bind(date).first())return {outcome:'already_claimed'};
 const episode=await detect(date);
 if(!episode.found||episode.date!==date)return {outcome:'episode_pending'};
 const p=plan(draft,episode.url);
 if(!p.valid||!p.posts.length)return {outcome:'invalid_text'};
 // Verify account and credentials before reserving an edition.
 const send=await prepareSender(env);
 const id=crypto.randomUUID(),now=at();
 const claim=db.prepare("INSERT INTO publications(id,edition_date,editor_name,headlines_json,final_text,episode_url,status,attempted_at,publication_format,thread_state) SELECT ?,edition_date,editor_name,headlines_json,?,?,'uncertain',?,publication_format,'processing' FROM drafts WHERE edition_date=? AND revision=? AND status='scheduled' AND NOT EXISTS(SELECT 1 FROM publications WHERE edition_date=?) AND (?=0 OR EXISTS(SELECT 1 FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE s.edition_date=drafts.edition_date AND e.active=1))").bind(id,p.posts.map(x=>x.text).join('\n\n'),episode.url,now,date,draft.revision,date,requireShift?1:0);
 const update=db.prepare("UPDATE drafts SET status='processing',revision=revision+1,updated_at=?,updated_by='Publicador' WHERE edition_date=? AND EXISTS(SELECT 1 FROM publications WHERE id=?)").bind(now,date,id);
 const inserts=p.posts.map(post=>db.prepare("INSERT INTO publication_posts(publication_id,position,final_text,has_episode_link,status) SELECT id,?,?,?,'pending' FROM publications WHERE id=?").bind(post.position,post.text,post.has_episode_link?1:0,id));
 const log=(action,message,level='info',position=null)=>db.prepare("INSERT INTO event_log(id,edition_date,actor,source,level,action,message,created_at,publication_id,post_position) VALUES(?,?,'Publicador','X',?,?,?,?,?,?)").bind(crypto.randomUUID(),date,level,action,message,at(),id,position);
 const claimed=await db.batch([claim,update,...inserts]);
 if(changes(claimed[0])!==1)return {outcome:'already_claimed_or_changed'};
 if(claimed.slice(1).some(x=>changes(x)!==1))return {outcome:'review_required',publication_id:id};
 await log('claimed','Edició reservada; no es pot executar dues vegades.').run();
 async function stop(outcome,error,position,sentCount){
  const uncertain=outcome==='uncertain';
  const state=uncertain?'uncertain':sentCount?'partial':'failed';
  await db.batch([
   db.prepare("UPDATE publication_posts SET status=?,error=? WHERE publication_id=? AND position=? AND status='sending'").bind(uncertain?'uncertain':'failed',error,id,position),
   db.prepare("UPDATE publications SET status=?,thread_state=?,error=? WHERE id=? AND thread_state='processing'").bind(uncertain||sentCount?'uncertain':'failed',state,error,id),
   db.prepare("UPDATE drafts SET status=?,updated_at=?,updated_by='Publicador' WHERE edition_date=? AND status='processing'").bind(uncertain||sentCount?'uncertain':'failed',at(),date),
   log(state,error,'error',position)
  ]);
  return {outcome:state,publication_id:id,sent:sentCount};
 }
 let previous=null,first=null,sentCount=0;
 for(const post of p.posts){
  const reserve=await db.prepare("UPDATE publication_posts SET status='sending',reply_to_x_post_id=? WHERE publication_id=? AND position=? AND status='pending' AND EXISTS(SELECT 1 FROM publications WHERE id=? AND thread_state='processing') AND NOT EXISTS(SELECT 1 FROM publication_posts WHERE publication_id=? AND position<? AND status<>'sent')").bind(previous,id,post.position,id,id,post.position).run();
  if(changes(reserve)!==1)return {outcome:'review_required',publication_id:id,sent:sentCount};
  let result;
  try{result=await send({claimID:id+':'+post.position,text:post.text,replyTo:previous})}
  catch{return stop('uncertain','x_send_outcome_unknown',post.position,sentCount)}
  if(result?.outcome!=='sent')return stop(result?.outcome==='rejected'?'rejected':'uncertain',result?.error||'x_send_outcome_unknown',post.position,sentCount);
  if(typeof result.x_post_id!=='string'||!/^\d{1,19}$/.test(result.x_post_id))return stop('uncertain','x_invalid_returned_id',post.position,sentCount);
  const recorded=await db.batch([
   db.prepare("UPDATE publication_posts SET status='sent',x_post_id=?,sent_at=? WHERE publication_id=? AND position=? AND status='sending'").bind(result.x_post_id,at(),id,post.position),
   log('post_sent','Tuit confirmat per X: '+result.x_post_id,'info',post.position)
  ]);
  if(changes(recorded[0])!==1)return {outcome:'review_required',publication_id:id,sent:sentCount};
  previous=result.x_post_id;first??=previous;sentCount++;
 }
 const completed=await db.batch([
  db.prepare("UPDATE publications SET status='published',thread_state='complete',x_post_id=?,x_post_url=?,published_at=? WHERE id=? AND thread_state='processing' AND NOT EXISTS(SELECT 1 FROM publication_posts WHERE publication_id=? AND status<>'sent')").bind(first,'https://x.com/Eix59/status/'+first,at(),id,id),
  db.prepare("UPDATE drafts SET status='published',updated_at=?,updated_by='Publicador' WHERE edition_date=? AND status='processing' AND EXISTS(SELECT 1 FROM publications WHERE id=? AND thread_state='complete')").bind(at(),date,id),
  log('complete','Publicació completa: '+sentCount+' tuit(s).')
 ]);
 if(changes(completed[0])!==1||changes(completed[1])!==1)return {outcome:'review_required',publication_id:id,sent:sentCount};
 return {outcome:'published',publication_id:id,sent:sentCount,x_post_id:first};
}
