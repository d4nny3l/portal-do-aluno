# QUEST-P1-01 — checkpoint de integração seletiva

Base main: `c6dd566b30c7dbd2e841b0cdf5dca60d7f18ef23`.
Referência de rascunhos lógicos #221: `4830df9fdb74094322781a84b4002cf3b35bc17b` (ancestral de #222).
Correção #237: `7324501c65b530656a361987ed8b15e59f00c6e3`.
Os quatro arquivos explicitamente exigidos são copiados byte a byte do #237.
Seleção: domínio authenticated-catalog (catálogo, mídia, editor de fixture, composição, recuperação, referências, autoria, histórico e versões lógicas), app Professor, núcleo contrato/assembly/version-plan e documentação pertinente. Não é merge da cadeia. A única alteração a arquivo anterior da main é o mount inerte do Professor.
A4 técnica do #222, emissão #223, exportação #199/#224 e código de impressão ficam de fora. O teste preservado de #237 contém uma jornada A4 fora do escopo; não é critério de aceite deste PR. O workflow histórico #237 mantém seu trigger/guard original; CI integradora separada deve executar as jornadas de catálogo/rascunho.
A topologia de sessão produtiva permanece bloqueada: cookie Host-only do Auth e origem Pages distinta. O ambiente sintético HTTPS usa Auth real local e D1/R2 descartáveis, sem segredos, dados reais ou Cloudflare remoto. Não habilitar em produção.
Checkpoint: após este commit, validar imports, testes, regressão visual, responsividade e acessibilidade em candidato isolado. Nenhum aceite antes da CI.
