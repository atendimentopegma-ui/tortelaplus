// Durable delivery state. An ambiguous send must be reconciled, never assumed lost.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
class FiscalDeliveryJournal {
 constructor(directory){this.directory=directory;fs.mkdirSync(directory,{recursive:true});this.running=new Map();}
 file(identity){return path.join(this.directory,crypto.createHash('sha256').update(identity).digest('hex')+'.json');}
 read(identity){const file=this.file(identity);return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;}
 write(identity,value){const file=this.file(identity),tmp=file+'.'+crypto.randomUUID()+'.tmp',fd=fs.openSync(tmp,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(tmp,file);}
 run(identity,input,transport){
  // Serialize even conflicting concurrent requests so their fingerprints are checked.
  const previous=this.running.get(identity)||Promise.resolve();
  const promise=previous.catch(()=>{}).then(()=>this.deliver(identity,input,transport));this.running.set(identity,promise);
  return promise.finally(()=>{if(this.running.get(identity)===promise)this.running.delete(identity);});
 }
 async deliver(identity,input,transport){
  const fingerprint=crypto.createHash('sha256').update(input.xml).digest('hex');let row=this.read(identity);
  if(row&&row.fingerprint!==fingerprint)throw Error('Documento fiscal alterado apos tentativa. Preserve os dados e a chave originais para conciliacao.');
  if(row?.result)return row.result;
  if(row?.phase==='uncertain'){
   // Query failures, pending receipts and unexpected statuses all remain uncertain.
   const query=await transport.query(row.input);
   if(query.authorized){this.write(identity,{...row,phase:'authorized',result:query.result});return query.result;}
   if(!query.notFound)throw Error('Resultado fiscal ainda incerto. Consulta obrigatoria antes de reenviar; nao refaca a venda.');
  }
  row=row||{fingerprint,input,createdAt:new Date().toISOString()};
  // Flushed BEFORE the network call. A crash at any later point requires query.
  this.write(identity,{...row,phase:'uncertain',attemptAt:new Date().toISOString()});
  const result=await transport.send(row.input);
  if(result?.document?.status==='Autorizada')this.write(identity,{...row,phase:'authorized',result});
  // Definitive rejection also stays in reconciliation until manually corrected.
  return result;
 }
}
module.exports={FiscalDeliveryJournal};
