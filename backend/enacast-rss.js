import {SaxesParser} from 'saxes';
import {chooseEpisode,EnaCastError} from './enacast.js';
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
export async function detectRSS(date,{fetcher=globalThis.fetch}={}){
 chooseEpisode(date,[]);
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
  const result=chooseEpisode(date,items);
  return {...result,source:RSS,items_scanned:items.length,method:'rss'};
 }catch(e){if(e instanceof EnaCastError)throw e;throw new EnaCastError('EnaCast RSS: XML no vàlid o format inesperat')}
 finally{if(reader){try{await reader.cancel()}catch{}}}
}
