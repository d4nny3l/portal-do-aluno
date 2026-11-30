# DESIGN-SALTA-08 — Diário, fechamento e navegação discente

Issue #159. Base a152633e4b481006cde84cadb95f6b629a0eb52f; B histórico b51bfce860d851fa286dbe3581b46e77a2c51623 tem árvore idêntica à base. A e B históricos executam suas provas originais nos SHAs aprovados. C executa suíte real e guard próprio.

| Referência homologada | Destino produtivo e transferência |
|---|---|
| 15.4 B | Diário: turmas antes das configurações, atalhos reais, contexto da turma |
| 15.5 B | Gestão acadêmica: cadastro, turno, grade e rede/segmento existentes; sem instituição fictícia |
| 15.6 B | Ficha individual existente: superfície/tabela responsiva; handler existente preservado; não criar atalho fictício para uma função sem entrada visível |
| 15.7 B | Calendário, horários e períodos existentes; grid responsivo e estados reais |
| 15.8 C | Frequência: matriz com aluno fixo, P/F/ausência, rascunho distinto e controles D04 |
| 15.9 C | Notas: matriz com coluna fixa, foco, edição convencional e estados reais; não introduzir máscara |
| 15.10 C | Vistos: grade real e controles de toque |
| 15.11 C | Sem módulo de planejamento de aulas nesta rota; nenhum dado/ação fictícia |
| 15.4/15.19 | Fechamento: prévia, resumo e histórico real, preservação de confirmação e exportação |

CSS opt-in de tela, fundação e logo oficiais intactos. Reordenação sem duplicar navegação; nenhum ID/endpoint removido. Scripts Diário e fechamento preservados, salvo atributos de dois contêineres roláveis gerados. O parser atual da base contém heurística de conversão de inteiros excedentes (11 → 1,1 com máximo 10), em desacordo com D03; essa missão não altera lógica acadêmica e não afirma correção. Requer ordem funcional específica, caracterização em teste C. D04 permanece contrato explícito com recibo real. Ficha individual tem função/section existente mas não foi encontrado acionador visível no HTML/render atual; não inventar uma rota nem ampliar persistência.

Aluno: mover bloco intacto para dentro de studentDashboard inicialmente oculto; esconder na nova consulta (inclusive vazia), erro ou limpeza; geração impede resultado tardio após limpeza. Não há autorização de URL direta: Mostra Cultural e Solucionador continuam estáticos públicos. Bloqueio real exigiria sessão discente/validação server-side por recurso, política de escopo/expiração/revogação, proteção das rotas e preservação dos fluxos de eventos/docentes; missão separada. Não consultar dados reais.

Rollback: reverter commits exclusivos C mediante autorização, sem tocar main, Worker, D1 ou dados. CI histórica e guard protegido não enfraquecidos. Capturas sintéticas não substituem teste físico, acessibilidade humana, impressão/scan real ou login real.

## AV-08-01 / AV-08-02 — ordem #7262550168
Baseline técnico 3c662bb1126e93e7173a04f4afe8daa26432dce3 (cinco CIs verdes). Evidência #15320917365: 28 ocorrências de contraste de .teacher-shell-note > p (7 estados × 4 contextos desktop), 6 de foco no contêiner de #reportTable, 4 de nome .teacher-shell-brand no fechamento. Correção local: token homologado #516579, região rotulada e tabindex=0, nome acessível do link inclui SALTA PORTAL EDUCACIONAL; sem alterar shell compartilhado. CSS anterior preservado byte a byte, apêndice exclusivamente AV, cache versionado. Impressão em A4 paisagem do conteúdo existente, não ação nova; oculta shell e controles operacionais, libera contêineres de tabela e cabeçalhos, preserva linhas e dados. PDFs reais Chromium; WebKit print media renderizado em tela (sem geração nativa de PDF); não impressão física. Zoom Chromium por chrome.tabs.setZoom(2), verificação de fator, DPR e viewport; WebKit permanece apenas simulação de reflow. Guard fixa HEAD técnico, conjunto nominal, modos, bytes de HTML e apêndice CSS, mantém todos os contratos históricos. D03 e D04 intactos. Rollback exclusivo AV por revert dos commits desta missão, mediante autorização.

## D-03 — manual grade entry (GO #7278362972)
A compact per-assessment header selects 0, 1 or 2 decimal places; no default. Session memory only, keyed by class/period/item; refresh resets. Unconfigured grades remain readable, not editable. Precision is an input preference, not a persisted academic rule. Digits use scaled integer units, decimal comma, fixed precision. Paste and replacement/autofill/composition completion are interpreted as conventional full-cell values, never digit scaling. Invalid operations silently retain previous text/selection; legacy numeric values not representable at selected precision remain unchanged and can be replaced in full. Blank saves null; zero saves 0. Enter advances, Tab/Shift+Tab native, Escape cancels, blur commits only a changed valid draft. No writes on focus, no-op or precision changes. PUT unchanged endpoint/payload, require ok:true and saved:1; errors visible, pending cell locked and response scoped to captured context. No storage, API, Worker, D1, import, calculation, closure, attendance or visto change. Native keyboard/touch and physical homologation remain required; browser synthetic clipboard/composition are not physical device certification. Existing AV and WEBKIT-10 protected by exact predecessor pins and D03 slot checks.
