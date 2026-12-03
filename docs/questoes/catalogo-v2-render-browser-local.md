# Catálogo v2: leitura por professor em homologação local

Somente a página sintética HTTPS em 127.0.0.1. Usa Auth SALTA nativo, Workers/D1 atuais, as folhas e ícones oficiais, e o gateway de teste de #202 com encaminhamento para o catálogo v2. O servidor de navegador só encaminha sessão, escopos, busca, detalhe e logout; publicação, editor e estímulo não têm rota no navegador. A chave do gateway fica desligada por padrão e ninguém entra sem a sessão e concessão necessárias. Não é um portal de acesso real.

A fixture publica todos os registros por meio do editor/estímulo sintético aprovados, com testemunhos exatos inseridos no D1 de teste. Não há cópia ou simulação de `public_doc`. A interface consulta o catálogo v2 existente. Aluno, professor sem concessão e anônimo não recebem a seção privada; falha de permissão, resultados vazios e revisão indisponível têm texto explícito. Troca de escopo descarta as respostas antigas. Logout limpa os campos/resultado e termina a sessão da fixture; não há persistência em armazenamento web.

A leitura mostra:
- As onze primitivas de resposta, mantendo texto e matemática tipados, ordem de candidatos e IDs. Seleções binárias são rótulos neutros, listas de associação ficam separadas, lacunas exibem rótulos e IDs, unidade numérica e espaço de resposta aparecem quando fornecidos pela projeção. Não há campo para registrar resposta.
- Interpretação, subitens e estímulo compartilhado, separadamente e no caso combinado, com o corpo do estímulo **exato** enquanto publicado. Quando a retirada é observada na revalidação periódica de uma aba visível ou ao pedir o detalhe novamente, o texto sai da tela sem substituição. Não há promessa de vigilância instantânea em aba suspensa.
- A interface só desenha o conteúdo público tipado; chaves, respostas, tolerâncias, gabaritos, pares corretos, fontes e direitos não são mostrados. Não anexar, criar, editar, baixar, corrigir, imprimir ou emitir.

A CI comprova Chromium/WebKit em 1360 e 360 px, teclado e foco, pesquisa/paginação com revisão exata, as onze primitivas, três estruturas, ordenação/rótulos, caso combinado, troca de escopo com resposta atrasada, retirada real do estímulo, negações, logout, sem armazenamento/egresso fora do loopback. Capturas sintéticas dos dois tamanhos e motores. Qualquer ligação ao portal ou preparação de piloto real exige autorização explícita; nada foi publicado.
