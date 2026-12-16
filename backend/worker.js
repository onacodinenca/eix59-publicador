import {changeSchedule,schedulingEnabled} from './draft-scheduling.js';
import { mediaRequest } from './instagram-media.js';
import { inspectTick, scheduledTick } from './scheduler.js';
import { getInstagramDecision, saveInstagramDecision } from './instagram-editions.js';
import { instagramHTML, instagramJS } from './instagram-portal.js';
import { publicIdentifier } from './editor-identifier.js';
import { beginLink, finishLink } from './telegram-link.js';
import { parseCalendar, importCalendar, calendarList, previewReminders } from './calendar.js';
import { calendarHTML, calendarJS } from './calendar-portal.js';
import { EnaCastError } from './enacast.js';
import { detectRSS } from './enacast-rss.js';
import { telegramTest } from './telegram.js';
import { publicationPlan } from './publication-plan.js';
import { portalHTML, editorJS, threadJS } from './editor-portal.js';
import { checkX } from './x-oauth.js';
// Cloudflare Access authenticates the direct Worker invocation.
// Fail closed: never trust a caller-provided identity header.
async function identity(ctx){
  if(!ctx?.access)return null;
  try {
    const user=await ctx.access.getIdentity();
    return typeof user?.email==='string' && user.email.trim() ? user.email : null;
  }catch{return null;}
}
const json=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function dateOK(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
export default {
 async fetch(request,env,ctx){
  try {
   const actor=await identity(ctx);if(!actor)return json({error:'No autoritzat'},401);
   const url=new URL(request.url),path=url.pathname;
   if(request.method==='GET'&&path==='/api/scheduler/preview'){
    const date=url.searchParams.get('date'),time=url.searchParams.get('time');
    if(!date||!dateOK(date)||!time||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))return json({error:'Data o hora incorrecta'},400);
    return json(await inspectTick(env,{date,time},{simulateScheduled:url.searchParams.get('assume_scheduled')==='1'}));
   }
   const mediaMatch=path.match(/^\/api\/instagram\/media\/(\d{4}-\d{2}-\d{2})\/(status|download|upload)$/);
   if(mediaMatch&&dateOK(mediaMatch[1]))return mediaRequest(env,request,mediaMatch[1],mediaMatch[2]);
   const igMatch=path.match(/^\/api\/instagram\/editions\/(\d{4}-\d{2}-\d{2})$/);
   if(igMatch&&dateOK(igMatch[1])&&request.method==='GET')return json(await getInstagramDecision(env.DB,igMatch[1]));
   if(igMatch&&dateOK(igMatch[1])&&request.method==='PUT'){
    if(request.headers.get('X-Eix59-Editor')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Petició no permesa'},403);
    const raw=await request.text();if(raw.length>1024)return json({error:'Massa dades'},413);
    let b;try{b=JSON.parse(raw)}catch{return json({error:'JSON incorrecte'},400)}
    const result=await saveInstagramDecision(env.DB,igMatch[1],b,actor);return json(result,result.status||200);
   }
   if(request.method==='GET'&&path==='/instagram'){
    return new Response(instagramHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
   }
   if(request.method==='GET'&&path==='/portal/instagram.js')return new Response(instagramJS,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
   if(request.method==='GET'&&path==='/telegram-link'){
    return new Response("<!doctype html><html lang=\"ca\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Eix59 · Vincula Telegram</title><style>body{font:16px/1.5 system-ui;max-width:640px;margin:40px auto;padding:20px;background:#f4f5ef;color:#20251a}section{background:white;border:1px solid #e1e4dc;border-radius:12px;padding:22px}button,input{font:inherit;padding:10px;border:1px solid #d6ddca;border-radius:8px}button{background:#697637;color:white;cursor:pointer;margin:8px 0}button:disabled{opacity:.5}a{color:#697637}label{display:block;font-weight:650}p{overflow-wrap:anywhere}</style><a href=\"/calendar\">← Calendari</a><h1>Vincula el teu Telegram</h1><section><p>El bot només podrà enviar-te avisos privats després que iniciïs una conversa amb ell. Si et vincules per telèfon, el bot et demanarà compartir el teu propi contacte.</p><label for=\"username\">Usuari o telèfon de Telegram (el del CSV)</label><input id=\"username\" placeholder=\"@usuari o +34…\" maxlength=\"33\" autocomplete=\"off\"><br><button id=\"begin\">Genera enllaç personal</button><div id=\"step\" hidden><p><a id=\"open\" target=\"_blank\" rel=\"noopener noreferrer\">Obre Telegram i prem Inicia / Start</a></p><button id=\"finish\">Comprova la vinculació</button><p>Si Telegram no envia el codi automàticament, selecciona i copia aquesta ordre sencera al xat privat del bot:</p><input id=\"command\" readonly style=\"width:100%;box-sizing:border-box;font-family:monospace\"><button id=\"copy\" type=\"button\">Copia l’ordre</button><p>El codi caduca al cap de 10 minuts.</p></div><p id=\"status\" role=\"status\"></p></section><script src=\"/portal/telegram-link.js\" defer></script></html>",{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
   }
   if(request.method==='GET'&&path==='/portal/telegram-link.js')return new Response("const $=s=>document.getElementById(s);\nlet challenge=null;\nasync function api(action,body){const r=await fetch('/api/telegram/link/'+action,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/json','X-Eix59-Editor':'1'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.error||'HTTP '+r.status);return d}\n$('username').oninput=()=>{challenge=null;$('step').hidden=true;$('status').textContent=''};\n$('begin').onclick=async()=>{const b=$('begin'),username=$('username').value.trim().replace(/^@/,'').toLowerCase();b.disabled=true;challenge=null;$('step').hidden=true;$('status').textContent='Generant…';try{const d=await api('begin',{username});if($('username').value.trim().replace(/^@/,'').toLowerCase()!==username)return;if(d.linked){$('status').textContent='Aquest usuari ja està vinculat.';return}challenge={username,code:d.code};$('open').href=d.bot_url;$('command').value='/start '+d.code;$('step').hidden=false;$('status').textContent=d.requires_contact?'Obre Telegram i envia l’ordre. Torna aquí i prem Comprova: el bot et demanarà el contacte.':'Obre Telegram, prem Start i torna aquí.'}catch(e){$('status').textContent=e.message}finally{b.disabled=false}};\n$('copy').onclick=async()=>{const c=$('command');c.focus();c.select();try{await navigator.clipboard.writeText(c.value);$('status').textContent='Ordre copiada. Enganxa-la al xat privat del bot i envia-la.'}catch{$('status').textContent='Ordre seleccionada. Prem ⌘C i enganxa-la al xat privat del bot.'}};\n$('finish').onclick=async()=>{if(!challenge)return;const b=$('finish');b.disabled=true;try{const d=await api('finish',challenge);if(d.linked){challenge=null;$('step').hidden=true;$('status').textContent='Vinculació correcta. Ja pots rebre avisos privats.'}else $('status').textContent=({queue_full:'Cua de Telegram plena. Cal revisar-la sense eliminar missatges.',missing_code:'Telegram ha rebut /start sense codi. Copia l’ordre completa de dalt.',code_not_received:'Telegram no ha retornat cap missatge amb aquest codi. Comprova que l’has enviat al bot correcte.',not_private:'El codi no prové del xat privat del bot.',username_mismatch:'El codi ha arribat, però el teu usuari de Telegram no coincideix amb el del CSV. Revisa el teu @usuari a Configuració de Telegram.',outside_window:'El missatge és fora del període de validesa. Genera un enllaç nou.',contact_pending:'El bot et demana el contacte. Ves a Telegram, prem Comparteix el meu telèfon i torna a comprovar.',contact_mismatch:'El contacte no coincideix amb el número del CSV o no és el teu propi contacte.',contact_prompt_uncertain:'No s’ha pogut confirmar la petició de contacte. Genera un enllaç nou.',invalid_chat:'Telegram no ha retornat un xat privat vàlid.',ambiguous:'Més d’un compte coincideix. Vinculació aturada.'})[d.reason]||'Vinculació encara pendent.'}catch(e){$('status').textContent=e.message}finally{b.disabled=false}};",{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
   if(request.method==='POST'&&(path==='/api/telegram/link/begin'||path==='/api/telegram/link/finish')){
    if(request.headers.get('X-Eix59-Editor')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Petició no permesa'},403);
    const raw=await request.text();if(raw.length>1024)return json({error:'Massa dades'},413);
    try{const b=JSON.parse(raw);return json(path.endsWith('/begin')?await beginLink(env,actor,b.username):await finishLink(env,actor,b.username,b.code))}catch(e){return json({error:'Vinculació: '+(e instanceof Error&&/^(Usuari |Bot |Telegram HTTP |No es pot consultar Telegram|Codi caducat|Dades incorrectes|Resposta Telegram|No s’ha pogut vincular)/.test(e.message)?e.message:'error intern o configuració incompleta')},400)}
   }
   if(request.method==='GET'&&path==='/calendar'){
    return new Response(calendarHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
   }
   if(request.method==='GET'&&path==='/portal/calendar.js')return new Response(calendarJS,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
   if(request.method==='GET'&&path==='/api/calendar')return json({rows:await calendarList(env.DB)});
   if(request.method==='GET'&&path==='/api/calendar/reminders'){
    const date=url.searchParams.get('date'),time=url.searchParams.get('time');
    if(!date||!dateOK(date)||!time||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))return json({error:'Data o hora incorrecta'},400);
    return json(await previewReminders(env.DB,date,time));
   }
   if(request.method==='POST'&&(path==='/api/calendar/preview'||path==='/api/calendar/import')){
    if(request.headers.get('X-Eix59-Editor')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Petició no permesa'},403);
    const raw=await request.text();if(raw.length>130000)return json({error:'Massa dades'},413);
    let b,rows;try{b=JSON.parse(raw);rows=parseCalendar(b?.csv)}catch(e){return json({error:e.message},400)}
    if(path.endsWith('/preview'))return json({rows:rows.map(({id,date,name})=>({date,name,...publicIdentifier(id)}))});
    if(new Set(rows.map(r=>r.id)).size+rows.length+1>100)return json({error:'Divideix el CSV en blocs de fins a 45 dies'},400);
    return json(await importCalendar(env.DB,rows,actor));
   }
   if(request.method==='GET'&&path==='/telegram-check'){
    const nonce=crypto.randomUUID().replaceAll('-','');
    return new Response(`<!doctype html><html lang="ca"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Eix59 · Telegram</title><style>body{font:18px/1.5 system-ui;max-width:38rem;margin:10vh auto;padding:24px}button{font:inherit;padding:12px 20px;cursor:pointer}pre{white-space:pre-wrap}</style><a href="/">← Redacció</a><h1>Prova de Telegram</h1><p>Envia un únic missatge de prova al grup configurat. No activa recordatoris.</p><button id="send">Envia missatge de prova</button><pre id="result" aria-live="polite"></pre><script nonce="${nonce}">const b=document.getElementById('send'),o=document.getElementById('result');b.onclick=async()=>{b.disabled=true;o.textContent='Enviant…';try{const r=await fetch('/api/telegram/test',{method:'POST',credentials:'same-origin',headers:{'X-Eix59-Telegram':'1'},redirect:'error'});o.textContent=JSON.stringify(await r.json(),null,2)}catch{o.textContent='Resultat desconegut. Comprova Telegram abans de repetir.'}};</script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
   }
   if(request.method==='POST'&&path==='/api/telegram/test'){
    if(request.headers.get('X-Eix59-Telegram')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')))return json({error:'Petició no permesa'},403);
    const result=await telegramTest(env);return json(result,result.ok?200:502);
   }
   if(request.method==='GET'&&(path==='/'||path==='/portal')){
    return new Response(portalHTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
   }
   if(request.method==='GET'&&(path==='/portal/editor.js'||path==='/portal/thread.js')){
    return new Response(path.endsWith('/editor.js')?editorJS:threadJS,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
   }
   if((path==='/x-check'||path==='/x-connect')&&request.method==='GET'){
    const nonce=crypto.randomUUID().replaceAll('-','');
    return new Response(`<!doctype html><html lang="ca"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Eix59 · Connexió X</title><style>body{font:18px system-ui;max-width:38rem;margin:10vh auto;padding:24px}button{font:inherit;padding:12px 20px;cursor:pointer}p{line-height:1.5}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>Connexió amb X</h1><p>Comprova si el compte autoritzat és @Eix59. Pot renovar el token i consultar X. No publica cap tuit.</p><button id="check" type="button">Comprovar connexió</button><pre id="result" aria-live="polite"></pre><script nonce="${nonce}">const b=document.getElementById('check'),out=document.getElementById('result');b.onclick=async()=>{b.disabled=true;out.textContent='Comprovant...';try{const r=await fetch('/api/x/check',{method:'POST',credentials:'same-origin',headers:{'X-Eix59-Check':'1'},redirect:'error'});out.textContent=JSON.stringify(await r.json(),null,2)}catch{out.textContent='Error de connexió. Torna a obrir la pàgina i comprova la sessió.'}finally{b.disabled=false}};</script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
   }
   if(path==='/api/x/check'&&request.method==='POST'){
    // Custom header requires a CORS preflight from any other origin.
    // No CORS permissions are issued by this Worker; ordinary forms cannot set it.
    if(request.headers.get('X-Eix59-Check')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')))return json({error:'Petició no permesa'},403);
    const result=await checkX(env);
    return json(result.body,result.status);
   }
   if(request.method==='GET'&&path==='/api/enacast/episode'){
    const date=url.searchParams.get('date');if(!date||!dateOK(date))return json({error:'Data incorrecta'},400);
    try{return json(await detectRSS(date))}catch(e){return json({error:e instanceof EnaCastError?e.code:'EnaCast: error intern del detector'},502)}
   }
   if(request.method==='GET'&&path==='/publication-check'){
    const nonce=crypto.randomUUID().replaceAll('-','');
    return new Response(`<!doctype html><html lang="ca"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Eix59 · Validació de publicació</title><style>body{font:16px/1.5 system-ui;max-width:760px;margin:32px auto;padding:20px;background:#f4f5ef;color:#20251a}section{background:white;border:1px solid #e1e4dc;border-radius:14px;padding:22px}label{display:block;font-weight:650;margin-top:12px}input{font:inherit;width:100%;box-sizing:border-box;padding:10px;border:1px solid #bcc4ae;border-radius:8px}button{font:inherit;padding:10px 18px;background:#697637;color:white;border:0;border-radius:8px;margin-top:16px;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid #e1e4dc;padding:14px;border-radius:8px}a{color:#697637}</style><a href="/">← Redacció</a><h1>Validació de publicació</h1><section><p>Busca l’episodi per data o introdueix manualment l’enllaç. Valida els titulars desats. Aquesta prova no publica res ni contacta amb X. Si introdueixes un enllaç manualment, només se’n valida la sintaxi.</p><label for="date">Data de l'esborrany</label><input id="date" type="date"><label for="url">Enllaç HTTPS de l'episodi</label><input id="url" type="url" placeholder="https://…" maxlength="2048"><button id="detect">Busca l’episodi a EnaCast</button> <button id="check">Valida els tuits</button><p id="status" role="status"></p><div id="posts"></div></section><script nonce="${nonce}">const $=s=>document.getElementById(s);const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const part=k=>p.find(x=>x.type===k).value;$('date').value=part('year')+'-'+part('month')+'-'+part('day');$('date').onchange=()=>{$('url').value='';$('posts').replaceChildren();$('status').textContent=''};$('detect').onclick=async()=>{const date=$('date').value,b=$('detect');b.disabled=true;$('date').disabled=true;$('url').value='';$('posts').replaceChildren();$('status').textContent='Cercant episodi…';try{const r=await fetch('/api/enacast/episode?date='+encodeURIComponent(date),{credentials:'same-origin',redirect:'error'});const d=await r.json();if(!r.ok)throw Error(d.error||'HTTP '+r.status);if(d.found){$('url').value=d.url;$('status').textContent='Detectat: '+d.title}else $('status').textContent=d.reason==='ambiguous'?'Més d’un episodi coincideix. Cal revisar-los.':'No hi ha cap episodi diari amb aquesta data al canal RSS.'}catch(e){$('status').textContent='Error: '+e.message}finally{b.disabled=false;$('date').disabled=false}};$('check').onclick=async()=>{const b=$('check'),out=$('posts');b.disabled=true;out.replaceChildren();$('status').textContent='Validant…';try{const r=await fetch('/api/publication/plan',{method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/json','X-Eix59-Editor':'1'},body:JSON.stringify({date:$('date').value,episode_url:$('url').value})});const d=await r.json();if(!r.ok)throw Error(d.error||'HTTP '+r.status);$('status').textContent=(d.valid?'Text vàlid':'Cal corregir algun tuit')+' · revisió '+d.revision+' · '+d.posts.length+' tuit(s) · no publicat';for(const p of d.posts){const h=document.createElement('h3'),pre=document.createElement('pre');h.textContent='Tuit '+p.position+' · '+p.weighted_length+'/280 · '+(p.valid?'Vàlid':'No vàlid');pre.textContent=p.text;out.append(h,pre)}}catch(e){$('status').textContent='Error: '+e.message}finally{b.disabled=false}};</script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
   }
   if(request.method==='POST'&&path==='/api/publication/plan'){
    if(request.headers.get('X-Eix59-Editor')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Petició no permesa'},403);
    const raw=await request.text();if(raw.length>4096)return json({error:'Massa dades'},413);
    let b;try{b=JSON.parse(raw)}catch{return json({error:'JSON incorrecte'},400)}
    if(!b||typeof b.date!=='string'||!dateOK(b.date))return json({error:'Data incorrecta'},400);
    const draft=await env.DB.prepare('SELECT * FROM drafts WHERE edition_date=?').bind(b.date).first();
    if(!draft)return json({error:'No hi ha cap esborrany desat per a aquesta data'},404);
    try{return json(publicationPlan(draft,b.episode_url))}catch(e){return json({error:e.message},400)}
   }
   if(request.method==='GET'&&path==='/api/history'){
    const date=url.searchParams.get('date');if(date&&!dateOK(date))return json({error:'Data incorrecta'},400);
    const where=date?' WHERE edition_date = ?':'';
    const query=(table,sort,limit)=>{const stmt=env.DB.prepare('SELECT * FROM '+table+where+' ORDER BY '+sort+' DESC LIMIT '+limit);return date?stmt.bind(date):stmt;};
    const [drafts,publications,events]=await env.DB.batch([query('drafts','edition_date',500),query('publications','attempted_at',500),query('event_log','created_at',2000)]);
    const postsStmt=env.DB.prepare('SELECT pp.* FROM publication_posts pp JOIN (SELECT id FROM publications'+where+' ORDER BY attempted_at DESC LIMIT 500) p ON pp.publication_id=p.id ORDER BY pp.publication_id,pp.position');const posts=await (date?postsStmt.bind(date):postsStmt).all();return json({drafts:drafts.results,publications:publications.results.map(p=>({...p,posts:posts.results.filter(x=>x.publication_id===p.id)})),events:events.results,limits:{drafts:500,publications:500,events:2000}});
   }
   if(request.method==='GET'&&path==='/api/scheduling/status')return json({enabled:schedulingEnabled(env)});
   const scheduleMatch=path.match(/^\/api\/drafts\/(\d{4}-\d{2}-\d{2})\/schedule$/);
   if(scheduleMatch&&dateOK(scheduleMatch[1])&&request.method==='POST'){
    if(request.headers.get('X-Eix59-Editor')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Petició no permesa'},403);
    const raw=await request.text();if(raw.length>1024)return json({error:'Massa dades'},413);
    let b;try{b=JSON.parse(raw)}catch{return json({error:'JSON incorrecte'},400)}
    const result=await changeSchedule(env,scheduleMatch[1],b,actor);return json(result,result.status||200);
   }
   const match=path.match(/^\/api\/drafts\/(\d{4}-\d{2}-\d{2})$/);
   if(match&&dateOK(match[1])&&request.method==='GET'){
    const row=await env.DB.prepare('SELECT * FROM drafts WHERE edition_date=?').bind(match[1]).first();return json({draft:row});
   }
   if(match&&dateOK(match[1])&&request.method==='PUT'){
    // Same-origin only; deploy UI and API on the same Access-protected origin.
    if(request.headers.get('X-Eix59-Editor')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Origen no permès'},403);
    const raw=await request.text();if(raw.length>16000)return json({error:'Massa dades'},413);
    let b;try{b=JSON.parse(raw)}catch{return json({error:'JSON incorrecte'},400)}
    if(!b||!Array.isArray(b.heads)||b.heads.length<1||b.heads.length>5||!b.heads.every(x=>typeof x==='string'&&x.trim().length>0&&x.length<=1000)||typeof b.editor!=='string'||!b.editor.trim()||b.editor.length>100||!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)||!['draft','scheduled'].includes(b.status)||!Number.isInteger(b.revision)||b.revision<0)return json({error:'Dades incorrectes'},400);
    const format=b.format??'single', breaks=b.breaks??b.heads.map(()=>false);if(!['single','auto','manual'].includes(format)||!Array.isArray(breaks)||breaks.length!==b.heads.length||breaks.some(x=>typeof x!=='boolean')||breaks[0])return json({error:'Format del fil incorrecte'},400);
    // Scheduling remains disabled until the real publisher and X text validation are deployed.
    if(b.status==='scheduled')return json({error:'Publicació real encara no habilitada'},409);
    const at=new Date().toISOString(),date=match[1],eventId=crypto.randomUUID();
    const update=env.DB.prepare(`INSERT INTO drafts(edition_date,editor_name,scheduled_time,headlines_json,publication_format,thread_breaks_json,status,revision,updated_at,updated_by)
      SELECT ?,?,?,?,?,?,'draft',1,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM drafts WHERE edition_date=?)
      ON CONFLICT(edition_date) DO UPDATE SET editor_name=excluded.editor_name,scheduled_time=excluded.scheduled_time,headlines_json=excluded.headlines_json,publication_format=excluded.publication_format,thread_breaks_json=excluded.thread_breaks_json,status='draft',revision=drafts.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by
      WHERE drafts.revision=? AND drafts.status IN ('draft','failed')`).bind(date,b.editor,b.time,JSON.stringify(b.heads),format,JSON.stringify(breaks),at,actor,b.revision,date,b.revision);
    const log=env.DB.prepare(`INSERT INTO event_log(id,edition_date,actor,source,level,action,message,created_at)
      SELECT ?,?,?,'Portal','info','saved','Esborrany desat',? WHERE changes()=1`).bind(eventId,date,actor,at);
    const result=await env.DB.batch([update,log]);if(result[0].meta.changes!==1)return json({error:'Conflicte de revisió o edició bloquejada. Torna a carregar.'},409);
    return json({saved:true,revision:b.revision+1});
   }
   return json({error:'Ruta no disponible'},404);
  }catch{return json({error:'Error intern o configuració incompleta'},500);}
 },
 async scheduled(controller,env,ctx){
  ctx.waitUntil(scheduledTick(env,Date.now()).then(r=>console.log('Eix59 cron',JSON.stringify({outcome:r.outcome||r.publication?.outcome,date:r.date,time:r.time,simulated:r.simulated}))).catch(()=>console.error('Eix59 cron error')));
 }
};