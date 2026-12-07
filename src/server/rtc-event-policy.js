const {fiscalDate}=require('./rtc-policy');
// Service availability is not a declaration that every taxpayer owes the event.
const waves=[
 {test:'2027-01-11',production:'2027-01-18',codes:['211122','211134','412150','412154']},
 {test:'2027-03-08',production:'2027-04-05',codes:['112124','112160','211114','211118','211144','211154','211158','211170','211180','211190']}
];
function assertEventAvailability(settings,event){
 const type=String(event.type||'211110'),date=fiscalDate({issuedAt:event.at||new Date().toISOString()}),wave=waves.find(w=>w.codes.includes(type));
 if(wave&&date<wave[settings.fiscalEnvironment==='Producao'?'production':'test'])throw Error('Evento '+type+' ainda não disponível no ambiente/data — NT 2026.011');
 if(wave&&type!=='211134')throw Error('Evento '+type+' exige fluxo específico ainda não validado neste emissor de varejo; nenhuma transmissão será realizada');
 return date;
}
module.exports={waves,assertEventAvailability};
