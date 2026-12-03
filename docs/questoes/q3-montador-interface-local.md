# SALTA Questões Q3-A2: rascunho na prévia local

Extensão local verificável do catálogo Q2-B, apenas dados sintéticos e loopback `127.0.0.1`. A fixture usa SQLite nativo, migrações Q1, Q2-M e Q3-A1 e um docente sintético distinto por sessão de cookie local. Não é a autenticação real da SALTA; o navegador não escolhe identidade/escopo e não há link ou rota no portal.

1. Busque no catálogo, selecione questões oficiais e crie/retome o **Rascunho de avaliação**. Adicione a seleção e aguarde o recibo; só as referências efetivamente confirmadas são retiradas da seleção. Revisões retiradas/recolhidas não são substituídas. A prévia exibe título textual permitido e a referência da revisão, nunca bytes, gabarito ou fonte privada.
2. Nomeie, ordene com **Subir/Descer**, remova e pontue de forma compartilhada ou individual. Título em NFC; vírgula decimal aceita até três casas em pontos e o servidor recebe milésimos inteiros. Voltar de individual a compartilhada exige informar o valor comum; não copia a pontuação de outro item. Não há arraste obrigatório. O campo é salvo automaticamente ao confirmar/sair dele, e as ações enviam mutações imediatamente. **Desfazer/Refazer** geram novas revisões e recibos no SQLite. Texto, ícone, foco visível e ordem continuam úteis sem cor e no celular.
3. **Salvo** só aparece quando o recibo do mesmo request, operação, ID e próxima revisão coincide com a resposta. Perder a resposta mantém o pedido e a edição local em memória: **Tentar a mesma gravação** repete o mesmo request. Mudança de catálogo/CAS preserva a seleção e exige descarte/recarregamento explícito, sem tentativa silenciosa. Uma intenção ainda sem confirmação não é persistida no navegador; há aviso ao tentar sair enquanto ela estiver pendente.
4. A recarga retoma **somente** o ID lembrado na mesma sessão, revalidado com o repositório. Não escolhe o primeiro rascunho de uma lista nem restaura a partir de títulos locais. Armazenamento da aba contém somente refs de seleção e marca opaca+ID do rascunho; nada de título, pontuação, enunciado, conteúdo, credencial ou recibos. Quando a perda de acesso é observada, o conteúdo e essas referências são removidos. A fixture em memória mantém estado enquanto o processo existe; não preserva a demonstração ao reiniciar o servidor.

A recuperação física em arquivo isolado é exercitada pela suíte Q3-A1 no runner gravável; não equivale a recuperação de produção/crash/backup. O workflow exclusivo deste PR só testa o HEAD exato; não publica nada. Antes de piloto real ainda faltam identidade/autorização reais, custódia de mídia, edição/autoria e montagem avançadas, versionamento e recibo nativo da biblioteca existente, Corretor, PDF/DOCX/cartões e homologação visual/print. Nenhuma tela falsa para períodos não implementados.

```sh
node questoes-service/tests/fixtures/q2-catalog-loopback.mjs
node --test questoes-service/tests/q3-draft-repository.test.mjs questoes-service/tests/q2-catalog-loopback.test.mjs
node --test questoes-service/tests/q2-catalog-browser.spec.mjs
```

Node 24. Playwright compatível e Chromium/WebKit pré-instalados no ambiente de teste; a CI fixa Playwright 1.62.1 num diretório descartável do runner. `SALTA_Q2_SCREENSHOTS` aponta opcionalmente a um diretório de capturas sintéticas criado pelo operador/CI. Browser local read-only pode falhar antes de abrir o perfil; considerar apenas execução real comprovada na CI.
