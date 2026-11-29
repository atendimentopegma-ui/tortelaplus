const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),base='http://127.0.0.1:4176',file=path.join(root,'data-local/tenants/loja-1.json');
const env=JSON.parse(fs.readFileSync(path.join(root,'data-local/ambiente-local.json')));
async function api(route,body,session){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(90000)});const data=await r.json();if(!r.ok)throw Error(data.error||'HTTP '+r.status);return data;}
(async()=>{
 const state=JSON.parse(fs.readFileSync(file));assert.equal(state.settings.fiscalEnvironment,'Homologacao');assert.equal(state.settings.acbrApiUrl,'http://127.0.0.1:4186');assert.equal(state.products.find(p=>p.id===65).price,0.1);
 const health=await api('/api/health');assert.equal(health.fiscalRelease,'RTC-2026-11-28-LOCAL.4');
 const stamp=new Date().toISOString().replace(/[:.]/g,'-'),out=path.join(root,'data-local','emissao-10-centavos-'+stamp);fs.mkdirSync(out);fs.copyFileSync(file,path.join(out,'loja-1-antes.json'));
 const login=await api('/api/auth/login',{tenantCode:'loja-1',user:env.LOCAL_TEST_USER,password:env.LOCAL_TEST_PASSWORD});assert(login.sessionId);
 const id=Math.max(0,...state.fiscalQueue.map(r=>Number(r.id)||0))+1;
 const document={id,model:'NFC-e',serie:'1',nature:'Venda de mercadoria',customer:'Consumidor Final',customerDocument:'',issuedAt:new Date().toISOString(),items:[{id:65,description:state.products.find(p=>p.id===65).description,qty:1,unit:'UN',price:0.1}],payments:[{method:'Dinheiro',value:0.1}],payment:'Dinheiro',discount:0,addition:0,change:0,total:0.1,localReference:'TESTE-LOCAL-10-CENTAVOS-'+id};
 const preview=await api('/api/tenant/loja-1/fiscal/preview',{document},login.sessionId);assert(preview.xml.includes('<tpAmb>2</tpAmb>'));assert(preview.xml.includes('<vNF>0.10</vNF>'));fs.writeFileSync(path.join(out,'previa.xml'),preview.xml);
 const result=await api('/api/tenant/loja-1/fiscal/transmit',{document},login.sessionId);fs.writeFileSync(path.join(out,'resultado.json'),JSON.stringify(result,null,2));
 const row=result.document;console.log(JSON.stringify({id:row.id,status:row.status,code:row.statusCode,message:row.statusMessage,key:row.key,protocol:row.protocol,total:row.total,xml:row.processedXmlUrl,out}));
 assert.equal(row.status,'Autorizada');assert.equal(row.statusCode,'100');assert(row.xml.includes('<tpAmb>2</tpAmb>'));assert(row.xml.includes('<protNFe'));
 fs.writeFileSync(path.join(out,'nfce-autorizada.xml'),row.xml);
 const print=await api('/api/tenant/loja-1/fiscal/print',{id},login.sessionId);fs.writeFileSync(path.join(out,'impressao.json'),JSON.stringify(print,null,2));console.log(JSON.stringify({pdfUrl:print.pdfUrl}));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
