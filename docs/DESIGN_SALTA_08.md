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
