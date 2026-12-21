# DEC82 — Identidade e acesso na própria SALTA

O piloto usa o formulário existente e o mesmo cookie HttpOnly para o Professor e o Banco. Não se cria outro site, Worker ou banco. Esta revisão implementa a política e a testa na suíte. O código publicado continua inativo para o Banco.

## Fronteiras de confiança

O módulo `questoes-service/authenticated-catalog/app/professor-access.mjs` recebe o Auth nativo e sua configuração no servidor. O chamador escolhe a operação por rota interna fixa. Nenhum campo enviado pelo navegador pode selecionar a autoridade. A API do catálogo continua exigindo professor, concessão vigente, instituição, turma, período e propriedade por operação.

| Consumidor | Autoridade | Regra |
|---|---|---|
| Formulário do Professor, sessão e saída | professor | Preserva o fluxo legado e reconhece o piloto habilitado. |
| Serviço do Banco | questions | Aceita exclusivamente as duas identidades sintéticas autorizadas. A terceira recebe 403. |
| Diário, administração e demais módulos | Auth original | A consulta original desconhece sessões do piloto. Nunca ligar o consumidor ao método professor. |

O adaptador usa a classe e o vínculo SESSIONS existentes. Uma chave de particionamento por revisão separa a pesquisa de sessões do piloto da pesquisa administrativa. Não há segundo cookie. A saída encerra a sessão nas pesquisas vigentes. Desligar o piloto nega o acesso. Usar sempre uma revisão nova e crescente ao reativar, trocar credenciais ou retirar uma identidade, para não recuperar sessões anteriores. As concessões do catálogo são reavaliadas a cada operação.

## Condições para instalação

1. A alteração dos pontos de entrada protegidos do Auth e do Stats exige manutenção auditada conforme a [decisão da issue 233](https://github.com/d4nny3l/portal-do-aluno/issues/233#issuecomment-7771477151). Preservar os objetos históricos, demonstrar o delta autorizado e testar a rejeição de modificações adicionais. Não substituir o ponto de entrada por outro fora do controle de integridade.
2. No Stats, separar a consulta do Professor da usada por todos os consumidores administrativos. Conectar o Banco ao mesmo host de autenticação e limitar a origem e os métodos. Em falha de sessão entre sites, manter o Banco indisponível. Restringir a navegação do piloto e a montagem do Banco a partir da decisão do servidor. Ocultar cartões sozinho é insuficiente.
3. Definir persistência compatível com a SALTA existente antes de gravar qualquer dado. Não aplicar o SQL de laboratório nas bases nativas. Não usar o D1 e o Turnstile da proposta retirada. Processamento do acervo privado suspenso.
4. Configurar somente após revisão as três credenciais sintéticas distintas como segredos, sem expô-las em logs, arquivos ou mensagens. Piloto desligado por padrão. Validar no fluxo publicado os dois professores na mesma turma, a conta sem permissão, a recusa ao administrador comum, isolamento, revogação, expiração e saída. Conferir os módulos reais sem consultar registros acadêmicos.
5. Exigir CI, auditorias técnica e visual da mesma revisão e autorização aplicável. Não há autorização de liberação por resultado do laboratório.

Os testes em `app/tests/access.integration.test.mjs` executam os manipuladores reais do Stats e do Auth em Miniflare com desafio simulado. Os testes de autorização de rascunhos e as jornadas nativas também usam o adaptador. Nenhum deles prova sessão real no navegador da SALTA publicada.
