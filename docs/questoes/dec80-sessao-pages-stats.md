# DEC80-A — Sessão única do Professor e Banco de Questões

Proposta de arquitetura e primeiro ensaio isolado. Base `0f7da9c863afc656f992660fbf4d32adeb4c0bec`. Sem autorização de ativação.

## Decisão proposta

Manter o formulário e o encerramento de sessão existentes no Professor. O navegador continua falando com o host do Stats, que já atende o login. Para o Banco, reservar uma rota distinta nesse mesmo host, com um serviço privado de Questões separado e desligável. O Auth continua responsável pela identidade. Questões continua responsável por papel, instituição, turma, período e propriedade de cada rascunho. A página jamais deve ler o cookie, obter uma credencial alternativa ou armazenar uma cópia da sessão.

## Por que o ensaio anterior não basta

- `plataforma/professor.html` chama o Stats com credenciais do navegador. `auth-worker/worker.js` emite um cookie restrito ao host, HttpOnly, Secure e particionado. A sessão usada no portal não deve ser presumida em outro host ou contexto de navegação.
- `plataforma/salta-questoes/app/bootstrap.mjs` usa uma URL relativa e credenciais da própria origem. A DEC79 executou o formulário e o serviço numa única origem HTTPS local. Em Pages, a URL relativa não chega ao Stats.
- `stats-worker/worker.js` trata OPTIONS antes do roteamento e sua política geral não inclui o cabeçalho de continuidade do Banco. `stats-worker/wrangler.toml` liga o Auth, sem conexão privada com Questões. Nenhum desses arquivos é modificado aqui.
- `questoes-service/authenticated-catalog/app/worker.mjs` exige a mesma origem. Manter essa política na interface atual. A futura fronteira entre origens precisa de contrato independente, sem forjar a origem recebida nem liberar CORS globalmente.
- O Auth compara o usuário com uma única identidade configurada. Uma conta compartilhada não permite provar isolamento pessoal. Antes do piloto com mais de um docente, demonstrar identidades distintas emitidas pelo Auth e seus vínculos no catálogo. O identificador apresentado pelo cliente não prova identidade.

## Etapas e responsabilidades

| Etapa | Responsável | Condição de aceite |
|---|---|---|
| DEC80-A | Arquitetura e executor | Demonstrar em HTTPS local as regras mínimas de transporte de leitura e a recusa sem sessão. |
| P01 | Executor de integração | Em duas origens de homologação, testar o login único, consulta autorizada, recarga, encerramento e revogação no fluxo do Stats e Auth. Testar a indisponibilidade de cookies entre sites. Bloquear o Banco sem prejudicar o Professor. |
| P02 e P03 | Auditor técnico | Usar dois docentes sintéticos distintos, duas instituições, turmas e períodos. Comprovar acesso ao próprio escopo e recusa fora dele, inclusive entre rascunhos. Conferir perda de permissão durante a edição e limpeza após sair. |
| P04 | Custodiante e proprietário | Documentar procedência e direitos do acervo, retenção, privacidade, backup e recuperação antes de utilizar dados reais. |
| P05 | Proprietário | Deliberar sobre ativação somente após homologação técnica, visual e operacional na mesma revisão. |

## Contrato para o próximo ensaio

O servidor deve reconhecer apenas a origem exata autorizada para aquele ambiente. Origem não identifica um caminho dentro de Pages. Considerar todos os aplicativos que compartilham o host na análise de confiança. Não confiar só em CORS. Validar métodos, rotas, contexto, sessão e concessões por operação. Não habilitar escrita neste recorte. Uma futura escrita exige validação própria de origem, proteção contra requisições indevidas, confirmação e idempotência.

O acesso começa desativado. O serviço deve poder ser desativado sem derrubar login, Diário, Corretor ou Stats. Preservar E303 e exigir revisão específica de qualquer mudança nos componentes protegidos. Em caso de erro do serviço, impedir novas operações sem apagar silenciosamente edição pendente. Em caso de saída ou revogação confirmada, limpar o contexto privado. Excluir credenciais, dados acadêmicos e corpos de requisição das evidências.

## Evidência e limites

Os testes `two-origin*` estão em `questoes-service/authenticated-catalog/app/tests/`. O laboratório usa endereços de loopback distintos e certificados descartáveis. Não importa o serviço publicado, não cria sessão e não contém acesso remoto. O caso de navegador usa a política CORS nativa e exige GET 401, OPTIONS 204 e GET 401. O identificador sintético do teste não concede acesso. Os testes Node verificam desativação, restrições de origem, método e cabeçalhos. A prova positiva de sessão entre origens permanece em P01. Não há alteração de infraestrutura. A reversão é a remoção destes testes e deste documento.
