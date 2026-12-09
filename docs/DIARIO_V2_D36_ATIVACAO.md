# Diário V2 · pré-condições de integração D36

Plano para revisão, **não** ordem de ativação. O [PR #226](https://github.com/d4nny3l/portal-do-aluno/pull/226) não altera a Área do Professor publicada, o Stats Worker ou a Cloudflare. A [diretriz D36](https://github.com/d4nny3l/portal-do-aluno/issues/145) começa com lista oficial colada pelo professor e comparação com o cadastro provisório. Não depende de consulta ao SIAP. A integração real não pode usar ordem, nome nem matrícula externa como identidade; a confirmação humana preserva ID e histórico.

## Evidência da linha de produção

Inspeção apenas da árvore versionada `c6dd566b30c7dbd2e841b0cdf5dca60d7f18ef23`; não é inspeção de dados ou configuração remota.

- [Auth `/session`](https://github.com/d4nny3l/portal-do-aluno/blob/c6dd566b30c7dbd2e841b0cdf5dca60d7f18ef23/auth-worker/worker.js#L105-L125) confirma sessão e devolve usuário. Não comprova, por si só, autorização D36 em um espaço, instituição, turma, componente e ação. O [adaptador legado no Stats](https://github.com/d4nny3l/portal-do-aluno/blob/c6dd566b30c7dbd2e841b0cdf5dca60d7f18ef23/stats-worker/worker.js#L69-L90) reduz essa resposta a um booleano.
- [Diário legado](https://github.com/d4nny3l/portal-do-aluno/blob/c6dd566b30c7dbd2e841b0cdf5dca60d7f18ef23/stats-worker/worker.js#L2325-L2336) inicializa esquema na entrada do módulo; [a lista](https://github.com/d4nny3l/portal-do-aluno/blob/c6dd566b30c7dbd2e841b0cdf5dca60d7f18ef23/stats-worker/worker.js#L2693-L2699) retorna o cadastro ativo filtrado pelo ID de turma, mas não retorna revisão nem estabelece a autoridade D36. Não usar essa rota como fonte ou fallback.
- [CI sintético](https://github.com/d4nny3l/portal-do-aluno/actions/runs/48382108522) cobre prévia, isolamento de contexto e persistência no SQLite local; o ensaio Auth/D1 usa sessão e grants fictícios. O contrato de confirmação de nome **não** cria alunos, transfere, corrige homônimos nem aplica ausências. Nenhuma migração ou trabalho real está verificado.

## Aceite para a passagem ao responsável pela Cloudflare

1. Identificar o registro autorizado de conta, sessão, instituição, espaço, turma, componente e ação. Apontar a fonte dos vínculos, IDs estáveis e revisão, inclusive como expiraram, foram revogados ou mudaram. Sem fonte verificada, parar aqui; não substituí-la pela sessão booleana, pelo ID da URL ou pela tabela de teste.
2. Em ambiente isolado com dados fictícios, comparar autorização de leitura e gravação. Comprovar que uma sessão sem concessão ou com outro componente não pode ler nomes, que a prévia não escreve e que revogação, revisão obsoleta e colagem inválida não geram gravações parciais. Na confirmação, provar atualização nominal, recibo repetível e preservação dos vínculos e valores acadêmicos. Confirmar na mesma versão com CI e auditorias independentes. Não conectar à tela um botão de confirmação se a garantia de autorização e persistência ainda for apenas de teste.
3. Para execução futura, separar **prévia somente leitura** de **confirmação com escrita**. Validar retorno ao fluxo legado sem perder recibos ou editar notas. Se o recorte exigir alteração da árvore protegida do Worker, seguir a sucessão E3; não afrouxar o guardião. Nenhum deploy, migração, criação de bindings ou acesso a dados reais neste PR. O workflow de deploy do Stats é manual e não faz parte do aceite sintético.

**Estado:** falta comprovar o item 1 e testar o fluxo integrado sob esse contrato. Ainda não há versão para ativar nem payload para executar na Cloudflare.
