// Motor da Recepção Digital: recebe o lead, qualifica, sugere horários, agenda
// e conduz o follow-up. Não depende de Node nem de navegador: o armazenamento,
// o canal de envio, o relógio e a IA são injetados.
import { qualificar } from './qualificacao.js';
import { horariosLivres, sugerirHorarios, horarioDisponivel } from './agenda.js';
import { planejarSequencia } from './sequencias.js';
import { renderizar, primeiroNome, normalizarTelefone, formatarTelefone } from './modelos.js';
import { formatarData, formatarHora, formatarDataHora } from './tempo.js';
import { gerarIcs } from './ics.js';

/** "Implante dentário" -> "implante dentário"; mantém siglas como "MEI". */
const minusculaInicial = (t) => (/^.[a-zà-ú]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

const nomeProprio = (t) => t.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, e, l) => e + l.toUpperCase()).replace(/\s(D[aeo]s?|E)\s/g, (m) => m.toLowerCase());

const novoId = (prefixo) =>
  `${prefixo}_${(globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 12)}`;

export class ErroValidacao extends Error {
  constructor(mensagem, campo) {
    super(mensagem);
    this.name = 'ErroValidacao';
    this.campo = campo;
    this.status = 400;
  }
}

/** Minutos que uma recepcionista gastaria em cada tarefa feita pelo motor (estimativa do painel). */
const MINUTOS_POR_MENSAGEM = 3;

export class Motor {
  /**
   * @param {object} o
   * @param {object} o.config  JSON do cliente (ver clientes/*.json)
   * @param {object} o.store   { listar(col), obter(col,id), salvar(col,obj) }
   * @param {object} o.canal   { enviar({para, texto, ...}) }
   * @param {() => Date} [o.relogio]
   * @param {object} [o.ia]    { analisar(lead, config) } opcional
   */
  constructor({ config, store, canal, relogio = () => new Date(), ia = null }) {
    this.config = config;
    this.store = store;
    this.canal = canal;
    this.relogio = relogio;
    this.ia = ia;
  }

  agora() {
    return new Date(this.relogio());
  }

  async registrar(tipo, leadId, detalhe) {
    await this.store.salvar('eventos', { id: novoId('evt'), em: this.agora().toISOString(), tipo, leadId, detalhe });
  }

  // ---------- Lead ----------

  async novoLead(dados = {}) {
    const c = this.config;
    const nome = nomeProprio(String(dados.nome || '').trim().replace(/\s+/g, ' '));
    if (nome.length < 2) throw new ErroValidacao('Informe o nome.', 'nome');
    const telefone = normalizarTelefone(dados.telefone || dados.whatsapp);
    if (!telefone) throw new ErroValidacao('WhatsApp inválido. Use DDD + número.', 'telefone');
    if (!dados.consentimento) throw new ErroValidacao('É preciso aceitar o contato pelo WhatsApp (LGPD).', 'consentimento');
    if (dados.servico && !c.servicos.some((s) => s.id === dados.servico)) throw new ErroValidacao('Serviço desconhecido.', 'servico');

    const existentes = await this.store.listar('leads');
    const repetido = existentes.find((l) => l.telefone === telefone && !['atendido', 'perdido'].includes(l.status));

    const lead = {
      ...(repetido || {}),
      id: repetido?.id || novoId('lead'),
      criadoEm: repetido?.criadoEm || this.agora().toISOString(),
      atualizadoEm: this.agora().toISOString(),
      nome,
      telefone,
      email: String(dados.email || '').trim() || null,
      servico: dados.servico || c.servicos[0]?.id,
      urgencia: dados.urgencia || null,
      preferencia: dados.preferencia || null,
      mensagem: String(dados.mensagem || '').slice(0, 1000),
      origem: dados.origem || 'site',
      consentimento: { aceito: true, em: this.agora().toISOString(), texto: c.textos?.consentimento || null },
      status: repetido?.status || 'novo',
      optout: false,
    };

    Object.assign(lead, qualificar(lead, c));

    if (this.ia) {
      try {
        lead.ia = await this.ia.analisar(lead, c);
      } catch (e) {
        lead.ia = { erro: 'IA indisponível, seguiu só com as regras.' };
      }
    }

    await this.store.salvar('leads', lead);
    await this.registrar(repetido ? 'lead_atualizado' : 'lead_novo', lead.id, `${lead.faixa} · ${lead.pontos} pts`);

    if (!repetido) {
      await this.programar(planejarSequencia({ nome: 'novo_lead', config: c, agora: this.agora(), base: { leadId: lead.id } }));
      if (lead.faixa === 'quente') {
        await this.programar(planejarSequencia({ nome: 'lead_quente', config: c, agora: this.agora(), base: { leadId: lead.id } }));
      }
    }

    const sugestoes = await this.sugestoes(lead);
    // Boas-vindas e alerta saem na hora.
    await this.processar();
    return { lead, sugestoes };
  }

  async sugestoes(lead, quantidade = 3) {
    const livres = await this.horarios(lead.servico);
    return sugerirHorarios({ livres, preferencia: lead.preferencia, fuso: this.config.fuso, quantidade });
  }

  async horarios(servicoId, limite = 200) {
    const ocupados = (await this.store.listar('agendamentos')).filter((a) => a.status === 'confirmado');
    return horariosLivres({ config: this.config, agora: this.agora(), ocupados, servicoId, limite });
  }

  async descadastrar(telefone) {
    const tel = normalizarTelefone(telefone);
    const leads = (await this.store.listar('leads')).filter((l) => l.telefone === tel);
    for (const lead of leads) {
      lead.optout = true;
      lead.status = 'descadastrado';
      await this.store.salvar('leads', lead);
      await this.cancelarPendentes((m) => m.leadId === lead.id && m.para === 'lead', 'Pediu para não receber mensagens');
      await this.registrar('descadastro', lead.id, 'Respondeu SAIR');
    }
    return leads.length;
  }

  // ---------- Agendamento ----------

  async agendar(leadId, inicio) {
    const lead = await this.store.obter('leads', leadId);
    if (!lead) throw new ErroValidacao('Lead não encontrado.', 'leadId');
    const ocupados = (await this.store.listar('agendamentos')).filter((a) => a.status === 'confirmado');
    const ativo = ocupados.find((a) => a.leadId === leadId);
    if (ativo) throw new ErroValidacao('Este contato já tem um horário marcado. Cancele ou remarque.', 'inicio');
    const slot = horarioDisponivel({ config: this.config, agora: this.agora(), ocupados, servicoId: lead.servico, inicio });
    if (!slot) throw new ErroValidacao('Esse horário acabou de ser ocupado. Escolha outro.', 'inicio');

    const agendamento = {
      id: novoId('ag'),
      leadId,
      servico: lead.servico,
      inicio: slot.inicio,
      fim: slot.fim,
      status: 'confirmado',
      criadoEm: this.agora().toISOString(),
    };
    await this.store.salvar('agendamentos', agendamento);
    lead.status = 'agendado';
    await this.store.salvar('leads', lead);
    await this.cancelarPendentes((m) => m.leadId === leadId && m.condicao === 'sem_agendamento', 'Agendou');
    await this.registrar('agendamento', leadId, formatarDataHora(slot.inicio, this.config.fuso));
    await this.programar(
      planejarSequencia({ nome: 'agendamento', config: this.config, agora: this.agora(), referencia: slot.inicio, base: { leadId, agendamentoId: agendamento.id } }),
    );
    await this.processar();
    return { agendamento, ics: this.ics(agendamento, lead) };
  }

  async cancelar(agendamentoId, motivo = 'Cancelado pelo contato') {
    const ag = await this.obterAgendamento(agendamentoId);
    ag.status = 'cancelado';
    ag.motivo = motivo;
    await this.store.salvar('agendamentos', ag);
    const lead = await this.store.obter('leads', ag.leadId);
    lead.status = 'novo';
    await this.store.salvar('leads', lead);
    await this.cancelarPendentes((m) => m.agendamentoId === ag.id, 'Agendamento cancelado');
    await this.registrar('cancelamento', ag.leadId, motivo);
    await this.programar(planejarSequencia({ nome: 'cancelamento', config: this.config, agora: this.agora(), base: { leadId: ag.leadId, agendamentoId: ag.id } }));
    await this.processar();
    return ag;
  }

  async marcarResultado(agendamentoId, compareceu) {
    const ag = await this.obterAgendamento(agendamentoId);
    ag.status = compareceu ? 'atendido' : 'falta';
    await this.store.salvar('agendamentos', ag);
    const lead = await this.store.obter('leads', ag.leadId);
    lead.status = compareceu ? 'atendido' : 'novo';
    await this.store.salvar('leads', lead);
    await this.registrar(compareceu ? 'atendido' : 'falta', ag.leadId, formatarDataHora(ag.inicio, this.config.fuso));
    if (!compareceu) {
      await this.cancelarPendentes((m) => m.agendamentoId === ag.id, 'Faltou');
      await this.programar(planejarSequencia({ nome: 'falta', config: this.config, agora: this.agora(), base: { leadId: ag.leadId, agendamentoId: ag.id } }));
    }
    await this.processar();
    return ag;
  }

  async obterAgendamento(id) {
    const ag = await this.store.obter('agendamentos', id);
    if (!ag) throw new ErroValidacao('Agendamento não encontrado.', 'agendamentoId');
    return ag;
  }

  ics(agendamento, lead) {
    const c = this.config;
    const servico = c.servicos.find((s) => s.id === agendamento.servico);
    return gerarIcs({
      id: agendamento.id,
      inicio: agendamento.inicio,
      fim: agendamento.fim,
      titulo: `${servico?.nome || 'Atendimento'} · ${c.empresa.nome}`,
      descricao: `Olá, ${primeiroNome(lead.nome)}! Até lá. Precisa remarcar? Fale com a gente no WhatsApp.`,
      local: c.empresa.endereco,
      organizador: c.empresa.nome,
    });
  }

  // ---------- Mensagens ----------

  async programar(mensagens) {
    for (const m of mensagens) await this.store.salvar('mensagens', { id: novoId('msg'), ...m });
  }

  async cancelarPendentes(filtro, motivo) {
    const msgs = (await this.store.listar('mensagens')).filter((m) => m.status === 'pendente' && filtro(m));
    for (const m of msgs) {
      m.status = 'cancelada';
      m.motivoCancelamento = motivo;
      m.canceladaEm = this.agora().toISOString();
      await this.store.salvar('mensagens', m);
    }
  }

  async condicaoValida(m, lead) {
    if (m.para === 'lead' && (lead.optout || !lead.consentimento?.aceito)) return 'Sem consentimento ou descadastrado';
    const ags = await this.store.listar('agendamentos');
    const ag = m.agendamentoId ? ags.find((a) => a.id === m.agendamentoId) : null;
    switch (m.condicao) {
      case 'sem_agendamento':
        return ags.some((a) => a.leadId === lead.id && a.status === 'confirmado') ? 'Já agendou' : null;
      case 'agendamento_ativo':
        return ag?.status === 'confirmado' ? null : 'Agendamento não está ativo';
      case 'compareceu':
        return ag && ['confirmado', 'atendido'].includes(ag.status) ? null : 'Não compareceu ou cancelou';
      default:
        return null;
    }
  }

  async variaveis(m, lead) {
    const c = this.config;
    const fuso = c.fuso;
    const servico = c.servicos.find((s) => s.id === lead.servico);
    const ag = m.agendamentoId ? await this.store.obter('agendamentos', m.agendamentoId) : null;
    const v = {
      empresa: c.empresa.nome,
      atendente: c.empresa.atendente || 'equipe',
      endereco: c.empresa.endereco || '',
      link_mapa: c.links?.mapa || '',
      link_avaliacao: c.links?.avaliacao || '',
      link_agenda: c.links?.agenda ? `${c.links.agenda}?lead=${lead.id}` : '',
      nome: lead.nome,
      primeiro_nome: primeiroNome(lead.nome),
      telefone_lead: formatarTelefone(lead.telefone),
      servico: minusculaInicial(servico?.nome || ''),
      pontos: lead.pontos,
      faixa: lead.faixa,
      motivos: (lead.motivos || []).join(', '),
      mensagem_lead: lead.mensagem || '(sem mensagem)',
      resumo_ia: lead.ia?.resumo || '',
    };
    if (ag) {
      v.data = formatarData(ag.inicio, fuso);
      v.hora = formatarHora(ag.inicio, fuso);
      v.data_hora = formatarDataHora(ag.inicio, fuso);
    }
    if (/horarios_sugeridos/.test(c.mensagens?.[m.mensagem] || '')) {
      const sug = await this.sugestoes(lead);
      v.horarios_sugeridos = sug.map((h) => `• ${formatarDataHora(h.inicio, fuso)}`).join('\n');
    }
    return v;
  }

  /** Envia o que estiver vencido. Chame em intervalo (servidor) ou ao avançar o relógio (demo). */
  async processar() {
    const agora = this.agora().getTime();
    const vencidas = (await this.store.listar('mensagens'))
      .filter((m) => m.status === 'pendente' && new Date(m.programadaPara).getTime() <= agora)
      .sort((a, b) => a.programadaPara.localeCompare(b.programadaPara));
    const processadas = [];

    for (const m of vencidas) {
      const lead = await this.store.obter('leads', m.leadId);
      const bloqueio = lead ? await this.condicaoValida(m, lead) : 'Lead removido';
      if (bloqueio) {
        m.status = 'cancelada';
        m.motivoCancelamento = bloqueio;
        m.canceladaEm = new Date(agora).toISOString();
        await this.store.salvar('mensagens', m);
        processadas.push(m);
        continue;
      }
      const modelo = this.config.mensagens?.[m.mensagem];
      if (!modelo) {
        m.status = 'falhou';
        m.erro = `Modelo "${m.mensagem}" não existe na configuração`;
        await this.store.salvar('mensagens', m);
        processadas.push(m);
        continue;
      }
      const variaveis = await this.variaveis(m, lead);
      m.texto = renderizar(modelo, variaveis);
      const destino = m.para === 'equipe' ? normalizarTelefone(this.config.equipe?.whatsapp) : lead.telefone;
      m.destino = destino;
      try {
        const r = await this.canal.enviar({ para: destino, texto: m.texto, mensagem: m.mensagem, variaveis, paraEquipe: m.para === 'equipe' });
        m.status = r.status;
        m.link = r.link || null;
        m.idExterno = r.idExterno || null;
        m.enviadaEm = new Date(agora).toISOString();
      } catch (e) {
        m.status = 'falhou';
        m.erro = e.message;
      }
      await this.store.salvar('mensagens', m);
      processadas.push(m);
    }
    return processadas;
  }

  async proximoEnvio() {
    const pend = (await this.store.listar('mensagens')).filter((m) => m.status === 'pendente');
    pend.sort((a, b) => a.programadaPara.localeCompare(b.programadaPara));
    return pend[0]?.programadaPara || null;
  }

  // ---------- Painel ----------

  async painel() {
    const [leads, agendamentos, mensagens, eventos] = await Promise.all(
      ['leads', 'agendamentos', 'mensagens', 'eventos'].map((c) => this.store.listar(c)),
    );
    const enviadas = mensagens.filter((m) => ['enviada', 'simulada'].includes(m.status));
    const comAgendamento = new Set(agendamentos.filter((a) => a.status !== 'cancelado').map((a) => a.leadId));
    const ordenar = (campo) => (a, b) => String(b[campo]).localeCompare(String(a[campo]));
    return {
      agora: this.agora().toISOString(),
      kpis: {
        leads: leads.length,
        quentes: leads.filter((l) => l.faixa === 'quente').length,
        agendados: comAgendamento.size,
        conversao: leads.length ? Math.round((comAgendamento.size / leads.length) * 100) : 0,
        enviadas: enviadas.length,
        programadas: mensagens.filter((m) => m.status === 'pendente').length,
        minutosEconomizados: enviadas.length * MINUTOS_POR_MENSAGEM,
      },
      proximoEnvio: await this.proximoEnvio(),
      leads: [...leads].sort(ordenar('criadoEm')),
      agendamentos: [...agendamentos].sort((a, b) => a.inicio.localeCompare(b.inicio)),
      mensagens: [...mensagens].sort((a, b) => a.programadaPara.localeCompare(b.programadaPara)),
      eventos: [...eventos].sort(ordenar('em')).slice(0, 40),
    };
  }
}
