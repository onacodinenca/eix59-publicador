import test from 'node:test';
import assert from 'node:assert/strict';
import {instagramHTML,instagramJS} from './instagram-portal.js';
test('Instagram preview uses vertical story canvas and external script',()=>{
 assert.match(instagramHTML,/width="1080" height="1920"/);
 assert.match(instagramHTML,/src="\/portal\/instagram.js"/);
 assert.doesNotThrow(()=>new Function(instagramJS));
});
test('Instagram story lab only reads existing draft and podcast APIs; no network upload',()=>{
 assert.match(instagramJS,/\/api\/drafts\//);
 assert.match(instagramJS,/\/api\/enacast\/episode/);
 assert.doesNotMatch(instagramJS,/method:\s*['"](?:POST|PUT|DELETE)/i);
 assert.match(instagramJS,/toBlob/);
});
