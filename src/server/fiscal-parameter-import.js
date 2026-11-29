const {DEFAULT_REFORM_TAX_TABLES:tables}=require('./reform-tax-tables');
const digits=v=>String(v??'').replace(/\D/g,'');
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
function importFiscalParameters(state,source){
 const company=source.companies.find(c=>digits(c.CNPJ)===digits(state.settings.document));
 if(!company)throw Error('CNPJ da origem diferente da unidade de destino');
 if(String(company.CRT)!==String(require('../fiscal-regimes').profile(state.settings).crt)||company.UF!==state.settings.uf)throw Error('Regime/UF da origem diferente da unidade');
 const result=structuredClone(state),report={matched:0,changed:0,unmatched:[],issues:[],products:[]};
 const rows=source.products.filter(p=>Number(p.EMPRESA)===Number(company.CODIGO));
 for(const p of result.products){
  let candidates=[],method;
  if(p.legacy?.system==='Firebird'&&p.legacy?.table==='PRODUTO'){candidates=rows.filter(r=>Number(r.CODIGO)===Number(p.legacy.id));method='vinculo legado';}
  if(!candidates.length&&/^\d{8,14}$/.test(String(p.barcode||''))){candidates=rows.filter(r=>r.CODBARRA===p.barcode);method='codigo de barras';}
  if(!candidates.length){candidates=rows.filter(r=>norm(r.DESCRICAO)===norm(p.description));method='descricao exata normalizada';}
  if(candidates.length!==1){report.unmatched.push({id:p.id,description:p.description,reason:candidates.length?'correspondencia ambigua':'sem correspondente'});continue;}
  const r=candidates[0];
  if(/^\d{8,14}$/.test(String(p.barcode||''))&&/^\d{8,14}$/.test(String(r.CODBARRA||''))&&p.barcode!==r.CODBARRA){report.unmatched.push({id:p.id,description:p.description,reason:'codigo de barras diverge do vinculo legado'});continue;}
  report.matched++;const before=structuredClone(p),f=p.fiscal||={},reform=p.reform||{};
  const issue=(field,value)=>report.issues.push({id:p.id,description:p.description,field,sourceValue:value,action:'mantido destino; origem ausente ou invalida'});
  const code=(sourceField,dest,key,pattern,convert=String)=>{const v=r[sourceField];if(v!==null&&v!==undefined&&v!==''&&pattern.test(String(v)))dest[key]=convert(v);else issue(sourceField,v);};
  if(/^\d{8}$/.test(String(r.NCM))&&!/^0+$/.test(r.NCM))p.ncm=r.NCM;else issue('NCM',r.NCM);
  if(/^\d{7}$/.test(String(r.CEST))&&!/^0+$/.test(r.CEST))p.cest=r.CEST;
  code('CFOP',p,'cfop',/^[123567]\d{3}$/);code('CSOSN',f,'csosn',/^(101|102|103|201|202|203|300|400|500|900)$/);
  code('CSTICMS',f,'cst',/^\d{2,3}$/,v=>String(v).slice(-2));
  if(r.ORIGEM!==null&&r.ORIGEM!==undefined&&/^[0-8]$/.test(String(r.ORIGEM)))f.origin=String(r.ORIGEM);else if(/^\d{3}$/.test(r.CSTICMS))f.origin=r.CSTICMS[0];
  code('CFOP_EXTERNO',f,'cfopExternal',/^[2367]\d{3}$/);code('CST_EXTERNO',f,'cstExternal',/^\d{2,3}$/,v=>String(v).slice(-2));code('CSOSN_EXTERNO',f,'csosnExternal',/^\d{3}$/);
  code('CSTE',f,'pisInCst',/^\d{2}$/);code('CSTE',f,'cofinsInCst',/^\d{2}$/);code('CSTS',f,'pisOutCst',/^\d{2}$/);code('CSTS',f,'cofinsOutCst',/^\d{2}$/);code('CSTIPI',f,'ipiCst',/^\d{2}$/);
  for(const [src,key] of [['ALIQ_ICM','icmsInternalRate'],['ALIQ_ICMS_EXTERNO','icmsExternalRate'],['ALIQ_PIS','pisRate'],['ALIQ_COF','cofinsRate'],['ALIQ_IPI','ipiRate'],['REDUCAO_BASE','icmsBaseReduction'],['FCP','fcpRate'],['ICMS_DIFERIDO','icmsDeferralRate'],['MVA','mva']]){
   if(r[src]!==null&&r[src]!==undefined&&Number.isFinite(Number(r[src]))&&Number(r[src])>=0&&Number(r[src])<=100)f[key]=Number(r[src]);
  }
  if(r.COD_BENEFICIO)f.cbenef=String(r.COD_BENEFICIO);
  const classification=tables.classTrib.find(c=>c.code===String(r.CCLASSTRIB));
  if(String(r.TIPO||'').startsWith('00-'))reform.snActivity='01'; // Explicit source type: merchandise for resale, NT 2026.005 I17d.
  if(classification){reform.classTrib=classification.code;reform.cst=r.CST_IBS_CBS||classification.cst;p.ibsClass=classification.code;p.cbsClass=classification.code;}
  else issue('CCLASSTRIB',r.CCLASSTRIB);
  for(const [src,key] of [['ALIQ_IBS_UF','ibsUfRate'],['ALIQ_IBS_MUN','ibsCityRate'],['ALIQ_CBS','cbsRate'],['PERC_RED_ALIQ_IBS','ibsReduction'],['PERC_RED_ALIQ_CBS','cbsReduction'],['DIF_IBS_PERC','ibsUfDeferral']])if(r[src]!==null&&r[src]!==undefined&&Number.isFinite(Number(r[src]))&&Number(r[src])>=0&&Number(r[src])<=100)reform[key]=Number(r[src]);
  p.fiscal=f;p.reform=reform;
  const changes={};for(const key of new Set([...Object.keys(before),...Object.keys(p)]))if(JSON.stringify(before[key])!==JSON.stringify(p[key]))changes[key]={before:before[key],after:p[key]};
  if(Object.keys(changes).length)report.changed++;
  report.products.push({id:p.id,description:p.description,sourceId:r.CODIGO,method,changes});
 }
 return {state:result,report};
}
module.exports={importFiscalParameters};
