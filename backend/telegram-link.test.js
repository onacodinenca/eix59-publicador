import test from 'node:test';
import assert from 'node:assert/strict';
import {findPrivateChat,inspectPrivateChat} from './telegram-link.js';
const code='link_0123456789abcdef0123456789abcdef';
const update=(overrides={})=>({message:{chat:{type:'private',id:123},from:{is_bot:false,id:123,username:'TonFalques'},text:'/start '+code,date:100,...overrides}});
test('link only the matching consenting private sender',()=>{
 assert.equal(findPrivateChat([update()], 'tonfalques',code,90,110),'123');
 assert.equal(findPrivateChat([update({chat:{type:'group',id:-123}})],'tonfalques',code,90,110),null);
 assert.equal(findPrivateChat([update({from:{is_bot:false,id:123,username:'other'}})],'tonfalques',code,90,110),null);
});
test('ignore expired, previous, unrelated and mismatched messages',()=>{
 for(const item of [update({date:89}),update({date:111}),update({text:'/start wrong'}),update({chat:{type:'private',id:456}})])assert.equal(findPrivateChat([item],'tonfalques',code,90,110),null);
});
test('duplicate updates of same user are safe; ambiguous users rejected',()=>{
 assert.equal(findPrivateChat([update(),update()],'tonfalques',code,90,110),'123');
 assert.equal(findPrivateChat([update(),update({chat:{type:'private',id:456},from:{is_bot:false,id:456,username:'TonFalques'}})],'tonfalques',code,90,110),null);
});

test('diagnoses missing code and wrong username without exposing messages',()=>{
 assert.equal(inspectPrivateChat([update({text:'/start'})],'tonfalques',code,90,110).reason,'missing_code');
 assert.equal(inspectPrivateChat([update({from:{is_bot:false,id:123,username:'other'}})],'tonfalques',code,90,110).reason,'username_mismatch');
 assert.equal(inspectPrivateChat([update({date:89})],'tonfalques',code,90,110).reason,'outside_window');
 assert.equal(inspectPrivateChat([],'tonfalques',code,90,110).reason,'code_not_received');
 assert.equal(inspectPrivateChat(Array(100).fill({}),'tonfalques',code,90,110).reason,'queue_full');
});
test('accepts whitespace or bot-qualified start while retaining all identity checks',()=>{
 assert.equal(findPrivateChat([update({text:'/start@Eix59PublicadorBot  '+code+' '})],'tonfalques',code,90,110),'123');
});
