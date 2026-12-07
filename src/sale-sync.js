(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SaleSync=api;})(typeof window==='object'?window:globalThis,()=>{
 const copy=v=>structuredClone(v);
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 function businessEqual(a,b){const view=s=>{const v=copy(s);for(const k of ['provider','_meta','users','coupons','couponRedemptions','loyaltyLedger','auditLogs'])delete v[k];if(v.settings)delete v.settings.user;return v;};return equal(view(a),view(b));}
 const collections=['sales','cash','receivables','stockMovements','stockLots','stockSerials','pdvTables','fiscalQueue'];
 const next=rows=>Math.max(0,...rows.map(r=>Number(r.id)||0))+1;
 function capture(base,after,operationId){
  const sale=after.sales.find(s=>s.operationId===operationId);
  if(!sale||base.sales.some(s=>s.operationId===operationId))throw Error('Operacao de venda invalida.');
  const result={version:1,operationId,sale:copy(sale),rows:{},stocks:[]};
  for(const name of collections){
   const before=new Map((base[name]||[]).map(r=>[String(r.id),r]));
   if([...before.keys()].some(id=>!(after[name]||[]).some(r=>String(r.id)===id)))throw Error('Venda removeu movimentos existentes.');
   result.rows[name]=(after[name]||[]).filter(r=>!equal(before.get(String(r.id)),r)).map(r=>({before:copy(before.get(String(r.id))),after:copy(r)}));
  }
  for(const product of after.products){const old=base.products.find(p=>p.id===product.id);if(!old)throw Error('Venda criou produto inesperado.');if(!equal({...old,stock:product.stock},product))throw Error('Venda alterou cadastro do produto.');const delta=Number(product.stock||0)-Number(old.stock||0);if(delta)result.stocks.push({productId:product.id,delta});}
  return result;
 }
 function merge(base,local,remote,path=''){
  if(equal(local,base))return copy(remote);
  if(equal(remote,base)||equal(local,remote))return copy(local);
  if(base===undefined&&/^people\.id:/.test(path)&&local&&remote){const doc=v=>String(v.document||'').replace(/\D/g,'');if(doc(local)&&doc(local)===doc(remote))return merge({},local,remote,path);}
  if(Array.isArray(base)&&Array.isArray(local)&&Array.isArray(remote)&&[...base,...local,...remote].every(r=>r&&typeof r==='object'&&r.id!==undefined)){
   const key=r=>path==='sales'&&r.operationId?'op:'+r.operationId:'id:'+r.id;
   const bm=new Map(base.map(r=>[key(r),r])),lm=new Map(local.map(r=>[key(r),r])),rm=new Map(remote.map(r=>[key(r),r]));
   if(bm.size!==base.length||lm.size!==local.length||rm.size!==remote.length)throw Error('Identificadores repetidos em '+path);
   return [...new Set([...rm.keys(),...lm.keys()])].map(k=>merge(bm.get(k),lm.get(k),rm.get(k),path+'.'+k)).filter(r=>r!==undefined);
  }
  if(base&&local&&remote&&![base,local,remote].some(Array.isArray)&&[base,local,remote].every(v=>typeof v==='object')){
   const result={};for(const k of new Set([...Object.keys(remote),...Object.keys(local)])){const v=merge(base[k],local[k],remote[k],path?path+'.'+k:k);if(v!==undefined)result[k]=v;}return result;
  }
  throw Error('Alteracoes simultaneas precisam de conferencia: '+path);
 }
 function undo(state,envelope){
  for(const name of [...collections].reverse())for(const change of [...(envelope.rows[name]||[])].reverse()){
   const rows=state[name]||[],index=rows.findIndex(r=>name==='sales'?r.operationId===envelope.operationId:equal(r,change.after));
   if(index<0)throw Error('Movimento local da venda precisa de conferencia: '+name);
   if(name==='sales'&&!equal(rows[index],change.after))throw Error('Venda alterada apos a conclusao; dados preservados para conferencia.');
   if(change.before)rows[index]=copy(change.before);else rows.splice(index,1);
  }
  for(const stock of envelope.stocks){const p=state.products.find(p=>p.id===stock.productId);if(!p)throw Error('Produto da venda nao encontrado.');p.stock=Number(p.stock||0)-stock.delta;}
 }
 function reconcileNewPeople(base,local,remote,pending){
  const remap=new Map(),reserved=[...(local.people||[]),...(remote.people||[])];
  for(const person of local.people||[]){
   if((base.people||[]).some(p=>p.id===person.id))continue;
   const collision=(remote.people||[]).find(p=>p.id===person.id);
   if(!collision||equal(person,collision))continue;
   const doc=p=>String(p.document||'').replace(/\D/g,'');
   if(doc(person)&&doc(person)===doc(collision)){
    // Online customer registration can confirm this addition before the full
    // state checkpoint. Merge complementary server fields for the same CPF.
    // Conflicting values remain protected instead of choosing either copy.
    const combined=merge({},person,collision,'people.id:'+person.id);
    Object.assign(person,combined);continue;
   }
   if(!doc(person)||!doc(collision))continue;
   // Independent additions may share a numeric ID, but never share identity.
   // Keep both records; only references originating in this local copy move.
   if((remote.people||[]).some(p=>doc(p)===doc(person)))throw Error('Cliente local já possui outro cadastro na Central; preserve a cópia para conferência.');
   const old=person.id,id=next(reserved);remap.set(old,id);person.id=id;reserved.push({id});
  }
  if(!remap.size)return;
  const refs=new Set(['customerId','personId','supplierId','clientId']);
  function update(value){if(!value||typeof value!=='object')return;for(const [key,item]of Object.entries(value)){if(refs.has(key)&&remap.has(item))value[key]=remap.get(item);else if(item&&typeof item==='object')update(item);}}
  for(const [key,value]of Object.entries(local)){if(key==='people')continue;if(key==='sales'){for(const sale of value)if(!(remote.sales||[]).some(s=>s.operationId&&s.operationId===sale.operationId))update(sale);}else update(value);}
  for(const row of pending)if(!(remote.sales||[]).some(s=>s.operationId===row.operationId))update(row);
 }
 function replay(state,envelope){
  const existing=state.sales.find(s=>s.operationId===envelope.operationId);
  if(existing){const a=copy(existing),b=copy(envelope.sale);delete a.id;delete a.recoveryOriginalId;delete b.id;delete b.recoveryOriginalId;if(!equal(a,b))throw Error('Operacao ja registrada com outros dados.');return;}
  const sale=envelope.sale;
  if(!state.cashRegister?.open||state.cashRegister.openedAt!==sale.cashRegisterOpenedAt)throw Error('O caixa da venda pendente mudou. Venda preservada para conferencia.');
  const saleId=next(state.sales),originalId=sale.id;
  for(const name of collections){const target=state[name]||(state[name]=[]);for(const change of envelope.rows[name]||[]){
   const index=change.before?target.findIndex(r=>String(r.id)===String(change.before.id)):-1;
   if(change.before&&!equal(target[index],change.before))throw Error('Lote, serie ou mesa alterados durante a venda: '+name);
   const row=copy(change.after);row.id=change.before?change.before.id:name==='sales'?saleId:next(target);
   for(const reference of ['saleId','lastSaleId','sourceSaleId'])if(row[reference]===originalId)row[reference]=saleId;
   if(row.history)row.history=row.history.replace(`Venda PDV ${originalId} -`,`Venda PDV ${saleId} -`);
   if(name==='stockMovements'){const product=state.products.find(p=>p.id===row.productId),delta=envelope.stocks.find(s=>s.productId===row.productId)?.delta||0;const changes=envelope.rows.stockMovements.filter(c=>c.after.productId===row.productId);const tail=changes.slice(changes.indexOf(change)+1).reduce((sum,c)=>sum+Number(c.after.qty||0),0);row.balance=Number(product.stock||0)+delta-tail;}
   if(name==='sales'||name==='cash'||name==='receivables'||name==='stockMovements'||name==='fiscalQueue')row.operationId=envelope.operationId;
   if(change.before)target[index]=row;else target.push(row);
  }}
  for(const stock of envelope.stocks){const p=state.products.find(p=>p.id===stock.productId);if(!p)throw Error('Produto pendente nao encontrado.');p.stock=Number(p.stock||0)+stock.delta;}
 }
 function rebase(remote,local,records,base){
  const tenant=local.settings?.tenantCode;if(!tenant||remote.settings?.tenantCode!==tenant||(base&&base.settings?.tenantCode!==tenant))throw Error('Não é permitido conciliar dados de lojas diferentes.');
  const absent=(local.sales||[]).filter(s=>s.operationId&&!(remote.sales||[]).some(r=>r.operationId===s.operationId));
  const missing=absent.filter(s=>!records.some(r=>r.operationId===s.operationId&&r.envelope));
  if(missing.length)throw Error('Venda antiga sem movimentos protegidos; mantenha a copia para recuperacao assistida.');
  if(!base)throw Error('Copia de referencia ausente; dados locais preservados para conferencia.');
  const pending=copy(local.sales.map(s=>records.find(r=>r.envelope&&r.operationId===s.operationId)).filter(Boolean));
  const rolled=copy(local);for(const row of [...pending].reverse())undo(rolled,row.envelope);
  reconcileNewPeople(base,rolled,remote,pending);
  const before=copy(base),other=copy(remote);
  for(const key of ['_meta','provider','users','coupons','couponRedemptions','loyaltyLedger']){delete rolled[key];delete before[key];delete other[key];}
  // Register operations are accepted only through authenticated server routes.
  // A stale cached copy is never a new request to open/close a register.
  for(const key of ['cashRegister','cashRegisters','cashClosures']){delete rolled[key];delete before[key];delete other[key];}
  // These are server-owned. A stale terminal must never revert print mode,
  // fiscal settings, authorizations or another terminal's register.
  for(const key of ['user','pdvTerminals','pdvPrintMode','fiscalEnvironment'])if(before.settings[key]!==undefined)rolled.settings[key]=copy(before.settings[key]);else delete rolled.settings[key];
  const audit=[...(remote.auditLogs||[]),...(local.auditLogs||[])];delete rolled.auditLogs;delete before.auditLogs;delete other.auditLogs;
  const result=merge(before,rolled,other);
  for(const key of ['cashRegister','cashClosures'])if(remote[key]!==undefined)result[key]=copy(remote[key]);
  delete result.cashRegisters;
  result.settings={...result.settings,pdvTerminals:copy(remote.settings.pdvTerminals),pdvPrintMode:remote.settings.pdvPrintMode,fiscalEnvironment:remote.settings.fiscalEnvironment,user:local.settings.user};result._meta=copy(remote._meta);result.provider=copy(local.provider);
  const auditKey=entry=>{const row=copy(entry);delete row.id;return JSON.stringify(canonical(row));};result.auditLogs=copy(remote.auditLogs||[]);const auditSeen=new Set(result.auditLogs.map(auditKey));for(const entry of audit){const key=auditKey(entry);if(auditSeen.has(key))continue;auditSeen.add(key);result.auditLogs.push({...copy(entry),id:next(result.auditLogs)});}
  for(const key of ['users','coupons','couponRedemptions','loyaltyLedger'])if(remote[key]!==undefined)result[key]=copy(remote[key]);
  const remaining=[];for(const row of pending){const previous=copy(result);replay(result,row.envelope);if(!remote.sales.some(s=>s.operationId===row.operationId))remaining.push({...row,sale:copy(result.sales.find(s=>s.operationId===row.operationId)),envelope:capture(previous,result,row.operationId)});}
  return {state:result,remaining,base:copy(remote)};
 }
 return {capture,rebase,equal,businessEqual};
});
