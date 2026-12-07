// NT 2026.005 v1.00. Effective SN rates must come from the taxpayer's apportionment.
// They are not the transition rates of the regular IBS/CBS regime.
const {profile}=require('../fiscal-regimes');
function plan(settings,row,policy){
 const crt=profile(settings).crt;
 const regime=String(settings.ibsCbsRegime||(['1','2'].includes(crt)&&settings.reformRegularRegime===true?'1':''));
 const active=(policy.year>=2027&&policy.emit)||row.includeSimplesReform===true;
 const pending=crt==='3'&&['2','3','4'].includes(regime),simple=['1','2'].includes(crt);
 return {crt,regime,active,activityRequired:active&&(simple||pending),snOnly:active&&crt==='1'&&regime!=='1',
  cbsZero:active&&crt==='2'&&regime!=='1',
  ibs:active&&((crt==='1'&&regime!=='1')||(crt==='3'&&regime==='2')),
  cbs:active&&((simple&&regime!=='1')||(crt==='3'&&['2','3'].includes(regime)))};
}
function errors(settings,row,rule,policy){
 const p=plan(settings,row,policy),out=[];
 if(p.regime && !(['1','2'].includes(p.crt)?p.regime==='1':p.crt==='3'&&['2','3','4'].includes(p.regime)))out.push('tpRegimeIBSCBS incompativel com CRT');
 if((p.active||settings.ibsCbsRegime)&&!policy.simplesFields)out.push('Campos do Simples NT 2026.005 ainda nao vigentes no ambiente/data');
 if(p.activityRequired&&!['01','02','03','04','90'].includes(String(rule.snActivity||'')))out.push('codigo de atividade do Simples cAtivSN obrigatorio (01, 02, 03, 04 ou 90)');
 if(!p.activityRequired&&rule.snActivity&&p.crt==='4')out.push('MEI nao informa cAtivSN');
 if(p.crt==='4'&&(row.includeIbsCbs===true||settings.reformRegularRegime===true))out.push('MEI nao deve informar o grupo IBSCBS conforme NT 2026.005');
 if((p.ibs||p.cbs)&&rule.ibsCbsCst!=='620'&&!rule.originalTax){
  for(const [enabled,key] of [[p.ibs,'snIbsRate'],[p.cbs,'snCbsRate']])if(enabled&&(rule[key]===undefined||rule[key]===null||rule[key]===''||!Number.isFinite(Number(rule[key]))||Number(rule[key])<0||Number(rule[key])>100))out.push('aliquota efetiva '+key+' do Simples deve ser informada explicitamente');
  if(!/^\d{4}-\d{2}$/.test(String(rule.snRatePeriod||''))||String(rule.snRatePeriod)!==policy.date.slice(0,7))out.push('confirmar competencia mensal das aliquotas efetivas do Simples');
 }
 return out;
}
function calculate(settings,row,rule,policy,net){
 const p=plan(settings,row,policy);
 if((!p.ibs&&!p.cbs)||rule.ibsCbsCst==='620')return null;
 for(const key of [...(p.ibs?['snIbsRate']:[]),'snCbsRate'])if(rule[key]===undefined||rule[key]===null||rule[key]===''||!Number.isFinite(Number(rule[key])))throw Error('Aliquotas efetivas do Simples pendentes: '+key);
 const rateIbs=p.ibs?Number(rule.snIbsRate):0,rateCbs=Number(rule.snCbsRate);
 return {ibs:p.ibs,cbs:p.cbs,rateIbs,rateCbs,valueIbs:Math.round(net*rateIbs)/100,valueCbs:Math.round(net*rateCbs)/100};
}
const dec=(v,n=2)=>Number(v||0).toFixed(n);
function xml(value){return value?`<gTribSN>${value.ibs?`<gIBSSN><pIBSSN>${dec(value.rateIbs,4)}</pIBSSN><vIBSSN>${dec(value.valueIbs)}</vIBSSN></gIBSSN>`:''}<gCBSSN><pCBSSN>${dec(value.rateCbs,4)}</pCBSSN><vCBSSN>${dec(value.valueCbs)}</vCBSSN></gCBSSN></gTribSN>`:'';}
function totalsXml(lines){const values=lines.map(l=>l.simple).filter(Boolean);return values.length?`<gTribSN><vIBSSN>${dec(values.reduce((s,v)=>s+v.valueIbs,0))}</vIBSSN><vCBSSN>${dec(values.reduce((s,v)=>s+v.valueCbs,0))}</vCBSSN></gTribSN>`:'';}
module.exports={plan,errors,calculate,xml,totalsXml};
