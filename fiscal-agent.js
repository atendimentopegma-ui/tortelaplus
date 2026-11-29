const { installCertificate } = require("./src/server/a1-certificate");
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { parseAcbrResponse } = require("./src/server/fiscal-documents");

const root = __dirname;
function envValue(primary, fallback) {
  const value = process.env[primary];
  if (value !== undefined && String(value).trim() !== "") return value;
  return fallback ? process.env[fallback] : undefined;
}

const host = envValue("TORTELAPLUS_AGENT_HOST", "PEGMA_AGENT_HOST") || "127.0.0.1";
const port = Number(envValue("TORTELAPLUS_AGENT_PORT", "PEGMA_AGENT_PORT") || 4180);
const token = envValue("TORTELAPLUS_AGENT_TOKEN", "PEGMA_AGENT_TOKEN") || "";
const runtime = path.resolve(envValue("TORTELAPLUS_AGENT_RUNTIME", "PEGMA_AGENT_RUNTIME") || path.join(root, "runtime", "fiscal"));
const workDir = path.resolve(envValue("TORTELAPLUS_AGENT_DATA", "PEGMA_AGENT_DATA") || path.join(root, "data", "fiscal-agent"));
const componentMode = process.env.TORTELAPLUS_AGENT_ENGINE === "components";
if (componentMode && host !== "127.0.0.1") throw new Error("Motor de testes restrito ao loopback.");
const storeMode=process.env.TORTELAPLUS_AGENT_STORE_READY==='1';
const productionEnabled=storeMode&&process.env.TORTELAPLUS_FISCAL_ALLOW_PRODUCTION==='1';
const bridge = path.join(runtime, "Bridge", componentMode ? (storeMode?'TortelaFiscalStore.exe':"TortelaFiscalLocal.exe") : "ProdutoFiscal.AcbrLibBridge.exe");
const baseIni = path.join(runtime, "ACBrLib", "ACBrLib.ini");
const engines = {
  nfe: { dll: path.join(runtime, "ACBrLib", "ACBrNFe64.dll"), process: null, buffer: "", pending: new Map(), sequence: 0, config: "", configHash: "" },
  nfse: { dll: path.join(runtime, "ACBrLib", "ACBrNFSe64.dll"), process: null, buffer: "", pending: new Map(), sequence: 0, config: "", configHash: "" }
};
let fiscalQueue = Promise.resolve();

function enqueueFiscal(operation) {
  const result = fiscalQueue.then(operation);
  fiscalQueue = result.catch(() => {});
  return result;
}

fs.mkdirSync(workDir, { recursive: true });
const deliveryJournal = new (require('./src/server/fiscal-delivery-journal').FiscalDeliveryJournal)(path.join(workDir,'delivery-journal'));

function safeName(value) {
  return String(value || "cliente").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "cliente";
}

function replaceIniValue(content, section, key, value) {
  const sectionPattern = new RegExp(`(\\[${section}\\][\\s\\S]*?)(?=\\r?\\n\\[|$)`, "i");
  if (!sectionPattern.test(content)) return `${content.trimEnd()}\n\n[${section}]\n${key}=${value ?? ""}\n`;
  return content.replace(sectionPattern, (block) => {
    const keyPattern = new RegExp(`(^|\\r?\\n)${key}=.*`, "i");
    if (keyPattern.test(block)) return block.replace(keyPattern, `$1${key}=${value ?? ""}`);
    return `${block}\n${key}=${value ?? ""}`;
  });
}

function authorized(req) {
  return Boolean(token) && req.headers.authorization === `Bearer ${token}`;
}

function json(res, status, value) {
  const content = Buffer.from(JSON.stringify(value));
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": content.length });
  res.end(content);
}

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function start(engineName) {
  const engine = engines[engineName];
  if (!engine) throw new Error("Motor ACBr invalido.");
  if (engine.process && !engine.process.killed) return engine.process;
  if (componentMode && engineName !== "nfe") throw new Error("Motor local de componentes suporta somente NF-e/NFC-e.");
  for (const file of [bridge, ...(componentMode ? [] : [engine.dll]), baseIni]) if (!fs.existsSync(file)) throw new Error(`Arquivo ACBr ausente: ${file}`);
  engine.process = spawn(bridge, componentMode ? [] : [engine.dll], { cwd: path.dirname(bridge), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  engine.process.stdout.on("data", (chunk) => {
    engine.buffer += chunk.toString("utf8");
    const lines = engine.buffer.split(/\r?\n/);
    engine.buffer = lines.pop() || "";
    for (const line of lines) {
      try {
        const result = JSON.parse(line);
        const pending = engine.pending.get(result.id);
        if (!pending) continue;
        clearTimeout(pending.timer);
        engine.pending.delete(result.id);
        result.ok ? pending.resolve(result) : pending.reject(new Error(result.error || "Falha ACBr"));
      } catch {
        undefined;
      }
    }
  });
  const child = engine.process;
  const stop = (error) => {
    if (engine.process !== child) return;
    engine.process = null;
    engine.config = "";
    engine.configHash = "";
    for (const pending of engine.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    engine.pending.clear();
  };
  child.on("error", stop);
  child.stdin.on("error", stop);
  child.on("exit", () => stop(new Error("Bridge ACBr encerrado.")));
  return engine.process;
}

function command(engineName, method, args = [], timeout = 65000) {
  return new Promise((resolve, reject) => {
    const engine = engines[engineName];
    const process = start(engineName);
    const id = `${engineName}-${Date.now()}-${++engine.sequence}`;
    const timer = setTimeout(() => {
      engine.pending.delete(id);
      process.kill();
      reject(new Error(`Tempo esgotado no ACBr: ${method}`));
    }, timeout);
    engine.pending.set(id, { resolve, reject, timer });
    process.stdin.write(`${JSON.stringify({ id, method, args: args.map(String) })}\n`);
  });
}

async function checkedCommand(engine, method, args, timeout) {
  const result = await command(engine, method, args, timeout);
  if (Number(result.code) !== 0) {
    const detail = await command(engine, "ultimoretorno");
    throw new Error(detail.response || result.response || `ACBr: ${method} retornou ${result.code}.`);
  }
  return result;
}

async function clearNFe() {
  await checkedCommand("nfe", "limparlista");
  await checkedCommand("nfe", "limparlistaeventos");
}

async function initialize(engineName, tenantCode, fiscalConfig = {}) {
  if (fiscalConfig.fiscalEnvironment !== "Homologacao" && !(productionEnabled && fiscalConfig.fiscalEnvironment==='Producao')) throw new Error("Este agente local permite somente homologação. Producao exige ativacao explicita do pacote da loja.");
  const engine = engines[engineName];
  const tenantDir = path.join(workDir, safeName(tenantCode));
  fs.mkdirSync(tenantDir, { recursive: true });
  const pdfDir = path.join(tenantDir, "pdf");
  const xmlDir = path.join(tenantDir, "xml");
  fs.mkdirSync(pdfDir, { recursive: true });
  fs.mkdirSync(xmlDir, { recursive: true });
  const config = path.join(tenantDir, engineName === "nfse" ? "ACBrLibNFSe.ini" : "ACBrLib.ini");
  let ini = fs.existsSync(config) ? fs.readFileSync(config, "utf8") : fs.readFileSync(baseIni, "utf8");
  ini = replaceIniValue(ini, "DFe", "UF", fiscalConfig.uf || "");
  const certificatePath=String(fiscalConfig.certificateName||'').startsWith('vault-a1:')?installCertificate(tenantDir,fiscalConfig.certificateA1):fiscalConfig.certificateName||'';
  ini = replaceIniValue(ini, "DFe", "ArquivoPFX", certificatePath);
  const certificatePassword = fiscalConfig.certificatePassword || "";
  ini = replaceIniValue(ini, "DFe", "Senha", engineName === "nfe" ? "" : certificatePassword);
  // The ACBr INI uses enum ordinals. The XML uses tpAmb 1/2.
  ini = replaceIniValue(ini, "NFe", "Ambiente", fiscalConfig.fiscalEnvironment === "Producao" ? "0" : "1");
  ini = replaceIniValue(ini, "NFe", "IdCSC", fiscalConfig.cscId || "");
  ini = replaceIniValue(ini, "NFe", "CSC", fiscalConfig.csc || "");
  ini = replaceIniValue(ini, "NFe", "PathSalvar", xmlDir);
  ini = replaceIniValue(ini, "NFe", "PathNFe", xmlDir);
  ini = replaceIniValue(ini, "NFe", "PathEvento", xmlDir);
  ini = replaceIniValue(ini, "NFe", "PathSchemas", path.join(runtime, "Schemas"));
  ini = replaceIniValue(ini, "NFSe", "Ambiente", fiscalConfig.fiscalEnvironment === "Producao" ? "1" : "2");
  ini = replaceIniValue(ini, "NFSe", "CodigoMunicipio", fiscalConfig.nfseCityCode || "");
  ini = replaceIniValue(ini, "NFSe", "Provedor", fiscalConfig.nfseProvider || "");
  ini = replaceIniValue(ini, "NFSe", "PathSalvar", xmlDir);
  ini = replaceIniValue(ini, "NFSe", "PathSchemas", path.join(runtime, "Schemas", fiscalConfig.nfseStandard === "Nacional" ? "NFSeNacional" : ""));
  ini = replaceIniValue(ini, "DANFE", "PathPDF", pdfDir);
  ini = replaceIniValue(ini, "DANFE", "ExibeInforAdicProduto", "1");
  ini = replaceIniValue(ini, "DANFE", "QuebraLinhaEmDetalhamentos", "1");
  ini = replaceIniValue(ini, "DANFSE", "PathPDF", pdfDir);
  const configHash = crypto.createHash("sha256").update(ini).update("\0").update(certificatePassword).digest("hex");
  if (engine.config !== config || engine.configHash !== configHash) {
    if (engine.process && !engine.process.killed) engine.process.kill();
    engine.process = null;
    engine.config = "";
    engine.configHash = "";
    fs.writeFileSync(config, ini);
    const result = await command(engineName, "inicializar", [config, ""], 15000);
    if (Number(result.code) !== 0) throw new Error(`Falha ao inicializar ACBr ${engineName} (código ${result.code}).`);
    if (engineName === "nfe" && certificatePassword) {
      await checkedCommand("nfe", "configgravarvalor", ["DFe", "Senha", certificatePassword]);
    }
    engine.config = config;
    engine.configHash = configHash;
  }
  return tenantDir;
}

function saveContent(tenantDir, filename, content) {
  const extension = path.extname(filename).toLowerCase();
  const target = path.join(tenantDir, safeName(path.basename(filename, extension)) + ([".xml", ".ini"].includes(extension) ? extension : ""));
  fs.writeFileSync(target, content, "utf8");
  return target;
}

async function transmitOnce(payload) {
  const document = payload.document || {};
  const engineName = document.model === "NFS-e" ? "nfse" : "nfe";
  const tenantDir = await initialize(engineName, payload.tenantCode, payload.fiscalConfig || {});
  if (engineName === "nfe") await clearNFe();
  const xmlPath = saveContent(tenantDir, `${document.model || "fiscal"}-${document.id || Date.now()}.xml`, document.xml || "");
  await checkedCommand(engineName, "carregarxml", [xmlPath]);
  const response = engineName === "nfse"
    ? await command("nfse", "emitir", ["1", "1", "false"])
    : await (async () => {
      await checkedCommand("nfe", "assinar");
      await checkedCommand("nfe", "validar");
      const signed=(await checkedCommand('nfe','obterxml',[0])).response;
      const signedKey=String(document.xml||'').match(/Id="NFe(\d{44})"/)?.[1];
      if(!signedKey||!String(signed).includes(signedKey)||!String(signed).includes('<Signature'))throw Error('XML assinado nao confirmado antes do envio.');
      const signedPath=path.join(tenantDir,'signed-'+signedKey+'.xml');
      const signedFd=fs.openSync(signedPath,'w',0o600);try{fs.writeFileSync(signedFd,signed);fs.fsyncSync(signedFd);}finally{fs.closeSync(signedFd);}
      return command("nfe", "enviar", ["1", "false", "true", "false"]);
    })();
  const parsed = parseAcbrResponse(response.response);
  const processedXml = componentMode && engineName === "nfe"
    ? (await checkedCommand("nfe", "obterxml", [])).response : document.xml;
  return {
    document: {
      ...document,
      xml: processedXml || document.xml,
      acbrCode: Number(response.code),
      acbrResponse: parsed.raw,
      key: parsed.key || document.key || "",
      protocol: parsed.protocol || "",
      statusCode: parsed.statusCode,
      statusMessage: parsed.statusMessage,
      retryable: parsed.retryable,
      status: parsed.authorized || (engineName === "nfse" && parsed.protocol) ? "Autorizada" : `Rejeitada/pendente ACBr${parsed.statusCode ? ` ${parsed.statusCode}` : ""}`
    }
  };
}

async function transmit(payload) {
  const document=payload.document||{};
  if(document.model==='NFS-e')return transmitOnce(payload);
  const key=String(document.xml||'').match(/Id="NFe(\d{44})"/)?.[1];
  if(!key||!['NF-e','NFC-e'].includes(document.model))throw Error('Chave fiscal ausente ou modelo invalido.');
  const environment=String(document.xml).match(/<tpAmb>([12])<\/tpAmb>/)?.[1];
  const expectedEnvironment=payload.fiscalConfig?.fiscalEnvironment==='Homologacao'?'2':productionEnabled&&payload.fiscalConfig?.fiscalEnvironment==='Producao'?'1':'';
  if(!expectedEnvironment||environment!==expectedEnvironment)throw Error('Ambiente XML divergente ou producao bloqueada.');
  const identity=[safeName(payload.tenantCode),environment,key].join('|');
  return deliveryJournal.run(identity,{xml:document.xml,key}, {
    send:()=>transmitOnce(payload),
    query:async()=>{
      const directory=await initialize('nfe',payload.tenantCode,payload.fiscalConfig||{});await clearNFe();
      const signedPath=path.join(directory,'signed-'+key+'.xml');
      const saved=fs.existsSync(signedPath)?signedPath:saveContent(directory,'reconciliar-'+key+'.xml',document.xml);
      await checkedCommand('nfe','carregarxml',[saved]);
      const response=await checkedCommand('nfe','consultar',[key]);const parsed=parseAcbrResponse(response.response);
      if(['100','150'].includes(parsed.statusCode)){
        const xml=(await checkedCommand('nfe','obterxml',[])).response;
        if(!xml.includes('<protNFe')||!xml.includes(key)||!/^\d{15}(\d{2})?$/.test(parsed.protocol||''))throw Error('Consulta autorizada sem XML protocolado. Mantenha pendente para conciliacao.');
        return {authorized:true,result:{document:{...document,xml,key,protocol:parsed.protocol,statusCode:parsed.statusCode,statusMessage:parsed.statusMessage,status:'Autorizada',retryable:false,acbrResponse:parsed.raw}}};
      }
      return {notFound:parsed.statusCode==='217'};
    }
  });
}

async function execute(payload) {
  if((payload.steps||[]).length===1&&payload.steps[0].method==='certificadometadados'){
    const config=payload.fiscalConfig||{};
    if(config.fiscalEnvironment!=='Homologacao'&&!(productionEnabled&&config.fiscalEnvironment==='Producao'))throw Error('Ambiente nao autorizado para o certificado');
    const metadata=await require('./src/server/a1-metadata').readCertificateMetadata(config.certificateA1,config.certificatePassword||'');
    return {results:[{code:0,response:JSON.stringify(metadata)}]};
  }
  if((payload.steps||[]).some(step=>step.file?.content?.includes('<tpEvento>211110</tpEvento>'))){
    const schema=path.join(runtime,'Schemas','e211110_v1.00.xsd');
    if(!fs.existsSync(schema)||!fs.readFileSync(schema,'utf8').includes('gCredPresOper'))throw Error('Atualize o agente fiscal e os esquemas oficiais RTC v1.40 antes de enviar credito presumido');
  }
  const engineName = payload.engine === "nfse" ? "nfse" : "nfe";
  const tenantDir = await initialize(engineName, payload.tenantCode, payload.fiscalConfig || {});
  if (engineName === "nfe") await clearNFe();
  const results = [];
  const pdfStartedAt = Date.now();
  for (const step of payload.steps || []) {
    const args = [...(step.args || [])];
    if (step.file) args[Number(step.file.argIndex || 0)] = saveContent(tenantDir, step.file.filename, step.file.content);
    const run = engineName === "nfe" ? checkedCommand : command;
    results.push(await run(engineName, step.method, args, Number(step.timeout || 65000)));
  }
  const final = results.at(-1) || {};
  let pdfBase64 = "";
  if (payload.collectPdf) {
    const pdf = fs.readdirSync(tenantDir, { recursive: true })
      .map((name) => path.join(tenantDir, name))
      .filter((name) => name.toLowerCase().endsWith(".pdf") && fs.statSync(name).isFile())
      .filter((name) => fs.statSync(name).mtimeMs >= pdfStartedAt - 1000)
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    if (pdf) pdfBase64 = fs.readFileSync(pdf).toString("base64");
    else {
      const raw = String(final.response || "").replace(/^data:application\/pdf;base64,/i, "").replace(/\s/g, "");
      const buffer = /^[A-Za-z0-9+/=]+$/.test(raw) ? Buffer.from(raw, "base64") : null;
      if (buffer?.subarray(0, 4).equals(Buffer.from("%PDF"))) pdfBase64 = raw;
    }
  }
  return { results, parsed: parseAcbrResponse(final.response), response: final, pdfBase64 };
}

const server = http.createServer(async (req, res) => {
  if (req.url === "/health" && req.method === "GET") {
    if (!authorized(req)) return json(res, 401, { ok: false, error: "Token invalido." });
    return json(res, 200, { ok: true, agent: "Tortela Plus Fiscal Agent", version:2, capabilities:{certificateUpload:true}, acbr: true, runtime, host, port });
  }
  if (!authorized(req)) return json(res, 401, { ok: false, error: "Token invalido." });
  try {
    const payload = await body(req);
    if (req.url === "/fiscal/transmit" && req.method === "POST") return json(res, 200, { ok: true, ...(await enqueueFiscal(() => transmit(payload))) });
    if (req.url === "/fiscal/execute" && req.method === "POST") return json(res, 200, { ok: true, ...(await enqueueFiscal(() => execute(payload))) });
    return json(res, 404, { ok: false, error: "Rota inexistente." });
  } catch (error) {
    return json(res, 503, { ok: false, error: error.message });
  }
});

server.listen(port, host, () => console.log(`Pegma Plus Fiscal Agent em http://${host}:${port}`));
