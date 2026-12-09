import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAdaptadorDeAvisos } from '../avisos-v1/adaptador-aluno.mjs';

const registro = (id, prioridade, lido = false, versaoDeLeitura = 'v1', versaoDoConteudo = 'c1') =>
  ({ id, prioridade, lido, versaoDeLeitura, versaoDoConteudo });
const lista = (...avisos) => ({ ok: true, avisos });
const sucesso = pedido => ({ ...pedido, ok: true, marked: 1 });
const fake = (listar, confirmar = sucesso) => ({ listar, confirmar });

test('respeita prioridade e só confirma a ocorrência selecionada por ação explícita', async () => {
  const escritas = [];
  const porta = fake(() => lista(registro(1, 'normal'), registro(2, 'urgente'),
    registro(3, 'importante', true), registro(4, 'importante')), pedido => {
    escritas.push(pedido);
    return sucesso(pedido);
  });
  const acesso = criarAdaptadorDeAvisos().abrirAcesso(porta);
  assert.equal(await acesso.confirmarLeitura(2), 'ignorada');
  assert.equal(await acesso.carregar(), 'carregada');
  assert.equal(acesso.estado().id, 2);
  assert.equal(await acesso.confirmarLeitura(1), 'ignorada');
  assert.equal(acesso.navegar(1), true);
  assert.equal(acesso.estado().id, 4);
  assert.deepEqual(escritas, []);
  assert.equal(await acesso.confirmarLeitura(4), 'confirmada');
  acesso.fechar();
  assert.equal(acesso.estado().quantidadePendente, 2);
  assert.equal(await acesso.confirmarLeitura(2), 'ignorada');
  assert.deepEqual(escritas, [{ id: 4, versaoDeLeitura: 'v1', versaoDoConteudo: 'c1' }]);
});

test('rejeita lista malformada sem confundir com lista vazia nem impedir tentativa posterior', async () => {
  const respostas = [null, {}, lista(registro(7, undefined)),
    lista(registro(7, 'normal', '0')), lista(registro(7, 'normal'), registro(7, 'urgente')),
    lista(registro(7, 'normal', false, null)), lista(registro(7, 'normal', false, 'v1', null)), lista()];
  let i = 0;
  const acesso = criarAdaptadorDeAvisos().abrirAcesso(fake(() => respostas[i++]));
  for (const invalida of respostas.slice(0, -1)) {
    assert.equal(await acesso.carregar(), 'indisponivel', JSON.stringify(invalida));
    assert.equal(acesso.estado().ordenacao, 'indisponivel');
  }
  assert.equal(await acesso.carregar(), 'carregada');
  assert.equal(acesso.estado().ordenacao, 'prioridade');
  assert.equal(await acesso.carregar(), 'ja-solicitada');
});

test('recusa recibos com ocorrência, versão ou contagem divergente até nova ação manual', async () => {
  let i = 0;
  const acesso = criarAdaptadorDeAvisos().abrirAcesso(fake(() => lista(registro(1, 'normal')), pedido => {
    const recibo = sucesso(pedido);
    return [{ ...recibo, id: 2 }, { ...recibo, versaoDeLeitura: 'v0' },
      { ...recibo, marked: 0 }, { ...recibo, versaoDoConteudo: 'c0' }, recibo][i++];
  }));
  await acesso.carregar();
  for (let j = 0; j < 4; j++) {
    assert.equal(await acesso.confirmarLeitura(1), 'nao-confirmada');
    assert.equal(acesso.estado().quantidadePendente, 1);
  }
  assert.equal(await acesso.confirmarLeitura(1), 'confirmada');
  assert.equal(acesso.estado().quantidadePendente, 0);
});

test('retorno tardio de lista não altera nova sessão nem permite novo uso da porta anterior', async () => {
  const adaptador = criarAdaptadorDeAvisos();
  let liberar, leituras = 0;
  const anterior = adaptador.abrirAcesso(fake(() => {
    leituras++; return new Promise(resolve => { liberar = resolve; });
  }));
  const atrasada = anterior.carregar();
  assert.equal(await anterior.carregar(), 'ja-solicitada');
  const atual = adaptador.abrirAcesso(fake(() => lista(registro(2, 'normal'))));
  assert.equal(await anterior.carregar(), 'ignorada');
  liberar(lista(registro(1, 'urgente')));
  assert.equal(await atrasada, 'ignorada');
  assert.equal(await atual.carregar(), 'carregada');
  assert.equal(anterior.estado(), null);
  assert.equal(atual.estado().id, 2);
  assert.equal(leituras, 1);
});

test('recibo válido da sessão anterior não confirma o mesmo id na sessão nova', async () => {
  const adaptador = criarAdaptadorDeAvisos();
  let liberar;
  const anterior = adaptador.abrirAcesso(fake(() => lista(registro(1, 'normal')), pedido =>
    new Promise(resolve => { liberar = () => resolve(sucesso(pedido)); })));
  await anterior.carregar();
  const atrasada = anterior.confirmarLeitura(1);
  const atual = adaptador.abrirAcesso(fake(() => lista(registro(1, 'normal'))));
  await atual.carregar();
  liberar();
  assert.equal(await atrasada, 'ignorada');
  assert.equal(atual.estado().quantidadePendente, 1);
  adaptador.encerrarAcesso();
  assert.equal(atual.estado(), null);
  assert.equal(await atual.confirmarLeitura(1), 'ignorada');
});

test('nova ocorrência e reset de leitura reaparecem no próximo acesso', async () => {
  let revisada = false;
  const adaptador = criarAdaptadorDeAvisos();
  const porta = fake(() => revisada
    ? lista(registro(11, 'normal', false, 'v2'), registro(12, 'normal'))
    : lista(registro(11, 'normal', true)));
  let acesso = adaptador.abrirAcesso(porta);
  await acesso.carregar();
  assert.equal(acesso.estado().quantidadePendente, 0);
  revisada = true;
  acesso = adaptador.abrirAcesso(porta);
  await acesso.carregar();
  assert.equal(acesso.estado().quantidadePendente, 2);
  assert.equal(await acesso.confirmarLeitura(11), 'confirmada');
  assert.equal(acesso.estado().id, 12);
});

test('projeta o conteúdo do envelope vigente e não o reaproveita após troca de acesso', async () => {
  const adaptador = criarAdaptadorDeAvisos();
  const registroAntigo = {...registro(1, 'urgente'), titulo:'Aviso A', texto:'Mensagem A', remetente:'Professor A'};
  const antigo = adaptador.abrirAcesso(fake(() => lista(registroAntigo)));
  await antigo.carregar();
  registroAntigo.texto = 'Alterado fora do fluxo';
  assert.deepEqual(antigo.conteudoAtual(), {
    titulo:'Aviso A', texto:'Mensagem A', prioridade:'urgente', remetente:'Professor A',
  });
  const novo = adaptador.abrirAcesso(fake(() => lista({...registro(1,'normal',false,'v2','c2'), titulo:'Aviso B', texto:'Mensagem B'})));
  assert.equal(novo.conteudoAtual(), null);
  assert.equal(antigo.conteudoAtual(), null);
  await novo.carregar();
  assert.deepEqual(novo.conteudoAtual(), { titulo:'Aviso B', texto:'Mensagem B', prioridade:'normal', remetente:null });
  assert.equal(await novo.confirmarLeitura(1), 'confirmada');
  assert.equal(novo.conteudoAtual(), null);
});
