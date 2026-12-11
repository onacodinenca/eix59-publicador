import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaKey,mediaTypeOK,mediaSignatureOK,mediaRequest} from './instagram-media.js';
test('media keys are scoped to date, choice and revision',()=>{
 assert.equal(mediaKey('2026-12-14','video',2),'eix59/2026-12-14/2/video');
 assert.notEqual(mediaKey('2026-12-14','video',2),mediaKey('2026-12-14','video',3));
 assert.throws(()=>mediaKey('2026-12-14','none',1));
});
test('limits and basic file signatures',()=>{
 assert.equal(mediaTypeOK('video','video/mp4',45000000),true);
 assert.equal(mediaTypeOK('video','video/mp4',45000001),false);
 assert.equal(mediaTypeOK('photo','image/png',8000001),false);
 assert.equal(mediaTypeOK('video','image/png',100),false);
 assert.equal(mediaSignatureOK('video/mp4',new Uint8Array([0,0,0,20,102,116,121,112,0,0,0,0])),true);
 assert.equal(mediaSignatureOK('image/png',new Uint8Array([137,80,78,71,13,10,26,10])),true);
 assert.equal(mediaSignatureOK('image/png',new Uint8Array(12)),false);
});
test('missing binding fails gracefully',async()=>{
 const r=await mediaRequest({},new Request('https://example.com'),'2026-12-14','status');
 assert.equal(r.status,503);
});
test('reject stale revision and bad signature without writing',async()=>{
 const db={prepare(){return{bind(){return{first:async()=>({mode:'video',revision:2})}}}}};
 const env={DB:{withSession:()=>db},MEDIA:{put:()=>{throw Error('must not write')}}};
 const req=rev=>new Request('https://example.com',{method:'PUT',headers:{'X-Eix59-Editor':'1','X-Eix59-Revision':rev,'X-Eix59-Length':'12','Content-Type':'video/mp4'},body:new Uint8Array(12)});
 assert.equal((await mediaRequest(env,req('1'),'2026-12-14','upload')).status,409);
 assert.equal((await mediaRequest(env,req('2'),'2026-12-14','upload')).status,400);
});
