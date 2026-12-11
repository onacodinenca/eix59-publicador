import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCalendar,reminderPlan,importCalendar} from './calendar.js';
import {calendarJS} from './calendar-portal.js';
const date='2026-12-14';
const shift={name:'Laia',linked:1};
const base={date,time:'18:30',shift,draftStatus:null,published:false,delivered:[]};
test('CSV supports comma, semicolon, BOM, and canonical handles',()=>{
 for(const csv of ['data,editor,telegram\n2026-12-14,Laia,@LaiaDemo','\uFEFFdata;editor;telegram\r\n2026-12-14;Laia;LaiaDemo']){
  assert.deepEqual(parseCalendar(csv),[{date,name:'Laia',username:'laiademo',id:'tg:laiademo'}]);
 }
});
test('invalid dates, duplicate dates and conflicting names rejected',()=>{
 for(const csv of ['data,editor,telegram\n2026-02-30,Laia,laiademo','data,editor,telegram\n2026-12-14,Laia,laiademo\n2026-12-14,Laia,laiademo','data,editor,telegram\n2026-12-14,Laia,laiademo\n2026-12-15,Pau,laiademo','data,editor,telegram\n2026-12-14,Laia,bad'])assert.throws(()=>parseCalendar(csv));
});
test('private reminders are personalized and respect configured windows',()=>{
 const first=reminderPlan(base);assert.equal(first.length,1);assert.equal(first[0].kind,'first');assert.equal(first[0].destination,'private');assert.match(first[0].text,/Laia/);
 assert.equal(reminderPlan({...base,time:'19:15'})[0].kind,'second');
 assert.deepEqual(reminderPlan({...base,time:'18:29'}),[]);
 assert.deepEqual(reminderPlan({...base,time:'19:30'}),[]);
 assert.equal(reminderPlan({...base,shift:{...shift,linked:0}})[0].linked,false);
});
test('scheduled editions suppress private reminders; no shift or publication means silence as appropriate',()=>{
 assert.deepEqual(reminderPlan({...base,draftStatus:'scheduled'}),[]);
 assert.deepEqual(reminderPlan({...base,shift:null,time:'19:35'}),[]);
 assert.deepEqual(reminderPlan({...base,published:true,time:'19:35'}),[]);
 assert.deepEqual(reminderPlan({...base,draftStatus:'published',time:'19:35'}),[]);
 assert.deepEqual(reminderPlan({...base,delivered:['first']}),[]);
});
test('group alert at 19:35 when not published, without repeated deliveries',()=>{
 const x={...base,time:'19:35',draftStatus:'scheduled'};
 assert.equal(reminderPlan(x)[0].kind,'failure');assert.equal(reminderPlan(x)[0].destination,'group');
 assert.deepEqual(reminderPlan({...x,delivered:['failure']}),[]);
 assert.deepEqual(reminderPlan({...x,time:'20:00'}),[]);
});
test('calendar upserts preserve existing chat IDs, use one batch, never delete shifts',async()=>{
 const rows=parseCalendar('data,editor,telegram\n2026-12-14,Laia,laiademo');
 let batches=0;
 const db={prepare(sql){return {bind(...args){return {sql,args}}}},async batch(stmts){batches++;assert.equal(stmts.length,3);assert.ok(stmts.every(s=>!/\bDELETE\b|telegram_chat_id/i.test(s.sql)));return []}};
 assert.deepEqual(await importCalendar(db,rows,'editor@example.com'),{saved:true,shifts:1});
 assert.equal(batches,1);
});
test('calendar browser script is valid JavaScript',()=>assert.doesNotThrow(()=>new Function(calendarJS)));
