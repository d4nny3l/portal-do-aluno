# Diário V2 · prova de confirmação D36

Ensaio exclusivamente local, em memória e com dados fictícios. Não integra a prévia web, o adaptador de leitura, o legado, Auth, Worker ou a produção. Base local anterior `1fbf776` (prévia do #226 `c37afea` e ensaio local de leitura); não atesta equivalência de todo o tree com `06fa222b`.

## Decisão lida e recorte demonstrado

- D36 aprovado: nome oficial atualizado após confirmação do professor, sem trocar identidade, código SALTA, vínculos, presença, notas, vistos, correções, publicações ou histórico. Ausência não remove ninguém. Repetir a importação não duplica; matrícula, nome e posição não viram chave interna. D08 separa identidade institucional, turma/componente e matrícula; inclui transferência preservando histórico. D35 exige IDs estáveis, autoria, histórico, transações e idempotência.
- A prova executa somente a correção explícita do nome de um estudante existente com candidato inequívoco. Não aplica mesmo uma correspondência exata por padrão. O professor escolhe individualmente a linha revisada e o ID interno existente; o servidor usa apenas o nome da linha guardada em seu snapshot. O recebimento de um literal de confirmação no teste não comprova uma interface/homologação do gesto humano.
- O escopo de conta, sessão vigente, instituição e turma é validado inclusive ao devolver recibo. A autoridade de sessão é uma porta sintética de servidor, nunca uma alegação do navegador. As três concessões de fixture explicitam leitura/revisão, escrita e disponibilidade da matrícula para testar conflitos; **não** definem nomenclatura ou política de permissões aprovadas para produção.
- Snapshot e recibo pertencem àquele escopo e geração de sessão. No mesmo snapshot, repetir as mesmas escolhas devolve o recibo original; alterar escolhas depois da confirmação conflita. Outro snapshot sobre uma revisão substituída é rejeitado. Uma nova prévia sobre nomes já aplicados admite confirmação sem mudanças nem novos registros de histórico.
- A publicação de estado e recibo é uma só troca síncrona de referência. Recusar uma escolha tardia preserva inclusive as alterações staged anteriores. Isso **não** prova escrita durável, recuperação de processo, transação entre serviços, geração ou monotonicidade real de revisão, revogação distribuída nem exclusão de dados após retenção.

## Ramos não implementados

- Inclusão de novo estudante é possível por decisão explícita no D36; esta prova não decide a emissão/idempotência de cadastro/código e vínculo da identidade institucional, nem o que acontece quando já existe uma identidade fora do recorte autorizado. Não inclui nem cria placeholders.
- A resolução de homônimos é exigida pelo D36, mas o contrato não diz qual evidência autoriza selecionar o ID de um homônimo, contornar conflito com matrícula, corrigir/reutilizar identificadores ou desfazer vínculo indevido. Requer fluxo distinto validado; o ensaio recusa toda ambiguidade. Não grava, remapeia ou completa matrícula/alias.
- Transferência/remanejamento são decisões distintas, explícitas, com histórico preservado; dependem de delimitação de escopo e autorização entre origem e destino. Não executados. Identidade com vínculo ativo ou histórico em outra turma é recusada no ensaio para não impor alcance de alteração a contextos não revisados. Isso é limite conservador do ensaio, não uma regra definitiva de produto.
- Antes de integrar: aprovar autorização real de atualização de identidade e sua propagação, retenção do snapshot/recibo, governança de matrícula e confirmação offline; definir transação persistente de registros e recibo, condições de reenvio após nova sessão e reconciliação pós-conflito. Provar que a revisão representa todo o estado de autoridade e identidade relevante. Preservar a guarda histórica de `stats-worker/`; não reutilizar o GET legado nem criar bypass. Sem autorização de migração e release.

```sh
node --test scripts/diario-v2/{confirmacao-sintetica,roster-leitura-sintetica}.test.mjs plataforma/tests/diario-v2-{conciliacao,previa}.test.mjs
```
