// Manual Telegram test only. No scheduler or automatic reminders.
export async function telegramTest(env,fetcher=globalThis.fetch){
 const token=env.TELEGRAM_BOT_TOKEN,chat=env.TELEGRAM_TEST_CHAT_ID;
 if(!token||!/^-?\d+:\S+$/.test(token)||!/^-\d+$/.test(chat||''))return {ok:false,error:'telegram_test_not_configured'};
 let r;
 try{
  r=await fetcher('https://api.telegram.org/bot'+token+'/sendMessage',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({chat_id:chat,text:'✅ Eix59 · Prova de connexió\nEl bot de recordatoris està connectat al servidor. Aquest és un missatge manual de prova.',disable_notification:true})
  });
 }catch{return {ok:false,error:'telegram_delivery_uncertain_do_not_retry_automatically'}}
 if(!r.ok)return {ok:false,error:'telegram_http_'+r.status};
 try{const b=await r.json();if(b.ok===true&&Number.isSafeInteger(b.result?.message_id))return {ok:true,message_id:b.result.message_id};}catch{}
 return {ok:false,error:'telegram_delivery_uncertain_do_not_retry_automatically'};
}
