/* Eix 59: local demo store. All records are simulations. */
(function(){
"use strict";
const KEY="eix59-history-v2";
function read(){const raw=localStorage.getItem(KEY);if(!raw)return {drafts:{},publications:[],events:[]};const data=JSON.parse(raw);if(!data.drafts||!Array.isArray(data.publications)||!Array.isArray(data.events))throw Error("Arxiu local incompatible");return data}
function mutate(fn){const data=read();fn(data);localStorage.setItem(KEY,JSON.stringify(data));return data}
const id=()=>crypto.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
function event(data,entry){data.events.push({id:id(),at:new Date().toISOString(),mode:"demo",...entry})}
window.EixStore={
read,
saveDraft(d,action){return mutate(data=>{data.drafts[d.date]={...d,updatedAt:new Date().toISOString(),mode:"demo"};event(data,{date:d.date,editor:d.editor,source:"Portal",level:"info",action,message:action==="scheduled"?"Publicació programada":action==="cancelled"?"Publicació desprogramada":"Esborrany desat"})})},
log(entry){return mutate(data=>event(data,entry))},
finish(d,status,details){return mutate(data=>{const at=new Date().toISOString();data.publications.push({id:id(),mode:"demo",...d,status,at,...details});data.drafts[d.date]={...d,stage:status==="published"?4:0,updatedAt:at,mode:"demo"};event(data,{date:d.date,editor:d.editor,source:"Simulador",level:status==="published"?"info":"error",action:status,message:status==="published"?"Publicació simulada completada":details.error||"Incidència simulada"})})},
startThread(d,posts){
 let attemptId;
 mutate(data=>{
  if(data.publications.some(p=>p.date===d.date&&['processing','partial'].includes(p.status)))throw Error("Hi ha un fil pendent de reprendre per aquesta data.");
  attemptId=id();const at=new Date().toISOString();
  data.publications.push({id:attemptId,mode:"demo",...d,status:"processing",at,episodeUrl:null,posts:posts.map(p=>({...p,status:"pending",sentAt:null})),text:posts.map(p=>p.text).join("\n\n")});
  data.drafts[d.date]={...d,stage:5,attemptId,updatedAt:at,mode:"demo"};
  event(data,{date:d.date,editor:d.editor,source:"Simulador",level:"info",action:"thread_started",message:"Inici de la prova · "+posts.length+" tuits",attemptId});
 });
 return attemptId;
},
threadStep(attemptId,action,details={}){
 return mutate(data=>{
  const p=data.publications.find(x=>x.id===attemptId);if(!p)throw Error("No s'ha trobat la simulació");
  if(!['processing','partial'].includes(p.status))throw Error("Simulació tancada");
  const at=new Date().toISOString(),entry={date:p.date,editor:p.editor,source:details.source||"X",level:"info",action,message:"",attemptId};
  if(action==="episode"){p.episodeUrl=details.url;p.posts[0].text+="\n\n"+details.url;entry.message="Enllaç de prova detectat i afegit al primer tuit";}
  else if(action==="post"){
   const post=p.posts.find(x=>x.status!=="sent");if(!post||post.position!==details.position||!p.episodeUrl)throw Error("Ordre del fil incorrecte");
   post.status="sent";post.sentAt=at;post.simulatedId=attemptId+"-"+post.position;post.error=null;
   p.status="processing";p.error=null;entry.position=post.position;entry.message="Tuit "+post.position+"/"+p.posts.length+" publicat (simulació)";
  }else if(action==="fail"){
   const post=p.posts.find(x=>x.status!=="sent");if(post&&details.source==="X"){post.status="failed";post.error=details.error;entry.position=post.position;}
   p.status=p.posts.some(x=>x.status==="sent")?"partial":"failed";p.error=details.error;entry.level="error";entry.message=details.error;
  }else if(action==="resume"){
   if(p.status!=="partial")throw Error("Només es poden reprendre fils parcials");
   p.status="processing";entry.message="Reprenent el fil des del primer tuit pendent";
  }else if(action==="complete"){
   if(!p.posts.every(x=>x.status==="sent"))throw Error("El fil no és complet");
   p.status="published";p.error=null;p.completedAt=at;entry.message="Publicació completa · "+p.posts.length+" tuits simulats";
  }else throw Error("Acció desconeguda");
  p.text=p.posts.map(x=>x.text).join("\n\n");p.updatedAt=at;
  const draft=data.drafts[p.date];
  if(draft?.attemptId===attemptId)data.drafts[p.date]={...draft,stage:p.status==="published"?4:p.status==="failed"?0:5,updatedAt:at};
  event(data,entry);
 });
},
csv(rows){return rows.map(row=>row.map(v=>{let s=String(v??"");if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(";")).join("\r\n")},
download(name,content,type="text/csv;charset=utf-8"){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
};
})();