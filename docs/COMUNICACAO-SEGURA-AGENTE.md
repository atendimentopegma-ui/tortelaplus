# Comunicação segura com o agente fiscal — instalação preparada

28/11/2026. Código e testes locais. Nada publicado, nenhum DNS criado, nenhum serviço instalado na loja, nenhuma porta aberta.

## Caminho da emissão

PDV → servidor Tortela → fila criptografada do relay ← conexão HTTPS iniciada pelo agente da loja → ACBr local → SEFAZ.

O computador da loja não recebe conexões da internet. O agente e o motor escutam apenas em 127.0.0.1. O navegador não recebe tokens do relay. Não são necessários redirecionamento de portas do roteador ou desativação de firewall.

Cada unidade tem um token do conector. O relay guarda apenas seu hash. O token administrativo da aplicação é outro; o token do motor local é um terceiro. Não reutilizar tokens. A fila usa AES-256-GCM em disco; resultados pendentes também são criptografados no computador da loja. TLS verifica o certificado normalmente e redirecionamentos são recusados. HTTPS com certificado inválido não é aceito. A exceção HTTP existe somente para loopback em homologação explícita e não deve ser usada na loja.

Jobs são vinculados à unidade e ao ambiente. Comandos são limitados às operações fiscais previstas. Confirmações exigem token da loja e concessão aleatória do trabalho. Após perda de resposta, o resultado persistido é reenviado. Após abandono do trabalho, a concessão expira e ele pode ser retomado. O diário do motor concilia a chave fiscal antes de reenviar uma nota de resultado incerto.

## Pacote da loja

1. Instalar Node.js compatível com fetch/AbortSignal.timeout e os requisitos do motor ACBr do roteiro fiscal. Testado com o Node fornecido neste laboratório; validar a versão instalada na loja antes da liberação.
2. Extrair o pacote do agente em diretório próprio, por exemplo C:\TortelaFiscal. Não sobrescrever outro sistema ACBr.
3. Copiar **somente store-agent.json** do conjunto privado de pareamento para config/store-agent.json no destino. Ele contém o token da loja: não compartilhar.
4. Restringir a ACL do diretório e do arquivo privado ao usuário Windows que executará o agente e SYSTEM. O diretório persistente deve permitir gravação a esse usuário. Não aplicar permissões recursivas em C:\ ou em pastas de outros sistemas.
5. No arquivo, verificar código loja-1, porta local 4180, diretório persistente e origem HTTPS aprovada. Manter Homologacao e productionApproved=false até autorização da emissão real.
6. Iniciar com `node scripts/start-store-fiscal-agent.js`. O inicializador mantém o motor e o conector ativos, repetindo a conexão a cada dois segundos quando há falha. Não registra tokens ou cargas fiscais no log.
7. Depois do teste manual, executar scripts/instalar-agente-loja.cmd no destino para configurar o início no login do usuário Windows, sem janela de console. O instalador usa Node.js, restringe as permissões do arquivo privado e do diretório persistente e grava um inicializador na pasta Inicializar do usuário. Depende do Windows Script Host habilitado. Como alternativa, scripts/install-store-fiscal-startup.ps1 cria uma tarefa agendada; escolher apenas uma das opções para não iniciar duas cópias. Nenhuma delas foi instalada por nós. Não substituem um serviço anterior ao login.
8. Verificar na configuração fiscal do Tortela o endereço **relay://loja-1**, testar conexão, emitir em homologação e conferir papel, XML, protocolo e relatório.

## Parte do servidor — somente após autorização de publicação

1. Fazer e conferir backup geral do sistema atual antes de qualquer mudança online.
2. Publicar o código revisado da aplicação e um serviço separado executando `node scripts/fiscal-relay-server.js`. O relay não fica na mesma fila de execução de requisições da aplicação: isso evita o servidor aguardar um trabalho que ele mesmo impediria o agente de buscar.
3. Configurar TORTELAPLUS_RELAY_CONFIG com caminho absoluto para o fiscal-relay.json privado. Ajustar directory para um volume persistente apropriado ao SO. Não usar disco efêmero, múltiplas réplicas, funções sem estado ou pastas sincronizadas para a fila. Esta implementação exige **uma instância escritora por diretório** e possui trava de processo.
4. Criar a origem HTTPS aprovada, com certificado válido emitido para o nome. O endereço fiscal.tortelaplus.com.br é apenas um endereço planejado no pareamento, não um serviço já criado. Configurar proxy TLS para o serviço relay, limite de corpo compatível (12 MB) e nenhuma cache. Não expor a porta HTTP interna na internet. Hospedagem em contêiner precisa de proxy local no mesmo contêiner/namespace ou adaptação revisada de rede: o serviço atual escuta somente em loopback.
5. Permitir externamente apenas POST /v1/agent/{unidade}/poll e POST /v1/agent/{unidade}/result. Rotas /v1/server devem preferencialmente ser acessíveis só pela aplicação em rede privada; continuam exigindo token administrativo. O modelo de proxy entregue bloqueia as rotas administrativas no virtual host público.
6. Aplicar as variáveis privadas do server-relay-settings.json ao servidor da aplicação. O pareamento assume aplicação e relay na mesma máquina: http://127.0.0.1:4190 e TORTELAPLUS_RELAY_ALLOW_LOOPBACK=1. Caso estejam separados, providenciar acesso HTTPS privado às rotas administrativas e retirar a exceção de loopback. Não apontar a aplicação ao virtual host público que bloqueia /v1/server. O campo installationAssumption do JSON é informativo, não variável de ambiente.
7. Habilitar o relay no seu arquivo privado. Cadastrar o endereço relay://loja-1 na configuração fiscal da unidade. Não alterar o modo recibo dos demais caixas.
8. Registrar backup criptografado do volume da fila e manter sua chave separada do backup. Preservar a chave durante atualizações. Não limpar fila, diário ou XMLs assinados com pendências.

## Credenciais e revogação

O gerador scripts/prepare-store-connection.js cria três conjuntos privados, offline. Não instala nem conecta. Cada conjunto informa a unidade e o endereço planejado. Copiar o arquivo correto a cada destino; não distribuir todos os arquivos à loja.

Para revogar uma loja, desabilitar somente sua entrada no registro do relay e reiniciar o serviço. Para trocar o token, gerar novo segredo, aplicar o hash no relay e o segredo no conector, preservando os resultados pendentes criptografados com a chave anterior até a conciliação. Não remover dados pendentes para trocar credenciais. Não reutilizar a chave de criptografia da fila como token de acesso.

## Testes e limites

Foi testado HTTPS local com uma autoridade de teste confiada **somente ao processo de teste**, sem instalar certificado no Windows e sem desligar a validação TLS. Certificado não confiável foi recusado. Foram testados token errado, isolamento entre lojas, comandos indevidos, divergência de ambiente, confirmação forjada, reinício do relay, perda da confirmação e persistência criptografada.

Os testes usam uma autoridade fiscal simulada: nenhuma nova transmissão à SEFAZ. Não comprovam a rede da loja nem a impressora física. A parte de DNS/HTTPS/hospedagem continua pendente de publicação autorizada. Esta entrega prepara o software e os arquivos para instalar; não representa serviço online já funcionando ou liberação fiscal de produção.

A leitura da validade do A1 também foi preparada para passar pelo agente Windows quando a aplicação usar relay. Isso permite manter a aplicação em Linux, sem tentar abrir o certificado com bibliotecas Windows no servidor. A validade vem do arquivo, sem digitação manual. A chave e a senha continuam restritas ao fluxo autenticado. A leitura não instala o certificado no repositório de certificados do Windows.

Resultado desta etapa: 12 cenários do canal e integração passaram, além dos testes de configuração fiscal, isolamento e recuperação já existentes. A verificação do cadastro fiscal usa um PFX autoassinado gerado somente para teste, em vez de um arquivo inválido de poucos bytes; nenhuma validação real do A1 foi afrouxada.
