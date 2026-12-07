"""Render an authorized local-test XML without accessing external services."""
import sys, json, html, base64, xml.etree.ElementTree as ET
from decimal import Decimal
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderSVG

data = json.load(sys.stdin)
tree = ET.fromstring(data['xml'])
ns = {'n':'http://www.portalfiscal.inf.br/nfe'}
def get(path): return tree.findtext(path, '', ns)
base = 'n:NFe/n:infNFe/'
environment = get(base+'n:ide/n:tpAmb')
assert tree.tag.endswith('nfeProc') and (environment == '2' or (environment == '1' and data.get('allowProduction') is True)), 'Ambiente de impressao nao autorizado.'
assert get('n:protNFe/n:infProt/n:cStat') == '100', 'NFC-e nao autorizada.'
assert get(base+'n:ide/n:mod') == '65', 'Modelo invalido.'
def e(value): return html.escape(str(value), quote=True)
def money(value):
    number = Decimal(value or '0')
    assert number.is_finite() and number >= 0, 'Valor fiscal inválido.'
    return 'R$ ' + format(number, ',.2f').replace(',', '_').replace('.', ',').replace('_', '.')
qr_url = get('n:NFe/n:infNFeSupl/n:qrCode')
qr_host = 'https://www.homologacao.nfce.fazenda.sp.gov.br/' if environment == '2' else 'https://www.nfce.fazenda.sp.gov.br/'
assert qr_url.startswith(qr_host), 'QR Code fora do dominio SEFAZ SP esperado.'
environment_title = 'Homologação' if environment == '2' else 'Produção'
environment_banner = '<h2>HOMOLOGAÇÃO - SEM VALOR FISCAL</h2>' if environment == '2' else ''
qr = QrCodeWidget(qr_url)
b = qr.getBounds()
d = Drawing(150,150,transform=[150/(b[2]-b[0]),0,0,150/(b[3]-b[1]),0,0]); d.add(qr)
qr_img = 'data:image/svg+xml;base64,'+base64.b64encode(renderSVG.drawToString(d).encode()).decode()
items = []
for det in tree.findall(base+'n:det',ns):
    prod = det.find('n:prod',ns)
    def p(tag): return prod.findtext('n:'+tag,'',ns)
    items.append(f'<tr><td>{e(p("cProd"))} - {e(p("xProd"))}<small>{float(p("qCom")):g} {e(p("uCom"))} x {money(p("vUnCom"))}</small></td><td>{money(p("vProd"))}</td></tr>')
emit = base+'n:emit/'
addr = emit+'n:enderEmit/'
key = get('n:protNFe/n:infProt/n:chNFe')
protocol = get('n:protNFe/n:infProt/n:nProt')
assert key == data['key'] and protocol == data['protocol'], 'Protocolo/chave divergentes.'
payments = {'01':'Dinheiro','03':'Cartão de crédito','04':'Cartão de débito','17':'PIX','99':'Outros'}
payment_rows = ''.join(f'<p class="pair"><span>{e(payments.get(p.findtext("n:tPag","",ns),"Pagamento"))}</span><b>{money(p.findtext("n:vPag","0",ns))}</b></p>' for p in tree.findall(base+'n:pag/n:detPag',ns))
change = get(base+'n:pag/n:vTroco')
if change:
    payment_rows += f'<p class="pair"><span>Troco</span><b>{money(change)}</b></p>'
# Read only values actually present in the authorized XML. No estimated rates.
tax_rows = []
for label, paths in [('IBS', ['n:total/n:IBSCBSTot/n:gIBS/n:vIBS', 'n:total/n:IBSCBSTot/n:gTribSN/n:vIBSSN']), ('CBS', ['n:total/n:IBSCBSTot/n:gCBS/n:vCBS', 'n:total/n:IBSCBSTot/n:gTribSN/n:vCBSSN']), ('IS', ['n:total/n:ISTot/n:vIS'])]:
    values = [get(base+path) for path in paths]
    present = [value for value in values if value != '']
    if present:
        tax_rows.append(f'<p class="pair"><span>{label}</span><b>{money(str(sum(Decimal(value) for value in present)))}</b></p>')
tax_block = '<section class="taxes"><h2>TRIBUTOS MERAMENTE INFORMATIVOS</h2>'+''.join(tax_rows)+'</section>' if tax_rows else ''
total = get(base+'n:total/n:vNFTot') or get(base+'n:total/n:ICMSTot/n:vNF')
recipient = get(base+'n:dest/n:CPF') or get(base+'n:dest/n:CNPJ')
recipient_text = 'CONSUMIDOR: '+e(get(base+'n:dest/n:xNome'))+'<br>'+e(recipient) if recipient else 'CONSUMIDOR NÃO IDENTIFICADO'
output = f'''<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>NFC-e {e(data['id'])} - {environment_title}</title><style>
*{{box-sizing:border-box}}body{{margin:0;background:#edf1f5;font:12px Arial;color:#111}}.ticket{{width:80mm;padding:4mm;margin:16px auto;background:#fff}}header,.center{{text-align:center}}header img{{width:36mm}}h1{{font-size:14px}}h2{{font-size:13px}}p{{margin:7px 0}}small{{display:block;font-size:10px;margin-top:4px}}table{{width:100%;border-collapse:collapse;margin:12px 0}}td{{vertical-align:top;padding:6px 0}}td:last-child{{text-align:right;white-space:nowrap}}td:first-child{{padding-right:8px}}.pair{{display:flex;justify-content:space-between;gap:10px}}.total{{font-size:18px;border-top:1px dashed;padding-top:10px}}.key{{overflow-wrap:anywhere;font-size:10px}}.qr{{width:46mm;height:46mm}}@page{{size:80mm auto;margin:0}}@media print{{body{{background:white}}.ticket{{margin:0}}}}
</style></head><body><article class="ticket"><header><img src="/assets/tortela/logo-tortela-orange.png" alt="Tortela"><h1>{e(get(emit+'n:xNome'))}</h1><p>CNPJ {e(get(emit+'n:CNPJ'))}<br>IE {e(get(emit+'n:IE'))}</p><small>{e(get(addr+'n:xLgr'))}, {e(get(addr+'n:nro'))} - {e(get(addr+'n:xBairro'))}<br>{e(get(addr+'n:xMun'))} / {e(get(addr+'n:UF'))}</small><h2>DANFE NFC-e</h2><p>Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</p>{environment_banner}</header><table>{''.join(items)}</table><p class="pair"><span>Itens</span><b>{len(items)}</b></p><p class="pair total"><b>TOTAL</b><b>{money(total)}</b></p>{payment_rows}{tax_block}<p class="center">{recipient_text}</p><p class="center">NFC-e nº {e(get(base+'n:ide/n:nNF'))} - Série {e(get(base+'n:ide/n:serie'))}<br>{e(get(base+'n:ide/n:dhEmi'))}</p><p class="key center">{' '.join(key[i:i+4] for i in range(0,44,4))}</p><p class="center"><img class="qr" src="{qr_img}" alt="QR Code de consulta na SEFAZ"></p><p class="center">Protocolo de autorização<br><b>{e(protocol)}</b><br>{e(get('n:protNFe/n:infProt/n:dhRecbto'))}</p></article></body></html>'''
json.dump({'html':output},sys.stdout,ensure_ascii=True)
