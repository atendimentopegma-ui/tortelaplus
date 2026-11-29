// Deployment launcher; no installation or production activation happens on import elsewhere.
const fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const root=path.resolve(__dirname,'..');
const configFile=process.env.TORTELAPLUS_STORE_AGENT_CONFIG||path.join(root,'config','store-agent.json');
const config=JSON.parse(fs.readFileSync(configFile));
config.dataDirectory=require('../src/server/store-agent-paths').storeDirectory(config.dataDirectory);
if(!config.token||String(config.token).length<32)throw Error('Token exclusivo do agente deve ter pelo menos 32 caracteres.');
if(!['Homologacao','Producao'].includes(config.environment))throw Error('Ambiente invalido.');
if(config.environment==='Producao'&&config.productionApproved!==true)throw Error('Producao nao aprovada no arquivo local.');
const env={...process.env,TORTELAPLUS_AGENT_HOST:'127.0.0.1',TORTELAPLUS_AGENT_PORT:String(config.port||4180),TORTELAPLUS_AGENT_TOKEN:config.token,TORTELAPLUS_AGENT_ENGINE:'components',TORTELAPLUS_AGENT_STORE_READY:'1',TORTELAPLUS_FISCAL_ALLOW_PRODUCTION:config.environment==='Producao'?'1':'0',TORTELAPLUS_AGENT_RUNTIME:path.join(root,'runtime/fiscal'),TORTELAPLUS_AGENT_DATA:path.resolve(config.dataDirectory)};
if(!config.dataDirectory||!path.isAbsolute(config.dataDirectory))throw Error('Diretorio persistente absoluto obrigatorio.');
const relayWorker=config.relayUrl?require('../src/server/fiscal-relay-worker').createRelayWorker(config):null;
fs.mkdirSync(config.dataDirectory,{recursive:true});const lockFile=path.join(config.dataDirectory,'store-agent.lock');
if(fs.existsSync(lockFile)){const old=JSON.parse(fs.readFileSync(lockFile));let alive=true;try{process.kill(old.pid,0);}catch(e){if(e.code==='ESRCH')alive=false;}if(alive)throw Error('Inicializador fiscal ja ativo neste diretorio');fs.renameSync(lockFile,lockFile+'.stale-'+Date.now());}
const lock=fs.openSync(lockFile,'wx',0o600);fs.writeFileSync(lock,JSON.stringify({pid:process.pid}));fs.closeSync(lock);
process.on('exit',()=>{try{if(JSON.parse(fs.readFileSync(lockFile)).pid===process.pid)fs.unlinkSync(lockFile);}catch{}});
let stopping=false,child;
function start(){if(stopping)return;child=spawn(process.execPath,[path.join(root,'fiscal-agent.js')],{cwd:root,env,windowsHide:true,stdio:'inherit'});child.once('exit',()=>{if(!stopping)setTimeout(start,5000);});child.once('error',e=>{console.error('Agente nao iniciou: '+e.message);if(!stopping)setTimeout(start,5000);});}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopping=true;child?.kill();});
start();
if(relayWorker){for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>relayWorker.stop());relayWorker.run().catch(()=>{console.error('Conector fiscal encerrado. Reinicie o inicializador.');stopping=true;child?.kill();process.exitCode=1;});}
