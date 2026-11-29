// Synthetic effective rates only. Does not save products or transmit invoices.
const assert=require('assert/strict'),fs=require('fs'),path=require('path');
const {baseState,row}=require('./fiscal-test-fixture');
const {generateNfeXml,validateNfeState}=require('../src/server/fiscal-documents');
const output=process.env.RTC_XML_OUTPUT;let scenarios=0;
function fixture(crt='1',regime=''){
 const state=structuredClone(baseState),doc={...row('NFC-e'),date:'2027-01-02'};
 Object.assign(state.settings,{crt,ibsCbsRegime:regime,regime:crt==='3'?'Lucro Real':'Simples Nacional'});
 if(crt!=='1')state.products[0].cst='00';
 state.products[0].fiscal={pisOutCst:'07',cofinsOutCst:'07',pisRate:0,cofinsRate:0};
 Object.assign(state.products[0],{reform:{cst:'000',classTrib:'000001',snActivity:'01',snIbsRate:1.23,snCbsRate:2.34,snRatePeriod:'2027-01',ibsUfRate:0.05,ibsCityRate:0.05,cbsRate:8.8,rateYear:2027}});
 Object.assign(state.fiscalRules[0],{regime:state.settings.regime,cst:crt==='1'?'102':'00'});
 return {state,doc};
}
function save(name,xml){if(output){fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,name+'.xml'),xml);}}
for(const [crt,regime,ibs,cbs,regular] of [['1','',true,true,false],['1','1',false,false,true],['2','',false,true,true],['2','1',false,false,true],['3','2',true,true,true],['3','3',false,true,true],['3','4',false,false,true]]){
 const {state,doc}=fixture(crt,regime);const xml=generateNfeXml(state,doc,{csc:'TEST-CSC'});
 assert(xml.includes('<cAtivSN>01</cAtivSN>'));assert.equal(xml.includes('<gIBSCBS>'),regular);assert.equal(xml.includes('<gIBSSN>'),ibs);assert.equal(xml.includes('<gCBSSN>'),cbs);assert.equal(xml.includes('<tpRegimeIBSCBS>'),!!regime);
 if(ibs)assert(xml.includes('<vIBSSN>1.23</vIBSSN>'));if(cbs)assert(xml.includes('<vCBSSN>2.34</vCBSSN>'));assert(xml.includes('<vNFTot>100.00</vNFTot>'));
 if(crt==='2'&&!regime)assert(xml.includes('<pCBS>0.0000</pCBS>'));
 save('SN-'+crt+'-'+(regime||'sem-opcao'),xml);scenarios++;
}
const {state,doc}=fixture();state.products[0].reform.snIbsRate=0;state.products[0].reform.snCbsRate=0;assert.doesNotThrow(()=>generateNfeXml(state,doc,{csc:'TEST-CSC'}));
state.products[0].reform.snCbsRate=null;assert.throws(()=>generateNfeXml(state,doc,{csc:'TEST-CSC'}),/snCbsRate/);state.products[0].reform.snCbsRate=2.34;state.products[0].reform.snRatePeriod='2026-12';assert.throws(()=>generateNfeXml(state,doc,{csc:'TEST-CSC'}),/competencia/);
state.products[0].reform.snRatePeriod='2027-01';state.products[0].reform.snActivity='99';assert.throws(()=>generateNfeXml(state,doc,{csc:'TEST-CSC'}),/cAtivSN/);
const invalid=fixture('1','2');assert(validateNfeState(invalid.state,invalid.doc).some(e=>e.includes('incompativel com CRT')));
const old=fixture();old.doc.date='2026-11-28';old.doc.includeSimplesReform=true;old.state.settings.fiscalEnvironment='Producao';assert.throws(()=>generateNfeXml(old.state,old.doc,{csc:'TEST-CSC'}),/ainda nao vigentes/);
const mei=fixture('4');mei.state.settings.regime='MEI';mei.doc.includeIbsCbs=false;delete mei.state.products[0].reform.snActivity;mei.state.products[0].csosn='102';const meiXml=generateNfeXml(mei.state,mei.doc,{csc:'TEST-CSC'});assert(!meiXml.includes('<IBSCBS>'));assert(!meiXml.includes('<cAtivSN>'));save('SN-MEI-sem-IBSCBS',meiXml);
for(const withRtc of [true,false]){
 const f=fixture();if(!withRtc){f.doc.date='2026-11-28';f.doc.includeIbsCbs=false;}
 const original=generateNfeXml(f.state,f.doc,{csc:'TEST-CSC'}),key=original.match(/Id="NFe(\d{44})"/)[1],protocol='1'.repeat(17);
 f.state.fiscalQueue=[{key,protocol,status:'Autorizada',xml:`<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${original.replace(/<\?xml[^>]*>/,'')}<protNFe><infProt><chNFe>${key}</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>`}];
 Object.assign(f.state.products[0].reform,{snIbsRate:99,snCbsRate:99,snRatePeriod:'2027-02'});
 const returned={...row('NF-e'),id:999,purpose:4,operationType:'return',date:'2027-02-02',total:50,referencedKey:key,items:[{...f.doc.items[0],qty:1,price:50,cfop:'1202',referencedItem:1,originalTax:{taxXml:'FORJADO'}}]};
 const x=generateNfeXml(f.state,returned);assert(!x.includes('FORJADO'));assert.equal(x.includes('<IBSCBS>'),withRtc);
 if(withRtc){assert(x.includes('<pIBSSN>1.2300</pIBSSN>'));assert(x.includes('<vIBSSN>0.62</vIBSSN>'));assert(x.includes('<vCBSSN>1.17</vCBSSN>'));}
 save('SN-devolucao-'+(withRtc?'espelho':'original-2026'),x);
 returned.items[0].price=60;returned.total=60;assert.throws(()=>generateNfeXml(f.state,returned),/espelhar o valor proporcional/);returned.items[0].qty=3;assert.throws(()=>generateNfeXml(f.state,returned),/Quantidade ou valor original/);
 f.state.fiscalQueue=[];assert.throws(()=>generateNfeXml(f.state,returned),/XML original autorizado/);
}
console.log('PASS '+scenarios+' enquadramentos SN/regime regular, MEI, taxas zero explicitas, dados ausentes, competencia, atividade, vigencia e total sem dupla cobranca.');
