# Avisos V1: o que falta ligar

Os ensaios do PR #229 usam as duas entradas da Área do Aluno com dados fictícios,
um limite HTTP de teste e SQLite descartável. O roteiro chama pontos de ligação
somente dentro do HTML interceptado. Não há rota de produção nova nem alteração
no Worker, no banco remoto ou nas páginas publicadas.

| Ponto | Decisão para a integração |
| --- | --- |
| Acesso | A consulta de ficha atualmente verifica código e Turnstile, mas não devolve uma sessão de Avisos vinculada à ficha. O serviço real deve receber contexto emitido e validado pelo servidor, com expiração e invalidação; não pode aceitar cabeçalho de fixture ou identidade declarada pelo cliente. |
| Lista e reconciliação | Não chamar o GET legado para abrir o diálogo nem para reconciliar recibo: ele grava no contador de acessos e não entrega as versões e prioridades esperadas. A nova lista deve ser autorizada, sem escrita, sem cache compartilhado e limitada ao contexto do aluno. |
| Confirmação | A gravação unitária exige clique explícito e autorização no instante da escrita. A operação deve conferir ocorrência e versões, preservar histórico e não criar recibos duplicados. Não converter a resposta agregada do POST legado em recibo V1. |
| Portal e retorno | Somente depois de comprovar o serviço real em ambiente isolado, ligar os pontos de consulta válida e troca de ficha, sem alterar o visual aprovado. Falha de Avisos não bloqueia a ficha. Rollback desativa a integração sem apagar recibos nem reverter notas. |

O checkout da main já mostra o registro de acesso no lookup de ficha **e** na
lista legada; o ensaio não invoca serviços reais e não afirma como os contadores
publicados se comportam. Qualquer correção na métrica é escopo separado.
Antes de acoplar rotas produtivas: revisar autorização e concorrência, CI e
auditorias técnica e visual no mesmo candidato, e confirmar permissão específica
para qualquer etapa de Worker/D1.

O candidato `credenciais-de-acesso.mjs` separa emissão interna e resolução do
Bearer. O teste guarda só SHA-256, limita a validade à da ficha ou 15 minutos
(o que vier primeiro), e comprova recusa após expiração ou revogação. Isso
ainda não liga o serviço real: a consulta oficial precisa fornecer o acesso
interno confiável, com armazenamento e limpeza persistentes. Na confirmação,
a mesma transação que grava o recibo deve revalidar concessão, acesso e versão;
resolver o cabeçalho antes da escrita não substitui essa checagem.

Em SQLite descartável, a concessão também é verificada dentro da mesma
transação do recibo. O teste invalida o acesso entre resolver a credencial
e iniciar a operação: a expiração e a revogação impedem a gravação. A
implementação remota precisará comprovar a mesma propriedade na persistência
que for adotada; este esquema não é uma migração D1.

O fluxo da Área do Aluno em Chromium/WebKit usa esse emissor e as concessões
persistidas para os próprios cenários do navegador. Consulta fictícia inválida
não emite acesso. No ensaio, ficha, notas e recibo continuam isolados entre
estudantes. A validação de código/Turnstile e a origem do acesso permanecem
simuladas; nenhuma rota publicada foi ligada.

A consulta de ficha do `stats-worker/worker.js` também foi executada com
Workerd e D1 local (`scripts/verify-avisos-v1-lookup-worker.mjs`). Somente a
cópia em memória recebe a conexão candidata no retorno bem-sucedido.
Turnstile e emissor são bindings descartáveis, sem chamadas externas e sem
segredos reais. Duas fichas válidas renderam dois registros de acesso;
formato inválido, verificação negada, ação incorreta, código ausente e ficha
incompleta não acionaram o emissor. Indisponibilidade do emissor preserva a
resposta de notas. O próximo passo é substituir o emissor de teste por uma
autoridade interna versionada em laboratório; o código escolar retornado
não é, por si só, uma sessão. Este passo não modifica o Worker versionado.

Evolução do ensaio: o emissor agora usa o núcleo de credenciais e um D1
descartável, em vez de devolver um token fixo. A referência conferida pelo
lookup resolve uma ficha interna versionada já autorizada no laboratório.
Somente a impressão criptográfica é persistida. Uma ficha sem autorização
não recebe credencial, e revogar a ficha interna invalida a já emitida.
A fonte de permissões de produção e a confirmação atômica neste D1 ainda
não estão ligadas. O ensaio não constitui autorização de publicação.

O mesmo ensaio agora confirma o recibo no D1 descartável. A verificação de
concessão, ficha e destinatário ocorre na própria instrução de escrita, e a
consulta do recibo roda no mesmo [lote transacional do D1](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch).
Testados: duas confirmações simultâneas retornam o mesmo recibo; revisão de
texto preserva o recibo original; ficha alheia, pedido desatualizado, expiração
e revogação não gravam. A autoridade de produção, a lista real e o plano de
ativação ainda não foram aprovados nem ligados.

A lista de Avisos no D1 descartável agora usa as mesmas condições de
visibilidade que a confirmação (ficha autorizada, destinatário, publicação
e vencimento). O ensaio confirma prioridade, conteúdo e versões, mudança
para lido apenas após recibo e nenhum efeito no contador ao consultar.
Nenhuma rota legada é chamada. Falta validar a ligação à fonte oficial de
destinatários/identidades e o plano de ativação sem alterar o Worker atual.
