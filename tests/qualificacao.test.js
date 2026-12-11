import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qualificar } from '../src/core/qualificacao.js';
import { carregar } from './ajuda.js';

const clinica = carregar('clinica-odonto');

test('implante + pressa + pergunta de preço = lead quente com motivos', () => {
  const r = qualificar({ servico: 'implante', urgencia: 'semana', mensagem: 'Qual o valor? Parcela?' }, clinica);
  assert.equal(r.faixa, 'quente');
  assert.equal(r.pontos, 75);
  assert.ok(r.motivos.some((m) => m.includes('valores')));
});

test('só pesquisando = frio, sem pontuação negativa', () => {
  const r = qualificar({ servico: 'limpeza', urgencia: 'pesquisando' }, clinica);
  assert.equal(r.faixa, 'frio');
  assert.equal(r.pontos, 0);
});

test('ignora acentos e maiúsculas nas palavras-chave', () => {
  const r = qualificar({ servico: 'avaliacao', urgencia: 'dor', mensagem: 'ESTÁ INCHADO e sangrando' }, clinica);
  assert.equal(r.faixa, 'quente');
  assert.ok(r.motivos.some((m) => m.includes('urgência')));
});

test('advocacia: prazo correndo vira prioridade', () => {
  const r = qualificar({ servico: 'trabalhista', urgencia: 'prazo', mensagem: 'recebi uma intimação' }, carregar('advocacia'));
  assert.equal(r.faixa, 'quente');
});
