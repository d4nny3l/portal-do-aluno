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
resposta de notas. O código escolar retornado não é, por si só, uma sessão. Este passo não modifica o Worker versionado.

Evolução do ensaio: o emissor agora usa o núcleo de credenciais e um D1
descartável, em vez de devolver um token fixo. A referência conferida pelo
lookup resolve uma ficha interna versionada já autorizada no laboratório.
Somente a impressão criptográfica é persistida. Uma ficha sem autorização
não recebe credencial, e revogar a ficha interna invalida a já emitida.
A fonte de permissões de produção ainda não está ligada. O ensaio não constitui autorização de publicação.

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

## Critério de ligação e ativação (proposta técnica, sem autorização operacional)

O contrato de produto está no [dossiê #165](https://github.com/d4nny3l/portal-do-aluno/issues/165).
O [CI do candidato de laboratório](https://github.com/d4nny3l/portal-do-aluno/actions/runs/48345351233)
cobre Workerd/D1 descartável, Chromium e WebKit. Não é evidência de
persistência remota, fonte oficial, relatório do professor ou auditoria
visual. A correção de confirmação no legado (#236) não ativa o V1.

| Contrato a comprovar | Evidência disponível e condição de avanço |
| --- | --- |
| Identidade e revogação | O lookup nativo valida a ficha em `alunos`, mas o retorno não prova um vínculo interno versionado com instituição/professor nem emite sessão V1. Antes de ligar, apontar o registro autorizado de origem e demonstrar vínculo único, expiração e revogação. Se ausente, incompleto, ambíguo ou revogado, não emitir acesso V1 e mostrar as notas normalmente. Código, nome e turma da resposta pública não constituem esse vínculo. |
| Destinatário e versão | A consulta legada fornece avisos globais, de turma ou individuais e estado lido por código. Não fornece o destinatário versionado, prioridade ou a escolha do professor de preservar ou renovar a leitura (DEC-003/006/023). Exigir uma origem comprovada para instituição, professor, ocorrência ativa, destinatário e versões; não preencher omissões com normal, global ou versões inventadas. Não reaproveitar a lista legada no V1. |
| Recibo e relatório | O legado só devolve uma contagem agregada na confirmação; seu painel lê os registros legados. Não considerar isso recibo ou relatório V1. Antes da ativação para o aluno, demonstrar que o relatório autorizado do professor reflete a mesma confirmação, mostra a versão que foi de fato lida e não perde histórico. Não gravar em dois sistemas nem reinterpretar leituras históricas sem um plano específico de compatibilidade. |
| Contador e falhas | A lista legada também grava um acesso; a lista V1 não pode fazê-lo. Provar que a integração de teste não faz chamadas legadas adicionais, mantém a contagem esperada no fluxo já publicado e preserva ficha/notas quando Avisos estiver indisponível. Não corrigir métricas antigas neste recorte. |

### Sequência de validação

1. Inventariar os contratos versionados no repositório e apontar, com
   evidência, quem pode emitir e revogar o vínculo e quem cria ocorrências e
   destinatários. Se não existir fonte equivalente, devolver a lacuna à
   direção; não preencher com cópia de catálogo, regra de turma ou tabela de laboratório.
2. Em ambiente descartável, usar uma única cadeia das duas entradas reais
   da Área do Aluno até o Workerd/D1 de teste e até a leitura autorizada pelo
   professor. Provar: só clique confirma; fechar preserva pendência; renovar
   leitura exige novo clique sem apagar o recibo antigo; revogação e troca de
   ficha cortam acesso; indisponibilidade não altera notas. Comparar a UI
   com o Ateliê e checar foco, teclado e responsividade.
3. Antes de qualquer ativação: comprovar rollback no ambiente descartável
   (desligar V1 sem apagar recibos ou alterar notas), registrar CI e
   auditorias técnica e visual independentes na mesma versão e obter
   autorização específica para Worker/D1. Até lá, não publicar as entradas
   ligadas nem modificar tabelas, métricas ou permissões de produção.
