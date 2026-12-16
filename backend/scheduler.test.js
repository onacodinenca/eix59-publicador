import test from 'node:test';
import assert from 'node:assert/strict';
import {madridClock,publicationDue,scheduledTick} from './scheduler.js';
test('uses Europe/Madrid across winter, summer and midnight',()=>{
 assert.deepEqual(madridClock('2026-12-14T18:30:00Z'),{date:'2026-12-14',time:'19:30'});
 assert.deepEqual(madridClock('2027-07-14T17:30:00Z'),{date:'2027-07-14',time:'19:30'});
 assert.deepEqual(madridClock('2026-12-14T23:10:00Z'),{date:'2026-12-15',time:'00:10'});
});
test('only scheduled, unclaimed editions are due before cutoff',()=>{
 const d={status:'scheduled',scheduled_time:'19:30'};
 assert.equal(publicationDue('19:29',d,null),false);
 assert.equal(publicationDue('19:30',d,null),true);
 assert.equal(publicationDue('19:59',d,null),true);
 assert.equal(publicationDue('20:00',d,null),false);
 assert.equal(publicationDue('19:30',d,{status:'uncertain'}),false);
 assert.equal(publicationDue('19:30',{...d,status:'draft'},null),false);
});
test('disabled and simulated cron cannot send to X',async()=>{
 const instant=Date.parse('2026-12-14T18:30:00Z');
 let reads=0;
 const deps={inspect:async()=>{reads++;return {simulated:true,publication:{outcome:'ready'}}},publish:async()=>{throw Error('must not publish')}};
 assert.equal((await scheduledTick({},instant,deps)).outcome,'cron_disabled');
 assert.equal(reads,0);
 assert.equal((await scheduledTick({EIX59_CRON_ENABLED:'true'},instant,deps)).simulated,true);
 assert.equal((await scheduledTick({EIX59_CRON_ENABLED:'true',X_SEND_ENABLED:'true'},instant,deps)).simulated,true);
 assert.equal((await scheduledTick({EIX59_CRON_ENABLED:'true',EIX59_LIVE_ENABLED:'true'},instant,deps)).simulated,true);
});
test('fully enabled coordinator delegates only ready publication with time and shift guard',async()=>{
 const env={EIX59_CRON_ENABLED:'true',EIX59_LIVE_ENABLED:'true',X_SEND_ENABLED:'true'};
 let calls=0;
 const deps={inspect:async()=>({simulated:true,publication:{outcome:'ready'}}),publish:async(e,d,opts)=>{calls++;assert.equal(e,env);assert.equal(d,'2026-12-14');assert.deepEqual(opts,{dueTime:'19:30',requireShift:true});return {outcome:'published'}}};
 assert.equal((await scheduledTick(env,Date.parse('2026-12-14T18:30:00Z'),deps)).publication.outcome,'published');
 assert.equal((await scheduledTick(env,Date.parse('2026-12-14T19:00:00Z'),deps)).outcome,'outside_window');
 assert.equal(calls,1);
});

test('reminders can be enabled separately and follow publication attempt',async()=>{
 const order=[];
 const env={EIX59_CRON_ENABLED:'true',EIX59_LIVE_ENABLED:'true',X_SEND_ENABLED:'true',TELEGRAM_REMINDERS_ENABLED:'true'};
 const deps={inspect:async()=>({simulated:true,publication:{outcome:'ready'}}),publish:async()=>{order.push('X');return {outcome:'published'}},deliver:async()=>{order.push('Telegram');return []}};
 await scheduledTick(env,Date.parse('2026-12-16T18:35:00Z'),deps);
 assert.deepEqual(order,['X','Telegram']);
 order.length=0;
 await scheduledTick({...env,X_SEND_ENABLED:'false'},Date.parse('2026-12-16T17:30:00Z'),deps);
 assert.deepEqual(order,['Telegram']);
});
