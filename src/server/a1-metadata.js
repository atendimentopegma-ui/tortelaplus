const path = require("path");
const { spawn } = require("child_process");
const { validateCertificate } = require("./a1-certificate");

const script = `
$ErrorActionPreference = "Stop"
try {
  $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
  $bytes = [Convert]::FromBase64String($request.content)
  $flags = [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet
  $certificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($bytes, [string]$request.password, $flags)
  try {
    if (!$certificate.HasPrivateKey) { throw "Private key required" }
    @{
      expiresAt = $certificate.NotAfter.ToString("yyyy-MM-dd")
      notAfter = $certificate.NotAfter.ToUniversalTime().ToString("o")
      notBefore = $certificate.NotBefore.ToUniversalTime().ToString("o")
    } | ConvertTo-Json -Compress
  } finally { $certificate.Dispose() }
} catch {
  [Console]::Error.Write("Nao foi possivel abrir o A1. Confira a senha e o arquivo do certificado.")
  exit 1
}
`;

function readCertificateMetadata(file, password = "") {
  const certificate = validateCertificate(file);
  if (typeof password !== "string" || password.length > 500) throw new Error("Senha do certificado inválida.");
  if (process.platform !== "win32") throw new Error("A leitura local do A1 requer o agente Windows.");
  const executable = path.join(process.env.SystemRoot || "C:/Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");

  return new Promise((resolve, reject) => {
    const child = spawn(executable, ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });
    let output = "";
    const timer = setTimeout(() => child.kill(), 15000);
    child.stdout.on("data", chunk => { output += chunk.toString("utf8"); });
    child.stderr.resume();
    child.stdin.on("error", () => {});
    child.once("error", () => {
      clearTimeout(timer);
      reject(new Error("Não foi possível iniciar a leitura local do certificado."));
    });
    child.once("close", code => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error("Não foi possível abrir o A1. Confira a senha e o arquivo do certificado."));
      try {
        const metadata = JSON.parse(output.replace(/^\uFEFF/, "").trim());
        if (!/^\d{4}-\d{2}-\d{2}$/.test(metadata.expiresAt) || !Number.isFinite(Date.parse(metadata.notAfter))) throw new Error();
        resolve(metadata);
      } catch {
        reject(new Error("Não foi possível ler a validade do certificado."));
      }
    });
    child.stdin.end(JSON.stringify({ content: certificate.content, password }));
  });
}

module.exports = { readCertificateMetadata };
