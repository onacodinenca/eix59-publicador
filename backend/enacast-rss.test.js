import test from 'node:test';
import assert from 'node:assert/strict';
import {RSS,parseRSS,detectRSS} from './enacast-rss.js';
const link='https://alacarta.onacodinenca.cat/podcasts/eix59/onacodinenca_podcast_15666/';
const fixture='<rss version="2.0"><channel><title>Eix 59</title><link>https://alacarta.onacodinenca.cat/podcasts/eix59/</link><item><title><![CDATA[#2436 - Eix 59 del 4/12/2026]]></title><link>'+link+'</link></item><item><title>#2433 - Entrevista &amp; notícies</title><link>https://alacarta.onacodinenca.cat/podcasts/eix59/special/</link></item></channel></rss>';
test('parse standard RSS items only, including CDATA and escaped text',()=>{
 const items=parseRSS(fixture);assert.equal(items.length,2);
 assert.equal(items[0].href,link);assert.equal(items[1].title,'#2433 - Entrevista & notícies');
});
test('exact date on public feed, never fallback to another date',async()=>{
 const fetcher=async(url,opts)=>{assert.equal(url,RSS);assert.equal(opts.redirect,'manual');return new Response(fixture)};
 const result=await detectRSS('2026-12-04',{fetcher});assert.equal(result.found,true);assert.equal(result.url,link);assert.equal(result.method,'rss');
 assert.equal((await detectRSS('2026-12-05',{fetcher})).found,false);
});
test('403 surfaced; no redirect or retry',async()=>{
 let count=0;await assert.rejects(detectRSS('2026-12-04',{fetcher:async()=>{count++;return new Response(null,{status:403})}}),/RSS HTTP 403/);assert.equal(count,1);
});
test('reject malformed XML, HTML, and custom DTDs',()=>{
 for(const bad of ['<html><body>Forbidden</body></html>','<rss><channel>','<!DOCTYPE rss [<!ENTITY x "test">]><rss><channel/></rss>'])assert.throws(()=>parseRSS(bad));
});

test('use direct broadcaster RSS endpoint',()=>{assert.equal(RSS,'https://rssraw.enacastapis.com/podcast_rss/onacodinenca/eix59.rss')});
