const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'tortela-production-guard-'));
const ini=path.join(dir,'production-blocked.ini');fs.writeFileSync(ini,'[NFe]\nAmbiente=0\n');
for(const [exe,flag] of [['TortelaFiscalStore.exe','0'],['TortelaFiscalLocal.exe','1']]){
 const response=spawnSync(path.join(root,'runtime/fiscal/Bridge',exe),[],{cwd:path.join(root,'runtime/fiscal/Bridge'),env:{...process.env,TORTELAPLUS_FISCAL_ALLOW_PRODUCTION:flag},input:JSON.stringify({id:'1',method:'inicializar',args:[ini]})+'\n',encoding:'utf8',windowsHide:true,timeout:15000});
 assert.equal(response.status,0);const result=JSON.parse(response.stdout.trim().split(/\r?\n/)[0]);assert.equal(result.ok,false);assert.match(result.error,/homologa/i);
}
console.log('OK: motor Store bloqueia producao sem ativacao; motor local bloqueia mesmo com variavel de producao. Zero transmissao.');
