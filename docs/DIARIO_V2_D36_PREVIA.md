# Diário V2 · prévia D36, sem ligação ao portal

O recorte estende o núcleo de prévia D36 do [PR #226](https://github.com/d4nny3l/portal-do-aluno/pull/226). Não altera a ficha existente nem substitui o cadastro em lote, e não grava, transporta, vincula, reordena ou remove estudantes. Os dados de ensaio são sintéticos e só são servidos em loopback ao executar o teste.

## Por que não ligar à entrada atual

Na base `f2ad88e52bbbad3fa9ca9bd47f13598006464c86`, `plataforma/diario-teste.html` usa `GET /diario/alunos?turma=…`. O Worker autentica a sessão, mas a consulta do cadastro não vincula a turma à conta docente e à instituição no servidor. O retorno contém só `id`, `class_id`, `name` e `sort_order`, sem vínculo institucional, revisão ou matrícula externa. O manipulador passa pela inicialização do esquema antes da consulta; o método HTTP GET, sozinho, não prova ausência de escrita na base. O mapa institucional de frequência D-04 é separado e não autoriza inferir escopo para esse cadastro.

## Contrato para ligação futura

1. Entregar ao professor autorizado apenas a lista mínima da instituição/turma confirmadas pelo servidor, sem inicialização de esquema, com revisão opaca, identidade interna estável e, quando autorizado, matrícula externa separada. A referência de contexto de sessão do componente não é token, segredo ou verificação de autorização. Não conferir permissão usando apenas DOM, ID de turma, ordenação ou valor fornecido pelo cliente.
2. A entrada real deve montar o painel em uma raiz dedicada do fluxo de estudantes, sem botão fictício. A cada troca de contexto, antes de iniciar o carregamento, chamar `painel.mudarContexto(escopo)` e reservar o callback retornado para aquela resposta. Em logout, navegação para fora ou revogação, chamar `painel.esquecer()`. Respostas antigas, inclusive A→B→A, não reabrem a prévia nem apagam o conteúdo novo. Uma entrega válida só é consumida uma vez, preservando a colagem em curso em caso de repetição.
3. Cobrir em ensaio separado: a rota real autenticada; autorização e isolamento no servidor; consulta sem escrita; sessão revogada/tardia; conteúdo e foco no desktop e no celular; fluxo de decisão humana e idempotência da futura confirmação. O recorte atual não inclui confirmação nem simula salvamento.

## Verificação

```sh
node --test plataforma/tests/diario-v2-{conciliacao,previa}.test.mjs
node scripts/verify-diario-v2-previa-browser.cjs
```

O segundo comando requer Playwright com Chromium local. Pode-se informar `D36_BROWSER_PACKAGES` apontando para o diretório `node_modules` de uma instalação isolada. Opcionalmente, usar `D36_BROWSER_ENGINES=chromium,webkit` para instalar e rodar nos dois motores disponíveis, ou `D36_USE_PACKAGED_CHROMIUM=1` em ambientes que optem pelo binário `@sparticuz/chromium`. O ensaio não instala dependências nem incorpora fixtures ao portal. O CSS usa o escopo e os tokens cromáticos aprovados do Ateliê, painel com raio 14, controles com raio 11, texto além da cor e foco explícito. A tipografia usa o SaltaInter quando disponível no produto; o ensaio isolado não declara homologação da fonte.
