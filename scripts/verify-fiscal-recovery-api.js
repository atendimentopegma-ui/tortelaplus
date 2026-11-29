// Isolated HTTP server and simulated SEFAZ. Never uses the real tenant or certificate.
const fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),net=require('net'),crypto=require('crypto'),assert=require('assert/strict'),{spawn}=require('child_process');
const {baseState,row}=require('./fiscal-test-fixture'),{FiscalDeliveryJournal}=require('../src/server/fiscal-delivery-journal');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tortela-recovery-api-'));require('./fixtures/seed-operational-state')(dir);
 const port=await new Promise(r=>{const s=net.createServer();s.listen(0,()=>{const p=s.address().port;s.close(()=>r(p));});});
 let sends=0,loseResponse=true,available=true;let journal=new FiscalDeliveryJournal(path.join(dir,'journal'));
 const mock=http.createServer(async(req,res)=>{res.setHeader('Content-Type','application/json');if(req.url==='/health')return res.end('{"ok":true}');let text='';for await(const c of req)text+=c;const body=JSON.parse(text);if(!available){res.writeHead(503);return res.end('{"error":"agente desconectado"}');}
 try{const result=await journal.run(body.document.key,{xml:body.document.xml},{query:async()=>({authorized:true,result:JSON.parse(fs.readFileSync(path.join(dir,'authority.json')))}),send:async()=>{sends++;const result={document:{...body.document,status:'Autorizada',statusCode:'100',protocol:'123456789012345',statusMessage:'AUTORIZACAO SIMULADA'}};fs.writeFileSync(path.join(dir,'authority.json'),JSON.stringify(result));return result;}});if(loseResponse){loseResponse=false;res.writeHead(503);return res.end('{"error":"resposta perdida depois de autorizar"}');}res.end(JSON.stringify(result));}catch(e){res.writeHead(503);res.end(JSON.stringify({error:e.message}));}});await new Promise(r=>mock.listen(0,'127.0.0.1',r));
 const env={...process.env};for(const k of Object.keys(env))if(k==='DATABASE_URL'||k.startsWith('TORTELAPLUS_')||k.startsWith('PEGMA_'))delete env[k];Object.assign(env,{PORT:String(port),DATABASE_URL:'',TORTELAPLUS_DB_DIR:dir,TORTELAPLUS_SECRET_KEY:'SyntheticOnlySecretKey012345678901234567890'});
 let child;const base='http://127.0.0.1:'+port,tenant=path.join(dir,'tenants/cliente-exemplo.json');
 async function start(){child=spawn(process.execPath,['server.js'],{cwd:path.resolve(__dirname,'..'),env,stdio:'ignore'});for(let n=0;n<100;n++){try{if((await fetch(base+'/api/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,50));}throw Error('Servidor nao iniciou');}
 async function stop(){if(child?.exitCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}}
 async function api(route,body,session,expected=200){const response=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:JSON.stringify(body)}),result=await response.json();assert.equal(response.status,expected,result.error);return result;}
 try{
 await start();await stop();const original=JSON.parse(fs.readFileSync(tenant)),state=structuredClone(baseState);state.users=original.users;state.fiscalQueue=[];state.sales=[];Object.assign(state.settings,{regime:'Simples Nacional',crt:'1',tenantCode:'cliente-exemplo',acbrApiUrl:'http://127.0.0.1:'+mock.address().port,acbrApiTokenConfigured:true});fs.writeFileSync(tenant,JSON.stringify(state));
 const vault=path.join(dir,'storage/cliente-exemplo/secrets');fs.mkdirSync(vault,{recursive:true});const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',crypto.createHash('sha256').update(env.TORTELAPLUS_SECRET_KEY).digest(),iv),data=Buffer.concat([cipher.update(JSON.stringify({acbrApiToken:'MockOnly',csc:'Synthetic'})),cipher.final()]);fs.writeFileSync(path.join(vault,'fiscal-vault.json'),JSON.stringify({iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')}));
 const providerFile=path.join(dir,'provider-state.json'),provider=JSON.parse(fs.readFileSync(providerFile));for(const c of provider.clients)c.licenseExpiresAt='2099-12-31';fs.writeFileSync(providerFile,JSON.stringify(provider));
 await start();let login=await api('/api/auth/login',{tenantCode:'cliente-exemplo',user:'Operador',password:'123456'}),session=login.sessionId;
 const document={...row('NFC-e'),id:17,issuedAt:'2026-11-28T12:00:00-03:00',includeIbsCbs:false};const route='/api/tenant/cliente-exemplo/fiscal/transmit';
 available=false;await api(route,{document},session,503);assert.equal(sends,0);available=true;
 await api(route,{document},session,503);assert.equal(sends,1);await stop();journal=new FiscalDeliveryJournal(path.join(dir,'journal'));await start();login=await api('/api/auth/login',{tenantCode:'cliente-exemplo',user:'Operador',password:'123456'});session=login.sessionId;
 const recovered=await api(route,{document},session);assert.equal(recovered.document.status,'Autorizada');assert.equal(sends,1);
 await api(route,{document},session);assert.equal(sends,1);const saved=JSON.parse(fs.readFileSync(tenant));assert.equal(saved.fiscalQueue.filter(r=>r.id===17).length,1);assert.equal(saved.sales.length,0);
 console.log('OK: API isolada preserva falha; recupera resposta perdida apos reinicio; repeticao nao reenvia nem duplica documento. Nenhuma transmissao real.');
 }finally{await stop();await new Promise(r=>mock.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
