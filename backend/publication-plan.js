import twitterText from 'twitter-text';
const {parseTweet}=twitterText;
const textOf=items=>items.map(x=>'💥'+x).join('\n\n');
export function publicationPlan(draft,episodeURL){
 if(typeof episodeURL!=='string'||episodeURL.length>2048||episodeURL.trim()!==episodeURL||/\s/.test(episodeURL))throw Error('Cal un enllaç HTTPS vàlid.');
 let url;try{url=new URL(episodeURL)}catch{throw Error('Cal un enllaç HTTPS vàlid.')}
 if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.'))throw Error('Cal un enllaç HTTPS vàlid.');
 const heads=JSON.parse(draft.headlines_json),breaks=JSON.parse(draft.thread_breaks_json),format=draft.publication_format;
 if(!Array.isArray(heads)||heads.length<1||heads.length>5||heads.some(x=>typeof x!=='string'||!x.trim())||!Array.isArray(breaks)||breaks.length!==heads.length||!['single','auto','manual'].includes(format))throw Error('Esborrany incompatible.');
 const clean=heads.map(x=>x.trim());
 const full=(group,first)=>textOf(group)+(first?'\n\n'+episodeURL:'');
 const groups=[];
 if(format==='single')groups.push(clean);
 else for(const [i,h] of clean.entries()){
  if(!groups.length){groups.push([h]);continue}
  const last=groups[groups.length-1];
  if(format==='manual'?breaks[i]:!parseTweet(full([...last,h],groups.length===1)).valid)groups.push([h]);
  else last.push(h);
 }
 const posts=groups.map((g,i)=>{const text=full(g,i===0),parsed=parseTweet(text);return {position:i+1,text,weighted_length:parsed.weightedLength,valid:parsed.valid,has_episode_link:i===0};});
 return {edition_date:draft.edition_date,revision:draft.revision,format,episode_url:episodeURL,valid:posts.every(p=>p.valid),posts,published:false,episode_verified:false};
}
