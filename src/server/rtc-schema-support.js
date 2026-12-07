function assertRtcSchemaSupport(xml, schemaDirectory) {
  const fs=require('fs'),path=require('path');
  const layout=fs.readFileSync(path.join(schemaDirectory,'leiauteNFe_v4.00.xsd'),'utf8');
  const types=fs.readFileSync(path.join(schemaDirectory,'DFeTiposBasicos_v1.00.xsd'),'utf8');
  for(const field of ['vUnComLiq','vProdLiq','vProdLiqTot','gPgtoVinc','cAtivSN','tpRegimeIBSCBS','gTribSN','gIdentificacaoAdicional','gContranotaPR','cCIBObra','nDPI','identProd','gRedBC','indTransicao408','dPerda','xDecPag','indRefPerda']) {
    if(xml.includes('<'+field)&&!(layout+types).includes('name="'+field+'"'))throw Error('Schema oficial instalado ainda nao suporta '+field+'. Atualize o pacote oficial e o agente ACBr antes de transmitir.');
  }
}
module.exports={assertRtcSchemaSupport};
