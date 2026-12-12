// Planejamento das sequências de mensagens (boas-vindas, follow-up, lembretes, pós-atendimento).
import { duracao, ajustarParaJanela, partesLocais, deLocal, faixas, MINUTO, DIA } from './tempo.js';

/** Último instante permitido da janela antes de `data` (para lembretes que não podem atrasar). */
function recuarParaJanela(data, janela, fuso) {
  const [ini, fim] = faixas(janela.horario || '08:00-20:00')[0];
  const dias = janela.dias || ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  let t = new Date(data).getTime();
  for (let i = 0; i < 14; i++) {
    const p = partesLocais(t, fuso);
    const min = p.hora * 60 + p.minuto;
    if (dias.includes(p.sigla)) {
      if (min >= ini && min < fim) return new Date(t);
      if (min >= fim) return deLocal(p.ano, p.mes, p.dia, Math.floor((fim - 15) / 60), (fim - 15) % 60, fuso);
    }
    const ontem = deLocal(p.ano, p.mes, p.dia, 23, 59, fuso).getTime() - DIA;
    t = ontem;
  }
  return new Date(t);
}

/**
 * Transforma os passos de uma sequência em mensagens programadas.
 * @param {object} p
 * @param {string} p.nome        nome da sequência (novo_lead, agendamento, ...)
 * @param {object} p.config
 * @param {Date}   p.agora
 * @param {Date}   [p.referencia] início do agendamento, para passos relativos a ele
 * @param {object} p.base        campos comuns (leadId, agendamentoId)
 */
export function planejarSequencia({ nome, config, agora, referencia, base }) {
  const passos = config.sequencias?.[nome] || [];
  const janela = config.janelaEnvio;
  const fuso = config.fuso;
  const agoraMs = new Date(agora).getTime();
  const planejadas = [];

  for (const passo of passos) {
    const paraEquipe = passo.para === 'equipe';
    let quando;
    if (passo.quando === 'imediato' || !referencia) {
      quando = new Date(agoraMs + (passo.quando === 'imediato' ? 0 : duracao(passo.quando)));
    } else {
      quando = new Date(new Date(referencia).getTime() + duracao(passo.quando));
    }

    const antesDoAtendimento = referencia && passo.quando.startsWith('-');
    // Resposta a algo que a pessoa acabou de fazer (enviou o formulário, agendou) sai na hora,
    // mesmo à noite: foi ela quem puxou a conversa. Use "foraDaJanela": true no passo.
    if (!paraEquipe && janela && !passo.foraDaJanela) {
      // Lembrete antes do atendimento nunca atrasa: se cair fora da janela, adianta.
      quando = antesDoAtendimento ? recuarParaJanela(quando, janela, fuso) : ajustarParaJanela(quando, janela, fuso);
    }

    // Lembrete que já passou (agendou em cima da hora) não faz sentido.
    if (antesDoAtendimento && quando.getTime() < agoraMs) continue;
    if (quando.getTime() < agoraMs) quando = new Date(agoraMs);

    // Evita dois lembretes colados (ex.: 24h e 2h caindo no mesmo horário pela janela).
    const colado = planejadas.some((m) => Math.abs(new Date(m.programadaPara) - quando) < 60 * MINUTO && m.condicao === (passo.se || null) && antesDoAtendimento);
    if (colado) continue;

    planejadas.push({
      ...base,
      sequencia: nome,
      mensagem: passo.mensagem,
      para: paraEquipe ? 'equipe' : 'lead',
      condicao: passo.se || null,
      programadaPara: quando.toISOString(),
      status: 'pendente',
    });
  }
  return planejadas;
}
