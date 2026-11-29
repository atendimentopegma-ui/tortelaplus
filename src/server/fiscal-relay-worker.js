const path=require('path');
const {EncryptedFiles,trustedOrigin,safeCode}=require('./fiscal-relay');
function validateJob(job,config){
 if(!job||job.tenantCode!==config.tenantCode||job.payload?.tenantCode!==config.tenantCode)throw Error('Unidade divergente no trabalho fiscal');
 if(job.payload.fiscalConfig?.fiscalEnvironment!==config.environment)throw Error('Ambiente divergente no trabalho fiscal');
 if(!['transmit','execute'].includes(job.operation))throw Error('Operacao nao permitida');
 if(job.operation==='execute'){
  const allowed=['carregarxml','assinar','validar','obterxml','consultar','certificado','certificadometadados','statusservico','cancelar','inutilizar','enviarevento','carregarevento','carregareventoxml','limparlistaeventos','salvarpdf','distribuicaodfe'];
  if(job.payload.engine&&job.payload.engine!=='nfe')throw Error('Relay da loja suporta apenas NF-e/NFC-e');
  if(!Array.isArray(job.payload.steps)||job.payload.steps.length>12||job.payload.steps.some(s=>!allowed.includes(s.method)))throw Error('Comando fiscal nao permitido');
 }
 if(job.operation==='transmit'&&!['NF-e','NFC-e'].includes(job.payload.document?.model))throw Error('Modelo nao permitido');
}
function createRelayWorker(config,{fetchImpl=fetch}={}){
 if(typeof config.dataDirectory!=='string'||!path.isAbsolute(config.dataDirectory)||path.parse(config.dataDirectory).root===path.resolve(config.dataDirectory))throw Error('Diretorio persistente especifico obrigatorio');
 if(!['Homologacao','Producao'].includes(config.environment)||(config.environment==='Producao'&&config.productionApproved!==true))throw Error('Ambiente nao aprovado no conector');
 if(!Number.isInteger(Number(config.port||4180))||Number(config.port||4180)<1||Number(config.port||4180)>65535)throw Error('Porta local invalida');
 safeCode(config.tenantCode);const origin=trustedOrigin(config.relayUrl,config.allowInsecureLoopback===true&&config.environment==='Homologacao');
 if(String(config.relayToken||'').length<32||String(config.token||'').length<32)throw Error('Tokens distintos do relay e do agente local sao obrigatorios');
 if(config.relayToken===config.token)throw Error('Use tokens distintos para relay e agente local');
 const files=new EncryptedFiles(path.join(config.dataDirectory,'relay-results'),config.relayToken);let stopped=false;
 async function remote(action,body){const r=await fetchImpl(origin+'/v1/agent/'+config.tenantCode+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+config.relayToken,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});const data=await r.json();if(!r.ok){const e=Error(data.error||'Relay indisponivel');e.status=r.status;e.code=data.code;throw e;}return data;}
 async function flush(){for(const id of files.ids()){const pending=files.read(id);if(pending.acknowledged)continue;try{await remote('result',pending.result);files.write(id,{acknowledged:true});}catch(e){if(e.status===403&&e.code==='LEASE_CONFLICT'){files.write(id,{acknowledged:true,staleLease:true,archivedResult:pending.result});continue;}throw e;}}}
 async function tick(){await flush();let ready=false;try{const health=await fetchImpl('http://127.0.0.1:'+Number(config.port||4180)+'/health',{headers:{Authorization:'Bearer '+config.token},redirect:'error',signal:AbortSignal.timeout(3000)});ready=health.ok&&(await health.json()).ok===true;}catch{}const {job}=await remote('poll',{ready});if(!job)return false;let response;
  try{validateJob(job,config);const local=await fetchImpl('http://127.0.0.1:'+Number(config.port||4180)+'/fiscal/'+job.operation,{method:'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:JSON.stringify(job.payload),redirect:'error',signal:AbortSignal.timeout(85000)});const data=await local.json();response=local.ok&&data.ok!==false?{ok:true,data}:{ok:false,error:data.error||'Falha no motor fiscal'};}catch(e){response={ok:false,error:e.message};}
  files.write(job.id,{result:{id:job.id,lease:job.lease,response}});await flush();return true;
 }
 async function run(){while(!stopped){try{await tick();}catch{console.error('Conexao fiscal pendente; nova tentativa automatica.');}if(!stopped)await new Promise(r=>setTimeout(r,Math.max(2000,Math.min(30000,Number(config.pollIntervalMs)||2000))));}}
 return {tick,run,stop(){stopped=true;}};
}
module.exports={createRelayWorker,validateJob};
