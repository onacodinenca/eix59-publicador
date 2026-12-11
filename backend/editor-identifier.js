// International phone numbers only; no guessing country codes.
export function normalizePhone(value,{contact=false}={}){
 if(typeof value!=='string')return null;
 const s=value.trim();
 if(!/^[+0-9 ()-]+$/.test(s))return null;
 const clean=s.replace(/[ ()-]/g,'');
 const number=contact&&!clean.startsWith('+')?'+'+clean:clean;
 return /^\+[1-9]\d{6,14}$/.test(number)?number:null;
}
export function parseIdentifier(value){
 if(typeof value!=='string')return null;
 const raw=value.trim();
 if(raw.startsWith('+')){
  const phone=normalizePhone(raw);
  return phone?{id:'phone:'+phone,phone}:null;
 }
 if(!/^@?[a-zA-Z0-9_]{5,32}$/.test(raw))return null;
 const username=raw.replace(/^@/,'').toLowerCase();
 return {id:'tg:'+username,username};
}
export function publicIdentifier(id){
 if(id.startsWith('phone:'))return {username:null,telegram_label:'Tel. ••••'+id.slice(-4)};
 if(id.startsWith('tg:'))return {username:id.slice(3),telegram_label:'@'+id.slice(3)};
 return {username:null,telegram_label:'—'};
}
