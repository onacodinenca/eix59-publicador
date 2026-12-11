import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

process.chdir(dirname(fileURLToPath(import.meta.url)));
const file='wrangler.toml';
const expectedDb='6041cdd3-6151-46ec-ab11-0ae82698d775';
const url='https://eix59-publicador.radio-e42.workers.dev/api/history';
try {
  const old=readFileSync(file,'utf8');
  if(!/^name\s*=\s*"eix59-publicador"\s*$/m.test(old) ||
     !old.includes('database_id = "'+expectedDb+'"')) {
    throw Error('Configuració inesperada. No es modifica res.');
  }
  if(!/^workers_dev\s*=\s*(true|false)\s*$/m.test(old)) {
    throw Error('No trobo la configuració workers_dev. No es modifica res.');
  }
  const next=old.replace(/^workers_dev\s*=\s*(true|false)[^\S\n]*$/m,'workers_dev = true')
    .replace(/^preview_urls\s*=\s*(true|false)[^\S\n]*$/m,'preview_urls = false');
  const config=/^preview_urls\s*=/m.test(next)?next:next.replace(/^workers_dev = true$/m,'workers_dev = true\npreview_urls = false');
  if(old!==config){
    copyFileSync(file,file+'.backup-'+Date.now());
    writeFileSync(file,config);
  }
  console.log('1/3 · Configuració local: mateixa D1, URL de producció activa, previews desactivades.');
  console.log('2/3 · Desplegament del Worker amb comprovació obligatòria de Cloudflare Access.');
  execFileSync('npx',['--no-install','wrangler','deploy'],{stdio:'inherit'});
  console.log('3/3 · Comprovació anònima de l’API (sense enviar credencials).');
  const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000)});
  const location=res.headers.get('location');
  if(res.status>=300&&res.status<400&&location&&new URL(location,url).hostname.endsWith('.cloudflareaccess.com')){
    console.log('OK: Cloudflare Access demana autenticació.');
  }else if([401,403].includes(res.status)){
    console.log('OK: accés anònim bloquejat. Cal comprovar el login al navegador.');
  }else{
    throw Error('Resposta inesperada HTTP '+res.status+'. No es pot confirmar la protecció; comprova la pestanya Access.');
  }
  console.log('Obre al navegador: '+url);
  console.log('Amb la sessió autoritzada hauries de veure un JSON amb drafts, publications i events.');
  console.log('No s’ha activat cap cron, ni enviat cap missatge ni publicat cap tuit.');
}catch(e){
  console.error('Aturat: '+e.message);
  process.exitCode=1;
}
