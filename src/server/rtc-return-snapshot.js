// Return taxes are derived only from the server's authorized original XML.
// Never accept a tax snapshot supplied by the browser.
const scalar=(xml,tag)=>{const m=String(xml).match(new RegExp('<'+tag+'>([^<]*)</'+tag+'>'));return m?m[1]:'';};
const group=(xml,tag)=>String(xml).match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>'))?.[1]||'';
function originalTax(state,row,item){
 const key=String(item.referencedKey||row.referencedKey||''),index=Number(item.referencedItem);
 if(!/^\d{44}$/.test(key)||!Number.isInteger(index)||index<1)throw Error('Para espelhar a devolucao do Simples, informe chave e numero do item original');
 const original=(state.fiscalQueue||[]).find(d=>d.key===key&&d.status==='Autorizada');
 const xml=original?.xml||'';
 if(!original||!/^\d{15}(\d{2})?$/.test(String(original.protocol||''))||!/<protNFe\b/.test(xml)||!['100','150'].includes(scalar(group(xml,'protNFe'),'cStat'))||scalar(group(xml,'protNFe'),'chNFe')!==key)throw Error('XML original autorizado nao localizado na unidade; importe o documento original antes da devolucao');
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML original com estrutura nao permitida');
 const detail=xml.match(new RegExp('<det\\s+nItem=["\']'+index+'["\'][^>]*>([\\s\\S]*?)</det>'))?.[1];
 if(!detail)throw Error('Item original nao encontrado no XML autorizado');
 const qty=Number(scalar(detail,'qCom')),originalTotal=Number(scalar(detail,'vItem')),returnQty=Number(item.qty);
 if(!qty||!Number.isFinite(originalTotal)||!scalar(detail,'vItem')||returnQty<=0||returnQty>qty)throw Error('Quantidade ou valor original indisponivel para espelhar devolucao');
 const tax=group(detail,'IBSCBS'),ratio=returnQty/qty;
 if(/<gIBSCBSMono>|<gCredPresOper>|<gCredPresIBSZFM>|<gEstornoCred>/.test(tax))throw Error('Devolucao deste enquadramento especial exige fluxo fiscal especializado');
 const scaled=tax.replace(/<(v\w+)>(\d+(?:\.\d+)?)<\/\1>/g,(_,tag,n)=>`<${tag}>${(Math.round(Number(n)*ratio*100)/100).toFixed(2)}</${tag}>`);
 const amount=(tag,parent=scaled)=>Number(scalar(parent,tag)||0),uf=group(scaled,'gIBSUF'),city=group(scaled,'gIBSMun'),cbs=group(scaled,'gCBS'),sn=group(scaled,'gTribSN');
 return {key,index,expectedTotal:Math.round(originalTotal*ratio*100)/100,taxXml:tax?'<IBSCBS>'+scaled+'</IBSCBS>':'',cst:scalar(scaled,'CST'),classTrib:scalar(scaled,'cClassTrib'),
  reform:{base:amount('vBC'),vIBSUF:amount('vIBSUF',uf),vIBSMun:amount('vIBSMun',city),vIBS:amount('vIBS'),vCBS:amount('vCBS',cbs),vIS:0,vDifIBSUF:amount('vDif',uf),vDifIBSMun:amount('vDif',city),vDifCBS:amount('vDif',cbs)},
  simple:sn?{ibs:!!group(sn,'gIBSSN'),cbs:!!group(sn,'gCBSSN'),rateIbs:amount('pIBSSN',sn),rateCbs:amount('pCBSSN',sn),valueIbs:amount('vIBSSN',sn),valueCbs:amount('vCBSSN',sn)}:null};
}
module.exports={originalTax};
