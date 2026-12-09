# Diário V2 · contrato de leitura da lista D36

Prova local e sintética, independente de produção e não ligada ao Worker ou ao portal. Complementa o Dossiê Diretor do Diário V2, D08, D31/D32 e D36, a [ordem de arquitetura #145](https://github.com/d4nny3l/portal-do-aluno/issues/145) e a [prévia #226](https://github.com/d4nny3l/portal-do-aluno/pull/226) no candidato `c37afea04d7e0ef0d86815b8aed85b37beae9923`. Não é proposta de migração ou autorização de release.

## Fronteira de autoridade

1. A futura infraestrutura do servidor autentica o pedido em linha, obtém uma conta docente e uma referência **não secreta** do contexto da sessão. A porta `sessaoVerificada` é interna e não é populada de URL, formulário, corpo ou cabeçalhos do cliente. O pedido externo pode indicar o destino, sem conceder acesso a espaço, instituição, turma ou componente. A referência de contexto não é credencial de autenticação.
2. Um único `SELECT` com parâmetros vinculados verifica sessão não revogada e dentro da validade, turma ativa e permissão docente explícita para conta/espaço/instituição/turma/componente/ação. No mesmo snapshot, lê vínculos ativos e junta o estudante pela mesma instituição. Matrícula externa só é projetada quando há uma concessão explícita adicional; nunca é chave interna. Nenhuma posição, histórico, nota, presença ou código SALTA é retornado. Não se inicializa esquema, grava auditoria ou atualiza sessão como efeito da leitura.
3. Uma turma vazia **autorizada** possui revisão e envelope válido. Negação, ausência, falha ou lote inconsistente retornam a mesma resposta indisponível, sem nomes, detalhes internos ou indicação da existência da turma. Não há promessa de igualdade de latência. A revisão opaca pertence ao estado de origem, não é criada pelo navegador. A leitura é de no máximo 501 linhas para detectar o limite de 500 sem devolver uma lista truncada.
4. O consumidor já existente valida o envelope no contexto atual e invalida resposta tardia por geração. Ele não autentica nem concede acesso. Este ensaio não transcreve, confirma ou grava conciliações e não altera identidades.

## O que falta antes de ligar ao produto

- O cadastro legado `GET /diario/alunos` não fornece autoridade por conta/instituição/turma, revisão ou garantia de consulta sem inicialização do esquema. Não serve como fallback e não foi consultado.
- A guarda da linhagem E3 publicada congela toda a árvore `stats-worker/`, inclusive arquivos novos. O ensaio vive em `scripts/diario-v2/` precisamente por não ser código de produção. Qualquer sucessor que necessite tocar a árvore protegida exige fluxo explícito de sucessão; não afrouxar a guarda histórica.
- As tabelas `d36_*` são exclusivamente sintéticas, criadas somente no teste. A consulta é um contrato de sucesso pretendido, não uma garantia de topologia. Antes de ativar, provar fonte e transição para IDs internos estáveis, grants, revogação e revisão no mesmo recorte consistente ou arquitetura equivalente com garantia explícita e validada; não presumir atomicidade entre Auth e Diário separados, impor validade arbitrária ou replicar tokens.
- Homologar a rota própria, autorização por professor/instituição/turma, ausência de efeitos de escrita de toda a cadeia, expiração/revogação após resposta em trânsito, saída sem cache nem logs de conteúdo acadêmico, integração com a prévia e posterior confirmação idempotente. Não se consulta produção para este ensaio.

## Verificar

```sh
node --test scripts/diario-v2/roster-leitura-sintetica.test.mjs plataforma/tests/diario-v2-{conciliacao,previa}.test.mjs
```

Os testes criam dados fictícios em arquivo temporário, fecham o gravador e usam SQLite aberto com `readOnly: true`. Ao final, comparam o arquivo byte a byte. Nenhuma API ou banco externo participa.


## Ensaio de integração Auth/D1 local

`npm ci --prefix assessments-lab` e `node scripts/diario-v2/verify-auth-d1-local.mjs`.
O mesmo cadastro fictício usado nos testes Node é lido em workerd/D1 descartável, sem credenciais nem recursos remotos. O Auth existente verifica e encerra uma sessão sintética criada pelo próprio teste no armazenamento local de sessões. Sem sessão, após logout ou sem concessão, a lista fica indisponível; a leitura autorizada não modifica cadastro nem devolve matrícula sem concessão adicional. Não é teste de login/Turnstile, implementação de vínculo produtivo, gravação acadêmica ou autorização de publicação.
