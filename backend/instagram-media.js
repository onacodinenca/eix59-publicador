// Private temporary media; only Access-authenticated routes may call these functions.
export const MEDIA_LIMITS={video:45_000_000,photo:8_000_000};
const types={video:['video/mp4'],photo:['image/jpeg','image/png','image/webp']};
const ext={'video/mp4':'mp4','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
export function mediaKey(date,mode,revision){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Object.hasOwn(types,mode)||!Number.isSafeInteger(revision)||revision<1)throw Error('Invalid media key');
 return 'eix59/'+date+'/'+revision+'/'+mode;
}
export function mediaTypeOK(mode,type,size){
 return !!types[mode]?.includes(type)&&Number.isSafeInteger(size)&&size>=12&&size<=MEDIA_LIMITS[mode];
}
export function mediaSignatureOK(type,b){
 const ascii=(start,end)=>String.fromCharCode(...b.slice(start,end));
 if(type==='video/mp4')return ascii(4,8)==='ftyp';
 if(type==='image/jpeg')return b[0]===255&&b[1]===216&&b[2]===255;
 if(type==='image/png')return [137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x);
 if(type==='image/webp')return ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP';
 return false;
}
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function readBounded(request,size){
 const reader=request.body?.getReader();if(!reader)throw Error('missing body');
 const bytes=new Uint8Array(size);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>size)throw Error('oversize');bytes.set(value,offset);offset+=value.byteLength}if(offset!==size)throw Error('size mismatch');return bytes}
 catch(e){await reader.cancel().catch(()=>{});throw e}finally{reader.releaseLock()}
}
export async function mediaRequest(env,request,date,action){
 if(!env.MEDIA)return json({error:'Emmagatzematge R2 encara no configurat'},503);
 const db=env.DB.withSession('first-primary');
 const d=await db.prepare('SELECT mode,revision FROM instagram_editions WHERE edition_date=?').bind(date).first();
 if(!d||!Object.hasOwn(types,d.mode))return json({error:'Desa primer la decisió de vídeo o fotografia'},409);
 const key=mediaKey(date,d.mode,d.revision);
 if(action==='status'&&request.method==='GET'){
  const obj=await env.MEDIA.head(key);
  return json({stored:!!obj,mode:d.mode,revision:d.revision,size:obj?.size||0,type:obj?.httpMetadata?.contentType||null});
 }
 if(action==='download'&&request.method==='GET'){
  const obj=await env.MEDIA.get(key);if(!obj)return json({error:'No hi ha fitxer desat'},404);
  const type=obj.httpMetadata?.contentType;
  if(!mediaTypeOK(d.mode,type,obj.size))return json({error:'Fitxer incompatible'},409);
  return new Response(obj.body,{headers:{'Content-Type':type,'Content-Disposition':'attachment; filename="Eix59_'+date+'.'+ext[type]+'"','Content-Length':String(obj.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }
 if(action!=='upload'||request.method!=='PUT')return json({error:'Mètode no disponible'},405);
 if(request.headers.get('X-Eix59-Editor')!=='1'||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')))return json({error:'Origen no permès'},403);
 if(request.headers.get('X-Eix59-Revision')!==String(d.revision))return json({error:'La decisió ha canviat. Torna a carregar.'},409);
 const type=request.headers.get('Content-Type'),length=request.headers.get('Content-Length')||request.headers.get('X-Eix59-Length');
 if(!length||!/^\d+$/.test(length)||!mediaTypeOK(d.mode,type,Number(length)))return json({error:'Format o mida incorrectes. MP4 fins a 45 MB; JPEG/PNG/WebP fins a 8 MB.'},400);
 let bytes;try{bytes=await readBounded(request,Number(length))}catch{return json({error:'Mida de fitxer incorrecta o càrrega interrompuda'},400)}
 if(!mediaSignatureOK(type,bytes))return json({error:'El contingut no correspon al format indicat'},400);
 // Versioned key: a later editorial decision cannot accidentally reuse a previous attachment.
 const latest=await db.prepare('SELECT mode,revision FROM instagram_editions WHERE edition_date=?').bind(date).first();
 if(latest?.mode!==d.mode||latest?.revision!==d.revision)return json({error:'La decisió ha canviat. Torna a carregar.'},409);
 const obj=await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:type},customMetadata:{edition:date,mode:d.mode,revision:String(d.revision)}});
 return json({stored:true,mode:d.mode,revision:d.revision,size:obj.size,type});
}
