// Read-only detection of the daily bulletin from the official EnaCast programme page.
// No guessed episode IDs, no fallback to yesterday, no publication side effects.
export const SOURCE='https://alacarta.onacodinenca.cat/podcasts/eix59/';
export function chooseEpisode(date,links){
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
 if(!m)throw Error('Data incorrecta');
 const d=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw Error('Data incorrecta');
 const found=new Map();
 for(const a of links){
  const title=String(a.title||'').replace(/\s+/g,' ').trim();
  const t=/^#(\d+)\s*[-–—]\s*Eix\s*59\s+del\s+(\d{1,2})\/(\d{1,2})\/(\d{4})$/i.exec(title);
  if(!t||Number(t[2])!==Number(m[3])||Number(t[3])!==Number(m[2])||t[4]!==m[1])continue;
  let url;try{url=new URL(a.href,SOURCE)}catch{continue}
  if(url.origin!==new URL(SOURCE).origin||url.username||url.password||!/^\/podcasts\/eix59\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)||url.search||url.hash)continue;
  if(!url.pathname.endsWith('/'))url.pathname+='/';
  found.set(url.href,{title,episode_number:t[1],url:url.href});
 }
 if(found.size!==1)return {found:false,date,reason:found.size?'ambiguous':'not_found',matches:found.size,source:SOURCE};
 return {found:true,date,...found.values().next().value,source:SOURCE};
}
export async function detectEpisode(date,{fetcher=globalThis.fetch,Rewriter=globalThis.HTMLRewriter}={}){
 // Validate even before any external request.
 chooseEpisode(date,[]);
 const response=await fetcher(SOURCE,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'Accept':'text/html','Cache-Control':'no-cache'},cf:{cacheTtl:0,cacheEverything:false}});
 if(!response.ok)throw Error('EnaCast HTTP '+response.status);
 if(!response.headers.get('content-type')?.toLowerCase().includes('text/html'))throw Error('EnaCast no ha retornat HTML');
 const links=[];
 let active=null;
 const handler={
  element(e){
   const record={href:e.getAttribute('href'),title:''};
   active=record;
   e.onEndTag(()=>{links.push(record);if(active===record)active=null});
  },
  text(t){if(active&&active.title.length<2048)active.title+=t.text}
 };
 const rewritten=new Rewriter().on('a[href]',handler).transform(response);
 // HTMLRewriter executes while the transformed response body is consumed.
 const reader=rewritten.body.getReader();
 let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>5*1024*1024)throw Error('Resposta EnaCast massa gran')}}
 finally{try{await reader.cancel()}catch{}}
 return chooseEpisode(date,links);
}
