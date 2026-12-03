# Mais quatro primitivas textuais: prova autenticada local

No mesmo catálogo editorial de teste, mantendo o mesmo ID e revisão, ponteiro `qac_live`, histórico, recibos e atestação. Esta etapa acrescenta apenas quatro primitivas de resposta ao envelope v2 imutável já existente. Não muda forma, ponteiro, critérios ou regras de leitura dos formatos anteriores.

| Primitiva Q0 | Projeção exibível no v2 | Apenas editorial |
|---|---|---|
| Múltiplas respostas | Opções com ID e corpo tipado, na ordem cadastrada | Alternativas corretas e quantidade de acertos |
| Ordenação | Candidatos com ID e corpo tipado, na ordem cadastrada | Sequência de correção |
| Lacunas | Campos com ID e rótulo, na ordem cadastrada | Respostas aceitas |
| Associação | Listas esquerda e direita separadas, com IDs e corpos tipados | Pares esperados |

Não há embaralhamento nem reconstrução automática. Em ordenação, o autor deve revisar a ordem de apresentação antes de publicar: ela pode coincidir com a solução se o autor assim cadastrar os candidatos. Nenhum aviso derivado do gabarito é mostrado ao leitor. Os IDs não são regenerados; CSS, editor público, marcação inline de lacunas, apresentação dos lados, instruções no papel e correção são trabalho separado. Nenhuma resposta, dica de contagem exigida, sequência correta, par ou termo aceito sai da projeção; fonte, direitos e resolução continuam no editor autorizado. As estruturas de interpretação, itens agrupados e estímulo compartilhado não fazem parte desta etapa. Onze primitivas de resposta suportadas não equivalem a todos os agrupamentos aprovados ou a produto pronto.

Para homologar: publicar primeiro o leitor e as proteções v1 compatíveis já aprovadas, manter binários v2 antigos sem escrita para novos tipos, e aplicar as duas instruções de `0005` em **um só batch D1** (substituição da trava), sem reescrever dados. Depois validar configuração antes de expor as novas capacidades. Uma instalação com a trava anterior rejeita criação das quatro novas formas; jamais retirar a trava isoladamente. A CI popula o mesmo D1 com binários exatos #206 e comprova preservação do legado e continuidade de revisão pendente, incluindo os cinco formatos anteriores criados no binário antigo e lidos, sem mudança de bytes, no candidato novo. A suíte histórica de #206 é também executada inalterada no seu checkout exato, pois seus dados cobrem o registro de tipos daquele commit. Novos formatos permanecem invisíveis à busca e detalhe v1 e não podem entrar em um rascunho v1. As rotas v2 mantêm as permissões já existentes no Auth e no D1; nenhum cursor, migração ou ampliação de formatos dá acesso de professor a conteúdo editorial.

Para recuar sem apagar dados, desabilitar novas rotas/escritas e conservar leitores compatíveis. Não reinstalar a trava antiga nem voltar ao leitor v2 anterior enquanto linhas ativas dos quatro formatos novos precisem permanecer disponíveis. Para retirada intencional, usar o fluxo editorial compatível antes de desabilitar esse fluxo; não apagar histórico/pins/recibos. Escopo único, Matemática EF com texto sintético, sem mídia, wrappers, interface, exportação, deploy ou dados reais.
