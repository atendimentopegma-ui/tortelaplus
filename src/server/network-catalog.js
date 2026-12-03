const textFields = {description:160,barcode:30,reference:60,unit:8,type:40,ncm:8,cest:7,cfop:4,cst:3,cbsClass:6,ibsClass:6};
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
 for(const [k,v]of Object.entries(input.fiscal||{})){if(!fiscalFields.includes(k))throw Error('Parâmetro fiscal não permitido: '+k);const value=String(v??'').trim();if(!value)continue;if(/Rate$|Reduction$/.test(k)){const n=Number(value);if(!Number.isFinite(n)||n<0||n>100)throw Error('Alíquota inválida: '+k);p.fiscal[k]=n;}else {if(!/^\d{1,4}$/.test(value))throw Error('Código fiscal inválido: '+k);p.fiscal[k]=value;}}
 return p;
}
function plan(provider,states,body,operator){
 if(!/^[a-f0-9-]{36}$/i.test(String(body.operationId||'')))throw Error('Identificador do envio inválido.');
 const catalog=provider.networkProductCatalog||[],existing=catalog.find(r=>r.id===body.operationId);
 const product=validate(body.product);
 if(!Array.isArray(body.units)||body.units.some(c=>typeof c!=='string'))throw Error('Selecione as lojas de destino.');
 const units=[...new Set(body.units)].sort();if(!units.length)throw Error('Selecione ao menos uma loja.');
 if(existing&&JSON.stringify(existing.product)!==JSON.stringify(product))throw Error('Este envio já foi usado para outro cadastro.');
 const targets=[];
 for(const code of units){const tenant=provider.clients.find(c=>c.tenantCode===code);if(!tenant||tenant.status!=='Ativo')throw Error('Loja indisponível: '+code);const current=states[code];if(!current)throw Error('Dados da loja indisponíveis: '+code);
 const linked=current.products.find(p=>p.networkCatalogId===body.operationId);if(linked){targets.push({code,productId:linked.id,existing:true});continue;}
 const conflict=current.products.find(p=>(product.barcode&&p.barcode===product.barcode)||(product.reference&&p.reference===product.reference)||String(p.description).trim().toLocaleLowerCase('pt-BR')===product.description.toLocaleLowerCase('pt-BR'));
 if(conflict)throw Error(tenant.tradeName+': já existe um produto com esse nome, código de barras ou referência. Nenhum cadastro foi substituído.');
 const next=structuredClone(current),id=Math.max(0,...current.products.map(p=>Number(p.id)||0))+1;
 next.products.push({...structuredClone(product),id,stock:0,minStock:0,composition:[],networkCatalogId:body.operationId});
 targets.push({code,productId:id,existing:false,state:next});
 }
 const record=existing?structuredClone(existing):{id:body.operationId,product,createdAt:new Date().toISOString(),createdBy:operator,units:[]};
 for(const t of targets)if(!record.units.some(u=>u.code===t.code))record.units.push({code:t.code,productId:t.productId,distributedAt:new Date().toISOString()});
 return {targets,record};
}
module.exports={validate,plan};
