const {profile}=require('../fiscal-regimes');
function activationProblems(state,{localTest=false,today=new Date().toISOString().slice(0,10)}={}){
 if(localTest)return [];
 const s=state.settings||{},missing=[];
 if(s.fiscalEnvironment!=='Producao')missing.push('ambiente de producao');
 missing.push(...profile(s).errors);
 if(!String(s.stateRegistration||'').trim()||(s.uf==='SP'&&!/^\d{12}$/.test(String(s.stateRegistration).replace(/\D/g,''))))missing.push('inscricao estadual de SP');
 if(!s.sefazCredentialed)missing.push('credenciamento SEFAZ confirmado');
 if(!s.fiscalResponsible)missing.push('responsavel fiscal');
 if(!s.certificateName||!s.certificatePasswordConfigured)missing.push('certificado A1 protegido');
 if(!s.certificateExpiresAt||s.certificateExpiresAt<today)missing.push('certificado dentro da validade');
 if(!s.cscConfigured||!/^\d{1,6}$/.test(String(s.cscId||'')))missing.push('CSC e ID CSC');
 if(!s.acbrApiUrl)missing.push('conexao com o agente fiscal da loja');
 else if(!String(s.acbrApiUrl).startsWith('relay://')&&!s.acbrApiTokenConfigured)missing.push('token protegido do agente');
 return [...new Set(missing)];
}
module.exports={activationProblems};

