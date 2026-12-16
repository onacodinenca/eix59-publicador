import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {changeSchedule,schedulingEnabled} from './draft-scheduling.js';
let DatabaseSync;try{({DatabaseSync}=await import('node:sqlite'))}catch{}
const date='2026-12-16',now=Date.parse('2026-12-16T17:00:00Z');
const flags={EIX59_CRON_ENABLED:'true',EIX59_LIVE_ENABLED:'true',X_SEND_ENABLED:'true',EIX59_SCHEDULING_ENABLED:'true'};
function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const name of ['0001_init.sql'])sql.exec(readFileSync(new URL('./migrations/'+name,import.meta.url),'utf8'));
 sql.exec("ALTER TABLE drafts ADD COLUMN publication_format TEXT DEFAULT 'single'; ALTER TABLE drafts ADD COLUMN thread_breaks_json TEXT DEFAULT '[false]'; INSERT INTO editors(id,name) VALUES('editor','Ton'); INSERT INTO shifts VALUES('2026-12-16','editor'); INSERT INTO drafts(edition_date,editor_name,headlines_json,status,updated_at,updated_by) VALUES('2026-12-16','Ton','[\"Titular\"]','draft','now','test');");
 const db={prepare(q){return{bind(...args){const s=sql.prepare(q);return{first:async()=>s.get(...args)||null,execute:()=>({meta:{changes:Number(s.run(...args).changes)}})}}}},batch:async(stmts)=>stmts.map(s=>s.execute())};
 return {sql,env:{...flags,DB:{withSession:()=>db}}};
}
test('scheduling is disabled unless all four flags are set',async()=>{
 assert.equal(schedulingEnabled(flags),true);
 assert.equal(schedulingEnabled({...flags,EIX59_SCHEDULING_ENABLED:'false'}),false);
 assert.equal((await changeSchedule({},date,{action:'schedule',revision:1},'editor',now)).status,409);
});
test('schedule validates and cancels with independent revisions; no external send',{skip:!DatabaseSync},async()=>{
 const {env,sql}=fixture();
 assert.deepEqual(await changeSchedule(env,date,{action:'schedule',revision:1},'editor',now),{saved:true,draft_status:'scheduled',revision:2});
 assert.equal((await changeSchedule(env,date,{action:'cancel',revision:1},'editor',now)).status,409);
 assert.deepEqual(await changeSchedule({...env,EIX59_LIVE_ENABLED:'false'},date,{action:'cancel',revision:2},'editor',now),{saved:true,draft_status:'draft',revision:3});
 assert.equal(sql.prepare('SELECT count(*) AS n FROM event_log').get().n,2);
 sql.close();
});
test('cannot arm a past or oversized edition, or one without active shift',{skip:!DatabaseSync},async()=>{
 const {env,sql}=fixture();const action={action:'schedule',revision:1};
 assert.equal((await changeSchedule(env,date,action,'editor',Date.parse('2026-12-16T18:31:00Z'))).status,409);
 sql.prepare('UPDATE drafts SET headlines_json=?').run(JSON.stringify(['a'.repeat(500)]));
 assert.equal((await changeSchedule(env,date,action,'editor',now)).status,400);
 sql.prepare('UPDATE drafts SET headlines_json=?').run(JSON.stringify(['Titular']));
 sql.exec('DELETE FROM shifts');
 assert.equal((await changeSchedule(env,date,action,'editor',now)).status,409);
 sql.close();
});
