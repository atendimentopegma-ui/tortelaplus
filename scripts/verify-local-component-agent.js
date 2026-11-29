const fs = require('fs'), path = require('path'), crypto = require('crypto'), assert = require('assert/strict');
const root = path.join(__dirname, '..');
process.chdir(root);
const env = JSON.parse(fs.readFileSync('data-local/ambiente-local.json'));
const state = JSON.parse(fs.readFileSync('data-local/tenants/loja-1.json'));
const payload = JSON.parse(fs.readFileSync('data-local/storage/loja-1/secrets/fiscal-vault.json'));
const decipher = crypto.createDecipheriv('aes-256-gcm', crypto.createHash('sha256').update(env.TORTELAPLUS_SECRET_KEY).digest(), Buffer.from(payload.iv,'base64'));
decipher.setAuthTag(Buffer.from(payload.tag,'base64'));
const secrets = JSON.parse(Buffer.concat([decipher.update(Buffer.from(payload.data,'base64')),decipher.final()]));
const document = state.fiscalQueue.filter(row => row.total === 0.1).at(-1);
assert(document, 'Documento de dez centavos ausente.');
const headers = {'Authorization':`Bearer ${env.TORTELAPLUS_AGENT_TOKEN}`,'Content-Type':'application/json'};
async function run(config, steps) {
  const response = await fetch('http://127.0.0.1:4186/fiscal/execute',{method:'POST',headers,body:JSON.stringify({tenantCode:'loja-1',fiscalConfig:config,steps})});
  return {status:response.status,body:await response.json()};
}
(async()=>{
  const config = {...state.settings,...secrets,fiscalEnvironment:'Homologacao'};
  const production = await run({...config,fiscalEnvironment:'Producao'},[]);
  assert.equal(production.status,503);
  assert.match(production.body.error,/homologa/i);
  const unauth = await fetch('http://127.0.0.1:4186/health');
  assert.equal(unauth.status,401);
  const certificate = await run(config,[{method:'certificado',args:[]}]);
  const report = {productionBlocked:true,unauthenticatedBlocked:true,certificateStatus:certificate.status,certificateMessage:certificate.body.error||certificate.body.results?.at(-1)?.response};
  console.log(JSON.stringify(report));
  fs.writeFileSync('data-local/verificacao-motor-componentes.json',JSON.stringify(report,null,2));
  assert.equal(certificate.status,200,'A1 nao carregou no ACBr.');
  const officialXml = require('../src/server/fiscal-documents').generateFiscalXml(state,document,{csc:secrets.csc});
  const signing = await run(config,[{method:'carregarxml',args:[''],file:{argIndex:0,filename:'teste-10-centavos.xml',content:officialXml}},{method:'assinar',args:[]},{method:'validar',args:[]},{method:'obterxml',args:[]}]);
  report.signingStatus = signing.status;
  report.signingMessage = signing.body.error || 'XML assinado pelo ACBr.';
  if (signing.status === 200) {
    const signedXml = signing.body.results.at(-1).response;
    report.hasSignature = /<Signature\b/.test(signedXml);
    assert(report.hasSignature,'Assinatura ausente no XML efetivo.');
    assert.match(signedXml, /\|3\|2/, 'QR Code v3 de homologacao ausente.');
    fs.writeFileSync('data-local/teste-10-centavos-assinado.xml',signedXml);
  }
  fs.writeFileSync('data-local/verificacao-motor-componentes.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify({signingStatus:report.signingStatus,signingMessage:report.signingMessage,hasSignature:report.hasSignature}));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
