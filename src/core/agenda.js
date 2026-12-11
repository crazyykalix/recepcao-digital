// Geração de horários livres a partir do expediente do cliente.
import { DIA, MINUTO, HORA, partesLocais, deLocal, faixas, chaveDia } from './tempo.js';

/**
 * Lista horários livres para um serviço.
 * @param {object} p
 * @param {object} p.config      configuração do cliente
 * @param {Date}   p.agora
 * @param {Array}  p.ocupados    agendamentos ativos [{inicio, fim}]
 * @param {string} p.servicoId
 * @param {number} [p.limite]    máximo de horários retornados
 */
export function horariosLivres({ config, agora, ocupados = [], servicoId, limite = 200 }) {
  const ag = config.agenda;
  const fuso = config.fuso;
  const servico = (config.servicos || []).find((s) => s.id === servicoId);
  const duracaoMs = (servico?.duracaoMin || ag.duracaoPadraoMin || 30) * MINUTO;
  const passoMs = (ag.intervaloMin || 30) * MINUTO;
  const capacidade = ag.capacidade || 1;
  const minimo = new Date(agora).getTime() + (ag.antecedenciaHoras ?? 2) * HORA;
  const bloqueios = new Set(ag.bloqueios || []); // datas "2026-12-25"

  const resultado = [];
  const hoje = partesLocais(agora, fuso);
  const inicioHoje = deLocal(hoje.ano, hoje.mes, hoje.dia, 0, 0, fuso).getTime();

  for (let d = 0; d <= (ag.diasAFrente ?? 14); d++) {
    const base = inicioHoje + d * DIA;
    const p = partesLocais(base + 12 * HORA, fuso);
    if (bloqueios.has(chaveDia(base + 12 * HORA, fuso))) continue;
    const janelas = faixas(ag.expediente?.[p.sigla]);
    const meiaNoite = deLocal(p.ano, p.mes, p.dia, 0, 0, fuso).getTime();

    for (const [ini, fim] of janelas) {
      for (let t = meiaNoite + ini * MINUTO; t + duracaoMs <= meiaNoite + fim * MINUTO; t += passoMs) {
        if (t < minimo) continue;
        const conflitos = ocupados.filter((o) => {
          const oi = new Date(o.inicio).getTime();
          const of = new Date(o.fim).getTime();
          return t < of && t + duracaoMs > oi;
        }).length;
        if (conflitos >= capacidade) continue;
        resultado.push({ inicio: new Date(t).toISOString(), fim: new Date(t + duracaoMs).toISOString() });
        if (resultado.length >= limite) return resultado;
      }
    }
  }
  return resultado;
}

/**
 * Escolhe poucos horários bons para oferecer ao lead: respeita a preferência
 * (manhã/tarde/noite) e espalha as opções por dias diferentes.
 */
export function sugerirHorarios({ livres, preferencia, fuso, quantidade = 3 }) {
  const periodo = {
    manha: [0, 12 * 60],
    tarde: [12 * 60, 18 * 60],
    noite: [18 * 60, 24 * 60],
  }[preferencia];

  const filtrados = periodo
    ? livres.filter((h) => {
        const p = partesLocais(h.inicio, fuso);
        const m = p.hora * 60 + p.minuto;
        return m >= periodo[0] && m < periodo[1];
      })
    : livres;
  const fonte = filtrados.length ? filtrados : livres;

  const porDia = new Map();
  for (const h of fonte) {
    const k = chaveDia(h.inicio, fuso);
    if (!porDia.has(k)) porDia.set(k, h);
  }
  const escolhidos = [...porDia.values()].slice(0, quantidade);
  for (const h of fonte) {
    if (escolhidos.length >= quantidade) break;
    if (!escolhidos.includes(h)) escolhidos.push(h);
  }
  return escolhidos.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

export function horarioDisponivel({ config, agora, ocupados, servicoId, inicio }) {
  const alvo = new Date(inicio).toISOString();
  return horariosLivres({ config, agora, ocupados, servicoId, limite: 5000 }).find((h) => h.inicio === alvo) || null;
}
