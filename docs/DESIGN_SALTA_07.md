# DESIGN-SALTA-07 — etapa B (Issue #157)
Base main b9c714e084fad805544f30bb6253bd5053302b68; referência A imutável 76125966d0f71a03e9aa39251982d7fdd22c568b, mesma árvore Git. Ateliê 15.15 B: resumo próprio, atalhos, avisos; 15.18 B: central de avisos premium. Transposição para funções existentes, sem copiar fixtures do Ateliê.
## Rotas
- plataforma/ → somente ../ (aluno) e ./professor.html. Marca retorna à plataforma.
- index.html e preview-aluno.html → consulta por código, notas, avaliações, vistos, resultado, avisos, leitura, confete, limpeza da ficha; projetos públicos internos (Mostra Cultural e Solucionador) visíveis antes/depois da consulta, sem novo login. Mostra administrativa permanece no painel docente.
- professor.html → mesma entrada restrita e painel, sem escolha de papel; mudança nominal.
- mensagens.html → sessão existente, público global/turma/individual/seleção de relatório, histórico, leitura, backup, ocultação/restauração, exclusão com confirmação; sem botões fictícios.
## Acesso institucional futuro — não implementado
Identidade por conta autenticada, escopo institucional e atribuições verificadas no servidor, negação por padrão e mínimo privilégio. Professor: turmas/componentes concedidos; Secretaria: registros institucionais conforme autorização; Coordenação: acompanhamento pedagógico autorizado; Administração SALTA: administração de plataforma com concessões explícitas, sem acesso acadêmico implícito. Definir matriz real de permissões, isolamento multi-institucional, sessão/revogação, logs/auditoria, testes negativos de acesso direto e backend, migração e recuperação sob autorização independente. Nenhum perfil novo, seletor, conta, regra de acesso ou mudança de autenticação nesta entrega.
## Inventário editorial nominal
### plataforma/index.html
- "Acesse as ferramentas administrativas e pedagógicas." → "Acesso institucional e ferramentas pedagógicas." (1)
- "Desenvolvido por Prof. Dannyel Moisés • 2026" → "SALTA · Plataforma educacional" (1)

### plataforma/professor.html
- "Área do Professor — Prof. Dannyel Moisés" → "Área do Professor — SALTA" (1)
- "Entre para acessar as ferramentas administrativas e pedagógicas da plataforma." → "Acesso institucional à plataforma. Entre com suas credenciais." (1)
- "Desenvolvido por Prof. Dannyel Moisés" → "Plataforma educacional" (1)

### index.html
- "Área do Aluno — Matemática com Professor Dannyel | SALTA" → "Área do Aluno — SALTA" (1)
- "Matemática · Professor Dannyel" → "Área do Aluno" (2)
- "Consulte suas notas, avaliações e avisos das aulas de Matemática do Professor Dannyel." → "Consulte suas notas, avaliações e avisos de Matemática." (1)
- "Acompanhe suas médias e avaliações da disciplina com o Professor Dannyel." → "Acompanhe suas médias e avaliações de Matemática." (1)
- "Avisos do Professor Dannyel</h2>" → "Avisos de Matemática</h2>" (1)
- "Recados das aulas de Matemática, enviados por mim. Alguns são para todos os alunos; outros, só para você. Este canal é informativo, não recebe respostas e não representa comunicados oficiais da escola." → "Comunicados da disciplina, gerais ou direcionados a você. Canal informativo, sem respostas; não substitui comunicados oficiais da escola." (1)
- "Avisos de Matemática do Professor Dannyel aparecerão aqui." → "Seus avisos de Matemática aparecerão aqui." (1)
- "Consulte seu código para ver os avisos do Professor Dannyel." → "Consulte seu código para ver seus avisos." (1)
- "Matemática com Professor Dannyel" → "Matemática" (2)
- "Aqui estão suas notas, avaliações e avisos das aulas de Matemática do Professor Dannyel." → "Suas notas, avaliações e avisos de Matemática." (1)
- " aviso(s) do Professor Dannyel · " → " aviso(s) · " (1)
- "Nenhum aviso do Professor Dannyel disponível para você." → "Nenhum aviso disponível para você." (1)
- "Quando o Professor Dannyel publicar um aviso de Matemática para todos ou direcionado a você, ele aparecerá aqui." → "Novos avisos de Matemática aparecerão aqui." (1)
- "Acompanhe sua jornada em Matemática. <span aria-hidden=\"true\">👋</span>" → "Área do Aluno" (1)
- "Seu esforço está construindo resultados." → "Acompanhamento acadêmico" (2)
- "Visualize suas médias bimestrais de um jeito fácil." → "Médias por bimestre." (1)
- "Um resumo simples da sua meta." → "Soma de pontos e critério da turma." (1)
- "Consultar minhas notas" → "Consultar ficha" (2)

### preview-aluno.html
- "Área do Aluno — Matemática com Professor Dannyel | SALTA" → "Área do Aluno — SALTA" (1)
- "Matemática · Professor Dannyel" → "Área do Aluno" (2)
- "Consulte suas notas, avaliações e avisos das aulas de Matemática do Professor Dannyel." → "Consulte suas notas, avaliações e avisos de Matemática." (1)
- "Acompanhe suas médias e avaliações da disciplina com o Professor Dannyel." → "Acompanhe suas médias e avaliações de Matemática." (1)
- "Avisos do Professor Dannyel</h2>" → "Avisos de Matemática</h2>" (1)
- "Recados das aulas de Matemática, enviados por mim. Alguns são para todos os alunos; outros, só para você. Este canal é informativo, não recebe respostas e não representa comunicados oficiais da escola." → "Comunicados da disciplina, gerais ou direcionados a você. Canal informativo, sem respostas; não substitui comunicados oficiais da escola." (1)
- "Avisos de Matemática do Professor Dannyel aparecerão aqui." → "Seus avisos de Matemática aparecerão aqui." (1)
- "Consulte seu código para ver os avisos do Professor Dannyel." → "Consulte seu código para ver seus avisos." (1)
- "Matemática com Professor Dannyel" → "Matemática" (2)
- "Aqui estão suas notas, avaliações e avisos das aulas de Matemática do Professor Dannyel." → "Suas notas, avaliações e avisos de Matemática." (1)
- " aviso(s) do Professor Dannyel · " → " aviso(s) · " (1)
- "Nenhum aviso do Professor Dannyel disponível para você." → "Nenhum aviso disponível para você." (1)
- "Quando o Professor Dannyel publicar um aviso de Matemática para todos ou direcionado a você, ele aparecerá aqui." → "Novos avisos de Matemática aparecerão aqui." (1)
- "Acompanhe sua jornada em Matemática. <span aria-hidden=\"true\">👋</span>" → "Área do Aluno" (1)
- "Seu esforço está construindo resultados." → "Acompanhamento acadêmico" (2)
- "Visualize suas médias bimestrais de um jeito fácil." → "Médias por bimestre." (1)
- "Um resumo simples da sua meta." → "Soma de pontos e critério da turma." (1)
- "Consultar minhas notas" → "Consultar ficha" (2)

### plataforma/mensagens.html
- "Comunicação — SALTA" → "Central de avisos — SALTA" (1)
- "Publique comunicados para todas as turmas, para uma turma específica ou para alunos selecionados. O aviso aparece na Área do Aluno." → "Publique e acompanhe comunicados na Área do Aluno." (1)
- "Escolha o público do comunicado. Avisos de turma aparecem somente aos alunos daquela turma." → "Defina os destinatários antes de publicar." (1)

### plataforma/diario-teste.html
- "Matemática · Professor Dannyel" → "Matemática" (1)

### plataforma/estatistica-acessos.html
- "MATEMÁTICA · PROFESSOR DANNYEL" → "MATEMÁTICA" (1)

### plataforma/estatistica-individual.html
- "MATEMÁTICA · PROFESSOR DANNYEL" → "MATEMÁTICA" (1)

### plataforma/estatistica-turma.html
- "MATEMÁTICA · PROFESSOR DANNYEL" → "MATEMÁTICA" (2)
- "SALTA — Matemática com Professor Dannyel" → "SALTA — Matemática" (1)

### plataforma/estatistica.html
- "MATEMÁTICA · PROFESSOR DANNYEL" → "MATEMÁTICA" (1)

### solucionador.html
- "Desenvolvido por\n<strong>\nProf. Dannyel Moisés\n</strong>" → "SALTA · Plataforma educacional" (1)

Identificação funcional do docente preservada: autoria real dos avisos (`Aviso do Professor Dannyel`), instruções de contato em caso de dúvida e identificação acadêmica em cartão. URLs e identificadores técnicos mantidos. Exceções protegidas: corretor/folha-resposta.html (nota promocional de impressão), corretor/legado-eja.html (rodapé); não alterar impressão/OMR. Nome no aviso de abertura do festival tem função de autoria/responsabilidade, mantido. Sem limpeza global cega.
## Evidência e rollback
CI A executa checkout histórico original e prova ancestralidade; CI B roda suite real no candidato, escopo, sintaxe, screenshots e navegação com fixtures sintéticas. Guard #141 e workflow/harness OMR intocados. Reverter o(s) commit(s) B, sem tocar a base A. Sem merge/deploy. Homologação física e reauditoria independentes pendentes.

## Refinamento após primeira CI de navegador
Artefato #15289232947: contraste da navegação (1,4:1), nomes acessíveis dos sinos e região de tabela não focável. Ajustes locais de CSS/HTML sem alteração dos scripts. O teste de leitura aguardava disabled transitório antes da confirmação; agora aguarda contador zero e texto final Lido. Reprovou também no baseline Chromium, portanto não era prova de regressão. Acrescentados ensaios sintéticos de ocultação/restauração, download e cancelamento da exclusão.

## Inspeção visual e zoom
As capturas da primeira CI mostraram botões ainda roxos por especificidade do tema legado. Ajuste exclusivamente nos seletores B, sem editar temas compartilhados. Comparativo de geometria dos cartões docentes no painel autenticado sintético e zoom nativo Chromium 200% em entrada, login, acesso/ficha discente e central; WebKit: reflow e ampliação de texto simulada, não zoom nativo. Asserções impeditivas.

## DESIGN-SALTA-07-FINAL — complemento de marca SVG
Ordem #7255906208 e adendo #7255735898. Mestre oficial plataforma/salta-visual/SALTA-logo-oficial.svg, blob bbcfd86224bac51875b564ec6769e0f83dc41498, substitui exigência anterior de PNG. Favicon raiz é cópia byte a byte. Referências das interfaces e shell administrativo versionadas por blob bbcfd862; símbolos nos contêineres existentes, sem alteração de dimensões, navegação ou scripts de negócio. Corretor/arquivos ópticos, impressão, brasões escolares, laboratórios, Ateliê e SHA histórico A permanecem intactos. Rotas protegidas que usam favicon raiz recebem o novo recurso por URL existente; cache legado pode exigir recarga. A página óptica não é editada, inclusive sua versão histórica do shell. Não foi criada PWA nem simulado suporte de tela inicial iOS; rasterizações PNG são evidências de renderização, não ícones instaláveis publicados. Guard adicional compara exatamente as substituições contra bef70059ad18ccad39a01a9eeb9807e09b0dbd8f e exige o blob aprovado. CI B mantém os testes originais e adiciona verificações de decodificação e rasterização de marca. Rollback apenas do incremento de marca mediante autorização.
