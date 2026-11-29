# Sincronização de vendas do PDV

Cada venda tem um `operationId` UUID persistido antes de concluir a venda ou
imprimir. O número mostrado ao operador é uma sequência da unidade; uma venda
feita sem confirmação pode receber outro número ao sincronizar. O recibo mantém
a referência única para localizar a mesma operação mesmo após a conciliação.

O diário IndexedDB grava atomicamente a venda, o snapshot e seus movimentos:
caixa, recebíveis, estoque, lotes, séries, mesas e fila fiscal. Esses movimentos
são capturados no momento da venda, sem recalcular valores com preços novos.
O snapshot de referência representa o último envio confirmado pelo servidor.

Quando a revisão muda, o cliente desfaz somente seus efeitos protegidos em uma
cópia, concilia as outras alterações com a referência e reaplica as operações
que ainda não estão no servidor. Números e referências dos novos movimentos são
remapeados juntos. Uma operação que já existe no servidor não reaplica estoque
nem pagamento. Novos envelopes são persistidos antes do próximo envio.

O servidor serializa leitura e gravação entre os serviços por advisory lock do
PostgreSQL e recusa números duplicados, operações repetidas, renumeração de uma
operação confirmada e alteração dos dados financeiros de uma venda confirmada.
O ACK é enviado somente após releitura da persistência. Perda da resposta mantém
a cópia local pendente; o reenvio concilia pelo UUID, sem duplicar efeitos.

O monitor verifica API/sessão a cada 30 segundos, tenta pendências novamente e
antecipa a verificação ao voltar à janela ou ao recuperar conexão. Também inicia
assim que uma sessão é autenticada, inclusive se a tela ainda estiver no login
por causa de pendências. Sessão expirada exige nova autenticação, sem descartar
vendas. Requisições de estado têm prazo maior para não confundir transferência
lenta com falha de gravação.

O IndexedDB continua sendo a cópia protegida quando localStorage está cheio. Na
inicialização, um snapshot protegido mais recente prevalece sobre cache antigo.
ACK de uma versão anterior não limpa alterações feitas durante o envio. Reset da
base central não descarta silenciosamente as pendências do navegador.

Se o envio ocorrer no dia seguinte, uma venda já concluída e protegida no dia do
mesmo caixa aberto pode ser conciliada na data original. Isso não libera novas
vendas no caixa de ontem: o bloqueio de fechamento do dia anterior continua.

Conflitos reais (por exemplo, consumo simultâneo do mesmo lote, alteração de uma
venda após concluí-la ou diário antigo sem movimentos protegidos) ficam salvos e
pedem conferência. Não são resolvidos inventando saldos ou apagando dados. A
proteção depende de manter os dados do navegador; limpeza do perfil, falha física
do disco ou bloqueio do armazenamento requerem backup/recuperação assistida.

Verificação: `scripts/verify-sale-sync.js` e
`scripts/verify-offline-sale-browser-api.js` exercitam concorrência, várias vendas
offline, reinício do navegador/servidor, ACK perdido depois da gravação, reenvio
automático, integridade de caixa/estoque e bloqueio de payload divergente. Os
testes usam dados temporários isolados e não emitem NFC-e. O modo de comprovante
e o ambiente fiscal não são alterados pela conciliação.
