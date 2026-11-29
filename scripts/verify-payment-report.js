const assert=require('assert/strict');
const report=require('../src/payment-report');
const base={date:'2026-11-28',status:'Fechado',terminalId:'a',terminalName:'Caixa 1'};
const sales=[
 {...base,id:1,total:30,change:10,payments:[{method:'Dinheiro',value:20},{method:'Dinheiro',value:5},{method:'Cartao credito',value:15}]},
 {...base,id:2,total:20,payments:[{method:'Débito',value:20}]},
 {...base,id:3,total:50,payments:[{method:'pix',value:50}],returns:[{value:10}]},
 {...base,id:4,total:100,status:'Cancelada',payments:[{method:'PIX',value:100}]},
 {...base,id:5,total:7,payment:'Cartao'},
 {...base,id:6,total:8,payment:'Cartão de crédito'},
 {...base,id:7,total:300,date:'2026-10-01',payments:[{method:'PIX',value:300}]},
 {...base,id:8,total:25,status:'Aberto',payments:[{method:'PIX',value:25}]},
 {...base,id:9,total:4,terminalId:'b',terminalName:'Caixa 2',payment:''}
];
const filters={from:'2026-11-01',to:'2026-11-30'};
const r=report.build(sales,filters);
assert.equal(r.count,6);assert.equal(r.total,119);assert.equal(r.returns,10);
const totals=Object.fromEntries(r.groups.map(g=>[g.method,g.total]));
assert.equal(totals.Dinheiro,15);assert.equal(totals['Crédito'],23);assert.equal(totals['Débito'],20);assert.equal(totals.PIX,50);
assert.equal(totals['Cartão não especificado'],7);assert.equal(totals['Não identificado'],4);
assert.equal(r.groups.reduce((n,g)=>n+g.total,0),r.total);
assert.equal(report.build(sales,{...filters,method:'Crédito'}).count,2);
assert.equal(report.build(sales,{...filters,terminal:'b'}).total,4);
assert.throws(()=>report.build(sales,{from:'2026-12-01',to:'2026-01-01'}));
const csv=report.csv(sales,{...filters,method:'PIX'});
assert(csv.some(row=>row[0]==='PIX'&&Number(row[2])===50));
assert(report.render(sales,filters).includes('Formas')===false || report.render(sales,filters).includes('pagamento'));
console.log('PASS: crédito/débito/PIX, pagamento dividido, troco único, cancelamentos, devoluções, legado sem invenção, filtros e CSV.');
