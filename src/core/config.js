// Validação da configuração de cada cliente. Erros claros antes de subir o servidor.
import { faixas, duracao, offsetEmMinutos } from './tempo.js';
import { variaveisDoModelo } from './modelos.js';

const VARIAVEIS = new Set([
  'empresa', 'atendente', 'endereco', 'link_mapa', 'link_avaliacao', 'link_agenda', 'nome', 'primeiro_nome',
  'telefone_lead', 'servico', 'pontos', 'faixa', 'motivos', 'mensagem_lead', 'resumo_ia', 'data', 'hora',
  'data_hora', 'horarios_sugeridos',
]);
const CONDICOES = new Set([null, undefined, 'sem_agendamento', 'agendamento_ativo', 'compareceu']);

export function validarConfig(c) {
  const erros = [];
  const exigir = (cond, msg) => { if (!cond) erros.push(msg); };

  exigir(c?.empresa?.nome, 'empresa.nome é obrigatório');
  exigir(Array.isArray(c?.servicos) && c.servicos.length, 'servicos precisa ter ao menos um item');
  exigir(c?.agenda?.expediente, 'agenda.expediente é obrigatório');
  try { offsetEmMinutos(c?.fuso); } catch (e) { erros.push(e.message); }

  for (const [dia, texto] of Object.entries(c?.agenda?.expediente || {})) {
    try { faixas(texto); } catch (e) { erros.push(`agenda.expediente.${dia}: ${e.message}`); }
  }
  const ids = new Set();
  for (const s of c?.servicos || []) {
    exigir(s.id && s.nome, 'cada serviço precisa de id e nome');
    exigir(!ids.has(s.id), `serviço repetido: ${s.id}`);
    ids.add(s.id);
  }
  for (const [nome, passos] of Object.entries(c?.sequencias || {})) {
    for (const p of passos) {
      exigir(c.mensagens?.[p.mensagem], `sequencias.${nome}: mensagem "${p.mensagem}" não existe em mensagens`);
      exigir(CONDICOES.has(p.se), `sequencias.${nome}: condição desconhecida "${p.se}"`);
      if (p.quando !== 'imediato') {
        try { duracao(p.quando); } catch (e) { erros.push(`sequencias.${nome}: ${e.message}`); }
      }
    }
  }
  for (const [nome, texto] of Object.entries(c?.mensagens || {})) {
    for (const v of variaveisDoModelo(texto)) {
      exigir(VARIAVEIS.has(v), `mensagens.${nome}: variável desconhecida {{${v}}}`);
    }
  }
  if (c?.sequencias?.lead_quente?.length) exigir(c?.equipe?.whatsapp, 'equipe.whatsapp é obrigatório para o alerta de lead quente');

  if (erros.length) {
    const e = new Error(`Configuração inválida (${c?.empresa?.nome || 'sem nome'}):\n- ${erros.join('\n- ')}`);
    e.erros = erros;
    throw e;
  }
  return c;
}

/** Parte da configuração que pode ir para o navegador (sem números internos da equipe). */
export function configPublica(c) {
  const { equipe, ...resto } = c;
  return resto;
}
