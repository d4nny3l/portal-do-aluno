# SALTA Quality: primeira suíte integrada

Escopo: operações existentes do Portal/Ateliê, Diário/Estatísticas, Corretor/PDF, laboratórios OMR e Biblioteca de Avaliações, na mesma árvore do Git. Executa regressões de componentes e integrações existentes com D1 local. Não é uma certificação de todas as jornadas nem substitui as verificações vigentes. Usa dados sintéticos, não aciona rotas oficiais, não publica e não altera o comportamento do produto.

## Executar

Use Node.js 24 e um clone com todo o histórico do Git. O teste de seleção do navegador requer Bash e GNU timeout. O ambiente de referência é Linux, como o GitHub Actions.

    git fetch --no-tags origin 7309f448a48d5e522232080b613b157d3caa1503 7080d2de0b5a01bbe417b71732221a869e7a4d42
    npm ci --prefix assessments-lab --ignore-scripts --no-audit --no-fund
    node scripts/quality/run.mjs integrada

Outros perfis:

- **inventario**: lista fontes rastreadas pelo Git, sem executá-las. Adicione as novas fontes ao índice antes de rodar localmente. Uma fonte fora das áreas classificadas faz o comando falhar até ser revisada.
- **base**: diagnóstico sem as integrações com D1. Resultado verde não substitui o perfil integrado.
- **historico**: executa separadamente o teste de escopo de releases fixados de Avaliações, que compara a árvore com listas exatas de mudanças de outras entregas. Os workflows especializados continuam intactos. Esta separação não dispensa seus resultados quando o escopo especializado se aplica.

O comando exibe a revisão, Node, totais por grupo, casos pendentes/ignorados e grupos omitidos. Falhas, cancelamentos, pré-requisitos obrigatórios ausentes e execuções sem resumo válido retornam código não zero. TODO e SKIP nunca são contados como aprovação. Não use a soma para estimar cobertura de linhas ou ramos. O arquivo de Actions testa a combinação proposta do PR com a base, não apenas a ponta do PR, e define uma rodada noturna. Não altera proteção de branch; valide os resultados primeiro antes de promover o novo job a verificação obrigatória.

## Limites e próximos alvos

- Browser real (incluindo WebKit), evidência visual, impressão/fotografia física, composição específica E3 e workflows especializados continuam fora deste perfil.
- A suíte utiliza somente o código da árvore testada. Diário e Avisos em desenvolvimento, os rascunhos da nova Biblioteca de Questões e o importador local não são incluídos antes de ingressarem no candidato. Não use os testes do piloto antigo como prova de funções novas.
- Acompanhar separadamente as jornadas que ainda carecem de ponta a ponta: sessão e autorização em ambiente isolado, Turma/Diário, fila de Avisos e emissão da Biblioteca em PDF/DOCX com preservação do Corretor. Medir cobertura por domínio e tratar a dívida observada sem relaxar verificações de segurança ou testes históricos.

## Achado da primeira execução

Um checkout limpo da main (196e7d0), mesmo com histórico completo, falhou porque não traz a referência auditada do dossiê Scan Safe. O commit exato é recuperável do GitHub, mas não pertence à ancestralidade do squash da main. O blob do dossiê na referência recuperada é idêntico ao que foi efetivamente integrado em #138 e ao atual. O workflow busca o SHA exato; o comando local explica como obtê-lo se estiver ausente. Nenhuma asserção ou comparação de bytes existente foi alterada. Se a referência ficar indisponível ou o conteúdo divergir, a suíte bloqueia, sem substituir a referência pela cópia corrente.

A integração do gateway também exige a referência exata do piloto. A suíte prepara os arquivos estáticos do laboratório com seu build já existente antes de executar o D1 local. Nenhum servidor externo ou produção é parte dessa execução.

## Regra permanente para bugs corrigidos

Cada correção deve trazer no mesmo PR um teste de regressão com o cenário
mínimo que reproduz o erro, o comportamento esperado e a evidência de que
falhou antes e passou depois. Prefira relações observáveis no fluxo real;
para regras de nota e frequência, use exemplos sintéticos com resultado
calculado de forma independente. No PR, indique a ocorrência, o arquivo do
teste e a evidência de execução. O revisor verifica que o teste detecta o
defeito, não apenas que roda. A automação não pode avaliar essa qualidade sozinha.

A suíte reprova novos SKIP e TODO no perfil testado. Os dois TODO preexistentes
de OMR, com o mesmo cenário de folha distante nos dois laboratórios, continuam
visíveis e não contam como aprovação. Em um PR, a suíte também reprova a remoção
de arquivos de regressão em relação à base. Mudanças legítimas de inventário
devem ter tratamento explícito, não mover ou excluir o teste silenciosamente.
