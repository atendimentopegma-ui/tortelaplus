// Generates pairing files OFFLINE. Does not connect, register DNS, install or activate anything.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {trustedOrigin,safeCode,hash}=require('../src/server/fiscal-relay');
const args=process.argv.slice(2),arg=name=>args[args.indexOf(name)+1];
if(!args.includes('--tenant')||!args.includes('--relay-origin'))throw Error('Informe --tenant loja-1 --relay-origin https://ENDERECO-PLANEJADO');
const code=safeCode(arg('--tenant')),origin=trustedOrigin(arg('--relay-origin')),secret=()=>crypto.randomBytes(48).toString('base64url');
const stamp=new Date().toISOString().replace(/[:.]/g,'-'),out=path.resolve(__dirname,'../data-local/instalacao-privada-'+code+'-'+stamp);fs.mkdirSync(out,{recursive:true,mode:0o700});
const serverToken=secret(),relayToken=secret(),localToken=secret();
function write(name,value){fs.writeFileSync(path.join(out,name),JSON.stringify(value,null,2),{mode:0o600,flag:'wx'});}
write('store-agent.json',{environment:'Homologacao',productionApproved:false,tenantCode:code,relayUrl:origin,relayToken,token:localToken,allowInsecureLoopback:false,port:4180,dataDirectory:path.win32.normalize('C:/ProgramData/TortelaPlus/Fiscal')});
write('fiscal-relay.json',{enabled:false,port:4190,directory:path.win32.normalize('C:/ProgramData/TortelaPlus/Relay'),serverToken,encryptionKey:secret(),agents:[{tenantCode:code,enabled:true,environment:'Homologacao',tokenHash:hash(relayToken)}]});
write('server-relay-settings.json',{TORTELAPLUS_FISCAL_RELAY_URL:'http://127.0.0.1:4190',TORTELAPLUS_RELAY_ALLOW_LOOPBACK:'1',TORTELAPLUS_RELAY_SERVER_TOKEN:serverToken,tenantAgentAddress:'relay://'+code,installationAssumption:'Aplicacao e relay no mesmo host; caso contrario configurar HTTPS privado antes de ativar'});
fs.writeFileSync(path.join(out,'LEIA-PRIVADO.txt'),'ARQUIVOS PRIVADOS. Nao compartilhar nem incluir no ZIP publico.\nGerados offline; nao instalados, relay desabilitado, producao desabilitada.\nA origem e planejada: DNS, HTTPS e hospedagem ainda precisam de aprovacao.\nNa loja copiar SOMENTE store-agent.json.\nNo relay copiar SOMENTE fiscal-relay.json; ajustar diretorio persistente conforme SO.\nNo servidor da aplicacao aplicar SOMENTE server-relay-settings.json.\nRestringir permissao dos arquivos ao usuario que executa cada servico e SYSTEM.\nAntes de habilitar: backup geral e autorizacao expressa de publicacao.\n');
console.log(JSON.stringify({privateDirectory:out,plannedOrigin:origin,productionActivated:false,relayEnabled:false,secretsPrinted:false}));
