# SALTA Questões Q3-D2: prévia lógica A/B/C na interface local

Continuação da mesma prévia do rascunho misto: dados 100% sintéticos, Node/SQLite local na interface loopback `127.0.0.1`, mesma sessão docente de teste. Não há rota pública, usuária/o real, provas, PDFs, publicação, Corretor/OMR, Acervo, versão aplicada ou novo armazenamento.

1. Monte e confirme o rascunho; a área **Prévia lógica das versões** exige semente e estratégia explícita de cada letra (manter ordem, embaralhar questões, alternativas ou ambas). **Simular versões** consulta a função real de layout lógico com a revisão confirmada, IDs/revisões imutáveis, ordem pedagogicamente validada, pontuação, blocos e travas já reconhecidos pelo motor. Não troca questões por equivalentes, altera o rascunho ou seleciona uma versão para uso.
2. A simulação pronta não abre letra por padrão. Use **Ver versão A/B/C** para conferir a ordem lógica escolhida, papéis oficial/autoral, revisão, pontos e identificadores de alternativas. Só títulos são projetados como cópia segura do escopo autorizado; a revisão do rascunho e publicações são consultadas antes e depois dos títulos. Não há chave/resolução, bytes, links de mídia, notas ou tela de finalização. Ninguém fora do mesmo rascunho e escopo pode usar a fixture.
3. Os estados têm ícone e texto: **Impedimento lógico** significa que os formatos por posição diferem, não que um manifesto físico tenha sido inspecionado; **Manifesto físico ainda não verificado** não aprova layout, Corretor, exportação ou impressão. Repetição/variação limitada é explicada, sem inferir falta de equivalentes no Acervo.
4. Editar configuração, digitar no rascunho/autor, aguardar recibo ou trocar a revisão invalida e retira a prévia antiga. Uma resposta atrasada não restaura a seleção antiga. Se publicação ou versão mudar em outra ação, uma nova abertura da letra faz checagem atualizada e recusa a prévia antiga. Nada de simulação, versão da letra ou solução é gravado no browser ou no banco. Rascunho/seleção/autoria e ordem originais continuam intactos.

Estilo SALTA aprovado e layout responsivo do montador, com controles nativos, descrição completa da estratégia selecionada no próprio painel, foco visível e texto+ícones (não só cor). Resultados atrasados não retomam o foco quando o professor já foi para outro controle. Não há editor avançado de travas nesta etapa; respeitam-se as travas canônicas já previstas no motor. A identidade real de versão e turma, aplicação, edição pré-final avançada, impressão/PDF/DOCX, manifesto físico comum, recibo Corretor e custódia de acervo são gates separados.

```sh
node questoes-service/tests/fixtures/q2-catalog-loopback.mjs
node --test questoes-service/tests/q2-catalog-loopback.test.mjs
node --test questoes-service/tests/q2-catalog-browser.spec.mjs
```

Node 24, SQLite real; Playwright + Chromium e WebKit no ambiente de teste. Workflow isolado testa o HEAD exato, ambos os ensaios físicos em diretório gravável, suíte nativa, HTTP e navegadores reais com capturas sintéticas. Nenhum workflow de produção é alterado. A revisão visual/funcional é separada e não autoriza publicação intermediária.
