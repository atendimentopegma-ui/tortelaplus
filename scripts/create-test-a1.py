"""Generate an isolated self-signed test PFX. Not installed, not a fiscal certificate."""
import sys, datetime
from pathlib import Path
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.hazmat.primitives.asymmetric import rsa
key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'SYNTHETIC TEST ONLY')])
now=datetime.datetime.now(datetime.timezone.utc)
cert=(x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(minutes=5)).not_valid_after(now+datetime.timedelta(days=365)).sign(key,hashes.SHA256()))
Path(sys.argv[1]).write_bytes(pkcs12.serialize_key_and_certificates(b'synthetic',key,cert,None,serialization.BestAvailableEncryption(b'FakeCertificateOnly')))
