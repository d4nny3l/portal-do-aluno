# Diário V2 · ensaio durável da confirmação D36 (SQLite local)

Complementa o dossiê D36/D08/D35 e a prova D36 em memória no #226 (`af62c547`, árvore `8678e6d`; base local equivalente `fd81dc0`). Ensaio exclusivamente sintético em arquivo temporário. Não é esquema, interface de API, decisão de arquitetura ou homologação para produção.

## Garantia demonstrada

- A ação exige confirmação explícita e escolhas de ID interno em linhas da prévia guardada pelo servidor. Nenhum nome, matrícula ou estado de prévia vem do pedido de confirmação. Prévia, autorização e recibo são procurados no contexto de conta, sessão, instituição, turma, espaço e componente. Uma concessão para outro espaço ou componente da mesma turma não autoriza confirmar nem recuperar o recibo daquele snapshot. A sessão verificada e a porta síncrona de autorização, somente leitura, são entradas internas de fixture; a confirmação e o replay verificam a autorização dentro da transação.
- Um `BEGIN IMMEDIATE` cobre revisão atual do recorte, nome e matrícula autorizados, alteração exclusivamente nominal, histórico de autoria e recibo. Um erro real do SQLite ao inserir o recibo (trigger exclusivo do teste) reverte as alterações anteriores inclusive após fechar e abrir o arquivo. A prova também cobre disputa de lock por outra conexão. Não é teste de pane física, recuperação de serviços ou failover.
- O mesmo pedido já confirmado recebe o mesmo recibo após reabrir, somente se ainda autorizado no mesmo contexto de sessão; escolhas diferentes conflitam. Outro snapshot de uma revisão obsoleta é rejeitado. Reimportar nomes já atualizados não repete histórico. Outro contexto, sessão revogada ou expirada não recebe resultado.
- IDs internos, código SALTA, matrícula, vínculos, notas, registros de frequência/correções/publicações/vistos, ausentes, demais turmas e instituições ficam intactos. Ambiguidade, linha nova, matrícula conflitante e identidade com vínculo também em outra turma não são aplicadas. Não há ações de inclusão, transferência, mudança de matrícula, resolução de homônimo ou operação conectada.

## Limites e fronteira

O teste cria e apaga as tabelas `prova_*` somente no banco temporário. A criação sintética de snapshot combina a prévia já existente e dados da fixture; **não** implementa persistência/expiração/autorização de criação de snapshots. Antes de integrar, validar proveniência, completude de revisão para todas as mutações da identidade e da turma, retenção de dados e recibos, reenvio após nova sessão, concorrência no armazenamento definitivo, autoridade real e transação entre serviços ou garantia equivalente. Não presumir que as APIs ou D1 ofereçam a mesma interface/garantia. Não consultar o GET legado nem afrouxar o guardião do Worker; nenhuma infraestrutura ou dado real é criado.

```sh
node --test scripts/diario-v2/confirmacao-sqlite-sintetica.test.mjs
```
