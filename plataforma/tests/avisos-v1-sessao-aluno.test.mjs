import assert from 'node:assert/strict';
import test from 'node:test';
import { criarSessaoDeAvisos, selecionarPendencias } from '../avisos-v1/sessao-aluno.mjs';
const aviso = (id, priority, is_read = 0) => ({ id, priority, is_read });
const abrindo = avisos => {
  const sessao = criarSessaoDeAvisos();
  assert.equal(sessao.receber(sessao.novoAcesso(), avisos), true);
  return sessao;
};

test('uma fila sequencial, desempate pela origem e exclusão de lidos', () => {
  const sessao = abrindo([aviso(1, 'normal'), aviso(2, 'importante'), aviso(3, 'urgente'),
    aviso(4, 'urgente'), aviso(5, 'urgente', 1)]);
  assert.deepEqual(sessao.estado(), {
    aberto: true, id: 3, quantidadePendente: 4, posicao: 1, ordenacao: 'prioridade',
    confirmando: false, erro: null,
  });
  assert.equal(sessao.navegar(-1), false);
  for (const id of [4, 2, 1]) {
    assert.equal(sessao.navegar(1), true);
    assert.equal(sessao.estado().id, id);
  }
  assert.equal(sessao.navegar(1), false);
  assert.equal(sessao.estado().quantidadePendente, 4);
});

test('fechar não confirma; em novo acesso autorizado a pendência reaparece', () => {
  const avisos = [aviso(9, 'normal')];
  const sessao = abrindo(avisos);
  sessao.fechar();
  assert.equal(sessao.estado().aberto, false);
  assert.equal(sessao.estado().quantidadePendente, 1);
  assert.equal(sessao.solicitarConfirmacao(9), null);
  assert.equal(sessao.receber(sessao.novoAcesso(), avisos), true);
  assert.equal(sessao.estado().aberto, true);
});

test('marcado zero não confirma; confirmação explícita é unitária', () => {
  const sessao = abrindo([aviso(1, 'normal'), aviso(2, 'normal')]);
  assert.equal(sessao.solicitarConfirmacao(2), null);
  const primeira = sessao.solicitarConfirmacao(1);
  assert.deepEqual(primeira, { id: 1 });
  assert.equal(sessao.solicitarConfirmacao(1), null);
  assert.equal(sessao.navegar(1), false);
  assert.equal(sessao.concluirConfirmacao(primeira, { ok: true, marked: 0 }), 'nao-confirmada');
  assert.equal(sessao.estado().quantidadePendente, 2);
  assert.match(sessao.estado().erro, /Tente novamente/u);
  const novaTentativa = sessao.solicitarConfirmacao(1);
  assert.equal(sessao.concluirConfirmacao(novaTentativa, { ok: true, marked: 1 }), 'confirmada');
  assert.equal(sessao.concluirConfirmacao(novaTentativa, { ok: true, marked: 1 }), 'ignorada');
  const ultima = sessao.solicitarConfirmacao(2);
  assert.equal(sessao.concluirConfirmacao(ultima, { ok: true, marked: 1 }), 'confirmada');
  assert.equal(sessao.estado().aberto, false);
  assert.equal(sessao.estado().quantidadePendente, 0);
});

test('consulta e recibo tardios nunca mudam uma nova ficha, mesmo com mesmo id', () => {
  const sessao = criarSessaoDeAvisos();
  const primeiroAcesso = sessao.novoAcesso();
  const avisos = [aviso(8, 'normal')];
  sessao.receber(primeiroAcesso, avisos);
  const intent = sessao.solicitarConfirmacao(8);
  sessao.limpar();
  const novoAcesso = sessao.novoAcesso();
  assert.equal(sessao.receber(primeiroAcesso, avisos), false);
  assert.equal(sessao.receber(novoAcesso, avisos), true);
  const novaIntent = sessao.solicitarConfirmacao(8);
  assert.equal(sessao.concluirConfirmacao(intent, { ok: true, marked: 1 }), 'ignorada');
  assert.equal(sessao.estado().confirmando, true);
  assert.equal(sessao.concluirConfirmacao(novaIntent, { ok: true, marked: 1 }), 'confirmada');
});

test('ausência de prioridade conserva a ordem informada e não abre modal fora do contrato', () => {
  const dadosLegados = Object.freeze([
    Object.freeze({ id: 4, is_read: 0 }), Object.freeze(aviso(6, 'urgente')),
    Object.freeze(aviso(7, 'urgente', '1')),
  ]);
  assert.deepEqual(selecionarPendencias(dadosLegados), {
    pendencias: [4, 6], ordenacao: 'origem-sem-prioridade-confirmada',
  });
  const sessao = abrindo(dadosLegados);
  assert.equal(sessao.estado().aberto, false);
  assert.equal(sessao.estado().quantidadePendente, 2);
});

test('descarta entradas inválidas, estados sem confirmação e identificadores duplicados', () => {
  const sessao = abrindo([null, aviso('4', 'normal'), aviso(6, 'normal'), aviso(6, 'urgente'),
    aviso(7, 'normal', null), aviso(8, 'normal', 'corrompido'), { id: 9, priority: 'normal' }]);
  assert.equal(sessao.estado().aberto, false);
  assert.equal(sessao.estado().quantidadePendente, 0);
});

test('falha tardia depois de fechar não bloqueia acesso ou revela mensagem', () => {
  const sessao = abrindo([aviso(1, 'normal')]);
  const confirmacao = sessao.solicitarConfirmacao(1);
  sessao.fechar();
  assert.equal(sessao.concluirConfirmacao(confirmacao, undefined), 'nao-confirmada');
  assert.equal(sessao.estado().aberto, false);
  assert.equal(sessao.estado().erro, null);
  assert.equal(sessao.estado().quantidadePendente, 1);
});
