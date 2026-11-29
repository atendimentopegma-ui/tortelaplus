const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
const {importFiscalParameters}=require('../src/server/fiscal-parameter-import');
const root=path.resolve(__dirname,'..'),file=path.join(root,'data-local/tenants/loja-1.json');
const original=fs.readFileSync(file),state=JSON.parse(original);
if(state.settings.fiscalEnvironment!=='Homologacao')throw Error('Importacao permitida somente na copia local de homologacao');
const source=JSON.parse(fs.readFileSync(path.join(root,'data-local/source-fiscal-parameters.json'),'utf8'));
const result=importFiscalParameters(state,source);
assert.deepEqual({...result.state,products:[]},{...state,products:[]},'Somente produtos podem mudar');
const allowed=new Set(['ncm','cest','cfop','ibsClass','cbsClass','fiscal','reform']);
for(let i=0;i<state.products.length;i++)assert.deepEqual(Object.fromEntries(Object.entries(result.state.products[i]).filter(([k])=>!allowed.has(k))),Object.fromEntries(Object.entries(state.products[i]).filter(([k])=>!allowed.has(k))),'Dados comerciais devem permanecer intactos');
const report={...result.report,localOnly:true,sourceHash:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'../../DADOS.FDB'))).digest('hex'),beforeHash:crypto.createHash('sha256').update(original).digest('hex')};
fs.writeFileSync(path.join(root,'data-local/importacao-fiscal-preview.json'),JSON.stringify(report,null,2));
if(process.argv.includes('--apply')){
 const stamp=new Date().toISOString().replace(/[:.]/g,'-'),backup=path.join(root,'data-local/backups/fiscal-'+stamp);
 fs.mkdirSync(backup,{recursive:true});fs.writeFileSync(path.join(backup,'loja-1.json'),original);
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),report.beforeHash,'Dados mudaram durante a importacao');
 fs.writeFileSync(file+'.fiscal-import.tmp',JSON.stringify(result.state,null,2));fs.renameSync(file+'.fiscal-import.tmp',file);
 report.backup=backup;report.appliedAt=new Date().toISOString();report.afterHash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 fs.writeFileSync(path.join(root,'data-local/importacao-fiscal-aplicada.json'),JSON.stringify(report,null,2));
}
console.log(JSON.stringify({matched:report.matched,changed:report.changed,unmatched:report.unmatched.length,issues:report.issues.length,applied:!!report.appliedAt,backup:report.backup}));
