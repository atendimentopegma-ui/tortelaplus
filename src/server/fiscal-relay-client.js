const {trustedOrigin,safeCode}=require('./fiscal-relay');
async function relayRequest(code,operation,payload,options={}){
 safeCode(code);const origin=trustedOrigin(process.env.TORTELAPLUS_FISCAL_RELAY_URL,process.env.TORTELAPLUS_RELAY_ALLOW_LOOPBACK==='1'),token=process.env.TORTELAPLUS_RELAY_SERVER_TOKEN;
 if(String(token||'').length<32)throw Error('Token de servidor do relay nao configurado');
 async function call(route,body){const r=await fetch(origin+'/v1/server/'+code+'/'+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(10000)});const result=await r.json();if(!r.ok)throw Error(result.error||'Relay indisponivel');return result;}
 if(operation==='health'){const r=await call('health');if(!r.ok)throw Error('Agente da loja desconectado do relay');return r;}
 const job=await call('jobs',{operation,payload}),deadline=Date.now()+(options.timeout||70000);
 while(Date.now()<deadline){const r=await call('results/'+job.id);if(r.state==='done'){if(!r.response?.ok)throw Error(r.response?.error||'Agente fiscal recusou a operacao');return r.response.data;}await new Promise(r=>setTimeout(r,250));}
 throw Error('Resposta fiscal ainda pendente no relay. A tentativa foi preservada; nao refaca a venda.');
}
module.exports={relayRequest};
