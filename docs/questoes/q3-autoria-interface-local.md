# SALTA Questões Q3-D1: autoria no rascunho local

Prévia funcional exclusivamente sintética, no servidor de testes `127.0.0.1`. Sem rota publicada, autenticação real, Acervo, arquivo de mídia ou edição no banco oficial. A fixture usa as migrações locais 0001–0005 e todas as operações de rascunho (incluindo listagem/retomada/recibos) no modo misto autorizado. Abre a revisão/rascunho explicitamente identificado na sessão do professor sintético; outro professor não tem acesso.

1. Crie ou retome o rascunho e abra **Questões autorais**. Nesta interface há múltipla escolha de 2 a 5 alternativas (com uma opção correta explícita) e discursiva (resposta esperada ou pelo menos um critério, linhas/quadro/espaço aberto). Outros tipos, figuras, editor enriquecido, editor livre e mídia não estão nesta interface. Dados estruturados usam o contrato Q0 e a autoria imutável Q3-C1.
2. O campo matemático opcional aceita sintaxe simples tipada, por exemplo `20%` ou `x<y>0`, guardada como `math/plain` (o encadeamento vira `x < y > 0`). A gramática reconhece números, variáveis de uma letra, operações usuais, comparações, porcentagem e parênteses com limites. O teto de 160 caracteres vale também depois da normalização; a expressão aceita pode sempre reabrir. Não renderiza nem interpreta tags ou LaTeX. Comandos, tags reais, matéria externa e corpos fora dos formatos suportados falham fechados. Um corpo preexistente que o formulário não representa (inclusive ênfase no enunciado, alternativas ou resposta esperada) é recusado pela comparação canônica de ida e volta, em vez de perder conteúdo ao reabrir. Tipos inativos não carregam campos de outra questão.
3. **Salvar questão autoral** confirma somente com o recibo exato de criação/revisão, ID e revisão do rascunho. Falhas mantêm o texto e, para resposta não confirmada, **Tentar a mesma autoria** envia o mesmo Request ID e comando. Conflito não é rebased nem sobrescrito. A edição sem confirmação fica em memória e avisa antes de sair; nenhum conteúdo/resposta/credencial vai ao armazenamento da aba.
4. **Anexar esta revisão** é uma segunda operação real, com posição escolhida, que usa o recibo do rascunho misto. Escolher ou salvar outra revisão autoral **não** muda a revisão já anexada. A interface mostra a revisão em uso; trocar exige remover explicitamente a antiga e inserir a versão desejada. Questões oficiais ainda vêm da busca e seleção existentes; nada da autoria aparece no catálogo. Autosave, pontuação e foco do montador seguem as regras anteriores.

A identidade/estados usam os componentes SALTA aprovados, com texto e ícones e fluxo para teclado/viewport menor. Sem clonagem, montagem automática, prévia de versões, exportação, aplicação, biblioteca do Corretor, avaliação final/manual ou publicação.

```sh
node questoes-service/tests/fixtures/q2-catalog-loopback.mjs
node --test questoes-service/tests/q2-catalog-loopback.test.mjs
node --test questoes-service/tests/q2-catalog-browser.spec.mjs
```

Node 24 e SQLite local. Testes de navegador usam Playwright já disponível com Chromium e WebKit; o workflow independente e sintético testa só o HEAD exato, exercita os testes físicos em diretório gravável do runner e anexa capturas de desktop/celular. Não instala nada na máquina do docente nem publica artefatos da SALTA. A prévia ainda exige auditoria visual/funcional independente; não é entrega produtiva.
