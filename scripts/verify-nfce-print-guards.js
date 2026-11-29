// Rendering only: no print spooler, no transmission, no data writes.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..'),state=JSON.parse(fs.readFileSync(path.join(root,'data-local/tenants/loja-1.json'))),row=state.fiscalQueue.find(r=>r.id===7&&r.status==='Autorizada');assert(row);
const python=path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe');
function render(overrides={}){return spawnSync(python,[path.join(__dirname,'render-local-nfce-html.py')],{input:JSON.stringify({id:row.id,xml:row.xml,key:row.key,protocol:row.protocol,...overrides}),encoding:'utf8',windowsHide:true});}
const good=render();assert.equal(good.status,0,good.stderr);const html=JSON.parse(good.stdout).html;assert(html.includes('HOMOLOGAÇÃO - SEM VALOR FISCAL'));assert(html.includes(row.protocol));assert(html.includes('R$ 0,10'));
assert.notEqual(render({protocol:'protocolo-divergente'}).status,0);
assert.notEqual(render({xml:row.xml.replace('<cStat>100</cStat>','<cStat>539</cStat>')}).status,0);
assert.notEqual(render({xml:row.xml.replace('<tpAmb>2</tpAmb>','<tpAmb>1</tpAmb>')}).status,0);
console.log('OK: renderiza NFC-e homologada de 10 centavos; bloqueia protocolo divergente, rejeicao e producao sem permissao. Sem impressao fisica.');
