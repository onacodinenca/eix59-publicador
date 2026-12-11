import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationPlan} from './publication-plan.js';
import worker from './worker.js';
const link='https://example.com/episode/very-long-identifier';
const draft=(heads,format='single',breaks=heads.map(()=>false))=>({edition_date:'2026-12-11',revision:3,headlines_json:JSON.stringify(heads),thread_breaks_json:JSON.stringify(breaks),publication_format:format});
test('single post contains exact link and weighted character count',()=>{
 const p=publicationPlan(draft(['Notícia']),link);
 assert.equal(p.valid,true);assert.equal(p.posts.length,1);assert.equal(p.posts[0].text,'💥Notícia\n\n'+link);
 assert.equal(p.posts[0].weighted_length,34);assert.equal(p.published,false);assert.equal(p.episode_verified,false);
});
test('automatic thread splits without cutting headlines; link only in first',()=>{
 const p=publicationPlan(draft(['a'.repeat(150),'b'.repeat(150)],'auto'),link);
 assert.equal(p.valid,true);assert.equal(p.posts.length,2);
 assert.ok(p.posts[0].text.endsWith(link));assert.ok(!p.posts[1].text.includes(link));
});
test('manual thread preserves requested breaks',()=>{
 const p=publicationPlan(draft(['un','dos','tres'],'manual',[false,true,false]),link);
 assert.equal(p.posts.length,2);assert.equal(p.posts[1].text,'💥dos\n\n💥tres');
});
test('oversized headline blocks validity even in auto mode',()=>{
 assert.equal(publicationPlan(draft(['x'.repeat(300)],'auto'),link).valid,false);
});
test('invalid episode URLs rejected',()=>{
 for(const bad of ['http://example.com','https://user:pass@example.com','javascript:alert(1)','https://example.com/ bad'])assert.throws(()=>publicationPlan(draft(['un']),bad));
});
test('private validation endpoint is read-only and refuses unauthenticated or foreign requests',async()=>{
 const make=(headers)=>new Request('https://eix.example.com/api/publication/plan',{method:'POST',headers,body:JSON.stringify({date:'2026-12-11',episode_url:link})});
 const headers={'Content-Type':'application/json','X-Eix59-Editor':'1','Sec-Fetch-Site':'same-origin'};
 const ctx={access:{getIdentity:async()=>({email:'test@example.com'})}};
 const env={DB:{prepare(sql){assert.match(sql,/^SELECT /);return{bind(){return{first:async()=>draft(['un'])}}}}}};
 assert.equal((await worker.fetch(make(headers),env,{})).status,401);
 assert.equal((await worker.fetch(make({...headers,'Sec-Fetch-Site':'cross-site'}),env,ctx)).status,403);
 const r=await worker.fetch(make(headers),env,ctx);assert.equal(r.status,200);assert.equal((await r.json()).published,false);
});
