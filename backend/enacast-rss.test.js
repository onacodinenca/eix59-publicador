import test from 'node:test';
import assert from 'node:assert/strict';
import {RSS,parseRSS,detectRSS,chooseRSSEpisode} from './enacast-rss.js';
const base='https://enacast.com/onacodinenca/programs/eix59/onacodinenca_podcast_';
const link=base+'15666';
const item=(title,id)=>'<item><title>'+title+'</title><link>&lt;a href=\''+base+id+'\'&gt;Link to the podcast&lt;/a&gt;</link></item>';
// Minimal fixture matching the actual RSS shared by the broadcaster.
const fixture='<rss version="2.0"><channel><title>Eix 59 - Ona Codinenca</title><link>'+RSS+'</link>'+item('Eix 59 del 11/12/2026','15695')+item('Eix 59 del 4/12/2026','15666')+item('Eix 59 - Entrevista &amp; notícies','15653')+'</channel></rss>';
test('parse real RSS structure, including XML-escaped HTML anchors',()=>{
 const items=parseRSS(fixture);assert.equal(items.length,3);
 assert.equal(items[1].href,"<a href='"+link+"'>Link to the podcast</a>");
 assert.equal(items[2].title,'Eix 59 - Entrevista & notícies');
});
test('exact dates resolve real official links without fallback',async()=>{
 const fetcher=async(url,opts)=>{assert.equal(url,RSS);assert.equal(opts.redirect,'manual');return new Response(fixture)};
 const result=await detectRSS('2026-12-04',{fetcher});assert.equal(result.found,true);assert.equal(result.url,link);assert.equal(result.method,'rss');assert.equal(result.podcast_id,'15666');
 assert.equal((await detectRSS('2026-12-11',{fetcher})).url,base+'15695');
 assert.equal((await detectRSS('2026-12-05',{fetcher})).found,false);
});
test('distinct same-day links are ambiguous, identical links deduplicate',()=>{
 const a={title:'Eix 59 del 4/12/2026',href:link};
 assert.equal(chooseRSSEpisode('2026-12-04',[a,a]).found,true);
 assert.equal(chooseRSSEpisode('2026-12-04',[a,{...a,href:base+'15667'}]).reason,'ambiguous');
});
test('reject special titles, other programmes, foreign URLs and noncanonical links',()=>{
 const title='Eix 59 del 4/12/2026';
 for(const href of ['https://example.com/onacodinenca/programs/eix59/onacodinenca_podcast_15666',link+'?track=1',link.replace('/eix59/','/other/'),'javascript:alert(1)',"<a href='"+link+"' onclick='x'>test</a>"])assert.equal(chooseRSSEpisode('2026-12-04',[{title,href}]).found,false);
 assert.equal(chooseRSSEpisode('2026-12-04',[{title:'Eix 59 - Entrevista',href:link}]).found,false);
 assert.throws(()=>chooseRSSEpisode('2026-02-30',[]));
});
test('403 surfaced; no redirect or retry',async()=>{
 let count=0;await assert.rejects(detectRSS('2026-12-04',{fetcher:async()=>{count++;return new Response(null,{status:403})}}),/RSS HTTP 403/);assert.equal(count,1);
});
test('reject malformed XML, HTML, and custom DTDs',()=>{
 for(const bad of ['<html><body>Forbidden</body></html>','<rss><channel>','<!DOCTYPE rss [<!ENTITY x "test">]><rss><channel/></rss>'])assert.throws(()=>parseRSS(bad));
});
test('use direct broadcaster RSS endpoint',()=>{assert.equal(RSS,'https://rssraw.enacastapis.com/podcast_rss/onacodinenca/eix59.rss')});
