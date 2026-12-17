# SALTA Quality: primeira suíte integrada

Escopo: operações existentes do Portal/Ateliê, Diário/Estatísticas, Corretor/PDF, laboratórios OMR e Biblioteca de Avaliações, na mesma árvore do Git. Executa regressões de componentes e integrações existentes com D1 local. Não é uma certificação de todas as jornadas nem substitui as verificações vigentes. Usa dados sintéticos, não aciona rotas oficiais, não publica e não altera o comportamento do produto.

## Executar

Use Node.js 24 e um clone com todo o histórico do Git. O teste de seleção do navegador requer Bash e GNU timeout. O ambiente de referência é Linux, como o GitHub Actions.

    git fetch --no-tags origin 7309f448a48d5e522232080b613b157d3caa1503 7080d2de0b5a01bbe417b71732221a869e7a4d42
    npm ci --prefix assessments-lab --ignore-scripts --no-audit --no-fund
    node scripts/quality/run.mjs integrada

Outros perfis:

- **inventario**: lista fontes rastreadas pelo Git, sem executá-las. Adicione as novas fontes ao índice antes de rodar localmente. Uma fonte fora das áreas classificadas faz o comando falhar até ser revisada.
- **base**: diagnóstico sem as integrações com D1. Resultado verde não substitui o perfil integrado.
- **historico**: executa separadamente o teste de escopo de releases fixados de Avaliações, que compara a árvore com listas exatas de mudanças de outras entregas. Os workflows especializados continuam intactos. Esta separação não dispensa seus resultados quando o escopo especializado se aplica.

O comando exibe a revisão, Node, totais por grupo, casos pendentes/ignorados e grupos omitidos. Falhas, cancelamentos, pré-requisitos obrigatórios ausentes e execuções sem resumo válido retornam código não zero. TODO e SKIP nunca são contados como aprovação. Não use a soma para estimar cobertura de linhas ou ramos. O arquivo de Actions testa a combinação proposta do PR com a base, não apenas a ponta do PR, e define uma rodada noturna. Não altera proteção de branch; valide os resultados primeiro antes de promover o novo job a verificação obrigatória.

## Limites e próximos alvos

- Browser real (incluindo WebKit), evidência visual, impressão/fotografia física, composição específica E3 e workflows especializados continuam fora deste perfil.
- A suíte utiliza somente o código da árvore testada. Diário e Avisos em desenvolvimento, os rascunhos da nova Biblioteca de Questões e o importador local não são incluídos antes de ingressarem no candidato. Não use os testes do piloto antigo como prova de funções novas.
- Acompanhar separadamente as jornadas que ainda carecem de ponta a ponta: sessão e autorização em ambiente isolado, Turma/Diário, fila de Avisos e emissão da Biblioteca em PDF/DOCX com preservação do Corretor. Medir cobertura por domínio e tratar a dívida observada sem relaxar verificações de segurança ou testes históricos.

## Achado da primeira execução

Um checkout limpo da main (196e7d0), mesmo com histórico completo, falhou porque não traz a referência auditada do dossiê Scan Safe. O commit exato é recuperável do GitHub, mas não pertence à ancestralidade do squash da main. O blob do dossiê na referência recuperada é idêntico ao que foi efetivamente integrado em #138 e ao atual. O workflow busca o SHA exato; o comando local explica como obtê-lo se estiver ausente. Nenhuma asserção ou comparação de bytes existente foi alterada. Se a referência ficar indisponível ou o conteúdo divergir, a suíte bloqueia, sem substituir a referência pela cópia corrente.

A integração do gateway também exige a referência exata do piloto. A suíte prepara os arquivos estáticos do laboratório com seu build já existente antes de executar o D1 local. Nenhum servidor externo ou produção é parte dessa execução.

## Regra permanente para bugs corrigidos

Cada correção deve trazer no mesmo PR um teste de regressão com o cenário
mínimo que reproduz o erro, o comportamento esperado e a evidência de que
falhou antes e passou depois. Prefira relações observáveis no fluxo real;
para regras de nota e frequência, use exemplos sintéticos com resultado
calculado de forma independente. No PR, indique a ocorrência, o arquivo do
teste e a evidência de execução. O revisor verifica que o teste detecta o
defeito, não apenas que roda. A automação não pode avaliar essa qualidade sozinha.

A suíte reprova novos SKIP e TODO no perfil testado. Os dois TODO preexistentes
de OMR, com o mesmo cenário de folha distante nos dois laboratórios, continuam
visíveis e não contam como aprovação. Em um PR, a suíte também reprova a remoção
de arquivos de regressão em relação à base. Mudanças legítimas de inventário
devem ter tratamento explícito, não mover ou excluir o teste silenciosamente.

## DEC61 — validação visual inicial do candidato

O job separado visual-candidato verifica Chromium e WebKit em 390×844 e
1440×900, com 5 superfícies (entrada, login professor, acesso aluno, Avisos
bloqueado, Ateliê), total esperado de 20 capturas. Usa servidor localhost com
arquivos rastreados e respostas sintéticas de sessão não autenticada;
não envia requisições ao backend oficial. Verifica overflow, recursos locais,
erros de execução e solicitações externas inesperadas. Não testa login
real, dados acadêmicos ou telas autenticadas dos módulos nesta etapa.
O job publica PNGs e report.json para inspeção. Não altera o produto.

O manifesto scripts/quality/visual-references.json começa pendente, sem
hashes homologados. O estado PENDING_OWNER_APPROVAL significa zero
comparações visuais aprovadas, mesmo se o smoke test verde. Após homologação
expressa, registrar a origem da aprovação e os 20 SHA-256 de PNGs aprovados
em PR revisado. A comparação é estrita e bloqueia divergências; nenhuma
referência é atualizada automaticamente. Mudanças de ambiente ou aparência
exigem revisão, não aumento de tolerância por conveniência. O artefato da
CI não é por si só uma referência homologada. Conservar as imagens aprovadas
fora de artefatos temporários antes de aprovar hashes.

A suíte integrada também passa a rodar em push na main (quando este workflow
estiver integrado), sem deploy. Os workflows especializados continuam
inalterados. Não é certificação visual integral, nem cobertura quantitativa
de linhas/branches. Diário, Estatísticas, Corretor e Biblioteca autenticados,
jornadas de edição e persistência em navegador e as referências definitivas
continuam pendentes. Os dois TODO históricos do OMR permanecem explícitos.

A execução DEC61 #49537508214 bloqueou antes dos testes: o evento trouxe a
base histórica 196e7d0, mas o merge sintético b51c5a2 tinha pai 91ce01a
(main atual). O portão agora exige HEAD igual ao SHA do evento, segundo pai
igual ao PR HEAD, primeiro pai igual a origin/main e base informada pelo evento
ancestral desse primeiro pai. A retenção de regressões usa o primeiro pai real.
Se main avançar durante o checkout, a execução falha em vez de certificar base antiga.

## DEC63 — cobertura funcional e evidência diagnóstica

O runner preserva LCOV bruto e coverage-report.json como artefato do SHA
combinado. A medição estrita permanece obrigatória e reprova registros
repetidos cujas identidades não sejam verificáveis. A CI #49539690072
comprovou que o reporter Node emite, para um mesmo caminho, variantes com
quantidades distintas de ramos (por exemplo definition.mjs: 116 e 1 em uma
execução anterior). Não somar esses ramos como se fossem únicos.

O diagnóstico adicional une exclusivamente linhas DA por caminho e número
na mesma árvore e informa todos os arquivos rastreados medidos e não medidos.
Para ramos, expõe contagens por observação, sem equivalência a cobertura
única; em domínios com registros repetidos, branchUnique é nulo. Inclui
medições de grupos reprovados com rótulo DIAGNOSTIC_ONLY, sem enfraquecer o
gate estrito, sem excluir arquivos para aumentar percentuais.

Jornadas DEC63: agenda/calendário/chamada/histórico; avaliação/nota/relatório;
avisos/recibos/relatório; critérios públicos DF/GO/EJA; configurações de
Festival e Mostra inativas. A jornada de calendário reproduziu ReferenceError
no retorno da variável ocorrencias; correção mantém a chave da API. A CI
especializada validou as cinco jornadas no HEAD 7252eba, 36/36 testes e 1/1
integração D1 local. O guard E303 ainda bloqueia alterações no diretório
stats-worker, inclusive testes novos. Não mudar o guard nem autorizar
publicação enquanto o conflito de escopo não for deliberado.

## DEC64-A — fronteiras, evidência e continuidade

Checkpoint imutável por SHA: correção de calendário 164e787753b2407b65ad3189c7fd1c21ac61aa29;
CI especializada 49539689973 (falha antes em 49539519915; 33/33 e D1 local depois).
Nenhuma nova alteração em stats-worker, auth-worker, assessments-service,
corretor/v2, laboratorio ou caminhos fixados E303 nesta decisão. Não reverter
a correção, não modificar o guard, não promover à produção.

A CI 49540742968 (candidato 27b11878cbefd2350fd98fa90794c3fde598cd52)
registrou 768 aprovações, 8 falhas de guards, 2 TODO históricos; visual e
Worker passaram; LCOV estrito reprovou Biblioteca e D1 por identidade de ramos.
O artefato 16880720327 preserva as medições. O novo relatório sourceCoverage
liga fontes rastreadas ao blob do índice e SHA-256, valida limites de linhas,
separa instrumentado/exercitado/não instrumentado/inválido, conserva cada
observação de ramos e não calcula percentual único quando a identidade é
ambígua. Não altera nem dispensa a validação estrita anterior.

Workflow funcional independente: Chromium em 390 e 1440, servidor localhost,
sessão e Turnstile sintéticos, Worker real e SQLite em memória para Diário,
Avisos e regra acadêmica. Ficha inicial de aluno é fixture, não prova de Auth
nem da consulta real protegida pelo Turnstile. HTML inline medido por ranges
Chromium associados ao texto exato e hash do documento; métrica de unidades
UTF-16 não brancas, não LCOV linha/ramificação. Exportação XLSX, Corretor,
campanhas nativas e referências visuais não são exercitados nem modificados.

Banco de Questões: árvore main 91ce01ac7b7c78fe3683166d56305f57ffb8eddf
sem caminhos próprios do módulo. Dossiês #170 e #235; PRs de prova #198,
#199, #221, #222, #223, #224 fechados sem merge. Fontes identificadas somente
nesses candidatos históricos: plataforma/salta-questoes, questoes-service,
testes de PDF/DOCX, versões e prévia A4. Não integram a cobertura do PR #234;
nenhuma reconstrução, reabertura ou importação. #235 registra Q2.2 bloqueada.

## DEC65-A — duas unidades rastreáveis, sem separar o PR

**QUALITY:** alterações em scripts/quality, workflows próprios e este documento.
Inclui LCOV nativo, evidência de fonte, normalização de URLs exclusivamente
nos dados de cobertura V8, conversão c8 10.1.3 e regressão de imports com
e sem query. O LCOV canônico usa ranges V8 e inventário Istanbul; não é
diretamente comparável ao percentual do reporter Node. Guard estrito
continua aplicado ao relatório canônico; a fonte original é preservada,
cada registro nativo é validado, nenhum arquivo originalmente medido
pode desaparecer e os ramos são conferidos com o inventário de locais.
Arquivos não instrumentados continuam explícitos. Cobertura de workerd
isolado não é presumida. Resultados de grupos reprovados são diagnósticos.

**STATS:** commits 396590abcc5eedd29928eaf6d5769193b1bbee05 (jornadas),
164e787753b2407b65ad3189c7fd1c21ac61aa29 (correção calendário),
ff0a62a3bbc85b149740192f06f10f795df503ad e
7252eba39f3b0bdab68f7271c254c482f8bd83bc (comunicação/eventos).
Os arquivos stats-worker/worker.js, stats-worker/tests/dec63-academic-journeys.test.mjs
e stats-worker/tests/dec63-portal-comms-journeys.test.mjs ficam intocados.
Evidência cinco jornadas: CI 49540143024; evidência de calendário:
CI 49539689973; evidência browser da DEC64-A: 49542498124.
E303: oito falhas institucionais no candidato ba37287328d7367df35aeea2c3b31aab6763cfb8,
CI 49542498113; nenhuma tentativa de modificar guard ou caminhos protegidos.
Nenhum merge, deploy, branch ou PR adicional. Separação exclusivamente conceitual.

## DEC66-A — baseline canônica auditável

Artefato 16882665830, CI 49544481157, candidato ad18365987b1e97a7cf919c3324dc2fd5452c8b2,
árvore 70a7796bd087ce7da1f722039b741d966868db61, Node 24.22.3.
785 testes: 775 PASS, 8 FAIL E303, 2 TODO OMR. Sem falha de contabilização.
95/173 fontes instrumentadas, 78 não instrumentadas. c8 consolidado: 11765/15245
linhas, 7005/8507 ramos; 23739 entradas BRDA conferidas em nove relatórios.
Nenhuma divergência de identificadores, contagens ou duplicação de localização
no combinado. A baseline anterior Node não possui ramos únicos para seis
domínios; não comparar os percentuais como ganho funcional.

| Domínio | Linhas c8 | Ramos c8 | Arquivos medidos/total |
| --- | ---: | ---: | ---: |
| Biblioteca/Avaliações | 1281/1437 | 978/1192 | 17/26 |
| Corretor/PDF | 4834/5206 | 3330/3849 | 42/47 |
| Laboratórios OMR | 1891/2207 | 948/1095 | 19/34 |
| Portal/Ateliê | 1257/1496 | 781/999 | 8/16 |
| Ferramentas | 626/845 | 317/363 | 2/41 |
| QUALITY | 451/607 | 254/285 | 5/7 |
| Auth | 128/272 | 36/49 | 1/1 |
| Diário/Stats | 1297/3175 | 361/675 | 1/1 |

Matriz de escopo: Corretor, Auth, Stats, assessments-service, laboratórios
e demais pins E303 congelados; cobertura somente por execução de testes
existentes e jornadas externas autorizadas. Não modificar essas fontes.
Sem homologação óptica física, autenticação real, consulta pública com
Turnstile real, exportação XLSX real, Banco de Questões ausente da árvore
integrada, nem workerd isolado medido pelo Node. CSS não é JS executável.
Inline: inventário de HTML rastreado; união de intervalos por hash e posição;
arquivos sem instrumentação não recebem 100% ou zero presumido. O módulo
de relatórios públicos legado e o Diário possuem conjuntos de dados
distintos; a fixture compartilhada testa as interfaces existentes sem
afirmar sincronização automática. Unidade STATS preservada, oito falhas
institucionais não são alvo de correção. QUALITY em preparação para auditoria.

### Dependências e funções
Manifesto/lock de instrumentação em scripts/quality/instrumentation,
resolução gerada na CI 49550805770, c8 10.1.3, Playwright 1.65.1,
Node 24.22.3; instalação por npm ci em área temporária. Lock copiado
aos artefatos de cobertura e navegador. Não se altera referência visual.
A baseline Istanbul do artefato 16882665830 registra 997/1176 funções
instrumentadas exercitadas: Biblioteca 139/153, Corretor 435/478,
laboratórios 127/141, Portal 160/184, ferramentas 48/77, QUALITY 27/30,
Auth 8/17, Diário/Stats 53/96. A matriz de funções por fonte contém
posição e hits e identifica fontes indisponíveis; não inclui funções não
instrumentadas no denominador. Na primeira rodada de navegador, a própria
consulta de avisos registrou o acesso: o teste duplicava esse registro
na preparação. Corrigida exclusivamente a fixture, sem alterar o Worker.

### Convenção de coordenadas c8
O artefato original 16882665830 contém 1215 localizações iniciadas na coluna
-1 (limite anterior da linha); nenhuma coluna negativa de término. A
validação inicial da DEC66-A rejeitou indevidamente essa representação
na CI 49550805666. O verificador preserva o valor emitido, aceita -1
somente como início após a primeira linha, rejeita -2, mantém a distinção
da coluna zero e verifica a identidade BRDA, hits e localizações repetidas.
A jornada de relatórios ampliada e o lock foram validados na CI funcional
49551224791, dois tamanhos, sem falhas. Sem alteração de produto.


## 16/12/2026 — delimitação da entrega QUALITY

O proprietário determinou concluir a suíte global antes da entrega funcional do Diário. A unidade DEC63/STATS completa permanece preservada na referência histórica `archive/diario-dec63-quality-234-20261216`, commit `1696eb55cbda4a7333bd21ba1aab297b36481866`. A correção de calendário e os dois arquivos de testes adicionais, com cinco cenários, serão retomados juntos na fase do Diário; não foram publicados nem descartados. A versão de produto da main permanece intocada nesta entrega. Todos os testes já presentes na main, verificadores de integridade e contraprovas permanecem obrigatórios; nenhuma falha é tratada como aprovação, nenhum teste existente é removido ou desativado. A nova suíte, jornadas de navegador e verificações especializadas permanecem no candidato QUALITY. Eventuais falhas reais deste novo escopo devem ser investigadas antes da integração. A referência visual homologada de 20 capturas permanece estrita. Não há autorização para merge ou deploy antes da CI integral e das auditorias aplicáveis no mesmo SHA.

## 16/12/2026 — medição direta da fonte do Diário (DEC67)

A CI 49787827911 registrou 23 testes aprovados no domínio Diário, mas nenhum arquivo de produto medido pelo V8. A fixture D04 carrega uma cópia do Worker por URL data:, distinta de um import do arquivo rastreado. A nova regressão importa o Worker real diretamente, usa apenas o banco sintético da fixture e verifica o período bimestral e os horários cadastrados. O classificador atribui o arquivo novo uma única vez ao grupo Diário e mantém todos os arquivos existentes. A execução focal local em Node 24.24.0 aprovou nove testes (dois da fonte real e sete do orquestrador); LCOV bruto identificou worker.js, 377/3175 linhas e 25/100 ramos nesse ensaio focal. Uma expectativa deliberadamente errada reprovou o teste local (exit 1), e a contraprova foi descartada. As execuções via data: continuam fora da medição direta; os números focais não representam a cobertura integral. Os verificadores, o normalizador de cobertura, as jornadas de navegador e a referência visual não foram modificados. A falha observada na jornada de frequência da versão publicada permanece aberta; a correção DEC63 está preservada e não faz parte deste candidato. A integração segue condicionada à CI e às auditorias aplicáveis do mesmo SHA.

## 16/12/2026 — correção pontual de frequência autorizada (DEC68)

Após o bloqueio da jornada de navegador 49791843899, o proprietário autorizou incluir somente a correção de frequência no PR #234, preservando todas as demais alterações DEC63 para a fase do Diário. A alteração funcional restringe-se ao retorno da lista de ocorrências já calculada e ordenada; o contrato permanece a chave `ocorrencias`. O arquivo corresponde integralmente à correção preservada em 1696eb55. Acrescentada uma regressão independente à suíte QUALITY, com duas aulas sintéticas e verificação de que a leitura não grava registros. Antes: 2 PASS e 1 FAIL (ReferenceError, saída 1). Depois: 10 PASS, 0 FAIL no ensaio focal. Não foram alterados os verificadores de integridade, as referências técnicas/visuais, a autenticação, os workflows ou os testes preexistentes. A revisão técnica formal da alteração de fonte protegida continua obrigatória e o merge/deploy permanece condicionado à CI completa e às auditorias aplicáveis da mesma revisão. A alteração não constitui aprovação de uma referência técnica, nem dispensa nenhum controle.

## DEC77-A — manutenção versionada E303 no PR #234

[Regra aprovada pelo proprietário](https://github.com/d4nny3l/portal-do-aluno/issues/233#issuecomment-7771477151). A correção DEC68 em a7770d92bf7d374f5f48cbd4481e6f5bb9b79eb0 devolve a lista já ordenada em `ocorrencias`. A [CI anterior](https://github.com/d4nny3l/portal-do-aluno/actions/runs/49792379303) falhou na integridade e no login móvel.

1. Conferir a justificativa, a autorização e o diff contra a publicação `ee047bfe506ce3830199574765b743400b47e245`. Manter a árvore histórica, os pais, o verificador arquivado, a matriz e a trilha nominal do PR #180. Registrar em código cada transição por caminho, modo e par de blobs fixos. Não derivar o valor esperado do checkout atual nem aceitar as duas versões como alternativas.
2. Comparar a árvore protegida completa com a referência revisada. Nesta revisão só há duas transições, ambas em modo 100644. O Worker muda de `b313daa6e73f91039f308ac44ec31222680eb195` para `deef12b71ec7bd67fb4f4eddaa466229f637df2c`. O teste protected-sources.test.mjs muda de `dcb01eef6979edcf1ed414b414c3262a3563c153` para `7e3a0abaa2d32bf6f5b9b79f851df9c8fbfba466` para desfazer em memória somente a edição exata antes de comparar todos os bytes antigos. O teste DEC77-A reconstrói a edição no sentido direto e fixa SHA-256 do Worker e do verificador.
3. Para o visual, preservar a referência anterior no [manifesto de origem](https://github.com/d4nny3l/portal-do-aluno/blob/a7770d92bf7d374f5f48cbd4481e6f5bb9b79eb0/scripts/quality/visual-references.json). Dannyel Moisés homologou B em 16/12/2026 para chromium-390-professor-login. PNG A `16e738021d9d0f0226721e7d2e658ee873b179f15073fe693d03a4ed7ab99eb6`, B `c97a79dc02f40706d3938c41db7a66b68eec1b8c94cf0ef9417b4240f49ecdf9` (artefato 16997231345). Conferir as 19 restantes pelo resumo do inventário anterior e exigir 20 comparações exatas na CI.
4. Executar `node --test scripts/quality/dec77a.test.mjs plataforma/tests/e303-published-lineage.test.mjs corretor/v2/scan-safe/tests/protected-sources.test.mjs scripts/quality/diario-source.test.mjs`, os perfis historico e integrada e as jornadas de navegador. Verificar rejeição de mutações locais, no índice e em commits descartáveis, modos e arquivos extras. Nunca regenerar referências automaticamente.
5. Registrar no PR a revisão, base real, árvore combinada, execuções, artefatos, falhas e pareceres independentes técnico e visual sobre a mesma revisão antes da integração. Mudou a revisão ou a base, revalidar. A autorização de manutenção não substitui os pareceres. Para desfazer a manutenção, reverter também DEC68 no mesmo candidato de reversão e repetir os controles. Reverter apenas as referências volta a bloquear a correção.
