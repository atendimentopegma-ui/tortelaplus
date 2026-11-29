const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function createElement(id = "") {
  return {
    id,
    value: "",
    checked: false,
    disabled: false,
    textContent: "",
    innerHTML: "",
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    style: {},
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    remove() {},
    contentWindow: { focus() {}, print() { context.__autoPrints = (context.__autoPrints || 0) + 1; } },
    focus() {}
  };
}

function storage() {
  const data = new Map();
  return {
    getItem: (key) => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    clear: () => data.clear()
  };
}

const elements = new Map();
const appElement = createElement("app");
elements.set("app", appElement);

const context = {
  console,
  realTimeout: setTimeout,
  URLSearchParams,
  Date,
  Math,
  Number,
  String,
  Boolean,
  Array,
  Object,
  JSON,
  Promise,
  Error,
  Map,
  Set,
  Intl,
  URL,
  process: { env: { NODE_ENV: "test" } },
  window: {
    DurableStore:{operationId:()=>"test-operation-"+Math.random(),checkpoint:async state=>{context.__durableState=JSON.parse(JSON.stringify(state));return true;},read:async()=>({snapshot:{state:context.__durableState},pending:[]}),acknowledge:async()=>true},
    location: { href: "https://tortelaplus.com.br/", hash: "", pathname: "/", search: "" },
    addEventListener() {},
    removeEventListener() {},
    open() { return { document: { write(html) { context.__printedReceipt = html; }, close() {} } }; },
    dispatchEvent() {}
  },
  document: {
    body: { appendChild(element) { if (element.id === "pdv-receipt-print-frame") { context.__autoReceipt = element.srcdoc; element.onload(); } } },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, createElement(id));
      return elements.get(id);
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {},
    createElement
  },
  navigator: {
    onLine: false,
    serviceWorker: { getRegistrations: () => Promise.resolve([]), register: () => Promise.resolve({}) }
  },
  localStorage: storage(),
  sessionStorage: storage(),
  caches: { keys: () => Promise.resolve([]), delete: () => Promise.resolve(true) },
  alert(message) {
    throw new Error(`Alerta inesperado: ${message}`);
  },
  confirm() { return true; },
  fetch: () => Promise.reject(new Error("offline")),
  setTimeout(fn) {
    if (typeof fn === "function") fn();
    return 1;
  },
  clearTimeout() {},
  setInterval() { return 1; },
  clearInterval() {},
  AbortController: class {
    constructor() { this.signal = {}; }
    abort() {}
  },
  Blob: class {},
  URL: Object.assign(URL, { createObjectURL: () => "blob:test", revokeObjectURL() {} }),
  FileReader: class {},
  structuredClone: (value) => JSON.parse(JSON.stringify(value)),
  btoa: (value) => Buffer.from(String(value), "binary").toString("base64"),
  atob: (value) => Buffer.from(String(value), "base64").toString("binary")
};
context.window.window = context.window;
context.window.document = context.document;
context.window.navigator = context.navigator;
context.window.localStorage = context.localStorage;
context.window.sessionStorage = context.sessionStorage;
context.window.caches = context.caches;
context.globalThis = context;

context.window.ComboSales=require("../src/combo-sales");
context.window.PdvPayments=require("../src/pdv-payments");
context.window.TortelaFiscalRegimes = require("../src/fiscal-regimes");
context.ItemPreparation=require('../src/item-preparation');
vm.createContext(context);
vm.runInContext(`${source.replace(/\nboot\(\);/, "\n// Boot restoration tested separately.")}
state.products = ${JSON.stringify(JSON.parse(fs.readFileSync(path.join(root, "scripts/fixtures/pdv-products.json"), "utf8")))};
globalThis.__pdvTest = {
  state,
  terminalId: pdvTerminalId,
  printLastPdvSale,
  pdvReceiptSales,
  printed: () => globalThis.__printedReceipt || "",
  setField: (id, value) => { document.getElementById(id).value = String(value); },
  setCashRegister: (register) => { state.cashRegister = { ...state.cashRegister, ...register }; },
  addSaleItem,
  finishSaleRecord,
  cancelClosedSale
};
globalThis.__pdvTest.verifyConflictRetry = async () => {
  const previousApi=api,previousOnline=apiOnline,previousSession=sessionId,previousRender=renderShell;
  let calls=0,renders=0;
  const remote=structuredClone(state);remote._meta={...(remote._meta||{}),revision:50};
  apiOnline=true;sessionId='isolated-sync-test';renderShell=()=>{renders++;};
  api=async(path,options)=>{calls++;if(calls===1){const error=new Error('Conflito de teste');error.status=409;error.payload={state:remote};throw error;}const body=JSON.parse(options.body);if(body.baseRevision!==50)throw Error('Retry nao usou revisao conciliada');return {revision:51,confirmedSaleOperations:(body.state.sales||[]).map(s=>s.operationId).filter(Boolean)};};
  try{return {saved:await save(),calls,renders,revision:state._meta.revision};}
  finally{api=previousApi;apiOnline=previousOnline;sessionId=previousSession;renderShell=previousRender;}
};
choosePdvPayment = async total => ({Dinheiro:num('pay-money'),PIX:num('pay-pix'),'Cartao debito':num('pay-debit'),'Cartao credito':num('pay-credit'),Crediario:num('pay-store-credit')});
chooseComboSale = async template => window.ComboSales.quote(template,{flavors:[99003,99003],beverages:[{productId:99001,qty:1}]},state.products);
downloadText = (name, text) => { globalThis.__printedReceipt = text; };`, context, { filename: "src/app.js" });

(async () => {
  const test = context.__pdvTest;
  const state = test.state;
  state.people.push({id:99901,type:"Cliente",name:"Cliente PDV Teste",document:"52998224725",city:"Sao Paulo",uf:"SP",active:true});
  const product = state.products.find((row) => row.id === 5014);
  const flour = state.products.find((row) => row.id === 9001);
  const oil = state.products.find((row) => row.id === 9002);
  assert(product && flour && oil, "Produtos base do PDV nao encontrados.");

  test.setCashRegister({
    open: true,
    openedAt: new Date().toISOString(),
    openedBy: "Operador",
    initialAmount: 100,
    terminal: "SERIE TESTE"
  });

  flour.stock = -2;
  oil.stock = 0;
  const before = {
    sales: state.sales.length,
    fiscal: state.fiscalQueue.length,
    cash: state.cash.length,
    movements: state.stockMovements.length,
    flour: Number(flour.stock),
    oil: Number(oil.stock)
  };

  test.setField("pdv-club-cpf", "52998224725");
  test.setField("sale-search", "7890000000011");
  test.setField("sale-qty", "2");
  test.setField("sale-price", "");
  test.setField("sale-customer", "Cliente PDV Teste");
  test.setField("pdv-operation", "Balcao");
  test.setField("pdv-table", "");
  test.setField("pdv-delivery-driver", "");
  test.setField("pdv-delivery-phone", "");
  test.setField("pdv-delivery-address", "");
  test.setField("pdv-discount", "0");
  test.setField("pdv-addition", "0");
  test.setField("pay-money", "2");
  test.setField("pay-pix", "0");
  test.setField("pay-debit", "0");
  test.setField("pay-credit", "0");
  test.setField("pay-store-credit", "0");

  await test.addSaleItem();
  await test.finishSaleRecord();

  const sale = state.sales[state.sales.length - 1];
  assert(state.sales.length === before.sales + 1, "Venda PDV nao foi gravada.");
  assert(sale.type === "PDV" && sale.status === "Fechado", "Venda PDV nao fechou corretamente.");
  assert(sale.customerDocument === "52998224725", "CPF do Clube Tortela nao foi gravado na venda.");
  assert(sale.total === 1.7, "Total da venda PDV incorreto.");
  assert(Math.abs(sale.change - 0.3) < 0.001, "Troco do PDV incorreto.");
  assert(state.cash.length === before.cash + 1, "Venda PDV nao gerou movimento de caixa.");
  assert(state.cash.at(-1).history === `Venda PDV ${sale.id} - Dinheiro`, "Historico do caixa da venda incorreto.");
  assert(state.cash.at(-1).in === 2 && state.cash.at(-1).out === 0.3, "Entrada/saida de caixa da venda incorreta.");
  assert(Number(flour.stock.toFixed(2)) === Number((before.flour - 0.12).toFixed(2)), "Baixa de farinha da composicao incorreta.");
  assert(Number(oil.stock.toFixed(2)) === Number((before.oil - 0.02).toFixed(2)), "Baixa de oleo da composicao incorreta.");
  assert(state.stockMovements.length >= before.movements + 2, "Venda PDV nao gerou movimentos de estoque da composicao.");
  const fiscal = state.fiscalQueue.find((row) => row.saleId === sale.id && row.model === "NFC-e");
  assert(fiscal && fiscal.status === "Fila offline", "Venda PDV nao entrou na fila NFC-e offline.");

  test.cancelClosedSale(sale.id);
  assert(sale.status === "Cancelado" && sale.cancelledAt, "Cancelamento de venda PDV nao marcou a venda.");
  assert(Number(flour.stock.toFixed(2)) === before.flour, "Cancelamento PDV nao estornou farinha.");
  assert(Number(oil.stock.toFixed(2)) === before.oil, "Cancelamento PDV nao estornou oleo.");
  assert(state.cash.at(-1).history === `Estorno venda ${sale.id}` && state.cash.at(-1).out === 1.7, "Cancelamento PDV nao gerou estorno financeiro correto.");
  assert(fiscal.status === "Cancelada antes da transmissao", "Cancelamento PDV nao marcou fila fiscal pendente corretamente.");

  const terminalId = test.terminalId();
  assert(test.terminalId() === terminalId, "Identidade do terminal nao permaneceu estavel.");
  state.settings.pdvTerminals = [{ id: terminalId, name: "Caixa Recibo", emissionMode: "receipt" }, { id: "pdv-outro-caixa", name: "Outro caixa", emissionMode: "nfce" }];
  const beforeReceiptQueue = state.fiscalQueue.length;
  test.setField("pdv-club-cpf", "52998224725");
  test.setField("sale-search", "7890000000011");
  test.setField("sale-qty", "2");
  test.setField("pay-money", "2");
  await test.addSaleItem();
  await test.finishSaleRecord();
  const receiptSale = state.sales.at(-1);
  assert(receiptSale.customer === "Cliente PDV Teste" && receiptSale.customerCity === "Sao Paulo" && receiptSale.customerDocument === "52998224725", "Venda perdeu identificacao do CPF e cidade.");
  assert(receiptSale.emissionMode === "receipt" && receiptSale.terminalId === terminalId, "Venda nao respeitou o terminal de recibo.");
  assert(state.fiscalQueue.length === beforeReceiptQueue, "Recibo nao fiscal criou NFC-e indevidamente.");
  assert(context.__autoPrints === 1 && context.__autoReceipt.includes("RECIBO N\u00c3O FISCAL"), "Conclusao do recibo nao abriu impressao automaticamente.");
  state.settings.pdvTerminals[0].emissionMode = "nfce";
  test.printLastPdvSale();
  assert(test.printed().includes("RECIBO N\u00c3O FISCAL"), "Reimpressao alterou o modo de uma venda anterior.");
  assert(test.printed().includes("logo-tortela.gif") && test.printed().includes("80mm") && !test.printed().includes("QR Code"), "Recibo sem identidade ou com QR Code indevido.");
  const olderSale = { ...structuredClone(receiptSale), id: 98701, customer: "Cliente antigo", date: "2026-10-20", status: "Fechado" };
  const newerSale = { ...structuredClone(receiptSale), id: 98702, customer: "Outro cliente", date: "2026-10-21", status: "Fechado" };
  state.sales.push(olderSale, newerSale, { ...olderSale, id:98703, status:"Cancelado" });
  assert(test.pdvReceiptSales("antigo", "2026-10-20").length === 1, "Busca incluiu data ou status incorreto.");
  test.printLastPdvSale(olderSale.id);
  assert(test.printed().includes("VENDA 98701") && test.printed().includes("Cliente antigo"), "Reimpressao nao respeitou venda escolhida.");
  state.sales = state.sales.filter(sale => ![98701,98702,98703].includes(sale.id));
  test.cancelClosedSale(receiptSale.id);
  assert(receiptSale.status === "Cancelado" && state.fiscalQueue.length === beforeReceiptQueue, "Cancelamento do recibo criou documento fiscal.");

  state.products.push({id:99001,description:"Agua do teste",price:1,stock:20,unit:"UN",active:true,composition:[]});
  state.products.push({...structuredClone(product),id:99003,description:'TORTELA TESTE',barcode:'',price:0.85});
  state.products.push({id:99002,description:'Combo do teste',price:1.5,stock:0,unit:'UN',active:true,isBundle:false,composition:[],comboPricing:{enabled:true,dynamic:true,tortelaCount:2,flavorIds:[99003],type:'amount',discount:0.2,beverages:[{productId:99001,type:'amount',discount:0.3}]}});

  const comboBefore={flour:flour.stock,oil:oil.stock,drink:20};
  state.settings.pdvTerminals[0].emissionMode="receipt";
  test.setField("pdv-club-cpf","52998224725");test.setField("sale-search","99002");test.setField("sale-qty","2");test.setField("sale-price","0");test.setField("pay-money","4.4");
  await test.addSaleItem();await test.finishSaleRecord();
  const comboSale=state.sales.at(-1),drink=state.products.find(p=>p.id===99001);
  assert(comboSale.total===4.4&&comboSale.items.filter(i=>i.comboRole==='flavor').length===4&&comboSale.items.filter(i=>i.comboRole==='beverage').length===2,"Combo nao cobrou o preco com desconto uma unica vez.");
  assert(Math.abs(flour.stock-(comboBefore.flour-0.24))<0.00001&&Math.abs(oil.stock-(comboBefore.oil-0.04))<0.00001,"Combo nao baixou as quantidades dos componentes aninhados.");
  assert(drink.stock===18,"Combo nao baixou a bebida separadamente.");
  test.cancelClosedSale(comboSale.id);
  assert(Math.abs(flour.stock-comboBefore.flour)<0.00001&&Math.abs(oil.stock-comboBefore.oil)<0.00001&&drink.stock===20,"Cancelamento do combo nao restituiu componentes.");
  for(const mode of ['receipt','nfce']){
    state.settings.pdvTerminals[0].emissionMode=mode;
    const beforeAnonymous={sales:state.sales.length,queue:state.fiscalQueue.length,stock:drink.stock};
    test.setField('pdv-club-cpf','');test.setField('sale-search','99001');test.setField('sale-qty','1');test.setField('sale-price','0');test.setField('pay-money','1');
    await test.addSaleItem();await test.finishSaleRecord();
    const anonymous=state.sales.at(-1);
    assert(state.sales.length===beforeAnonymous.sales+1&&anonymous.customer==='Consumidor Final'&&!anonymous.customerDocument&&!anonymous.clubCpf&&anonymous.customerId===null,'Venda sem CPF herdou identificação de cliente anterior.');
    assert(anonymous.total===1&&drink.stock===beforeAnonymous.stock-1,'Venda sem CPF não gravou valor e estoque corretamente.');
    assert(state.fiscalQueue.length===beforeAnonymous.queue+(mode==='nfce'?1:0),'Venda sem CPF não respeitou o modo fiscal/recibo.');
    test.cancelClosedSale(anonymous.id);
  }
  const protectedBefore={sales:state.sales.length,stock:drink.stock};
  test.setField('pdv-club-cpf','');test.setField('sale-search','99001');test.setField('sale-qty','1');test.setField('sale-price','0');test.setField('pay-money','1');
  await test.addSaleItem();
  const checkpoint=context.window.DurableStore.checkpoint,oldAlert=context.alert;let storageMessage='';
  context.window.DurableStore.checkpoint=async()=>{throw Error('QuotaExceededError de teste');};context.alert=message=>{storageMessage=message;};
  await test.finishSaleRecord();
  const live=vm.runInContext('({count:state.sales.length,stock:state.products.find(p=>p.id===99001).stock,cart:saleItems.length})',context);
  assert(live.count===protectedBefore.sales&&live.stock===protectedBefore.stock&&live.cart>0,'Falha de armazenamento confirmou venda ou perdeu o carrinho.');
  assert(storageMessage.includes('NÃO finalizada'),'Falha de armazenamento não foi avisada.');
  context.window.DurableStore.checkpoint=checkpoint;context.alert=oldAlert;
  const slowResult=await vm.runInContext(`(async()=>{
    const oldSave=save, oldCharges=createConfiguredSaleCharges;
    const nextItems=structuredClone(saleItems);
    let resolveSend,charges=0;
    const before={count:state.sales.length,prints:globalThis.__autoPrints||0};
    state.settings.pdvTerminals[0].emissionMode='receipt';
    save=()=>{pendingLocalMemory=true;return new Promise(resolve=>{resolveSend=resolve;});};
    createConfiguredSaleCharges=async()=>{charges++;};
    try{
      await Promise.race([finalizePdvSaleRecord(),new Promise((_,reject)=>realTimeout(()=>reject(Error('Servidor lento bloqueou recibo')),1000))]);
      const immediate={count:state.sales.length,cart:saleItems.length,prints:globalThis.__autoPrints||0,message:pdvCompletionMessage};
      saleItems=nextItems;
      resolveSend(false);await Promise.resolve();await Promise.resolve();
      return {before,immediate,nextCart:saleItems.length,prints:globalThis.__autoPrints||0,charges};
    }finally{save=oldSave;createConfiguredSaleCharges=oldCharges;}
  })()`,context);
  assert(slowResult.immediate.count===slowResult.before.count+1&&slowResult.immediate.cart===0&&slowResult.immediate.prints===slowResult.before.prints+1,'Venda protegida aguardou rede para liberar caixa/impressão.');
  assert(slowResult.immediate.message.includes('salva neste computador')&&slowResult.nextCart===1&&slowResult.prints===slowResult.immediate.prints&&slowResult.charges===0,'Falha tardia alterou próximo carrinho, repetiu impressão ou criou cobrança.');
  const offlineResult=await vm.runInContext("(async()=>{const oldSave=save;const before={count:state.sales.length,prints:globalThis.__autoPrints||0};state.settings.pdvTerminals[0].emissionMode='receipt';save=async()=>{pendingLocalMemory=true;return false;};try{await finalizePdvSaleRecord();return {before,count:state.sales.length,prints:globalThis.__autoPrints||0,message:pdvCompletionMessage,cart:saleItems.length,pending:hasPendingLocalChanges()};}finally{save=oldSave;}})()",context);
  assert(offlineResult.count===offlineResult.before.count+1&&offlineResult.cart===0&&offlineResult.pending,'Falha de rede perdeu ou duplicou venda local.');
  assert(offlineResult.prints===offlineResult.before.prints+1&&offlineResult.message.includes('salva neste computador'),'Venda protegida não mostrou pendência ou não imprimiu recibo após falha no envio.');
  const concurrent=vm.runInContext(`(() => {
    const base=structuredClone(state);
    base.sales=[];base.cash=[];base.stockMovements=[];
    const local=structuredClone(base),remote=structuredClone(base);
    const productId=99001, initial=base.products.find(row=>row.id===productId).stock;
    for(const [snapshot,operationId,qty] of [[local,"local-sale",1],[remote,"remote-sale",2]]){
      snapshot.sales.push({id:1,operationId,cashRegisterOpenedAt:base.cashRegister.openedAt});
      snapshot.cash.push({id:1,history:"Venda PDV 1 - Dinheiro"});
      snapshot.products.find(row=>row.id===productId).stock=initial-qty;
      snapshot.stockMovements.push({id:1,productId,qty:-qty,balance:initial-qty});
    }
    const result=reconcileConcurrentPdvSale(remote,base,local,"local-sale");
    return {sales:result.sales,stock:result.products.find(row=>row.id===productId).stock,initial,cash:result.cash,movements:result.stockMovements};
  })()`,context);
  assert(concurrent.sales.map(row=>row.id).join(",")==="1,2" && concurrent.stock===concurrent.initial-3 && concurrent.movements[1].balance===concurrent.stock && concurrent.cash[1].history==="Venda PDV 2 - Dinheiro","Vendas em dois caixas misturaram IDs, estoque ou financeiro.");
  const retry=await test.verifyConflictRetry();
  assert(retry.saved===true&&retry.calls===2&&retry.revision===51,"Conflito nao aguardou a gravacao confirmada.");
  assert(retry.renders===0,"Conciliacao refez a tela e interrompeu o formulario em uso.");
  const automaticFiscal=await vm.runInContext(`(async()=>{
    const original={state,api,save,renderShell,validateFiscalDocument,requirePermission,openAuthorizedNfceReceipt,apiOnline,sessionId};
    let prints=0,calls=0;
    try{
      apiOnline=true;sessionId='local-test';requirePermission=()=>true;validateFiscalDocument=()=>[];renderShell=()=>{};
      state=structuredClone(state);state.fiscalQueue=[{id:99010,model:'NFC-e',saleId:99011,status:'Aguardando transmissao',autoPrintOnAuthorization:true}];
      save=async()=>{state=structuredClone(state);return true;};
      api=async()=>{calls++;await Promise.resolve();return {document:{...state.fiscalQueue[0],status:'Autorizada',statusCode:'100',protocol:'1'.repeat(17)}};};
      openAuthorizedNfceReceipt=async(row,automatic)=>{if(automatic){prints++;row.autoPrintRequestedAt='test';}};
      await Promise.all([transmitFiscalRecord(99010),transmitFiscalRecord(99010)]);
      await transmitFiscalRecord(99010);
      const success={prints,calls,marker:state.fiscalQueue[0].autoPrintRequestedAt};
      state.fiscalQueue=[{id:99012,model:'NFC-e',saleId:99013,status:'Aguardando transmissao',autoPrintOnAuthorization:true}];
      api=async()=>{throw Error('Rejeicao de homologacao de teste');};
      await transmitFiscalRecord(99012);
      return {...success,rejectedDidNotPrint:prints===success.prints,pending:state.fiscalQueue[0].status};
    }finally{({state,api,save,renderShell,validateFiscalDocument,requirePermission,openAuthorizedNfceReceipt,apiOnline,sessionId}=original);}
  })()`,context);
  assert(automaticFiscal.prints===1&&automaticFiscal.calls===1&&automaticFiscal.marker,'Autorizacao nao imprimiu uma unica vez apos conciliacao.');
  assert(automaticFiscal.rejectedDidNotPrint&&automaticFiscal.pending==='Falha no envio real','Rejeicao imprimiu cupom ou perdeu pendencia.');
  console.log("OK - PDV: venda protegida, conciliacao, impressao fiscal unica apos autorizacao e rejeicao sem impressao.");
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

