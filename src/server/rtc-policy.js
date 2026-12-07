const {profile}=require('../fiscal-regimes');
// Sources and activation dates are pinned: publication is not automatic activation.
const RTC_RELEASE = {
  version: "RTC-2026-12-07-LOCAL.5",
  nfe: "NT 2025.002 v1.60", netPrices: "NT 2026.008 v1.02", payments: "NT 2026.006 v1.02",
  homologation: "2026-10-26", production: "2026-11-16",
  returnRevision: {homologation:"2026-11-09", production:"2026-11-16"},
  netPriceProduction: "2026-12-14", paymentSchemaProduction: "2026-12-14",
  simples: "NT 2026.005 v1.01", simplesProduction:"2026-12-14",
  simplesRetailReporting:"2027-03-01",
  stages:[{homologation:'2026-12-07',production:'2026-12-14'},{homologation:'2027-02-22',production:'2027-03-22'},{homologation:'2027-03-29',production:'2027-04-26'}],
  events:'NT 2026.011 v1.00',schemas:'PL_010i_v1.02',nfceManual:'6.1',danfe:'NT 2026.010 v1.10',
  source: "https://dfe-portal.svrs.rs.gov.br/Nfe/Documentos",
  calendarSource: "https://portal.fazenda.sp.gov.br/servicos/nfce"
};
function fiscalDate(row = {}) {
  const value = String(row.issuedAt || row.date || new Date().toISOString());
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw Error("Data de emissao invalida");
  return new Date(date.getTime()-10800000).toISOString().slice(0,10);
}
function rtcPolicy(settings = {}, row = {}) {
  const date=fiscalDate(row),year=Number(date.slice(0,4));
  const crt=profile(settings).crt;
  const production=settings.fiscalEnvironment === "Producao";
  const activated=date >= (production ? RTC_RELEASE.production : RTC_RELEASE.homologation);
  // Mandatory fiscal reporting policy is distinct from the UB12-10 rejection,
  // whose production activation remains future in NT 1.60.
  const retail=['NF-e','NFC-e'].includes(row.model);
  const reportingDate=retail?RTC_RELEASE.simplesRetailReporting:'2027-01-01';
  const legalReporting = (crt === "3" && year>=2026) || (['1','2','4'].includes(crt) && date>=reportingDate);
  const emit=(crt!=='4'||!['NF-e','NFC-e'].includes(row.model))&&(legalReporting || settings.reformRegularRegime === true || row.includeIbsCbs === true || row.includeSimplesReform===true);
  return {version:RTC_RELEASE.version,date,year,crt,production,emit,legalReporting,reportingDate,
    rtcStage:RTC_RELEASE.stages.filter(stage=>date>=stage[production?'production':'homologation']).length,
    ub12Rejection:!production && crt==='3' && retail && date>='2026-07-01',
    returnItemReference:date >= (production?'2026-11-03':'2026-07-01'),
    flexibleReturnReference:date>=RTC_RELEASE.returnRevision[production?'production':'homologation'],
    netPriceFields:date >= (production?RTC_RELEASE.netPriceProduction:RTC_RELEASE.homologation),
    simplesFields:date >= (production?RTC_RELEASE.simplesProduction:RTC_RELEASE.homologation),
    taxesInProduct:activated && year>=2027,
    // Schema availability on 14/12 is NOT legal activation of split payment.
    // NT 2026.006 v1.02 leaves the production activation to a later official calendar.
    splitPaymentAllowed:!production && date>=RTC_RELEASE.homologation,
    standardRates:year<=2026?{ibsUfRate:0.1,ibsCityRate:0,cbsRate:0.9}:year<=2028?{ibsUfRate:0.05,ibsCityRate:0.05,cbsRate:null}:null};
}
module.exports={RTC_RELEASE,fiscalDate,rtcPolicy};
