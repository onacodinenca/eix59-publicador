import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deliverReminders,sendReminder} from './reminder-engine.js';
let DatabaseSync;try{({DatabaseSync}=await import('node:sqlite'))}catch{}
const date='2026-12-16';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('./migrations/0001_init.sql',import.meta.url),'utf8'));
 sql.exec("INSERT INTO editors(id,name,telegram_chat_id) VALUES('editor','Ton','12345'); INSERT INTO shifts VALUES('2026-12-16','editor');");
 const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {first:async()=>s.get(...args)||null,all:async()=>({results:s.all(...args)}),run:async()=>({meta:{changes:Number(s.run(...args).changes)}}),execute:()=>s.run(...args)}}}},batch:async(stmts)=>stmts.map(s=>s.execute())};
 return {sql,env:{DB:{withSession:()=>db},EIX59_CRON_ENABLED:'true',EIX59_LIVE_ENABLED:'true',TELEGRAM_REMINDERS_ENABLED:'true',TELEGRAM_BOT_TOKEN:'123:fake',TELEGRAM_ALERT_CHAT_ID:'-67890'}};
}
test('disabled delivery never accesses storage or Telegram',async()=>{
 assert.deepEqual(await deliverReminders({}, {date,time:'18:30'}),[]);
});
test('Telegram response classification never treats missing confirmation as success',async()=>{
 const fetch=async()=>Response.json({ok:true,result:{message_id:7}});
 assert.deepEqual(await sendReminder('123:fake','12345','test',fetch),{status:'sent',message_id:'7'});
 assert.deepEqual(await sendReminder('123:fake','12345','test',async()=>Response.json({ok:true})),{status:'uncertain'});
 assert.deepEqual(await sendReminder('123:fake','12345','test',async()=>{throw Error('timeout')}),{status:'uncertain'});
});
test('concurrent reminder ticks claim one private message; second window sends independently',{skip:!DatabaseSync},async()=>{
 const {env,sql}=fixture();const sends=[];
 const send=async(t,c,text)=>{sends.push([c,text]);return {status:'sent',message_id:String(sends.length)}};
 await Promise.all([deliverReminders(env,{date,time:'18:30'},{send}),deliverReminders(env,{date,time:'18:30'},{send})]);
 assert.equal(sends.length,1);assert.equal(sends[0][0],'12345');assert.match(sends[0][1],/Ton/);
 await deliverReminders(env,{date,time:'19:15'},{send});assert.equal(sends.length,2);
 await deliverReminders(env,{date,time:'19:35'},{send});assert.equal(sends.length,3);assert.equal(sends[2][0],'-67890');
 assert.equal(sql.prepare("SELECT count(*) AS n FROM reminder_deliveries WHERE status='sent'").get().n,3);
 sql.close();
});
test('uncertain send is never automatically retried and test group is not fallback',{skip:!DatabaseSync},async()=>{
 const {env,sql}=fixture();let calls=0;
 const send=async()=>{calls++;return {status:'uncertain'}};
 await deliverReminders(env,{date,time:'18:30'},{send});
 await deliverReminders(env,{date,time:'18:31'},{send});
 assert.equal(calls,1);
 assert.equal(sql.prepare('SELECT status FROM reminder_deliveries').get().status,'uncertain');
 delete env.TELEGRAM_ALERT_CHAT_ID;env.TELEGRAM_TEST_CHAT_ID='-123';
 await deliverReminders(env,{date,time:'19:35'},{send});assert.equal(calls,1);
 sql.close();
});
test('scheduled draft suppresses private reminder and published draft suppresses group alert',{skip:!DatabaseSync},async()=>{
 const {env,sql}=fixture();
 sql.exec("INSERT INTO drafts(edition_date,editor_name,headlines_json,status,updated_at,updated_by) VALUES('2026-12-16','Ton','[]','scheduled','now','test')");
 const send=async()=>{throw Error('unexpected send')};
 assert.deepEqual(await deliverReminders(env,{date,time:'19:15'},{send}),[]);
 sql.exec("UPDATE drafts SET status='published'");
 assert.deepEqual(await deliverReminders(env,{date,time:'19:35'},{send}),[]);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM reminder_deliveries').get().n,0);
 sql.close();
});
