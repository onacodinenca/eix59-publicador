import test from 'node:test';
import assert from 'node:assert/strict';
import {validInstagramDecision,getInstagramDecision,saveInstagramDecision} from './instagram-editions.js';
test('accepts explicit editorial modes and rejects invalid revisions',()=>{
 for(const mode of ['pending','video','photo','auto','none'])assert.equal(validInstagramDecision({mode,revision:0}),true);
 for(const body of [null,{mode:'published',revision:0},{mode:'video',revision:-1},{mode:'video',revision:'0'}])assert.equal(validInstagramDecision(body),false);
});
test('new edition defaults to pending, not automatic publication',async()=>{
 const db={prepare:()=>({bind:()=>({first:async()=>null})})};
 assert.deepEqual(await getInstagramDecision(db,'2026-12-14'),{edition_date:'2026-12-14',mode:'pending',revision:0,updated_at:null});
});
test('save returns revision or conflict without modifying X draft',async()=>{
 let changes=1;
 const db={prepare(sql){assert.match(sql,/instagram_editions/);assert.doesNotMatch(sql,/\bdrafts\b/);return {bind(...args){assert.equal(args[1],'none');assert.equal(args[4],2);assert.equal(args[6],2);return{run:async()=>({meta:{changes}})}}}}};
 const res=await saveInstagramDecision(db,'2026-12-14',{mode:'none',revision:2},'editor@example.com');
 assert.equal(res.revision,3);assert.equal(res.mode,'none');
 changes=0;assert.equal((await saveInstagramDecision(db,'2026-12-14',{mode:'none',revision:2},'editor@example.com')).status,409);
});
