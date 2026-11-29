// Start only after configuring a persistent directory and secrets; disabled by default.
const fs=require('fs'),path=require('path'),http=require('http');
const {FiscalRelay,same,safeCode}=require('../src/server/fiscal-relay');
const config=JSON.parse(fs.readFileSync(process.env.TORTELAPLUS_RELAY_CONFIG));
if(!config.enabled)throw Error('Relay desabilitado');
if(String(config.serverToken).length<32||!path.isAbsolute(config.directory))throw Error('Configuracao privada incompleta');
fs.mkdirSync(config.directory,{recursive:true});
const lockFile=path.join(config.directory,'relay.lock');
if(fs.existsSync(lockFile)){const previous=JSON.parse(fs.readFileSync(lockFile));let alive=true;try{process.kill(previous.pid,0);}catch(e){if(e.code==='ESRCH')alive=false;}if(alive)throw Error('Ja existe um relay usando este diretorio');fs.renameSync(lockFile,lockFile+'.stale-'+Date.now());}
const lock=fs.openSync(lockFile,'wx',0o600);fs.writeFileSync(lock,JSON.stringify({pid:process.pid}));fs.closeSync(lock);
process.on('exit',()=>{try{if(JSON.parse(fs.readFileSync(lockFile)).pid===process.pid)fs.unlinkSync(lockFile);}catch{}});
const relay=new FiscalRelay({directory:config.directory,key:config.encryptionKey,agents:config.agents});
const header=req=>String(req.headers.authorization||'').replace(/^Bearer /,'');
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){let length=0,parts=[];for await(const c of req){length+=c.length;if(length>12*1024*1024)throw Error('Limite de mensagem');parts.push(c);}return JSON.parse(Buffer.concat(parts).toString()||'{}');}
const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');if(url.search)throw Error('Parametros em URL nao permitidos');
 const worker=url.pathname.match(/^\/v1\/agent\/([a-z0-9_-]+)\/(poll|result)$/);
 if(worker){const code=safeCode(worker[1]);relay.authenticate(code,header(req));if(req.method!=='POST')return send(res,405,{error:'Metodo invalido'});const b=await body(req);
  if(worker[2]==='poll')return send(res,200,{ok:true,job:relay.claim(code,b.ready===true)});
  relay.complete(code,b.id,b.lease,b.response);return send(res,200,{ok:true});
 }
 if(!same(config.serverToken,header(req)))return send(res,401,{error:'Autenticacao recusada'});
 const admin=url.pathname.match(/^\/v1\/server\/([a-z0-9_-]+)\/(health|jobs|results)(?:\/([a-z0-9_-]+))?$/);if(!admin)return send(res,404,{error:'Rota inexistente'});const code=safeCode(admin[1]);
 if(admin[2]==='health'&&req.method==='GET')return send(res,200,{ok:relay.connected(code),capabilities:{certificateUpload:true},relay:true});
 if(admin[2]==='jobs'&&req.method==='POST'){const b=await body(req),job=relay.enqueue(code,b.operation,b.payload);return send(res,200,{ok:true,id:job.id,state:job.state});}
 if(admin[2]==='results'&&req.method==='GET'){const job=relay.result(code,admin[3]);return send(res,200,{ok:true,state:job.state,response:job.state==='done'?job.response:undefined});}
 return send(res,405,{error:'Metodo invalido'});
 }catch(error){const status=/Autenticacao|agente ou concessao|outra unidade/.test(error.message)?403:400;const code=error.message==='Autenticacao recusada'?'AUTH_FAILED':error.message.includes('concessao expirou')?'LEASE_CONFLICT':'INVALID_REQUEST';send(res,status,{error:error.message,code});}});
server.requestTimeout=15000;server.headersTimeout=10000;
server.listen(Number(config.port||4190),'127.0.0.1',()=>console.log('Relay fiscal ativo somente em loopback; HTTPS externo deve terminar no proxy autorizado.'));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>process.exit(0)));
