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
csv(rows){return rows.map(row=>row.map(v=>{let s=String(v??"");if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(";")).join("\r\n")},
download(name,content,type="text/csv;charset=utf-8"){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
};
})();