const {spawn} = require('child_process');
const path = require('path');
function renderLocalNfce(row,{allowProduction=false}={}) {
  if (row.model !== 'NFC-e' || row.status !== 'Autorizada' || String(row.statusCode) !== '100' || !row.protocol) throw Error('Autorize a NFC-e antes de imprimir.');
  return new Promise((resolve,reject)=>{
    const python = process.env.TORTELAPLUS_LOCAL_PDF_PYTHON;
    if (!python) return reject(Error('Python local para impressao nao configurado.'));
    const child = spawn(python,[path.join(__dirname,'../../scripts/render-local-nfce-html.py')],{windowsHide:true,stdio:['pipe','pipe','pipe']});
    let output='',error='';
    const timer=setTimeout(()=>{child.kill();reject(Error('Tempo esgotado ao gerar cupom.'));},20000);
    child.stdout.on('data',chunk=>output+=chunk);
    child.stderr.on('data',chunk=>error+=chunk);
    child.on('error',err=>{clearTimeout(timer);reject(err);});
    child.on('exit',code=>{clearTimeout(timer);if(code!==0)return reject(Error('Falha ao gerar cupom local: '+error.slice(-500)));try{resolve(JSON.parse(output));}catch{reject(Error('Resposta de impressao invalida.'));}});
    child.stdin.on('error',err=>{clearTimeout(timer);reject(err);});
    child.stdin.end(JSON.stringify({id:row.id,xml:row.xml,key:row.key,protocol:row.protocol,allowProduction:!['1','true'].includes(process.env.TORTELAPLUS_LOCAL_FISCAL_TEST)&&(allowProduction||process.env.TORTELAPLUS_FISCAL_ALLOW_PRODUCTION==='1')}));
  });
}
module.exports={renderLocalNfce};
