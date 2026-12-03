const textFields = {description:160,barcode:30,reference:60,unit:8,type:40,ncm:8,cest:7,cfop:4,cst:3,cbsClass:6,ibsClass:6};
function taxProjection(p){return {...Object.fromEntries(['ncm','cest','cfop','cst','cbsClass','ibsClass'].map(k=>[k,p[k]??''])),fiscal:structuredClone(p.fiscal||{}),reform:structuredClone(p.reform||{})};}
function taxSignature(p){const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;return require('crypto').createHash('sha256').update(JSON.stringify(canonical(taxProjection(p)))).digest('hex');}
const fiscalFields = ['origin','cst','csosn','cfopExternal','cstExternal','csosnExternal','pisInCst','pisOutCst','cofinsInCst','cofinsOutCst','ipiCst','icmsInternalRate','icmsExternalRate','icmsBaseReduction','fcpRate','pisRate','cofinsRate','ipiRate'];
function validate(input) {
 if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Informe o cadastro do produto.');
 const allowed=new Set([...Object.keys(textFields),'price','cost','fiscal','active']);
 for(const k of Object.keys(input))if(!allowed.has(k))throw Error('Campo não permitido: '+k);
 const p={};for(const [key,max]of Object.entries(textFields)){p[key]=String(input[key]??'').trim();if(p[key].length>max||/[\x00-\x1f]/.test(p[key]))throw Error('Campo inválido: '+key);}
 if(p.description.length<2)throw Error('Informe o nome do produto.');
 p.unit=p.unit||'UN';p.type=p.type||'Mercadoria para revenda';
 for(const [k,length]of [['ncm',8],['cest',7],['cfop',4]])if(p[k]&&!new RegExp('^\\d{'+length+'}$').test(p[k]))throw Error(k.toUpperCase()+': informe '+length+' dígitos.');
 for(const k of ['price','cost']){p[k]=Number(input[k]??0);if(!Number.isFinite(p[k])||p[k]<0||p[k]>1000000)throw Error('Valor inválido: '+k);}
 p.active=input.active!==false;p.fiscal={};
 if(input.fiscal && (typeof input.fiscal!=='object'||Array.isArray(input.fiscal)))throw Error('Parâmetros fiscais inválidos.');
 for(const [k,v]of Object.entries(input.fiscal||{})){if(!fiscalFields.includes(k))throw Error('Parâmetro fiscal não permitido: '+k);const value=String(v??'').trim();if(!value)continue;if(/Rate$|Reduction$/.test(k)){const n=Number(value);if(!Number.isFinite(n)||n<0||n>100)throw Error('Alíquota inválida: '+k);p.fiscal[k]=n;}else {if(!(k==='origin'?/^[0-8](?: [\p{L}\d %]+)?$/u:/^\d{1,4}$/).test(value))throw Error('Código fiscal inválido: '+k);p.fiscal[k]=value;}}
 return p;
}
function plan(provider,states,body,operator){
 if(!/^[a-f0-9-]{36}$/i.test(String(body.operationId||'')))throw Error('Identificador do envio inválido.');
 const catalog=provider.networkProductCatalog||[],existing=catalog.find(r=>r.id===body.operationId);
 let product;
 if(existing&&JSON.stringify(existing.product)===JSON.stringify(body.product))product=structuredClone(existing.product);
 else {
  product=validate(body.product);
  if(body.taxSource){const {unitCode,productId,signature}=body.taxSource;const source=states[unitCode]?.products.find(p=>String(p.id)===String(productId));if(!provider.clients.some(c=>c.tenantCode===unitCode&&c.status==='Ativo')||!source)throw Error('Produto de origem dos impostos não encontrado.');if(signature!==taxSignature(source))throw Error('Os impostos do produto de origem mudaram. Copie novamente antes de enviar.');product.fiscal={...structuredClone(source.fiscal||{}),...product.fiscal};for(const k of fiscalFields)if(Object.hasOwn(body.product.fiscal||{},k)&&String(body.product.fiscal[k]??'').trim()==='')delete product.fiscal[k];product.reform=structuredClone(source.reform||{});}
  if(existing&&JSON.stringify(existing.product)!==JSON.stringify(product))throw Error('Este envio já foi usado para outro cadastro.');
 }
 if(!Array.isArray(body.units)||body.units.some(c=>typeof c!=='string'))throw Error('Selecione as lojas de destino.');
 const units=[...new Set(body.units)].sort();if(!units.length)throw Error('Selecione ao menos uma loja.');
 const targets=[];
 for(const code of units){const tenant=provider.clients.find(c=>c.tenantCode===code);if(!tenant||tenant.status!=='Ativo')throw Error('Loja indisponível: '+code);const current=states[code];if(!current)throw Error('Dados da loja indisponíveis: '+code);
 const linked=current.products.find(p=>p.networkCatalogId===body.operationId);if(linked){targets.push({code,productId:linked.id,existing:true});continue;}
 const conflict=current.products.find(p=>(product.barcode&&p.barcode===product.barcode)||(product.reference&&p.reference===product.reference)||String(p.description).trim().toLocaleLowerCase('pt-BR')===product.description.toLocaleLowerCase('pt-BR'));
 if(conflict)throw Error(tenant.tradeName+': já existe um produto com esse nome, código de barras ou referência. Nenhum cadastro foi substituído.');
 const next=structuredClone(current),id=Math.max(0,...current.products.map(p=>Number(p.id)||0))+1;
 next.products.push({...structuredClone(product),id,stock:0,minStock:0,composition:[],networkCatalogId:body.operationId});
 targets.push({code,productId:id,existing:false,state:next});
 }
 const record=existing?structuredClone(existing):{id:body.operationId,product,createdAt:new Date().toISOString(),createdBy:operator,units:[],...(body.taxSource?{taxSource:{unitCode:body.taxSource.unitCode,productId:body.taxSource.productId,signature:body.taxSource.signature}}:{})};
 for(const t of targets)if(!record.units.some(u=>u.code===t.code))record.units.push({code:t.code,productId:t.productId,distributedAt:new Date().toISOString()});
 return {targets,record};
}
function planPrices(provider,states,body,operator){
 const price=Number(body.price);
 if(!/^[a-f0-9-]{36}$/i.test(String(body.operationId||''))||!Number.isFinite(price)||price<0||price>1000000||Math.abs(price*100-Math.round(price*100))>0.000001)throw Error('Informe um preço válido com até duas casas decimais.');
 if(!Array.isArray(body.targets)||!body.targets.length||body.targets.length>1000)throw Error('Selecione os produtos e as lojas.');
 const targets=body.targets.map(t=>({unitCode:String(t.unitCode||''),productId:Number(t.productId),expectedPrice:Number(t.expectedPrice)}));
 const keys=targets.map(t=>t.unitCode+':'+t.productId).sort();if(new Set(keys).size!==keys.length)throw Error('Produto repetido no envio.');
 const previous=(provider.networkProductPriceChanges||[]).find(r=>r.id===body.operationId);
 if(previous){
  if(previous.price!==price||JSON.stringify(previous.keys)!==JSON.stringify(keys)||previous.catalogId!==(body.catalogId||''))throw Error('Este envio já foi usado para outra alteração.');
  const repairs={},changes=[],history=provider.networkProductPriceChanges||[],later=history.slice(history.indexOf(previous)+1);
  for(const c of previous.changes){const current=states[c.unitCode],p=current?.products.find(p=>p.id===c.productId);if(!p)throw Error('Produto não encontrado para conferir o envio.');const newer=later.some(r=>r.changes.some(t=>t.unitCode===c.unitCode&&t.productId===c.productId));if(newer){changes.push({...c,price:Number(p.price)});continue;}if(Number(p.price)!==price){if(Number(p.price)!==c.expectedPrice)throw Error('O preço mudou. Atualize a lista antes de corrigir.');const next=repairs[c.unitCode]||structuredClone(current);next.products.find(p=>p.id===c.productId).price=price;repairs[c.unitCode]=next;}changes.push({...c,price});}
  return {existing:true,changes,states:repairs,record:previous,catalog:(provider.networkProductCatalog||[]).find(r=>r.id===previous.catalogId)};
 }
 const catalog=body.catalogId?(provider.networkProductCatalog||[]).find(r=>r.id===body.catalogId):null;
 if(body.catalogId&&!catalog)throw Error('Cadastro da Central não encontrado.');
 const changedStates={},changes=[];
 for(const t of targets){if(!provider.clients.some(c=>c.tenantCode===t.unitCode&&c.status==='Ativo'))throw Error('Loja indisponível: '+t.unitCode);const current=states[t.unitCode],p=current?.products.find(p=>p.id===t.productId);if(!p)throw Error('Produto não encontrado na loja '+t.unitCode);if(catalog&&p.networkCatalogId!==catalog.id)throw Error('Produto não pertence a este cadastro da Central.');if(!Number.isFinite(t.expectedPrice)||Number(p.price)!==t.expectedPrice)throw Error('O preço mudou na loja '+t.unitCode+'. Atualize a lista antes de corrigir.');
  const next=changedStates[t.unitCode]||structuredClone(current);next.products.find(p=>p.id===t.productId).price=price;changedStates[t.unitCode]=next;changes.push({...t,price,description:p.description});
 }
 const updatedCatalog=catalog?structuredClone(catalog):null;if(updatedCatalog)updatedCatalog.product.price=price;
 return {states:changedStates,changes,catalog:updatedCatalog,record:{id:body.operationId,price,keys,catalogId:body.catalogId||'',changes,createdAt:new Date().toISOString(),createdBy:operator},existing:false};
}
module.exports={validate,plan,planPrices,taxProjection,taxSignature};
