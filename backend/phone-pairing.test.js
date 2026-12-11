import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIdentifier,normalizePhone,publicIdentifier} from './editor-identifier.js';
import {parseCalendar,calendarList} from './calendar.js';
import {phoneStart,verifyPhoneContact} from './telegram-link.js';
const code='link_0123456789abcdef0123456789abcdef';
const phone='+12025550123';
const msg=(overrides={})=>({message:{chat:{type:'private',id:123},from:{is_bot:false,id:123},date:100,message_id:12,...overrides}});
test('mixed CSV and normalized international identifiers preserve username support',()=>{
 const rows=parseCalendar('data,editor,telegram\n2026-12-14,Ton,@TonDemo\n2026-12-15,Prova,+1 (202) 555-0123');
 assert.equal(rows[0].id,'tg:tondemo');assert.equal(rows[1].id,'phone:'+phone);
 assert.equal(rows[1].username,null);assert.equal(normalizePhone('12025550123',{contact:true}),phone);
 for(const invalid of ['+0123456789','+123','+1234567890123456','+34abc12345'])assert.equal(parseIdentifier(invalid),null);
});
test('public calendar never returns full phone identifiers',async()=>{
 const id='phone:'+phone;
 assert.deepEqual(publicIdentifier(id),{username:null,telegram_label:'Tel. ••••0123'});
 const db={prepare(){return{all:async()=>({results:[{date:'2026-12-14',name:'Prova',id,linked:1}]})}}};
 const rows=await calendarList(db);
 assert.ok(!JSON.stringify(rows).includes(phone));assert.equal(rows[0].telegram_label,'Tel. ••••0123');
});
test('phone challenge works without username but requires private matching sender',()=>{
 const start=msg({text:'/start '+code});
 assert.equal(phoneStart([start],code,90,110).chat,'123');
 assert.equal(phoneStart([msg({text:'/start '+code,chat:{type:'group',id:-123}})],code,90,110).chat,null);
 assert.equal(phoneStart([msg({text:'/start '+code,date:89})],code,90,110).chat,null);
 assert.equal(phoneStart([start,msg({text:'/start '+code,chat:{type:'private',id:456},from:{id:456,is_bot:false}})],code,90,110).reason,'ambiguous');
});
test('contact must match expected number, sender, chat, challenge window and follow prompt',()=>{
 const good={phone_number:'12025550123',user_id:123};
 assert.equal(verifyPhoneContact([msg({contact:good})],'123',phone,11,90,110).chat,'123');
 for(const bad of [
  msg({contact:{...good,user_id:456}}),msg({contact:{...good,user_id:undefined}}),
  msg({contact:{...good,phone_number:'12025550124'}}),
  msg({contact:good,message_id:11}),msg({contact:good,date:111}),
  msg({contact:good,chat:{type:'group',id:123}}),
  msg({contact:good,from:{is_bot:false,id:456}})
 ])assert.equal(verifyPhoneContact([bad],'123',phone,11,90,110).chat,null);
});
