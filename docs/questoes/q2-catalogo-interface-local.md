# SALTA Questões Q2-B: prévia funcional local

Recorte experimental de pesquisa do acervo de Matemática. Servidor local de testes na interface **127.0.0.1** e porta efêmera, SQLite em memória com migrações Q1/Q2-M e publicações sintéticas reais. Não abre rota no portal nem é ferramenta autorizada de produção. A página só monta o módulo no endereço de prévia pelo loopback. Não deve ser incluída em futuros artefatos do Pages; esta entrega não altera regras de publicação.

- Busca efetiva por texto/ID, tema/dificuldade combinados, ordenação, navegação anterior/próxima pelos cursores, ficha de enunciado e seleção/remover IDs/revisões. Mudança de catálogo pode reiniciar pesquisa e exibe o motivo. Busca que falha preserva a lista anterior até nova tentativa; perda de sessão elimina estado exibido e referências. Selos/status têm texto e ícones, não só cor.
- No desktop, resultados e seleção em duas colunas. Em largura estreita, empilha e oferece atalho para a seleção. Marca, fonte, base e SVG oficiais do SALTA; CSS local só de composição/estados da tela; cores e foco das ações copiam a semântica existente de `plataforma/salta-visual/corretor.css` (primária azul, secundária contornada, desabilitada neutra, foco visível). O shell real possui links fixos a outros módulos e por isso não é montado na prévia. Não usamos CSS de galeria nem alteramos tokens oficiais.
- Seleção não é um rascunho de prova: persiste somente no `sessionStorage` daquela aba/sessão sintética, só uma marca opaca de sessão e até 15 referências `id@revision`, sem enunciados, resultado, gabarito, token de acesso ou bytes. A volta da aba por recarga reconsulta as referências antes de reconstruir rótulos; revisão que deixou de existir fica indisponível sem trocar por outra.
- O servidor de teste só aceita arquivos de uma lista explícita, Host/Origin locais, sessão HttpOnly e consultas sintéticas de escopo fixado no servidor; a jornada não integra a autenticação real nem deixa o navegador escolher papel ou escopo. A ficha projeta apenas texto, ID, título e revisão, sem links/bytes de mídia, chaves, resoluções ou dados reais. Não há pasta de upload, armazenamento de servidor, favoritos, histórico, editor, montador, autosave, exportação ou integração com o Corretor. O futuro piloto depende de autorização real, serviço privado de mídia e fluxo real de composição/impressão homologados separadamente.

## Executar

```sh
node questoes-service/tests/fixtures/q2-catalog-loopback.mjs
node --test questoes-service/tests/q2-catalog-loopback.test.mjs
node --test questoes-service/tests/q2-catalog-browser.spec.mjs
```

Node 24 e SQLite nativo. O segundo comando exercita HTTP de verdade e os arquivos reais de identidade. O último usa Playwright já disponível, com Chromium e WebKit instalados no ambiente de teste e perfil gravável. Só para uma execução de diagnóstico, `SALTA_BROWSERS=chromium` permite selecionar um motor e `SALTA_CHROMIUM_PATH` sobrescreve apenas seu caminho. `SALTA_Q2_SCREENSHOTS` aceita um diretório de artefatos já criado (opcional, apenas dados sintéticos). No host de autoria, Playwright 1.62.1 não iniciou por filesystem somente leitura no diretório dos perfis; não há aprovação visual nem captura atestada aqui. A suíte de navegador precisa passar em ambos os motores e ser revista visualmente antes de usar como base de experiência de produto.
