// Local signing/schema validation only. Never invokes enviar, consultar or statusservico.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),{spawn}=require('child_process');
const root=path.resolve(__dirname,'..'),env=JSON.parse(fs.readFileSync(path.join(root,'data-local/ambiente-local.json'))),state=JSON.parse(fs.readFileSync(path.join(root,'data-local/tenants/loja-1.json'))),v=JSON.parse(fs.readFileSync(path.join(root,'data-local/storage/loja-1/secrets/fiscal-vault.json')));
const d=crypto.createDecipheriv('aes-256-gcm',crypto.createHash('sha256').update(env.TORTELAPLUS_SECRET_KEY).digest(),Buffer.from(v.iv,'base64'));d.setAuthTag(Buffer.from(v.tag,'base64'));const secrets=JSON.parse(Buffer.concat([d.update(Buffer.from(v.data,'base64')),d.final()]));
const directory=path.join(root,'data-local/rtc-native-preservation');fs.mkdirSync(directory,{recursive:true});
const child=spawn(path.join(root,'runtime/fiscal/Bridge',process.argv.includes('--store')?'TortelaFiscalStore.exe':'TortelaFiscalLocal.exe'),[],{cwd:path.join(root,'runtime/fiscal/Bridge'),windowsHide:true,env:{...process.env,TORTELAPLUS_FISCAL_ALLOW_PRODUCTION:'0'},stdio:['pipe','pipe','pipe']});
let buffer='',seq=0;const pending=new Map();
child.stdout.on('data',data=>{buffer+=data.toString('utf8');const lines=buffer.split(/\r?\n/);buffer=lines.pop();for(const l of lines){try{const r=JSON.parse(l),p=pending.get(r.id);if(p){clearTimeout(p.timer);pending.delete(r.id);r.ok?p.resolve(r.response):p.reject(Error(r.error));}}catch{}}});
function command(method,args=[]){assert(!['enviar','consultar','statusservico'].includes(method));return new Promise((resolve,reject)=>{const id=String(++seq),timer=setTimeout(()=>{reject(Error('Tempo esgotado no teste nativo'));child.stdin.end();},15000);pending.set(id,{resolve,reject,timer});child.stdin.write(JSON.stringify({id,method,args})+'\n');});}
(async()=>{
 await command('inicializar',[path.join(root,'data-local/fiscal-agent/loja-1/ACBrLib.ini')]);await command('configgravarvalor',['DFe','Senha',secrets.certificatePassword]);
 const sample=structuredClone(state);sample.settings.ibsCbsRegime='';sample.settings.reformRegularRegime=false;
 const product=sample.products.find(p=>p.id===65);assert(product);product.reform={cst:'000',classTrib:'000001',snActivity:'01',snIbsRate:1.23,snCbsRate:2.34,snRatePeriod:'2026-11'};
 const doc={id:990001,number:990001,serie:999,model:'NFC-e',date:'2026-11-28',includeIbsCbs:true,includeSimplesReform:true,total:100,payment:'Dinheiro',items:[{id:product.id,description:'FIXTURE LOCAL NAO TRANSMITIDA',qty:1,price:100}]};
 const xml=require('../src/server/fiscal-documents').generateNfeXml(sample,doc,{csc:secrets.csc});const file=path.join(directory,'fixture-sem-transmissao.xml');fs.writeFileSync(file,xml);
 await command('carregarxml',[file]);await command('assinar');await command('validar');const signed=await command('obterxml');
 for(const text of ['<cAtivSN>01</cAtivSN>','<gTribSN>','<vIBSSN>1.23</vIBSSN>','<vCBSSN>2.34</vCBSSN>'])assert(signed.includes(text),'Campo perdido pelo motor: '+text);
 assert(/<Signature\b/.test(signed));assert(signed.includes('|3|2'));assert(!signed.includes('<protNFe>'),'Nao deve haver protocolo em teste sem transmissao');
 fs.writeFileSync(path.join(directory,'fixture-assinada-sem-transmissao.xml'),signed);
 const result={signed:true,nativeSchemaValid:true,signatureVerifiedByAcbr:true,newFieldsPreserved:true,transmitted:false,recordedSales:0};fs.writeFileSync(path.join(directory,'resultado.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>{child.stdin.end();});
