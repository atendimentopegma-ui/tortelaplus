import json
from pathlib import Path
import xml.etree.ElementTree as ET
from html import escape
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.units import mm
from reportlab.graphics.shapes import Drawing
from reportlab.graphics.barcode.qr import QrCodeWidget
import pypdfium2 as pdfium

root = Path(__file__).resolve().parents[1]
out = root / 'data-local/resultado-homologacao-10-centavos'
state = json.loads((root / 'data-local/tenants/loja-1.json').read_text(encoding='utf-8'))
doc = next(d for d in state['fiscalQueue'] if d['id'] == 3)
assert doc['status'] == 'Autorizada' and doc['statusCode'] == '100'
# Preserve the processed XML returned by ACBr, which already contains nfeProc.
xml = doc['xml']
tree = ET.fromstring(xml)
ns = {'n': 'http://www.portalfiscal.inf.br/nfe'}
assert tree.tag.endswith('nfeProc')
assert len(tree.findall('n:NFe', ns)) == 1
assert len(tree.findall('n:protNFe', ns)) == 1
(out / 'nfce-3-autorizada.xml').write_text(xml, encoding='utf-8')
def text(path):
    return tree.findtext(path, '', ns)
base = 'n:NFe/n:infNFe/'
emit = base + 'n:emit/'
ide = base + 'n:ide/'
assert text(ide + 'n:tpAmb') == '2'
def money(value):
    return ('R$ %.2f' % float(value)).replace('.', ',')
normal = ParagraphStyle('normal', fontName='Helvetica', fontSize=8, leading=11)
center = ParagraphStyle('center', parent=normal, alignment=TA_CENTER)
bold = ParagraphStyle('bold', parent=center, fontName='Helvetica-Bold')
small = ParagraphStyle('small', parent=center, fontSize=7, leading=10)
story = []
def p(value, style=normal):
    story.append(Paragraph(value, style))
def gap():
    story.append(Spacer(1, 7))
logo = root / 'assets/tortela/logo-tortela-orange.png'
if logo.exists():
    from PIL import Image as PILImage
    im = PILImage.open(logo)
    story.append(Image(str(logo), width=90, height=90 * im.height/im.width))
p(escape(text(emit + 'n:xNome')), bold)
p('CNPJ: 27.069.190/0001-50 | IE: ' + text(emit + 'n:IE'), small)
addr = emit + 'n:enderEmit/'
p(escape(text(addr+'n:xLgr')+', '+text(addr+'n:nro')+' - '+text(addr+'n:xBairro')), small)
p(escape(text(addr+'n:xMun')+' / '+text(addr+'n:UF')+' - CEP '+text(addr+'n:CEP')), small)
gap()
p('DANFE NFC-e', bold)
p('Documento Auxiliar da Nota Fiscal de<br/>Consumidor Eletrônica', center)
gap()
p('EMITIDA EM HOMOLOGAÇÃO<br/>SEM VALOR FISCAL', bold)
gap()
for det in tree.findall(base+'n:det', ns):
    prod = det.find('n:prod', ns)
    def item(tag):
        return prod.findtext('n:'+tag, '', ns)
    p('<b>Código '+escape(item('cProd'))+'</b> - '+escape(item('xProd')))
    p(f"{float(item('qCom')):g} {escape(item('uCom'))} x {money(item('vUnCom'))} = <b>{money(item('vProd'))}</b>")
gap()
total = text(base+'n:total/n:ICMSTot/n:vNF')
rows = [['Quantidade de itens', str(len(tree.findall(base+'n:det',ns)))], ['VALOR TOTAL', money(total)], ['Dinheiro', money(text(base+'n:pag/n:detPag/n:vPag'))]]
table = Table(rows, colWidths=[143,59])
table.setStyle(TableStyle([('FONTNAME',(0,0),(-1,-1),'Helvetica'),('FONTSIZE',(0,0),(-1,-1),8),('FONTNAME',(0,1),(-1,1),'Helvetica-Bold'),('ALIGN',(1,0),(1,-1),'RIGHT'),('LINEABOVE',(0,0),(-1,0),.5,'black'),('TOPPADDING',(0,0),(-1,-1),5),('LEFTPADDING',(0,0),(-1,-1),0),('RIGHTPADDING',(0,0),(-1,-1),0)]))
story.append(table)
gap()
p('CONSUMIDOR NÃO IDENTIFICADO', bold)
p('NFC-e nº '+text(ide+'n:nNF')+' | Série '+text(ide+'n:serie'), center)
p('Emissão: '+text(ide+'n:dhEmi').replace('T',' '), small)
gap()
p('Consulte pela chave de acesso no portal da SEFAZ-SP:', small)
key = doc['key']
p(' '.join(key[i:i+4] for i in range(0,len(key),4)), small)
gap()
qr_url = text('n:NFe/n:infNFeSupl/n:qrCode')
qr = QrCodeWidget(qr_url)
bounds = qr.getBounds()
size = 112
drawing = Drawing(size,size,transform=[size/(bounds[2]-bounds[0]),0,0,size/(bounds[3]-bounds[1]),0,0])
drawing.add(qr)
drawing.hAlign = 'CENTER'
story.append(drawing)
gap()
p('Protocolo de autorização:<br/><b>'+doc['protocol']+'</b>', center)
p('Autorização: '+text('n:protNFe/n:infProt/n:dhRecbto').replace('T',' '), small)
gap()
p('Cópia visual gerada a partir do XML autorizado.<br/>Teste local - ambiente de homologação.', small)
width = 80*mm
available = width-24
height = sum(flow.wrap(available,2000)[1] for flow in story)+38
pdf_path = out/'nfce-3-visualizacao.pdf'
SimpleDocTemplate(str(pdf_path),pagesize=(width,height),leftMargin=12,rightMargin=12,topMargin=12,bottomMargin=12,title='NFC-e 3 - Homologação - R$ 0,10',author='Tortela Plus').build(story)
pdf = pdfium.PdfDocument(str(pdf_path))
assert len(pdf) == 1
pdf[0].render(scale=3).to_pil().save(out/'nfce-3-visualizacao.png')
print(str(pdf_path))
