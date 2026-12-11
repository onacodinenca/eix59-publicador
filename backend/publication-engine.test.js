import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publishEdition} from './publication-engine.js';
let DatabaseSync;
try{({DatabaseSync}=await import('node:sqlite'))}catch{}
const date='2026-12-11',episode='https://enacast.com/onacodinenca/programs/eix59/onacodinenca_podcast_15695';
const sqliteTest=(name,fn)=>test(name,{skip:!DatabaseSync?'Requires Node 22.13+ for SQLite integration tests':false},fn);
function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const name of ['0001_init.sql','0002_threads.sql','0004_publication_guard.sql'])sql.exec(readFileSync(new URL('./migrations/'+name,import.meta.url),'utf8'));
 sql.prepare("INSERT INTO drafts(edition_date,editor_name,headlines_json,thread_breaks_json,publication_format,status,revision,updated_at,updated_by) VALUES(?,?,?,?,?,'scheduled',1,?,?)").run(date,'Prova',JSON.stringify(['a'.repeat(150),'b'.repeat(150)]),'[false,false]','auto','2026-12-11T18:00:00Z','Test');
 const exec=(q,args,kind)=>{
  const stmt=sql.prepare(q);
  if(kind==='first')return stmt.get(...args)||null;
  const r=stmt.run(...args);return {meta:{changes:Number(r.changes)}};
 };
 const db={withSession(){return this},prepare(q){return {bind(...args){return {q,args,async first(){return exec(q,args,'first')},async run(){return exec(q,args,'run')}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>exec(s.q,s.args,'run'));sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}};
 const calls=[];
 const options={detect:async()=>({found:true,date,url:episode}),prepareSender:async()=>async payload=>{calls.push(payload);return {outcome:'sent',x_post_id:String(100+calls.length)}}};
 return {sql,env:{DB:db,X_SEND_ENABLED:'true'},options,calls};
}
test('disabled mode has no DB or external calls',async()=>{
 assert.deepEqual(await publishEdition({},date),{outcome:'disabled'});
});
sqliteTest('two posts are reserved, sent in order and archived; second invocation cannot send',async()=>{
 const f=fixture();try{
  const result=await publishEdition(f.env,date,f.options);
  assert.equal(result.outcome,'published');assert.equal(result.sent,2);
  assert.equal(f.calls[0].replyTo,null);assert.equal(f.calls[1].replyTo,'101');
  assert.equal(f.sql.prepare('SELECT status FROM drafts').get().status,'published');
  assert.deepEqual(f.sql.prepare('SELECT status,x_post_id FROM publication_posts ORDER BY position').all().map(r=>[r.status,r.x_post_id]),[['sent','101'],['sent','102']]);
  assert.equal(f.sql.prepare('SELECT thread_state FROM publications').get().thread_state,'complete');
  assert.equal((await publishEdition(f.env,date,f.options)).outcome,'not_scheduled');
  assert.equal(f.calls.length,2);
 }finally{f.sql.close()}
});
sqliteTest('concurrent attempts cannot claim or publish the same edition twice',async()=>{
 const f=fixture();try{
  const r=await Promise.all([publishEdition(f.env,date,f.options),publishEdition(f.env,date,f.options)]);
  assert.equal(r.filter(x=>x.outcome==='published').length,1);assert.equal(f.calls.length,2);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM publications').get().n,1);
 }finally{f.sql.close()}
});
sqliteTest('uncertain second send preserves first ID and blocks further attempts',async()=>{
 const f=fixture();try{
  f.options.prepareSender=async()=>async p=>{f.calls.push(p);return f.calls.length===1?{outcome:'sent',x_post_id:'101'}:{outcome:'uncertain',error:'timeout'}};
  const r=await publishEdition(f.env,date,f.options);assert.equal(r.outcome,'uncertain');
  assert.equal(f.sql.prepare('SELECT status FROM drafts').get().status,'uncertain');
  assert.deepEqual(f.sql.prepare('SELECT status,x_post_id FROM publication_posts ORDER BY position').all().map(r=>[r.status,r.x_post_id]),[['sent','101'],['uncertain',null]]);
  await publishEdition(f.env,date,f.options);assert.equal(f.calls.length,2);
 }finally{f.sql.close()}
});
sqliteTest('no same-day episode leaves draft scheduled and does not send',async()=>{
 const f=fixture();try{
  f.options.detect=async()=>({found:false,date});
  assert.equal((await publishEdition(f.env,date,f.options)).outcome,'episode_pending');
  assert.equal(f.sql.prepare('SELECT status FROM drafts').get().status,'scheduled');assert.equal(f.calls.length,0);
 }finally{f.sql.close()}
});
sqliteTest('changed draft during episode lookup cannot be claimed',async()=>{
 const f=fixture();try{
  f.options.detect=async()=>{f.sql.exec('UPDATE drafts SET revision=revision+1');return {found:true,date,url:episode}};
  assert.equal((await publishEdition(f.env,date,f.options)).outcome,'already_claimed_or_changed');
  assert.equal(f.calls.length,0);assert.equal(f.sql.prepare('SELECT count(*) AS n FROM publications').get().n,0);
 }finally{f.sql.close()}
});
