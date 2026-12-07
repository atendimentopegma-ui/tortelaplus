"""Validate generated XML fixtures with the bundled, unmodified official schemas.

Run verify-fiscal-xml-reform.js with RTC_XML_OUTPUT pointing to a temporary folder,
then: python scripts/verify-fiscal-xsd.py <that-folder>. Requires lxml.
NFe scope excludes signature and QR supplement; this does not authorize an invoice.
"""
from pathlib import Path
from copy import deepcopy
import json
import sys
from lxml import etree

root = Path(__file__).resolve().parents[1]
schemas = root / 'runtime/fiscal/Schemas'
fixtures = Path(sys.argv[1])
doc = etree.parse(str(schemas / 'leiauteNFe_v4.00.xsd'))
ns = {'x': 'http://www.w3.org/2001/XMLSchema'}
node = deepcopy(doc.xpath('//x:complexType[@name="TNFe"]/x:sequence/x:element[@name="infNFe"]', namespaces=ns)[0])
for key in ['minOccurs', 'maxOccurs']:
    node.attrib.pop(key, None)
for constraint in node.xpath('.//x:unique | .//x:key | .//x:keyref', namespaces=ns):
    constraint.set('name', constraint.get('name') + '_test')
doc.getroot().append(node)
nfe = etree.XMLSchema(doc)
legacy_doc = etree.parse(str(schemas / 'Legacy_010h/leiauteNFe_v4.00.xsd'))
legacy_node = deepcopy(legacy_doc.xpath('//x:complexType[@name="TNFe"]/x:sequence/x:element[@name="infNFe"]', namespaces=ns)[0])
for key in ['minOccurs', 'maxOccurs']:
    legacy_node.attrib.pop(key, None)
for constraint in legacy_node.xpath('.//x:unique | .//x:key | .//x:keyref', namespaces=ns):
    constraint.set('name', constraint.get('name') + '_legacy_test')
legacy_doc.getroot().append(legacy_node)
legacy_nfe = etree.XMLSchema(legacy_doc)
dps = etree.XMLSchema(etree.parse(str(schemas / 'NFSeNacional/DPS_v1.01.xsd')))
credit_event = etree.XMLSchema(etree.parse(str(schemas / 'RTCEvents/e211110_v1.00.xsd')))
results = []
for file in sorted(fixtures.glob('*.xml')):
    name = file.stem
    xml = etree.parse(str(file)).getroot()
    kind = etree.QName(xml).localname
    is_dps = kind == 'DPS'
    event_code = name.split('-')[1] if name.startswith('event-') and name.split('-')[1].isdigit() else '211110'
    schema = etree.XMLSchema(etree.parse(str(schemas / ('RTCEvents/e'+event_code+'_v1.00.xsd')))) if kind == 'detEvento' else dps if is_dps else nfe
    if not is_dps and kind != 'detEvento':
        xml = xml[0]
        invoice_ns = {'n': 'http://www.portalfiscal.inf.br/nfe'}
        date = xml.findtext('n:ide/n:dhEmi', '', invoice_ns)[:10]
        environment = xml.findtext('n:ide/n:tpAmb', '', invoice_ns)
        if date < ('2026-12-14' if environment == '1' else '2026-12-07'):
            schema = legacy_nfe
    results.append({'fixture': name, 'passed': schema.validate(xml), 'errors': str(schema.error_log)})
print(json.dumps(results, ensure_ascii=True, indent=2))
sys.exit(0 if results and all(result['passed'] for result in results) else 1)
