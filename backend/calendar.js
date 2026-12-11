import {parseIdentifier,publicIdentifier} from './editor-identifier.js';
// Calendar imports and reminder planning. No Telegram sends or cron.
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function parseCalendar(csv){
 if(typeof csv!=='string'||csv.length>64000)throw Error('CSV massa gran o incorrecte');
 const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const sep=lines[0]?.includes(';')?';':',',cols=s=>s.split(sep).map(x=>x.trim());
 if(cols(lines[0]||'').join(',').toLowerCase()!=='data,editor,telegram')throw Error('Capçalera esperada: data,editor,telegram');
 if(lines.length<2||lines.length>367)throw Error('Calen entre 1 i 366 torns');
 const dates=new Set(),people=new Map(),rows=[];
 for(let i=1;i<lines.length;i++){
  const c=cols(lines[i]),[date,name,handle]=c;
  if(c.length!==3||!validDate(date)||!name||name.length>100||/["\x00-\x1f\x7f]/.test(name)||!parseIdentifier(handle))throw Error('Fila '+(i+1)+' incorrecta');
  if(dates.has(date))throw Error('Data duplicada: '+date);
  const identity=parseIdentifier(handle),{id,username}=identity;
  if(people.has(id)&&people.get(id)!==name)throw Error('Noms diferents per al mateix identificador');
  dates.add(date);people.set(id,name);rows.push({date,name,username:username??null,id});
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date));
}
export async function importCalendar(db,rows,actor){
 // Add/update supplied dates only. Existing linked private chat IDs are preserved.
 // Limit batch size to keep one import atomic within D1 constraints.
 const statements=[];
 const people=new Map(rows.map(x=>[x.id,x]));
 for(const p of people.values())statements.push(db.prepare("INSERT INTO editors(id,name,active) VALUES(?,?,1) ON CONFLICT(id) DO UPDATE SET name=excluded.name,active=1").bind(p.id,p.name));
 for(const r of rows)statements.push(db.prepare("INSERT INTO shifts(edition_date,editor_id) VALUES(?,?) ON CONFLICT(edition_date) DO UPDATE SET editor_id=excluded.editor_id").bind(r.date,r.id));
 statements.push(db.prepare("INSERT INTO event_log(id,actor,source,level,action,message,created_at) VALUES(?,?,'Calendari','info','calendar_import',?,?)").bind(crypto.randomUUID(),actor,rows.length+' torns importats',new Date().toISOString()));
 // D1 batch is atomic; do not silently split an import.
 if(statements.length>100)throw Error('Massa torns/editors per importació atòmica. Divideix el CSV en blocs de fins a 45 dies.');
 await db.batch(statements);
 return {saved:true,shifts:rows.length};
}
export function reminderPlan({date,time,shift,draftStatus,published,delivered=[]}){
 if(!validDate(date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Data o hora incorrecta');
 if(!shift||published||draftStatus==='published')return [];
 const ready=['scheduled','processing','uncertain'].includes(draftStatus);
 const portal='https://eix59-publicador.radio-e42.workers.dev/';
 const results=[];
 const add=(kind,due,until,destination,text,linked)=>{if(time>=due&&time<until&&!delivered.includes(kind))results.push({kind,destination,text,linked});};
 if(!ready){
  add('first','18:30','19:15','private','👋 '+shift.name+'! Recorda que encara tens pendents els titulars de l’Eix 59 d’avui.\n'+portal,!!shift.linked);
  add('second','19:15','19:30','private','⏰ '+shift.name+', queden pocs minuts per començar l’informatiu i encara no tenim el tuit programat!\n'+portal,!!shift.linked);
 }
 add('failure','19:35','20:00','group','🚨 El tuit de l’Eix 59 encara no consta com a publicat. Responsable: '+shift.name+'. Revisa el portal.\n'+portal,true);
 return results;
}
export async function calendarList(db){
 const r=await db.prepare("SELECT s.edition_date AS date,e.name,e.id,CASE WHEN e.telegram_chat_id IS NOT NULL AND e.telegram_chat_id<>'' THEN 1 ELSE 0 END AS linked FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE e.active=1 ORDER BY s.edition_date DESC LIMIT 366").all();
 return r.results.map(({id,...x})=>({...x,...publicIdentifier(id)}));
}
export async function previewReminders(db,date,time){
 if(!validDate(date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Data o hora incorrecta');
 const shift=await db.prepare("SELECT e.name,CASE WHEN e.telegram_chat_id IS NOT NULL AND e.telegram_chat_id<>'' THEN 1 ELSE 0 END AS linked FROM shifts s JOIN editors e ON e.id=s.editor_id WHERE s.edition_date=? AND e.active=1").bind(date).first();
 const draft=await db.prepare('SELECT status FROM drafts WHERE edition_date=?').bind(date).first();
 const publication=await db.prepare("SELECT id FROM publications WHERE edition_date=? AND status='published' LIMIT 1").bind(date).first();
 const r=await db.prepare('SELECT kind FROM reminder_deliveries WHERE edition_date=?').bind(date).all();
 return {date,time,shift,draft_status:draft?.status||null,published:!!publication,messages:reminderPlan({date,time,shift,draftStatus:draft?.status,published:!!publication,delivered:r.results.map(x=>x.kind)}),sent:false};
}
