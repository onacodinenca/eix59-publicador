import {SaxesParser} from 'saxes';
import {EnaCastError} from './enacast.js';
export const RSS='https://rssraw.enacastapis.com/podcast_rss/onacodinenca/eix59.rss';
export function parseRSS(xml){
 const parser=new SaxesParser({xmlns:false});
 const stack=[],items=[];
 let current=null,root=false,channel=false;
 parser.on('doctype',()=>{throw Error('DOCTYPE forbidden')});
 parser.on('opentag',tag=>{
  stack.push(tag.name);
  if(stack.length>64)throw Error('XML nesting limit');
  const path=stack.join('/');
  if(path==='rss')root=true;
  if(path==='rss/channel')channel=true;
  if(path==='rss/channel/item')current={title:'',href:''};
 });
 function append(value){
  if(!current)return;
  const path=stack.join('/');
  const key=path==='rss/channel/item/title'?'title':path==='rss/channel/item/link'?'href':null;
  if(key){current[key]+=value;if(current[key].length>4096)throw Error('RSS field too long')}
 }
 parser.on('text',append);parser.on('cdata',append);
 parser.on('closetag',()=>{
  if(stack.join('/')==='rss/channel/item'&&current){items.push(current);current=null;if(items.length>10000)throw Error('RSS item limit')}
  stack.pop();
 });
 parser.write(xml).close();
 if(!root||!channel)throw Error('Not RSS');
 return items.map(x=>({title:x.title.trim(),href:x.href.trim()}));
}
// EnaCast's raw RSS uses unnumbered titles and an XML-escaped HTML anchor in <link>.
export function chooseRSSEpisode(date,items){
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
 if(!m)throw Error('Data incorrecta');
 const d=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw Error('Data incorrecta');
 const found=new Map();
 for(const item of items){
  const title=String(item.title||'').replace(/\s+/g,' ').trim();
  const t=/^Eix\s*59\s+del\s+(\d{1,2})\/(\d{1,2})\/(\d{4})$/i.exec(title);
  if(!t||Number(t[1])!==Number(m[3])||Number(t[2])!==Number(m[2])||t[3]!==m[1])continue;
  const raw=String(item.href||'').trim();
  const anchor=/^<a\s+href\s*=\s*(["'])([^"']+)\1\s*>\s*[^<>]*\s*<\/a>$/i.exec(raw);
  const href=anchor?anchor[2]:raw;
  let url;try{url=new URL(href)}catch{continue}
  if(url.origin!=='https://enacast.com'||url.username||url.password||url.search||url.hash||!/^\/onacodinenca\/programs\/eix59\/onacodinenca_podcast_\d+\/?$/.test(url.pathname))continue;
  const id=/onacodinenca_podcast_(\d+)\/?$/.exec(url.pathname)[1];
  const canonical='https://enacast.com/onacodinenca/programs/eix59/onacodinenca_podcast_'+id;
  found.set(canonical,{title,url:canonical,podcast_id:id});
 }
 if(found.size!==1)return {found:false,date,reason:found.size?'ambiguous':'not_found',matches:found.size};
 return {found:true,date,...found.values().next().value};
}
export async function detectRSS(date,{fetcher=globalThis.fetch}={}){
 chooseRSSEpisode(date,[]);
 let response;
 try{response=await fetcher(RSS,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Accept:'application/rss+xml, application/xml, text/xml;q=0.9'}})}
 catch{throw new EnaCastError('EnaCast RSS: error de connexió')}
 if(!response.ok)throw new EnaCastError('EnaCast RSS HTTP '+response.status);
 let reader;
 try{
  reader=response.body.getReader();
  const dec=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,xml='';
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8*1024*1024)throw new EnaCastError('EnaCast RSS: resposta massa gran');xml+=dec.decode(value,{stream:true})}
  xml+=dec.decode();
  const items=parseRSS(xml);
  const result=chooseRSSEpisode(date,items);
  return {...result,source:RSS,items_scanned:items.length,method:'rss'};
 }catch(e){if(e instanceof EnaCastError)throw e;throw new EnaCastError('EnaCast RSS: XML no vàlid o format inesperat')}
 finally{if(reader){try{await reader.cancel()}catch{}}}
}
