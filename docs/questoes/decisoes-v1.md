# SALTA Questões | decisões e precedência

Fontes: decisão de produto [#168](https://github.com/d4nny3l/portal-do-aluno/issues/168), dossiê [#170](https://github.com/d4nny3l/portal-do-aluno/issues/170) e missão separada [#171](https://github.com/d4nny3l/portal-do-aluno/issues/171). As decisões 025–034 vêm dos enunciados explícitos do proprietário no refinamento DIRETOR; a ata pública anterior termina em 024. Esta matriz registra as decisões sem publicar mensagens privadas. Q0 implementa só contratos sintéticos. Uma fase listada é destino, não evidência de execução.

| DEC | Requisito prevalente | Entrega |
| --- | --- | --- |
| 001 | Banco multidisciplinar extensível, pesquisa/classificação, editor, composição, integração, exportação e indicadores; não lançar outras disciplinas agora. Acervo pessoal revogado pelo 003. | Q0/Q1–Q5 |
| 002 | 14 tipos: múltipla escolha/respostas, certo/errado, verdadeiro/falso, discursiva, curta, numérica, lacunas, associação, ordenação, interpretação, itens/subitens, estímulo compartilhado, produção textual. As três últimas estruturas de interpretação, subitens e estímulo compõem modalidades de resposta. Nenhuma compatibilidade óptica inferida. | Q0 contrato; Q2/Q4 provas |
| 003 | Só um acervo oficial; proíbe acervos de conteúdo pessoal/institucional/comunitário, transferência, contribuições e submissões docentes. Coleções de referências não são acervo; autoria no montador não entra no banco. | Q0/Q1/Q2 |
| 004 | **Rejeitada a gestão de equipe editorial:** nenhum revisor delegado, fluxo colaborativo, distribuição de lotes ou indicador de produtividade. Proprietário confere/publica sozinho. Revisão de código independente não é revisão editorial. | Q0 restrição; Q1 enforcement |
| 005 | ID permanente, revisão, título opcional, enunciado, alternativas, respostas, resolução, fórmulas, imagens, tabelas/gráficos, autoria, fonte, licença e classificações. | Q0 |
| 006 | Etapa/ano/modalidade, unidade/conteúdo/subtema, disciplina, dificuldades e etiquetas; múltiplas classificações; BNCC/descritores verificados, desconhecido nulo, sem inferência de equivalência. | Q0/Q2 |
| 007 | Editor profissional de texto, equações, mídia, tabelas, alternativas, subitens, rubricas e estímulos; prévia, validação. | Q2 |
| 008 | Pesquisa textual/ID, ordenação, filtros combináveis e histórico de uso; favoritos e coleções só de referências do dono. | Q2 |
| 009 | Procedência, prova, instituição, ano, autoria, licença, item original, adaptação; reprodução/adaptação verificadas; pendência bloqueia. Direitos também por ativo. | Q0/Q1 |
| 010 | Montar prova/lista: selecionar, adicionar, remover, substituir, duplicar explicitamente e reordenar; título, campos institucionais, instruções, pontuação e distribuição. Configuração gráfica revogada quando conflita com 025–028/034. | Q3 |
| 011 | Seleção automática de questões existentes, por disciplina/conteúdo/habilidade/dificuldade/quantidade; sem duplicatas, avisa insuficiência e permite revisar. Não gera novas questões. | Q0 seleção; Q3 UI |
| 012 | Personalização só em identidade e campos autorizados, espaço de resposta, conteúdo instrucional, configuração acadêmica. Numeração, layout, paginação e apresentação gráfica não livres após 025–028/034. | Q3/Q4 |
| 013 | Letras das versões, embaralhamento permitido, preserva dependências e gabaritos correspondentes. Refinado no 030. | Q3/Q4 |
| 014 | PDF para impressão, DOCX editável externo, gabarito separado, versão comentada; legibilidade matemática. Não é editor livre dentro da SALTA. | Q4 |
| 015 | Biblioteca/Corretor, notas e gabaritos com formas comprovadamente compatíveis; outras correções manuais. Sem mudança no OMR. Refinado no 031. | Q4 |
| 016 | Salvar, editar, duplicar e reutilizar avaliações; não mutar versão já aplicada. | Q0 snapshot; Q1/Q3 |
| 017 | CRUD e publicação/despublicação oficiais exclusivos do proprietário. Professor consulta, seleciona e utiliza. | Q0 política; Q1 servidor |
| 018 | Rascunho, pendente de conferência, publicado, arquivado e transições do proprietário. Sem contribuição/equipe. | Q0/Q1 |
| 019 | Bloquear pendências críticas, gabarito/conteúdo/imagens/direitos; detectar duplicidades e inconsistências; histórico de correções, não sobrescrever. | Q0/Q1/Q2 |
| 020 | Indicadores oficiais por disciplina, ano, conteúdo, habilidade, dificuldade, origem, estado e lacunas, só proprietário. | Q5 |
| 021 | Uso, acertos, erros por alternativa/habilidade, dificuldade estimada separada da observada, recorte de versões, denominadores/amostras e permissões. | Q5 |
| 022 | Servidor autentica e autoriza, limita busca com paginação, protege gabarito, mídia, backup/recuperação; nenhum aluno acessa catálogo ou resposta reservada. | Q0 política; Q1/Q5 enforcement |
| 023 | Pesquisa, favoritos/coleções, montagem e minhas avaliações; administração e cobertura oficiais exclusivas. Reutilizar módulos existentes, sem duplicar biblioteca. | Q2/Q3 |
| 024 | Homologar tipos, fórmula, mídia, taxonomia/pesquisa, permissões, versões/exportação, integração e desempenho; revisão independente e avaliação final do proprietário. | Todos; Q5 portão |
| 025 | **Travado:** bordas arredondadas obrigatórias, só número de página, duas colunas, Verdana 9 no corpo. Sem configurações desses elementos. | Q0 formato; Q4 PDF/DOCX |
| 026 | Modelo B: número da questão no formato 01. em negrito e enunciado na mesma linha; marcador da alternativa no formato a) em minúsculo e negrito e texto normal, uma opção por linha. | Q0 formato; Q4 |
| 027 | Cabeçalho exatamente como o já aprovado para o cartão-resposta; reaproveitar configuração e geometria, sem novo editor/diagramação do cabeçalho. | Q0 contrato; Q3/Q4 |
| 028 | A4, cabeçalho inteiro só na primeira página, não partir questão entre coluna/página salvo impossibilidade física sinalizada; economia de espaços, renumeração, gabarito da ordem final, proporção/legibilidade das figuras, espaçamento mínimo uniforme, discursivas após objetivas, prévia fiel/contagem e posições travadas. | Q0 auditoria de plano; Q3/Q4 paginação real |
| 029 | Autoral do professor no contexto da avaliação e fora do banco; fórmulas/mídia, alternativas configuráveis, gabarito ou resposta/critério, pontuação compartilhada/individual; discursivas no fim, linhas/quadro/aberto, correção manual até nota final; duplicação preserva uso e revisões aplicadas. | Q0 contrato; Q3/Q4 |
| 030 | Múltiplas versões da **mesma seleção**, mesmo visual, quantidade/distribuição/pontos; permutar questões/alternativas isoladamente ou juntas, posições/alternativas bloqueadas e preservar grupos/estímulos; letras, vínculos turmas inclusive várias por turma, chaves da ordem final, editar/prévia por versão, PDF/Word separado/conjunto; imutabilidade após aplicação e aviso de insuficiência. Avisar quando não houver questões equivalentes suficientes no banco; não implementar troca automática por equivalentes. | Q3/Q4 |
| 031 | Finalização entra na biblioteca existente, multigabaritos/pontos/cartões compatíveis com identidade de versão; Corretor edita revisões autorizadas, sincroniza sem alterar gabarito oficial, versões ou históricos; anulação/ajuste conforme Corretor, manual/estatísticas parciais e definitivas, reimpressão, gabaritos privados, recibo real, idempotência e OMR intacto. | Q4/Q5 |
| 032 | Acervo inicial de Matemática, expansão posterior; usar banco existente com direitos/qualidade, árvore de conteúdos e várias classificações; IDs estáveis, pesquisa/combinação por tema/ano/modalidade/dificuldade/BNCC/descritores/origem/figura; resolução/gabarito ocultável, autoria, procedência/uso, favoritos/coleções de referências, persistir seleção ao filtrar, adicionar em lote, paginar no servidor, governança e cobertura. | Q0/Q1/Q2/Q5 |
| 033 | Usar catálogo existente antes de inventário novo, originais intactos, curadoria Matemática; fontes licenciadas, dedup sem perder procedências, resolver e confrontar gabarito original, identificar ambiguidades/anulações/erros e sugerir sem alterar original; verificar cada imagem, cinza para impressão, contraste/recorte/vetor com fidelidade e direitos; fórmulas, taxonomia verificada, lacunas e checkpoints; só proprietário aprova, sem importação produtiva ou dados privados no repositório. | Acervo separado; Q0 validação estrutural |
| 034 | Jornada integrada, duas áreas no desktop, responsiva; montar manual/automático, conteúdo/dificuldade, adicionar/remover/reordenar/autorizar autoria, pontos, autosave real/retomada/undo-redo, seleção não se perde, cabeçalho reaproveitado, prévia/folhas frente e verso, portão de integridade, gerar juntos prova/cartões/gabaritos e oferecer PDF/DOCX, comentada e gabarito separado, Corretor só após recibo real, duplicação sem perda/duplo envio, identidade SALTA sem knobs gráficos. | Q2–Q5 |

## Acervo separado, sem autorização de ingestão

| ACERVO-DEC | Entrega, somente após acesso e escopo próprios |
| --- | --- |
| 001 | Reusar inventário/catálogo existente antes de novo levantamento; originais só leitura. |
| 002 | Fontes confiáveis e autorizadas, URLs/procedência/direitos; Matemática inicial pela 033. Ampliação multidisciplinar futura, não coleta inicial paralela. |
| 003 | Formato intermediário versionado, mídia por hash, sem fundir versões legítimas nem esquecer proveniências. |
| 004 | Resolver, confrontar gabarito e verificar fórmulas/ativos; evidências, discrepâncias, pendências, sem supor licenças ou códigos. |
| 005 | Lotes, checkpoints idempotentes e relatórios de qualidade/progresso sem retrabalho. |
| 006 | Lote piloto, cobertura, fontes, direitos, quarentena quando autorizada e aprovação exclusiva do proprietário; sem upload de bruto privado, importação ou publicação. |
