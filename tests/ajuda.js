import fs from 'node:fs';
import { Motor } from '../src/core/motor.js';
import { StoreMemoria, CanalDemo } from '../src/core/adaptadores.js';

export const carregar = (id) => JSON.parse(fs.readFileSync(new URL(`../clientes/${id}.json`, import.meta.url)));

/** Motor com relógio controlável. Início padrão: quinta, 10/12/2026, 10:00 em Brasília. */
export function montar({ cliente = 'clinica-odonto', inicio = '2026-12-10T13:00:00Z', canal = new CanalDemo(), ia = null, config } = {}) {
  let agora = new Date(inicio).getTime();
  const motor = new Motor({ config: config || carregar(cliente), store: new StoreMemoria(), canal, relogio: () => new Date(agora), ia });
  const avancar = async (ms) => { agora += ms; return motor.processar(); };
  return { motor, avancar, agora: () => new Date(agora) };
}

export const leadBase = (extra = {}) => ({
  nome: 'Marina Duarte', telefone: '(41) 90000-1234', servico: 'implante', urgencia: 'semana',
  preferencia: 'manha', mensagem: 'Queria saber o valor, dá pra parcelar?', consentimento: true, ...extra,
});
