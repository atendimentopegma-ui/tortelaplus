// Offline staging only; explicit allowlist excludes tenant data, certificates and tokens.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs','preparacao-agente-comunicacao-2026-11-28');
if(fs.existsSync(out))throw Error('Diretorio de pacote ja existe; preserve a versao anterior.');
fs.mkdirSync(out,{recursive:true});
function copy(relative){const source=path.join(root,relative),target=path.join(out,relative);if(fs.statSync(source).isDirectory()){for(const name of fs.readdirSync(source))copy(path.join(relative,name));}else {fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(source,target);}}
for(const file of ['fiscal-agent.js','src','config/store-agent.example.json','config/fiscal-relay.example.json','config/fiscal-relay-nginx.example.conf','scripts/start-store-fiscal-agent.js','scripts/install-store-fiscal-startup.ps1','scripts/install-store-startup.js','scripts/instalar-agente-loja.cmd','scripts/fiscal-relay-server.js','scripts/prepare-store-connection.js','scripts/render-local-nfce-html.py','docs/PREPARACAO-LOJA-FISCAL.md','docs/COMUNICACAO-SEGURA-AGENTE.md','runtime/fiscal/Schemas'])copy(file);
copy('config/tortela-fiscal-relay.service.example');
for(const name of fs.readdirSync(path.join(root,'runtime/fiscal/Bridge')))if(/\.dll$/i.test(name)||['TortelaFiscalLocal.exe','TortelaFiscalStore.exe'].includes(name))copy(path.join('runtime/fiscal/Bridge',name));
const base=fs.readFileSync(path.join(root,'runtime/fiscal/ACBrLib/ACBrLib.ini'),'utf8').replace(/^(Senha|CSC|IdCSC|ArquivoPFX|NumeroSerie|Certificado|PFX|Token)\s*=.*$/gmi,'$1=');
const baseDir=path.join(out,'runtime/fiscal/ACBrLib');fs.mkdirSync(baseDir,{recursive:true});fs.writeFileSync(path.join(baseDir,'ACBrLib.ini'),base);
fs.writeFileSync(path.join(out,'LEIA-ANTES.txt'),'PACOTE DE PREPARACAO. NAO INSTALADO. PRODUCAO NAO ATIVADA.\nComece por docs/COMUNICACAO-SEGURA-AGENTE.md e consulte docs/PREPARACAO-LOJA-FISCAL.md.\nInstalador da loja: scripts/instalar-agente-loja.cmd, depois de copiar SOMENTE a configuracao privada da loja.\nNao contem Node/Python, certificado, CSC, token, vendas ou banco.\nAs alteracoes do servidor permanecem no projeto local e nao foram publicadas.\nO dominio do relay e apenas planejado: nenhum DNS ou HTTPS online foi criado.\n');
const files=[];function walk(dir){for(const name of fs.readdirSync(dir)){const p=path.join(dir,name);if(fs.statSync(p).isDirectory())walk(p);else files.push({file:path.relative(out,p).replace(/\\/g,'/'),bytes:fs.statSync(p).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')});}}walk(out);
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({createdAt:new Date().toISOString(),productionActivated:false,secretsIncluded:false,files},null,2));
console.log(JSON.stringify({out,files:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0)}));
