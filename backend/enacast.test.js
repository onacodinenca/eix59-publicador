import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCE,chooseEpisode,detectEpisode} from './enacast.js';
const regular={title:'#2436 - Eix 59 del 4/12/2026',href:'/podcasts/eix59/onacodinenca_podcast_15666/'};
const special={title:'#2433 - Eix 59 - Mor Miguel Peyró, doctor en filologia i col·laborador d’Ona Codinenca',href:'/podcasts/eix59/special/'};
test('real historical title and URL resolve exactly',()=>{
 const result=chooseEpisode('2026-12-04',[regular,special]);
 assert.equal(result.found,true);assert.equal(result.url,SOURCE+'onacodinenca_podcast_15666/');
 assert.equal(result.episode_number,'2436');
});
test('does not fall back to yesterday or special segments',()=>{
 for(const date of ['2026-12-05','2026-12-02'])assert.equal(chooseEpisode(date,[regular,special]).found,false);
});
test('same-day duplicates are ambiguous unless same URL',()=>{
 assert.equal(chooseEpisode('2026-12-04',[regular,regular]).found,true);
 const result=chooseEpisode('2026-12-04',[regular,{...regular,href:'/podcasts/eix59/another/'}]);
 assert.equal(result.found,false);assert.equal(result.reason,'ambiguous');
});
test('reject external, non-episode and tracking URLs',()=>{
 for(const href of ['https://example.com/podcasts/eix59/one/','/podcasts/eix59/','/podcasts/eix59/one/?track=1','https://user@alacarta.onacodinenca.cat/podcasts/eix59/one/'])assert.equal(chooseEpisode('2026-12-04',[{...regular,href}]).found,false);
 assert.throws(()=>chooseEpisode('2026-02-30',[]));
});
test('fetch fixed official origin and reject redirects without following',async()=>{
 await assert.rejects(detectEpisode('2026-12-04',{fetcher:async(url,opts)=>{assert.equal(url,SOURCE);assert.equal(opts.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://example.com/'}})}}),/HTTP 302/);
});
