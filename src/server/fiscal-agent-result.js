// The Windows agent returns its fiscal result under `document`.
function fiscalAgentDocument(result, model) {
  const document = result?.document || result;
  const protocolPattern=model==='NFS-e'?/^\d{15,17}$/:/^\d{15}(\d{2})?$/;
  if (!document || document.status !== 'Autorizada' || !protocolPattern.test(String(document.protocol || ''))) {
    throw new Error(document?.statusMessage || document?.error || result?.error || 'Agente fiscal nao retornou autorizacao/protocolo.');
  }
  if (model !== 'NFS-e' && !['100', '150'].includes(String(document.statusCode))) {
    throw new Error('Agente fiscal nao retornou codigo de autorizacao da SEFAZ.');
  }
  return document;
}
module.exports = {fiscalAgentDocument};
