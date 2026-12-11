import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partesLocais, deLocal, duracao, faixas, ajustarParaJanela, formatarDataHora, HORA } from '../src/core/tempo.js';

test('converte UTC para o horário de Brasília', () => {
  const p = partesLocais('2026-12-10T13:00:00Z', '-03:00');
  assert.deepEqual([p.hora, p.sigla, p.dia], [10, 'qui', 10]);
  assert.equal(deLocal(2026, 12, 10, 10, 0, '-03:00').toISOString(), '2026-12-10T13:00:00.000Z');
});

test('lê durações e faixas de horário', () => {
  assert.equal(duracao('-24h'), -24 * HORA);
  assert.equal(duracao('+30m'), 30 * 60_000);
  assert.deepEqual(faixas('08:00-12:00, 13:30-18:00'), [[480, 720], [810, 1080]]);
  assert.throws(() => duracao('amanhã'), /Duração inválida/);
  assert.throws(() => faixas('12:00-08:00'), /inválida/);
});

test('mensagem fora da janela sai na abertura seguinte', () => {
  const janela = { horario: '08:00-20:00', dias: ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'] };
  // quinta 22h -> sexta 8h
  assert.equal(ajustarParaJanela('2026-12-11T01:00:00Z', janela, '-03:00').toISOString(), '2026-12-11T11:00:00.000Z');
  // sábado 21h -> segunda 8h (domingo fora)
  assert.equal(ajustarParaJanela('2026-12-13T00:00:00Z', janela, '-03:00').toISOString(), '2026-12-14T11:00:00.000Z');
  // dentro da janela: não mexe
  assert.equal(ajustarParaJanela('2026-12-10T15:00:00Z', janela, '-03:00').toISOString(), '2026-12-10T15:00:00.000Z');
});

test('formata data por extenso em português', () => {
  assert.equal(formatarDataHora('2026-12-14T17:30:00Z', '-03:00'), 'segunda, 14/12 às 14:30');
});
