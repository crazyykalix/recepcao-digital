import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horariosLivres, sugerirHorarios } from '../src/core/agenda.js';
import { partesLocais } from '../src/core/tempo.js';
import { carregar } from './ajuda.js';

const config = carregar('clinica-odonto');
const agora = new Date('2026-12-10T13:00:00Z'); // qui 10h

test('respeita antecedência, expediente, almoço e domingo', () => {
  const livres = horariosLivres({ config, agora, servicoId: 'avaliacao', limite: 500 });
  assert.equal(livres[0].inicio, '2026-12-10T16:30:00.000Z'); // 13h30: 3h de antecedência + fim do almoço
  for (const h of livres) {
    const p = partesLocais(h.inicio, config.fuso);
    const min = p.hora * 60 + p.minuto;
    assert.notEqual(p.sigla, 'dom');
    assert.ok(!(min >= 12 * 60 && min < 13 * 60 + 30), `caiu no almoço: ${h.inicio}`);
  }
});

test('não oferece dias bloqueados (feriados)', () => {
  const livres = horariosLivres({ config, agora, servicoId: 'avaliacao', limite: 2000 });
  assert.ok(!livres.some((h) => h.inicio.startsWith('2026-12-25')));
});

test('capacidade: com 2 cadeiras, o horário some só no terceiro agendamento', () => {
  const alvo = { inicio: '2026-12-11T11:00:00.000Z', fim: '2026-12-11T11:30:00.000Z' };
  const com1 = horariosLivres({ config, agora, ocupados: [alvo], servicoId: 'avaliacao', limite: 500 });
  const com2 = horariosLivres({ config, agora, ocupados: [alvo, alvo], servicoId: 'avaliacao', limite: 500 });
  assert.ok(com1.some((h) => h.inicio === alvo.inicio));
  assert.ok(!com2.some((h) => h.inicio === alvo.inicio));
});

test('serviço longo não invade o almoço', () => {
  const livres = horariosLivres({ config, agora, servicoId: 'implante', limite: 500 });
  assert.ok(!livres.some((h) => partesLocais(h.inicio, config.fuso).hora === 11 && partesLocais(h.inicio, config.fuso).minuto === 30));
});

test('sugestões respeitam a preferência e espalham por dias', () => {
  const livres = horariosLivres({ config, agora, servicoId: 'avaliacao' });
  const sug = sugerirHorarios({ livres, preferencia: 'manha', fuso: config.fuso });
  assert.equal(sug.length, 3);
  assert.equal(new Set(sug.map((h) => h.inicio.slice(0, 10))).size, 3);
  for (const h of sug) assert.ok(partesLocais(h.inicio, config.fuso).hora < 12);
});
