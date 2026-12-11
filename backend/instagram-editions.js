export const instagramModes=Object.freeze(['pending','video','photo','auto','none']);
export function validInstagramDecision(body){
 return !!body&&instagramModes.includes(body.mode)&&Number.isSafeInteger(body.revision)&&body.revision>=0;
}
export async function getInstagramDecision(db,date){
 const row=await db.prepare("SELECT edition_date,mode,revision,updated_at FROM instagram_editions WHERE edition_date=?").bind(date).first();
 return row||{edition_date:date,mode:'pending',revision:0,updated_at:null};
}
export async function saveInstagramDecision(db,date,body,actor){
 if(!validInstagramDecision(body))return {error:'Decisió o revisió incorrecta',status:400};
 const at=new Date().toISOString();
 const result=await db.prepare("INSERT INTO instagram_editions(edition_date,mode,revision,updated_at,updated_by) SELECT ?,?,1,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM instagram_editions WHERE edition_date=?) ON CONFLICT(edition_date) DO UPDATE SET mode=excluded.mode,revision=instagram_editions.revision+1,updated_at=excluded.updated_at,updated_by=excluded.updated_by WHERE instagram_editions.revision=?").bind(date,body.mode,at,actor,body.revision,date,body.revision).run();
 if(result.meta.changes!==1)return {error:'Una altra persona ha modificat la decisió. Torna a carregar.',status:409};
 return {edition_date:date,mode:body.mode,revision:body.revision+1,updated_at:at};
}
