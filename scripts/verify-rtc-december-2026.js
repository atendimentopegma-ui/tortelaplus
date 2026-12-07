// Isolated fixtures. No SEFAZ requests, production credentials, sale or printer.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const {baseState,row}=require('./fiscal-test-fixture'),{rtcPolicy,RTC_RELEASE}=require('../src/server/rtc-policy'),{generateNfeXml}=require('../src/server/fiscal-documents'),{assertEventAvailability}=require('../src/server/rtc-event-policy');
const settings={...baseState.settings,fiscalEnvironment:'Producao'},doc={model:'NFC-e',includeIbsCbs:false};
for(const model of ['NF-e','NFC-e'])for(const date of ['2026-12-31','2027-01-01','2027-02-28','2027-03-01']){
 const p=rtcPolicy(settings,{...doc,model,date});assert.equal(p.emit,date>='2027-03-01');assert.equal(p.legalReporting,date>='2027-03-01');
}
assert(rtcPolicy({...settings,regime:'Lucro Real',crt:'3'},{...doc,date:'2027-01-01'}).emit);
assert(rtcPolicy(settings,{...doc,date:'2027-01-01',includeSimplesReform:true}).emit);
for(const [date,stage]of [['2026-12-13',0],['2026-12-14',1],['2027-03-21',1],['2027-03-22',2],['2027-04-25',2],['2027-04-26',3]])assert.equal(rtcPolicy(settings,{...doc,date}).rtcStage,stage);
assert.equal(rtcPolicy({...settings,fiscalEnvironment:'Homologacao'},{...doc,date:'2026-12-07'}).rtcStage,1);
assert(!rtcPolicy(settings,{...doc,date:'2026-12-14'}).splitPaymentAllowed);
for(const date of ['2027-01-17','2027-01-18']){const event={type:'211134',at:date+'T15:00:00-03:00'};if(date<'2027-01-18')assert.throws(()=>assertEventAvailability(settings,event),/ainda não disponível/);else assert.doesNotThrow(()=>assertEventAvailability(settings,event));}
assert.throws(()=>assertEventAvailability(settings,{type:'211122',at:'2027-01-18T15:00:00-03:00'}),/fluxo específico/);
const {calculate}=require('../src/server/rtc-note-values');
for(const [code,type]of [['811002','03'],['811003','08']]){const item={ibsClass:code,ibsCbsCst:'811',qty:1,price:0,rtcAdjustment:{legalBasis:'TESTE ISOLADO',period:'2026-11',ibs:1,cbs:1}};assert.doesNotThrow(()=>calculate(settings,{model:'NF-e',purpose:6,debitType:type,date:'2026-12-13'},item));assert.throws(()=>calculate(settings,{model:'NF-e',purpose:6,debitType:type,date:'2026-12-14'},item),/descontinuado/);}
const s=structuredClone(baseState),d={...row('NFC-e'),date:'2027-03-01'};delete d.includeIbsCbs;s.products[0].reform={cst:'000',classTrib:'000001',snActivity:'01',snIbsRate:1.23,snCbsRate:2.34,snRatePeriod:'2027-03'};
let xml=generateNfeXml(s,d,{csc:'TEST-CSC'});assert(xml.includes('<gTribSN>'));assert(xml.includes('<vIBSSN>1.23</vIBSSN>'));assert(xml.includes('<vCBSSN>2.34</vCBSSN>'));
const jan=structuredClone(d);jan.date='2027-01-01';assert(!generateNfeXml(s,jan,{csc:'TEST-CSC'}).includes('<IBSCBS>'));
const key=xml.match(/Id="NFe(\d{44})"/)[1],protocol='1'.repeat(15),fixture=body=>'<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">'+body.replace(/<\?xml[^>]*>/,'')+'<protNFe><infProt><cStat>100</cStat><chNFe>'+key+'</chNFe><nProt>'+protocol+'</nProt></infProt></protNFe></nfeProc>';
const python=process.env.RTC_TEST_PYTHON||path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe');
function render(body){const r=spawnSync(python,[path.join(__dirname,'render-local-nfce-html.py')],{input:JSON.stringify({id:'FIXTURE-SEM-VALIDADE-FISCAL',xml:fixture(body),key,protocol}),encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout).html;}
let html=render(xml);assert(html.includes('TRIBUTOS MERAMENTE INFORMATIVOS'));assert(html.includes('R$ 1,23'));assert(html.includes('R$ 2,34'));assert(html.includes('R$ 100,00'));assert(html.includes('HOMOLOGAÇÃO - SEM VALOR FISCAL'));
assert(!html.includes('<span>IS</span>'));assert(html.includes('11144477735'));
const old=generateNfeXml(s,{...d,date:'2026-12-07'},{csc:'TEST-CSC'});assert(!render(old).includes('TRIBUTOS MERAMENTE INFORMATIVOS'));
if(process.env.RTC_XML_OUTPUT){fs.mkdirSync(process.env.RTC_XML_OUTPUT,{recursive:true});fs.writeFileSync(path.join(process.env.RTC_XML_OUTPUT,'SN-calendario-marco.xml'),xml);fs.writeFileSync(path.join(process.env.RTC_XML_OUTPUT,'cupom-reforma-fixture.html'),html);}
assert.equal(RTC_RELEASE.schemas,JSON.parse(fs.readFileSync(path.join(__dirname,'../runtime/fiscal/Schemas/rtc-manifest.json'))).version);
const special=structuredClone(d);special.items[0].gRedBC={vRedBCIBS:1};assert.throws(()=>generateNfeXml(s,special),/não será ignorado/);
const {assertRtcSchemaSupport}=require('../src/server/rtc-schema-support');assertRtcSchemaSupport('<gRedBC></gRedBC>',path.join(__dirname,'../runtime/fiscal/Schemas'));
const transferState=structuredClone(baseState);Object.assign(transferState.settings,{crt:'3',regime:'Lucro Real'});transferState.people[0].document='11222333000181';
const transfer={...row('NF-e'),date:'2026-12-07',purpose:6,debitType:'05',customerDocument:'11222333000181',nature:'FIXTURE - TRANSFERENCIA',total:0,items:[{id:'RTC',description:'FIXTURE ESCRITURAL',qty:1,price:0,ncm:'00',cfop:'5949',ibsCbsCst:'800',ibsClass:'800001',rtcAdjustment:{legalBasis:'TESTE ISOLADO',period:'2026-11',ibs:1,cbs:2}}]};
const transferXml=generateNfeXml(transferState,transfer);assert(transferXml.includes('<gTransfCred><competApur>2026-11</competApur>'));const withoutPeriod=structuredClone(transfer);delete withoutPeriod.items[0].rtcAdjustment.period;assert.throws(()=>generateNfeXml(transferState,withoutPeriod),/Competencia/);
const eventState=structuredClone(baseState);eventState.people[0].document='11222333000181';const original=generateNfeXml(eventState,{...row('NF-e'),customerDocument:'11222333000181'},{csc:'TEST-CSC'}).replace('<finNFe>1</finNFe>','<finNFe>6</finNFe><tpNFDebito>09</tpNFDebito>'),eventKey=original.match(/Id="NFe(\d{44})"/)[1],eventRow={xml:original,key:eventKey,status:'Autorizada',protocol:'1'.repeat(15)};
const event=require('../src/server/rtc-credit-event').build({...eventState.settings,document:'11222333000181'},eventRow,{type:'211134',accepted:true,legalBasis:'TESTE ISOLADO',at:'2027-01-18T15:00:00-03:00'});assert(event.xml.includes('<indAceitacao>1</indAceitacao>'));assert(event.xml.includes('<tpEvento>211134</tpEvento>'));
if(process.env.RTC_XML_OUTPUT){fs.writeFileSync(path.join(process.env.RTC_XML_OUTPUT,'note-transfer-december.xml'),transferXml);fs.writeFileSync(path.join(process.env.RTC_XML_OUTPUT,'event-211134-detail.xml'),event.detail.replace('<detEvento ','<detEvento xmlns="http://www.portalfiscal.inf.br/nfe" '));}
console.log('PASS: fronteiras dezembro/março/abril, Simples sem ativação antecipada, opção explícita, regime normal preservado, eventos por ambiente, débito descontinuado, impressão por XML sem valores estimados ou dupla soma.');
