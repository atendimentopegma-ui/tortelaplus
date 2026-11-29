# Preparação da emissão automática na loja

Preparado em 28/11/2026. Alterações exclusivamente na cópia local. **Não instalado na loja, não publicado e produção não ativada.**

## O que foi preparado

- Motor separado `TortelaFiscalStore.exe`, compilado com os componentes ACBr existentes. O motor de testes `TortelaFiscalLocal.exe` continua restrito à homologação.
- Produção depende de duas ativações explícitas no inicializador da loja: pacote Store e ambiente Producao aprovado no arquivo privado. O exemplo entregue mantém Homologacao e productionApproved=false. Não mudar isso durante os testes.
- Diário persistente do agente, separado por unidade, ambiente e chave. A tentativa é gravada e descarregada em disco antes da chamada de envio. O XML assinado também é salvo antes da transmissão.
- Resposta incerta exige consulta pela mesma chave. Somente retorno 217 (não consta) permite novo envio do mesmo XML. Consulta indisponível ou resultado inconclusivo mantém pendência. Autorização persistida é reutilizada após reinício.
- Requisições repetidas são serializadas. Documento alterado depois de uma tentativa é bloqueado para conciliação; não se inventa autorização.
- API devolve a autorização já registrada ao receber novamente o mesmo documento autorizado.
- Inicializador com retomada do processo após encerramento e instalador de tarefa no login do Windows. Esses scripts foram preparados, não executados no Windows da loja.
- Impressão HTML autorizada preparada para SP, com QR Code do XML e conferência de chave/protocolo. Produção requer permissão explícita também no servidor. O teste local permanece restrito à homologação.

## Como instalar depois da autorização de publicação

1. Fazer backup geral do sistema, banco, configurações e documentos fiscais; verificar restauração e registrar caminho/hash. O ZIP de preparação não substitui esse backup.
2. Instalar Node.js e Python com reportlab no computador destinado ao agente. Disponibilizar as DLLs de OpenSSL/LibXML e o motor Store, preservando arquitetura Win32 do motor e suas DLLs.
3. Copiar config/store-agent.example.json para config/store-agent.json no destino. Gerar token exclusivo de 32+ caracteres, definir diretório persistente com ACL restrita e backup externo. Não armazenar esse arquivo no repositório. Não incluir certificado, senha ou CSC no pacote público.
4. Iniciar e testar primeiro em Homologacao. Depois configurar o início pelo script install-store-fiscal-startup.ps1. Ele usa o usuário Windows atual; o login precisa ocorrer. Não é um serviço antes do login.
5. A comunicação de saída por relay autenticado está preparada e testada localmente; seguir docs/COMUNICACAO-SEGURA-AGENTE.md. O servidor hospedado não alcança 127.0.0.1 da loja diretamente. O pacote não abre portas na loja. A publicação do relay, DNS e HTTPS ainda dependem de autorização.
6. Na configuração fiscal da unidade, conferir certificado A1, validade, CNPJ, IE, CSC e ID de **produção**, credenciamento SEFAZ, série e próxima numeração. Não reutilizar CSC de homologação. Não expor senha/token em conversa ou logs.
7. Revisar NCM e enquadramento com a contabilidade. A cópia atual tem 18 produtos ativos sem NCM válido. Classificação IBS/CBS e alíquotas efetivas mensais que não existem no DADOS.FDB continuam pendentes. Não preencher com valores de exemplo.
8. No servidor, configurar impressão HTML se essa for a opção escolhida: TORTELAPLUS_NFCE_HTML_PRINT=true, TORTELAPLUS_LOCAL_PDF_PYTHON apontando para Python com reportlab e permissão explícita de produção. O modo TORTELAPLUS_LOCAL_FISCAL_TEST deve permanecer true aqui no laboratório e nunca ser reaproveitado como configuração da loja.
9. Vincular cada caixa à emissão NFC-e. Testar numeração e identificação de dois terminais antes de liberar uso simultâneo. Não reiniciar a série em 1 sem conferir o histórico da SEFAZ.
10. Configurar a impressora padrão correta, papel de 80 mm, driver e margens. Impressão silenciosa no Chrome requer perfil/atalho exclusivo com configuração de kiosk printing. O navegador interno só confirma chamada de impressão; não comprova saída no papel. Validar uma impressão física e uma reimpressão sem repetir a venda.
11. Só após autorização expressa, ativar produção no pacote da loja e no cadastro fiscal. Fazer venda real controlada com acompanhamento e conferir XML/protocolo, relatório, estoque e papel. Não marcar homologação como produção.

## Testes executados nesta preparação

Os testes de falha usam dados sintéticos e autoridade simulada: **zero transmissões reais adicionais**.

- Falha de conexão preserva tentativa e estado local.
- Reinício conserva o diário e exige conciliação.
- Resposta perdida após autorização é recuperada sem reenviar.
- Consulta indisponível e recibo pendente não autorizam reenvio.
- Retorno 217 permite reenviar o mesmo XML.
- 12 chamadas simultâneas geram um envio.
- Encerramento de processo depois da autorização, antes de salvar resultado, recuperado por consulta.
- Alteração do XML após tentativa é bloqueada.
- Erro de certificado/motor não cria autorização fictícia.
- API HTTP isolada reiniciada recupera autorização e não duplica documento.
- Testes existentes do PDV: persistência, conciliação, impressão única após autorização e rejeição sem impressão.
- Cópia local: sessão expirada, limite de armazenamento, leitura atrasada e reconexão sem apagar vendas pendentes.
- Motor Store: assinatura criptográfica e validação no esquema 010h, sem enviar a nota.

## Limites e cuidados

O teste simulado não substitui falha real de energia no terminal nem indisponibilidade real da SEFAZ. Persistência em disco não substitui backup e não protege contra falha física do disco. A retomada depende da próxima tentativa do PDV; fechar o navegador impede seu temporizador de trabalhar. Não foi implementada emissão em contingência fiscal offline automática neste trabalho: venda salva e NFC-e pendente não equivalem a NFC-e emitida. A política fiscal de contingência precisa ser definida e homologada para a operação.

Se a consulta não trouxer XML protocolado suficiente para comprovar a autorização, a pendência é preservada para conciliação. Nunca refazer a venda apenas porque a impressão falhou. Não apagar delivery-journal, XMLs assinados ou dados do navegador com pendências.

**Conclusão:** código de preparação e proteções testados localmente. Liberação da loja depende das etapas de infraestrutura, parametrização e validação física acima. Não constitui comprovação integral de conformidade tributária.
