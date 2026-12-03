# SALTA Questões Q3-C2: rascunho misto local

Recorte **SQLite local sintético**, depois das migrações 0001–0004. A nova 0005 é aditiva. Não altera as migrações anteriores, o banco oficial, o Corretor/OMR, a biblioteca existente ou a publicação. Não há interface, rota, upload, material real, aplicação, impressão, nota final, edição de formato ou clonagem neste recorte.

## Layout e autoridade

- Ative `mixedMode:true` no repositório de rascunho Q3-A e no simulador Q3-B apenas no banco local com a 0005. O primeiro vínculo autoral fixa a revisão de corte do rascunho. A cada avanço depois do corte o mesmo commit grava layout integral (inclusive vazio), versão, cabeça CAS e recibo Q3 correspondente. A migração recusa avanço de cabeça gerenciada sem o layout completo e contíguo. Antes do corte, as revisões oficiais podem ser lidas pela forma antiga no modo misto para reconstruir histórico. Desfazer/refazer cria nova revisão e seu próprio layout, mesmo voltando temporariamente a um estado só oficial.
- `q3_slots` continua sendo **somente o subconjunto oficial**, na ordem relativa, com chaves e recibos anteriores intactos. O novo layout selado é a ordem comum integral de IDs/posições e pontos em milésimos, com referência de slot oficial da mesma versão ou referência autoral **imutável da mesma avaliação** (ID e revisão). Não usar versão atual por inferência, não copiar para Q1. Layout, vínculos e corte são imutáveis; escritas legadas não podem avançar um rascunho gerenciado sem layout.
- Leitura, lista, mutação e consulta de recibo do repositório sem opt-in falham fechadas diante de rascunho misto. Não executar binário antigo com o banco gerenciado: a proteção de head se aplica às escritas SQLite, não a leitores SQL arbitrários. A autoria C1 usa uma autorização explícita **de cabeçalho somente** no repositório existente (mesmos ator, concessão e dono), que retorna só ID/revisão, sem slots, notas ou títulos. Assim criar/revisar questões autorais e registrar o próprio recibo continua possível após o corte sem trocar o vínculo exato nem alterar a cabeça Q3.
- O comando `add` e seu recibo continuam genuínos. No modo misto pode receber `{sourceKind:'official'|'authored',id,revision}`, e `position` opcional para uma inserção ordenada de lote (1 a 24, sujeito à capacidade). O formato oficial antigo `{id,revision}` mantém sua semântica e hash, sem normalização escondida; tentativas exatas retornam o mesmo recibo. Ref autoral inexistente, de outro rascunho ou duplicada, publicação oficial suspensa e CAS obsoleto bloqueiam o lote sem avanço. Ordem/move/remove/pontuação compartilhada ou individual/undo/redo afetam a mesma sequência de itens, sempre com slots estáveis. Editar a autoria não substitui uma revisão anexada: eventual troca deve ser explícita.

## Simulação, validação e limites

Q3-B no modo misto verifica o rascunho do docente e a revisão confirmada, comprova as refs oficiais vivas no Q2, lê as autorais seladas da própria avaliação e passa a mesma seleção e pontos ao Q0. A ordem é decisão docente: se um rascunho ainda colocar discursiva antes de objetiva, separar dependências ou formar grupo misto inválido, a simulação bloqueia, sem reorder silencioso. A/B/C são **apenas simulações lógicas**; preservam refs/pontos/estímulos/travas, com gabarito/rubrica tipados somente mediante autorização/opt-in. Não publicam gabarito, alteram o rascunho, escolhem a versão ou sugerem troca por equivalentes. Os perfis por posição podem sinalizar incompatibilidade **lógica**; a prova de um único manifesto físico exato e o histórico de aplicação continuam em Q4.

Clonagem com atribuição/origem, arquivo físico de produto, mídia autoral, sintaxe/fidelidade de renderização, editor, acervo, montagem automática e correção/nota final permanecem fora deste recorte. Nenhuma escrita remota, merge intermediário ou deploy.

```sh
node --test questoes-service/tests/q3-mixed-draft.test.mjs
```

Node 24 e SQLite nativo. Exercita ordem, recibo compatível, histórico cruzando o corte, autoria posterior sem substituição, escopo, falha integral, simulação/gabarito e cópia binária nativa reaberta em outro handle. O teste não promete recuperação física em disco para este recorte, produção ou prova visual/OMR.
