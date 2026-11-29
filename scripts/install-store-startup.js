// Run ON THE STORE COMPUTER after copying its private config. Not run by packaging.
const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
if(process.platform!=='win32')throw Error('Instalador destinado ao Windows');
const root=path.resolve(__dirname,'..'),configFile=path.join(root,'config/store-agent.json');
const config=JSON.parse(fs.readFileSync(configFile));require('../src/server/fiscal-relay-worker').createRelayWorker(config).stop();
if(!path.isAbsolute(config.dataDirectory)||path.parse(config.dataDirectory).root===path.resolve(config.dataDirectory))throw Error('Diretorio persistente especifico obrigatorio');
fs.mkdirSync(config.dataDirectory,{recursive:true});
const user=(process.env.USERDOMAIN?process.env.USERDOMAIN+'\\':'')+process.env.USERNAME;
for(const [file,permissions] of [[configFile,user+':F'],[config.dataDirectory,user+':(OI)(CI)F']]){
 const system=file===configFile?'SYSTEM:F':'SYSTEM:(OI)(CI)F';
 const r=spawnSync('icacls.exe',[file,'/inheritance:r','/grant:r',permissions,system],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('Nao foi possivel restringir a permissao de '+file);
}
const startup=path.join(process.env.APPDATA,'Microsoft/Windows/Start Menu/Programs/Startup');fs.mkdirSync(startup,{recursive:true});
const vbs=path.join(startup,'TortelaPlus-FiscalAgent.vbs'),q=s=>'"'+s.replace(/"/g,'""')+'"';
const command='"'+process.execPath+'" "'+path.join(root,'scripts/start-store-fiscal-agent.js')+'"';
if(fs.existsSync(vbs))fs.copyFileSync(vbs,vbs+'.before-'+Date.now());
fs.writeFileSync(vbs,'Set sh = CreateObject("WScript.Shell")\r\nsh.CurrentDirectory = '+q(root)+'\r\nWScript.Quit sh.Run('+q(command)+', 0, True)\r\n');
console.log('Configurado para o proximo login do usuario, sem janela de console. Nenhum processo atual foi encerrado.');
console.log('Para iniciar agora, abra o arquivo: '+vbs);
