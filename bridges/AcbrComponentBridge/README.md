# Motor local TACBrNFe

Compilado diretamente dos fontes existentes em C:/componentes/ACBr, sem ACBrLib comercial. Nenhum arquivo do Pegma ou da pasta de componentes foi alterado. Os DCUs e o executavel sao gerados nesta copia isolada.

Compilar: executar build.ps1 nesta pasta. Requer o Delphi instalado no computador.

Iniciar: node scripts/start-local-fiscal-agent.js na raiz da copia local. Escuta somente 127.0.0.1:4186; exige o token local. Credenciais sao lidas de data-local/ambiente-local.json, nunca passadas na linha de comando. A senha A1 e transmitida ao processo por stdin, sem persistir no INI.

Verificar: node scripts/verify-local-component-agent.js. Resultado em data-local/verificacao-motor-componentes.json.

Implementado: inicializacao, certificado, carga XML, assinatura, validacao XSD, envio sincrono sem impressao e consulta. Metodos adicionais (eventos, distribuicao, DANFE/PDF, NFS-e) recusam explicitamente em vez de simular sucesso. Esta versao e somente para os testes locais de NF-e/NFC-e.

Protecoes: o agente e o executavel recusam producao; o executavel tambem verifica tpAmb dos XMLs carregados. Sem CSC real de homologacao, nao ha envio NFC-e.

Estado verificado em 28/11/2026: executavel compilado, A1 carregado pelo TACBrNFe, XML oficial assinado e validado, requisicao sem token recusada, ambiente de producao recusado. Transporte configurado com OpenSSL e LibXml2 auxiliares existentes na pasta ACBr, apos erro WinHTTP 12185 ao associar a chave privada no TLS.

O QR Code v2 tinha hash coerente com o token local, mas a SEFAZ retornou rejeicao de hash. Isso nao prova que o token corresponde ao par ativo na SEFAZ. O motor foi atualizado para QR Code v3 (NT 2025.001), que dispensa CSC no QR Code da emissao normal, preservando as credenciais salvas. O teste da venda local 422 (R$ 0,10), NFC-e 3, foi AUTORIZADO em homologacao com cStat 100 e protocolo 13526000029281325. Arquivos em data-local/resultado-homologacao-10-centavos. Nenhuma alteracao em producao.

Tambem foi corrigida a leitura da resposta envelopada do agente (`result.document`), exigindo status autorizado, cStat 100/150 e protocolo para confirmar uma autorizacao NFC-e. O agente devolve ao servidor o XML assinado efetivo, com o QR Code calculado pelo ACBr.

## PDV automatico local

Novas vendas fiscais recebem autoPrintOnAuthorization. Apos gravacao confirmada, o PDV transmite e, somente apos autorizacao, abre o cupom do XML processado e chama a impressao do navegador. Rejeicoes preservam a venda e mostram pendencia; nao imprimem cupom autorizado. Reimprimir recibo usa a mesma copia, sem retransmitir ou registrar venda. Chamadas simultaneas de transmissao sao protegidas por documento; autorizados nao sao retransmitidos.

O renderizador local usa o Python empacotado com ReportLab, chamado por stdin pelo servidor local, sem servicos externos. A rota exige permissao fiscal_transmit, valida autorizacao, chave, protocolo e ambiente de homologacao SP. Esta alternativa de impressao esta habilitada somente por TORTELAPLUS_LOCAL_FISCAL_TEST=true.

Teste no browser: venda 424 de R$ 0,10, NFC-e 5 autorizada (cStat 100), cupom aberto automaticamente e chamada window.print efetuada (data-print-requested=true). Impressao fisica nao confirmada: depende da impressora e do dialogo de impressao do navegador. Evidencia em data-local/resultado-homologacao-10-centavos/teste-impressao-automatica.json. Testes verify-pdv-flow verificam impressao unica apos autorizacao/conciliacao e nenhuma impressao na rejeicao.
