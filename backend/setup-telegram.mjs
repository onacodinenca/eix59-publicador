import {readFileSync,createReadStream,createWriteStream} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
const token=readFileSync(0,'utf8').trim();
const conf=readFileSync('wrangler.toml','utf8');
if(!/^name\s*=\s*"eix59-publicador"\s*$/m.test(conf)||!conf.includes('6041cdd3-6151-46ec-ab11-0ae82698d775'))throw Error('Configuració de Cloudflare inesperada.');
if(!/^\d+:[A-Za-z0-9_-]+$/.test(token))throw Error('Format del token incorrecte.');
async function api(method,body={}){
 let response;
 try{response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}catch{throw Error('No es pot contactar amb Telegram. No es mostra el token.')}
 let data;try{data=await response.json()}catch{throw Error('Resposta inesperada de Telegram.')}
 if(!response.ok||!data.ok)throw Error('Telegram '+method+' · HTTP '+response.status);
 return data.result;
}
const tty=createInterface({input:createReadStream('/dev/tty'),output:createWriteStream('/dev/tty')});
try{
 const me=await api('getMe');
 if(!me.is_bot||!me.username)throw Error('El token no identifica cap bot.');
 console.log('Bot verificat: @'+me.username);
 const webhook=await api('getWebhookInfo');
 if(webhook.url)throw Error('El bot ja té un webhook. No el modificarem.');
 const marker='/start@'+me.username+' eix59_'+randomBytes(8).toString('hex');
 console.log('Afegeix el bot al grup de proves i envia-hi exactament aquesta ordre:\n'+marker);
 await tty.question('Quan l’hagis enviat, prem Retorn aquí. ');
 const updates=await api('getUpdates',{timeout:0,limit:100,allowed_updates:['message']});
 const matches=updates.map(u=>u.message).filter(m=>m?.text===marker&&['group','supergroup'].includes(m.chat?.type));
 const chats=new Map(matches.map(m=>[String(m.chat.id),m.chat]));
 if(chats.size!==1)throw Error('No hem trobat un únic grup. Torna a executar l’script i envia la nova ordre.');
 const [id,chat]=[...chats][0];
 console.log('Grup detectat: '+String(chat.title||'').replace(/[\x00-\x1f\x7f]/g,'')+' ('+id+')');
 const yes=await tty.question('Desar aquest grup com a destinatari de proves? [s/N] ');
 if(yes.trim().toLowerCase()!=='s')throw Error('Cancel·lat. No es modifica Cloudflare.');
 const p=spawnSync('npx',['--no-install','wrangler','secret','bulk','--name','eix59-publicador'],{input:JSON.stringify({TELEGRAM_BOT_TOKEN:token,TELEGRAM_TEST_CHAT_ID:id}),encoding:'utf8',stdio:['pipe','pipe','pipe']});
 if(p.status!==0)throw Error('No s’han pogut desar els secrets. No es mostra la sortida per protegir el token.');
 console.log('Bot i grup desats a Cloudflare. Encara no s’ha enviat cap missatge.');
}catch(e){console.error('Aturat: '+e.message);process.exitCode=1;}finally{tty.close();}
