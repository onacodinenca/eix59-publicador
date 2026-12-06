/* Eix 59: thread planning. Count is an estimate, not the official X validator. */
(function(root){
"use strict";
const LIMIT=280, LINK_WEIGHT=25;
function weight(text){
 let n=0;
 for(const c of String(text).normalize("NFC")){
  const p=c.codePointAt(0);
  n+=(p<=0x10ff||(p>=0x2000&&p<=0x200d)||(p>=0x2010&&p<=0x201f)||(p>=0x2032&&p<=0x2037))?1:2;
 }
 return n;
}
const body=heads=>heads.map(x=>"💥"+x).join("\n\n");
function plan(heads,format="single",breaks=[]){
 const entries=heads.map((text,i)=>({text:String(text).trim(),i})).filter(x=>x.text);
 if(!entries.length)return [];
 let groups=[];
 if(format==="single")groups=[entries.map(x=>x.text)];
 else if(format==="manual"){
  for(const entry of entries){if(!groups.length||breaks[entry.i])groups.push([]);groups[groups.length-1].push(entry.text)}
 }else if(format==="auto"){
  for(const entry of entries){
   if(!groups.length){groups.push([entry.text]);continue}
   const last=groups[groups.length-1];
   if(weight(body([...last,entry.text]))+(groups.length===1?LINK_WEIGHT:0)>LIMIT)groups.push([entry.text]);
   else last.push(entry.text);
  }
 }else throw Error("Format desconegut");
 return groups.map((group,i)=>({position:i+1,heads:group,text:body(group),hasLink:i===0,count:weight(body(group))+(i===0?LINK_WEIGHT:0)}));
}
root.EixThread={plan,weight,LIMIT};
})(typeof window==="undefined"?globalThis:window);
