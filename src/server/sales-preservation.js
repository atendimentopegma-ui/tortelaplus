function missingCommittedSale(current,incoming){
 const rows=incoming.sales||[];
 return (current.sales||[]).some(sale=>!rows.some(next=>sale.operationId?next.operationId===sale.operationId:String(next.id)===String(sale.id)&&String(next.soldAt||'')===String(sale.soldAt||'')));
}
async function confirmPersistedTenant(store,tenantCode,expected){
 if(!store)return expected;
 await store.pending;
 const persisted=await store.readTenant(tenantCode);
 if(!persisted||Number(persisted._meta?.revision)!==Number(expected._meta?.revision)||missingCommittedSale(expected,persisted))throw Error('Gravação no banco ainda não confirmada. Mantenha as vendas na fila local.');
 return persisted;
}
function saleIdentityConflict(current,incoming){
 const {equal}=require('../sale-sync');
 const ids=new Set(),ops=new Set(),prior=new Map((current.sales||[]).filter(s=>s.operationId).map(s=>[s.operationId,s]));
 for(const sale of incoming.sales||[]){
  const id=String(sale.id);if(ids.has(id))return 'Numeros de venda repetidos. As operacoes precisam ser conciliadas.';ids.add(id);
  if(!sale.operationId)continue;
  if(ops.has(sale.operationId))return 'Identificador de venda repetido.';ops.add(sale.operationId);
  if(prior.has(sale.operationId)&&String(prior.get(sale.operationId).id)!==id)return 'A numeracao confirmada desta operacao mudou. Releia os dados do servidor.';
  if(prior.has(sale.operationId))for(const field of ['soldAt','date','items','payments','total','discount','addition','paidAmount','change','cashRegisterOpenedAt','terminalId','emissionMode'])if(!equal(prior.get(sale.operationId)[field],sale[field]))return 'Esta operacao ja foi confirmada com outros dados. Venda preservada para conferencia.';
 }
 return '';
}
module.exports={missingCommittedSale,confirmPersistedTenant,saleIdentityConflict};
