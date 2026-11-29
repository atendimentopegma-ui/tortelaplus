function preserveFiscalAuthorizations(current,incoming){
 const rows=[...(incoming||[])];
 for(const original of current||[]){
  if(!['Autorizada','Cancelada'].includes(original.status))continue;
  const index=rows.findIndex(r=>Number(r.id)===Number(original.id)&&r.model===original.model);
  if(index<0){rows.push(structuredClone(original));continue;}
  const next=rows[index];
  if(original.status==='Cancelada'||!['Autorizada','Cancelada'].includes(next.status))rows[index]={...next,...structuredClone(original)};
  else if(next.status==='Autorizada'){
   for(const key of ['xml','key','protocol','statusCode','statusMessage','processedXmlUrl','xmlUrl','issuedAt','items','total','serie','number','saleId'])if(original[key]!==undefined)next[key]=structuredClone(original[key]);
  }
 }
 return rows;
}
module.exports={preserveFiscalAuthorizations};
