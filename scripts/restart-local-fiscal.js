// User-run launcher. Does not change PowerShell execution policy or production.
const fs=require('fs'),path=require('path'),{execFileSync,spawn}=require('child_process');
const root=path.resolve(__dirname,'..'),node=process.execPath;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function processInfo(id){
 if(!Number.isInteger(id)||id<1)throw Error('PID local invalido');
 const raw=execFileSync('powershell.exe',['-NoProfile','-Command',`$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${id}'; if($p){$p | Select-Object ProcessId,Name,CommandLine,ExecutablePath | ConvertTo-Json -Compress}`],{windowsHide:true,encoding:'utf8'}).trim();
 return raw?JSON.parse(raw):null;
}
async function stop(id,script){
 const info=processInfo(id);if(!info)return;
 if(info.Name!=='node.exe'||!String(info.CommandLine).includes(script))throw Error('PID nao corresponde ao processo local esperado; operacao interrompida');
 process.kill(id);for(let n=0;n<30;n++){await sleep(100);if(!processInfo(id))return;}throw Error('O processo local ainda nao encerrou');
}
(async()=>{
 for(const [name,script] of [['servidor','start-local-fiscal-server.js'],['agente','start-local-fiscal-agent.js']]){
  const file=path.join(root,'data-local',name+'-pid.txt');if(fs.existsSync(file))await stop(Number(fs.readFileSync(file,'utf8').trim()),script);
 }
 const raw=execFileSync('powershell.exe',['-NoProfile','-Command',"Get-CimInstance Win32_Process -Filter \"Name='TortelaFiscalLocal.exe'\" | Select-Object ProcessId,ExecutablePath | ConvertTo-Json -Compress"],{windowsHide:true,encoding:'utf8'}).trim();
 for(const p of raw?[JSON.parse(raw)].flat():[]){const relative=path.relative(path.join(root,'runtime/fiscal/Bridge'),p.ExecutablePath||'');if(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative))try{process.kill(p.ProcessId);}catch{}}
 const started={};
 for(const [name,script] of [['agente','start-local-fiscal-agent.js'],['servidor','start-local-fiscal-server.js']]){
  const stdout=fs.openSync(path.join(root,'data-local',name+'-stdout.log'),'a'),stderr=fs.openSync(path.join(root,'data-local',name+'-stderr.log'),'a');
  const child=spawn(node,[path.join(root,'scripts',script)],{cwd:root,windowsHide:true,detached:true,stdio:['ignore',stdout,stderr]});child.unref();fs.closeSync(stdout);fs.closeSync(stderr);
  fs.writeFileSync(path.join(root,'data-local',name+'-pid.txt'),String(child.pid));started[name]=child.pid;
 }
 for(let n=0;n<30;n++){await sleep(250);try{const r=await fetch('http://127.0.0.1:4176/api/health',{signal:AbortSignal.timeout(1000)}),health=await r.json();if(health.fiscalRelease==='RTC-2026-11-28-LOCAL.4'){
   fs.writeFileSync(path.join(root,'data-local/reinicio-local-resultado.json'),JSON.stringify({ok:true,release:health.fiscalRelease,started},null,2));
   console.log('Somente os processos locais Tortela foram reiniciados. Versao fiscal LOCAL.4.');console.log('Aplicacao: http://127.0.0.1:4176');return;
  }}catch{}}
 throw Error('Servidor atualizado nao respondeu; confira os logs locais antes de repetir');
})().catch(e=>{console.error('Nao foi possivel reiniciar: '+e.message);process.exitCode=1;});
