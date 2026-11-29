// Single-instance durable relay. Agent polls outbound over HTTPS; no inbound store port.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const hash=x=>crypto.createHash('sha256').update(String(x)).digest('hex');
function same(a,b){const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function safeCode(value){if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(String(value)))throw Error('Identificador invalido');return String(value);}
function trustedOrigin(value,allowLoopback=false){const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Informe somente a origem HTTPS, sem credenciais ou caminho');if(u.protocol!=='https:'&&!(allowLoopback&&u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname)))throw Error('HTTPS obrigatorio');return u.origin;}
function writeAtomic(file,data){const temp=file+'.'+crypto.randomUUID()+'.tmp';const fd=fs.openSync(temp,'wx',0o600);try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(temp,file);}
class EncryptedFiles{
 constructor(directory,key){if(String(key).length<32)throw Error('Chave do relay insuficiente');this.directory=directory;this.key=crypto.createHash('sha256').update(key).digest();fs.mkdirSync(directory,{recursive:true});}
 write(id,value){safeCode(id);const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',this.key,iv);const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);writeAtomic(path.join(this.directory,id+'.json'),JSON.stringify({iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')}));}
 read(id){safeCode(id);const file=path.join(this.directory,id+'.json');if(!fs.existsSync(file))return null;const v=JSON.parse(fs.readFileSync(file)),d=crypto.createDecipheriv('aes-256-gcm',this.key,Buffer.from(v.iv,'base64'));d.setAuthTag(Buffer.from(v.tag,'base64'));return JSON.parse(Buffer.concat([d.update(Buffer.from(v.data,'base64')),d.final()]));}
 ids(){return fs.readdirSync(this.directory).filter(n=>/^[a-z0-9_-]+\.json$/.test(n)).map(n=>n.slice(0,-5));}
}
class FiscalRelay{
 constructor({directory,key,agents,now=Date.now}){this.files=new EncryptedFiles(directory,key);this.agents=agents;this.now=now;this.presence=new Map();}
 agent(code){safeCode(code);const a=this.agents.find(a=>a.tenantCode===code&&a.enabled!==false);if(!a)throw Error('Agente nao habilitado');return a;}
 authenticate(code,token){const agent=this.agent(code);if(!/^[a-f0-9]{64}$/.test(agent.tokenHash)||!same(agent.tokenHash,hash(token)))throw Error('Autenticacao recusada');return agent;}
 enqueue(code,operation,payload){const a=this.agent(code);if(payload.tenantCode!==code)throw Error('Unidade divergente');if(payload.fiscalConfig?.fiscalEnvironment!==a.environment)throw Error('Ambiente divergente');if(!['transmit','execute'].includes(operation))throw Error('Operacao invalida');
  const stable=operation==='transmit'?hash(JSON.stringify({code,operation,xml:payload.document?.xml})):crypto.randomUUID();const id=stable;
  let job=this.files.read(id);if(!job||(job.state==='done'&&!job.response?.ok)){job={id,tenantCode:code,operation,payload,state:'pending',createdAt:this.now()};this.files.write(id,job);}return job;
 }
 claim(code,ready=true){this.agent(code);this.presence.set(code,{at:this.now(),ready});if(!ready)return null;for(const id of this.files.ids()){const j=this.files.read(id);if(j.tenantCode!==code||j.state==='done'||(j.state==='leased'&&j.leaseUntil>this.now()))continue;
   j.state='leased';j.lease=crypto.randomBytes(32).toString('hex');j.leaseUntil=this.now()+120000;this.files.write(id,j);return j;}return null;
 }
 complete(code,id,lease,response){const j=this.files.read(id);if(!j||j.tenantCode!==code||!['leased','done'].includes(j.state)||!same(j.lease||'',lease||''))throw Error('Entrega nao pertence a este agente ou concessao expirou');if(j.state==='done'){if(hash(JSON.stringify(j.response))!==hash(JSON.stringify(response)))throw Error('Resultado divergente');return j;}
  j.response=response;j.state='done';j.completedAt=this.now();this.files.write(id,j);return j;
 }
 result(code,id){const j=this.files.read(id);if(j?.tenantCode!==code)throw Error('Documento de outra unidade');return j;}
 connected(code){this.agent(code);const presence=this.presence.get(code);return !!presence?.ready&&this.now()-presence.at<120000;}
}
module.exports={FiscalRelay,EncryptedFiles,trustedOrigin,same,safeCode,hash};
