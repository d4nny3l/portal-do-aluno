CREATE TABLE d36_sessoes (conta_id TEXT, contexto_sessao TEXT, revogada INTEGER, expira_em INTEGER);
    CREATE TABLE d36_turmas (instituicao_id TEXT, turma_id TEXT, nome TEXT, revisao TEXT, ativo INTEGER);
    CREATE TABLE d36_permissoes (conta_id TEXT, instituicao_id TEXT, turma_id TEXT, espaco_id TEXT, componente_id TEXT, papel TEXT, acao TEXT, ativa INTEGER);
    CREATE TABLE d36_estudantes (instituicao_id TEXT, estudante_id TEXT, nome TEXT);
    CREATE TABLE d36_matriculas (instituicao_id TEXT, turma_id TEXT, estudante_id TEXT, matricula_externa TEXT, ativa INTEGER);
    INSERT INTO d36_sessoes VALUES
      ('docente-a','sessao-a',0,200), ('docente-b','sessao-b',0,200),
      ('docente-a','vencida',0,100), ('docente-a','revogada',1,200),
      ('visitante','sessao-v',0,200);
    INSERT INTO d36_turmas VALUES
      ('inst-a','turma-1','Turma sintética A','rev-a',1),
      ('inst-b','turma-1','Outra instituição','rev-b',1),
      ('inst-a','turma-2','Outra turma','rev-c',1),
      ('inst-a','vazia','Turma vazia','rev-vaz',1),
      ('inst-a','inativa','Turma inativa','rev-ina',0);
    INSERT INTO d36_permissoes VALUES
      ('docente-a','inst-a','turma-1','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','turma-1','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','vazia','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','inativa','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','turma-2','esp-a','mat','professor','diario.roster.ler',0),
      ('docente-b','inst-b','turma-1','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-b','inst-b','turma-1','esp-a','mat','professor','diario.roster.matricula.ler',1),
      ('docente-a','inst-a','turma-1','esp-b','mat','professor','diario.roster.matricula.ler',1),
      ('docente-a','inst-a','turma-1','esp-a','fis','professor','diario.roster.matricula.ler',1),
      ('visitante','inst-a','turma-1','esp-a','mat','visitante','diario.roster.ler',1);
    INSERT INTO d36_estudantes VALUES
      ('inst-a','est-1','Lia Sintética'), ('inst-b','est-1','Papel Sintético B'),
      ('inst-a','est-2','José Sintético'), ('inst-a','est-3','Fora da turma');
    INSERT INTO d36_matriculas VALUES
      ('inst-a','turma-1','est-1','0001',1), ('inst-b','turma-1','est-1','0009',1),
      ('inst-a','turma-1','est-2',null,0), ('inst-a','turma-2','est-3',null,1);
