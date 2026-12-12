import { criarApi } from './api.js';
import { formatarDataHora, formatarHora, formatarData, chaveDia } from './core/tempo.js';
import { formatarTelefone } from './core/modelos.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const linkar = (t) => esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\//, '').slice(0, 34)}${u.length > 42 ? '…' : ''}</a>`);

const estado = {
  api: null, cliente: null, config: null, painel: null, aba: 'leads', conversa: null,
  site: { etapa: 'form', lead: null, sugestoes: [], agendamento: null, erro: null, campo: null },
};

// ---------- exemplos fictícios por nicho ----------
const NOMES = ['Marina Duarte', 'Carlos Menezes', 'Beatriz Rocha', 'Rafael Antunes', 'Lívia Moraes', 'Thiago Prado', 'Helena Vasconcelos', 'André Siqueira', 'Paula Teixeira', 'Gustavo Lins'];
const EXEMPLOS = {
  'clinica-odonto': [
    { servico: 'implante', urgencia: 'semana', preferencia: 'manha', mensagem: 'Perdi um dente faz uns meses e queria saber o valor do implante, se dá pra parcelar.' },
    { servico: 'avaliacao', urgencia: 'dor', preferencia: 'tarde', mensagem: 'Estou com dor e o rosto um pouco inchado desde ontem.' },
    { servico: 'clareamento', urgencia: 'pesquisando', preferencia: 'tarde', mensagem: 'Queria entender como funciona.' },
    { servico: 'alinhadores', urgencia: 'mes', preferencia: 'manha', mensagem: 'Tenho interesse em alinhador, quanto fica mais ou menos?' },
  ],
  advocacia: [
    { servico: 'trabalhista', urgencia: 'prazo', preferencia: 'manha', mensagem: 'Fui demitido semana passada e não pagaram as verbas. Recebi uma notificação.' },
    { servico: 'empresarial', urgencia: 'semana', preferencia: 'tarde', mensagem: 'Preciso revisar o contrato social com meu sócio.' },
    { servico: 'consumidor', urgencia: 'duvida', preferencia: 'tarde', mensagem: 'Comprei um produto com defeito, tenho direito a troca?' },
  ],
  contabilidade: [
    { servico: 'troca', urgencia: 'mes', preferencia: 'manha', mensagem: 'Tenho 6 funcionários, lucro presumido, e o contador atual atrasa a folha.' },
    { servico: 'abertura', urgencia: 'trimestre', preferencia: 'tarde', mensagem: 'Quero abrir uma empresa de serviços.' },
    { servico: 'irpf', urgencia: 'pesquisando', preferencia: 'tarde', mensagem: 'Caí na malha fina ano passado.' },
  ],
};
let indiceExemplo = 0;

const ROTULOS = {
  boas_vindas: 'Boas-vindas', lembrete_agendar: 'Lembrete para agendar', ultima_tentativa: 'Última tentativa',
  alerta_equipe: 'Alerta para a equipe', confirmacao: 'Confirmação', lembrete_24h: 'Lembrete 24h antes',
  lembrete_2h: 'Lembrete 2h antes', pos_atendimento: 'Pedido de avaliação', remarcar: 'Convite para remarcar', falta: 'Resgate de falta',
};
const rotulo = (chave) => ROTULOS[chave] || chave.replace(/_/g, ' ');

// ---------- utilidades ----------
function toast(html) {
  const t = $('#toast');
  t.innerHTML = html;
  t.classList.add('visivel');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('visivel'), 3200);
}
const fuso = () => estado.config.fuso;
const nomeServico = (id) => estado.config.servicos.find((s) => s.id === id)?.nome || id;
const iniciais = (n) => n.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

function animarNumero(el, valor, sufixo = '') {
  const de = Number(el.dataset.valor || 0);
  el.dataset.valor = valor;
  if (de === valor || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = valor + sufixo; return; }
  const ini = performance.now();
  const passo = (t) => {
    const p = Math.min(1, (t - ini) / 600);
    el.textContent = Math.round(de + (valor - de) * (1 - (1 - p) ** 3)) + sufixo;
    if (p < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

// ---------- site do cliente ----------
function aplicarMarca() {
  const m = estado.config.marca || {};
  const raiz = document.documentElement.style;
  raiz.setProperty('--c-primaria', m.corPrimaria || '#1F4E5F');
  raiz.setProperty('--c-destaque', m.corDestaque || '#E9B872');
  raiz.setProperty('--c-fundo', m.fundo || '#F7F4EF');
  $('#dominio').textContent = `${estado.config.id}.exemplo/agendar`;
}

function chips(nome, opcoes) {
  return `<div class="chips">${opcoes.map((o, i) => `<label><input type="radio" name="${nome}" value="${o.id}" ${i === 0 && nome === 'preferencia' ? 'checked' : ''}><span>${esc(o.nome)}</span></label>`).join('')}</div>`;
}

function renderSite() {
  const c = estado.config;
  const s = estado.site;
  const cabeca = `<div class="site-cabeca"><div class="site-logo">${esc(c.empresa.nome[0])}</div><div><strong>${esc(c.empresa.nome)}</strong><small>${esc(c.empresa.aviso || '')}</small></div></div>`;

  if (s.etapa === 'form') {
    $('#site').innerHTML = `${cabeca}
      <h3>${esc(c.marca?.tituloFormulario || 'Agende seu horário')}</h3>
      <p class="sub">${esc(c.marca?.subtituloFormulario || '')}</p>
      <form class="form" id="form" novalidate>
        <div class="duas">
          <div class="campo ${s.campo === 'nome' ? 'erro' : ''}"><label for="f-nome">Nome</label><input id="f-nome" name="nome" autocomplete="name" required></div>
          <div class="campo ${s.campo === 'telefone' ? 'erro' : ''}"><label for="f-tel">WhatsApp</label><input id="f-tel" name="telefone" inputmode="tel" placeholder="(41) 90000-0000" required></div>
        </div>
        <div class="campo"><label for="f-servico">Como podemos ajudar?</label>
          <select id="f-servico" name="servico">${c.servicos.map((sv) => `<option value="${sv.id}">${esc(sv.nome)}</option>`).join('')}</select></div>
        <fieldset class="campo"><legend>Para quando?</legend>${chips('urgencia', c.formulario?.urgencia || [])}</fieldset>
        <fieldset class="campo"><legend>Melhor período</legend>${chips('preferencia', c.formulario?.preferencia || [])}</fieldset>
        <div class="campo"><label for="f-msg">Quer contar mais? <span class="opcional">(opcional)</span></label><textarea id="f-msg" name="mensagem" rows="2"></textarea></div>
        <div class="campo"><label for="f-email">E-mail <span class="opcional">(opcional)</span></label><input id="f-email" name="email" type="email" autocomplete="email"></div>
        <label class="consentimento"><input type="checkbox" name="consentimento" ${s.campo === 'consentimento' ? 'autofocus' : ''}> ${esc(c.textos?.consentimento || 'Aceito ser contatado pelo WhatsApp.')}</label>
        <p class="erro-msg" role="alert">${esc(s.erro || '')}</p>
        <button class="botao" type="submit">Ver horários disponíveis →</button>
      </form>`;
    $('#form').addEventListener('submit', enviarForm);
    return;
  }

  if (s.etapa === 'slots') {
    $('#site').innerHTML = `${cabeca}
      <h3>Prontinho, ${esc(s.lead.primeiroNome)}.</h3>
      <p class="sub">Escolha um horário. A confirmação chega no seu WhatsApp.</p>
      <div class="slots">${s.sugestoes.map((h, i) => `
        <button class="slot" data-inicio="${h.inicio}" style="animation-delay:${i * 60}ms">
          <span>${esc(formatarData(h.inicio, fuso()))}<br><small>${esc(nomeServico(estado.site.servico))}</small></span><b>${formatarHora(h.inicio, fuso())}</b>
        </button>`).join('') || '<div class="vazio">Sem horários livres nos próximos dias.</div>'}
      </div>
      <p class="erro-msg" role="alert">${esc(s.erro || '')}</p>
      <div class="slots-rodape"><button class="link" id="mais">Ver outros horários</button><a class="link so-estreito" href="#whatsapp">Ver a mensagem no WhatsApp ↓</a></div>`;
    $('#site').querySelectorAll('.slot').forEach((b) => b.addEventListener('click', () => escolherHorario(b.dataset.inicio)));
    $('#mais').addEventListener('click', async () => {
      s.sugestoes = await estado.api.horarios(estado.cliente, s.servico, s.preferencia);
      renderSite();
    });
    return;
  }

  const ag = s.agendamento;
  $('#site').innerHTML = `${cabeca}
    <div class="confirmado">
      <div class="check"><svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h3>Horário confirmado</h3>
      <p>${esc(nomeServico(ag.servico))}<br><strong>${esc(formatarDataHora(ag.inicio, fuso()))}</strong></p>
      <div class="acoes">
        <button class="botao" id="ics">Salvar na agenda (.ics)</button>
        <button class="botao claro" id="novo">Novo atendimento</button>
      </div>
    </div>`;
  $('#ics').addEventListener('click', async () => {
    const texto = await estado.api.ics(estado.cliente, ag.id);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([texto], { type: 'text/calendar' })), download: 'agendamento.ics' });
    a.click();
  });
  $('#novo').addEventListener('click', () => { estado.site = { etapa: 'form' }; renderSite(); });
}

async function enviarForm(ev) {
  ev.preventDefault();
  const f = new FormData(ev.target);
  const dados = Object.fromEntries(f.entries());
  dados.consentimento = f.get('consentimento') === 'on';
  dados.origem = 'formulário do site';
  const botao = ev.target.querySelector('button[type=submit]');
  botao.disabled = true;
  botao.textContent = 'Qualificando…';
  try {
    const r = await estado.api.novoLead(estado.cliente, dados);
    estado.site = { etapa: 'slots', lead: r.lead, sugestoes: r.sugestoes, servico: dados.servico, preferencia: dados.preferencia };
    estado.conversa = r.lead.id;
    renderSite();
    await atualizarPainel();
    const aviso = { quente: 'lead <b>quente</b>: a equipe foi avisada', morno: 'lead <b>morno</b>', frio: 'lead <b>frio</b>' }[r.lead.faixa];
    toast(`Novo ${aviso}. Boas-vindas enviadas com horários.`);
  } catch (e) {
    Object.assign(estado.site, { erro: e.message, campo: e.campo });
    const valores = dados;
    renderSite();
    for (const [k, v] of Object.entries(valores)) {
      const el = $(`#form [name="${k}"]`);
      if (!el) continue;
      if (el.type === 'radio') $(`#form [name="${k}"][value="${v}"]`)?.click();
      else if (el.type !== 'checkbox') el.value = v;
    }
  }
}

async function escolherHorario(inicio) {
  try {
    const r = await estado.api.agendar(estado.cliente, estado.site.lead.id, inicio);
    estado.site.etapa = 'ok';
    estado.site.agendamento = r.agendamento;
    renderSite();
    await atualizarPainel();
    toast('Agendado. Confirmação enviada e <b>lembretes programados</b>.');
  } catch (e) {
    estado.site.erro = e.message;
    estado.site.sugestoes = await estado.api.horarios(estado.cliente, estado.site.servico, estado.site.preferencia);
    renderSite();
  }
}

function preencherExemplo() {
  if (estado.site.etapa !== 'form') { estado.site = { etapa: 'form' }; renderSite(); }
  const lista = EXEMPLOS[estado.cliente] || EXEMPLOS['clinica-odonto'];
  const ex = lista[indiceExemplo % lista.length];
  const nome = NOMES[(indiceExemplo * 3 + estado.cliente.length) % NOMES.length];
  indiceExemplo++;
  const ddd = estado.config.equipe?.whatsapp?.slice(0, 2) || '41';
  const set = (n, v) => { const el = $(`#form [name="${n}"]`); if (el) el.value = v; };
  set('nome', nome);
  set('telefone', `(${ddd}) 90000-${String(1000 + Math.floor(Math.random() * 8999))}`);
  set('servico', ex.servico);
  set('mensagem', ex.mensagem);
  set('email', indiceExemplo % 2 ? `${nome.split(' ')[0].toLowerCase()}@exemplo.com` : '');
  $(`#form [name="urgencia"][value="${ex.urgencia}"]`)?.click();
  $(`#form [name="preferencia"][value="${ex.preferencia}"]`)?.click();
  $('#form [name="consentimento"]').checked = true;
}

// ---------- painel ----------
async function atualizarPainel() {
  estado.painel = await estado.api.painel(estado.cliente);
  renderRelogio();
  renderKpis();
  renderPainel();
  renderChat();
}

function renderRelogio() {
  const p = estado.painel;
  $('#agora').textContent = formatarDataHora(p.agora, fuso());
  const prox = p.mensagens.find((m) => m.status === 'pendente');
  $('#proximo').innerHTML = prox
    ? `Próximo envio: <b>${esc(rotulo(prox.mensagem).toLowerCase())}</b> para ${esc(nomeDoLead(prox.leadId, prox.para))}, ${esc(formatarDataHora(prox.programadaPara, fuso()))}`
    : 'Nenhuma mensagem na fila. Envie o formulário para começar.';
}

function renderKpis() {
  const k = estado.painel.kpis;
  const itens = [
    ['leads', 'Leads', k.leads],
    ['quentes', 'Quentes', k.quentes],
    ['agendados', 'Agendados', k.agendados],
    ['conversao', 'Conversão', k.conversao, '%'],
    ['min', 'Minutos poupados da recepção', k.minutosEconomizados, '', 'acento'],
  ];
  if (!$('#kpis').children.length) {
    $('#kpis').innerHTML = itens.map(([id, rot, , , cls]) => `<div class="kpi ${cls || ''}"><small>${rot}</small><strong data-kpi="${id}">0</strong></div>`).join('');
  }
  for (const [id, , valor, suf] of itens) animarNumero($(`[data-kpi="${id}"]`), valor, suf || '');
}

const nomeDoLead = (id, para) => (para === 'equipe' ? 'a equipe' : estado.painel.leads.find((l) => l.id === id)?.nome.split(' ')[0] || 'contato');

function renderPainel() {
  const p = estado.painel;
  const contagem = { leads: p.leads.length, agenda: p.agendamentos.filter((a) => a.status === 'confirmado').length, fila: p.mensagens.filter((m) => m.status === 'pendente').length };
  document.querySelectorAll('.abas button').forEach((b) => {
    b.setAttribute('aria-selected', b.dataset.aba === estado.aba);
    b.innerHTML = `${b.textContent.replace(/\d+$/, '').trim()} <span class="contador">${contagem[b.dataset.aba]}</span>`;
  });
  const el = $('#painel');

  if (estado.aba === 'leads') {
    el.innerHTML = p.leads.length ? p.leads.map((l) => `
      <article class="item clicavel ${estado.conversa === l.id ? 'ativo' : ''}" data-lead="${l.id}">
        <div class="item-linha"><strong>${esc(l.nome)}</strong><span class="badge ${l.faixa}">${l.faixa} · ${l.pontos}</span>
          <span class="direita status ${l.status}">${esc(l.status)}</span></div>
        <div class="item-meta">${esc(nomeServico(l.servico))} · ${esc(formatarTelefone(l.telefone))} · ${esc(formatarDataHora(l.criadoEm, fuso()))}</div>
        ${l.motivos?.length ? `<div class="item-motivos">${l.motivos.map((m) => `<span>${esc(m)}</span>`).join('')}</div>` : ''}
        ${l.ia?.resumo ? `<div class="ia">IA: ${esc(l.ia.resumo)}</div>` : ''}
      </article>`).join('') : '<div class="vazio">Os leads do formulário aparecem aqui, já pontuados.</div>';
  } else if (estado.aba === 'agenda') {
    const ags = p.agendamentos;
    el.innerHTML = ags.length ? ags.map((a) => {
      const lead = p.leads.find((l) => l.id === a.leadId);
      return `<article class="item">
        <div class="item-linha"><strong>${esc(formatarDataHora(a.inicio, fuso()))}</strong><span class="direita status ${a.status}">${esc(a.status)}</span></div>
        <div class="item-meta">${esc(lead?.nome)} · ${esc(nomeServico(a.servico))}</div>
        ${a.status === 'confirmado' ? `<div class="mini-botoes">
          <button data-acao="compareceu" data-id="${a.id}">Compareceu</button>
          <button data-acao="faltou" data-id="${a.id}">Faltou</button>
          <button data-acao="cancelar" data-id="${a.id}">Cancelar</button></div>` : ''}
      </article>`;
    }).join('') : '<div class="vazio">Nenhum horário marcado ainda.</div>';
  } else {
    const fila = p.mensagens.filter((m) => m.status === 'pendente');
    el.innerHTML = fila.length ? fila.map((m) => `
      <article class="item">
        <div class="item-linha"><strong>${esc(rotulo(m.mensagem))}</strong>
          <span class="etiqueta ${m.para === 'equipe' ? 'equipe' : ''}">${m.para === 'equipe' ? 'equipe' : esc(nomeDoLead(m.leadId))}</span>
          <span class="direita fila-quando">${esc(formatarDataHora(m.programadaPara, fuso()))}</span></div>
        ${m.condicao ? `<div class="item-meta">Só sai se: ${esc({ sem_agendamento: 'ainda não tiver agendado', agendamento_ativo: 'o horário continuar de pé', compareceu: 'tiver comparecido' }[m.condicao])}</div>` : ''}
      </article>`).join('') : '<div class="vazio">Fila vazia. Lembretes e follow-ups aparecem aqui antes de sair.</div>';
  }
}

// ---------- WhatsApp ----------
const momento = (m) => m.enviadaEm || m.canceladaEm || m.programadaPara;
function renderChat() {
  const p = estado.painel;
  const comMsgs = p.leads.filter((l) => p.mensagens.some((m) => m.leadId === l.id && m.para === 'lead'));
  const temEquipe = p.mensagens.some((m) => m.para === 'equipe');
  if (!estado.conversa && comMsgs[0]) estado.conversa = comMsgs[0].id;

  $('#conversas').innerHTML = [
    ...comMsgs.map((l) => `<button data-conversa="${l.id}" aria-pressed="${estado.conversa === l.id}">${esc(l.nome.split(' ')[0])}</button>`),
    temEquipe ? `<button data-conversa="equipe" aria-pressed="${estado.conversa === 'equipe'}">🔔 Equipe</button>` : '',
  ].join('');

  const equipe = estado.conversa === 'equipe';
  const lead = p.leads.find((l) => l.id === estado.conversa);
  $('#chat-nome').textContent = equipe ? 'Equipe (alertas internos)' : lead ? lead.nome : 'Nenhuma conversa';
  $('#chat-sub').textContent = equipe ? 'Leads quentes chegam aqui na hora' : lead ? formatarTelefone(lead.telefone) : 'Envie o formulário para começar';
  $('#chat-avatar').textContent = equipe ? '🔔' : lead ? iniciais(lead.nome) : '?';

  const msgs = p.mensagens
    .filter((m) => (equipe ? m.para === 'equipe' : m.leadId === estado.conversa && m.para === 'lead'))
    .sort((a, b) => momento(a).localeCompare(momento(b)));

  if (!msgs.length) { $('#chat').innerHTML = '<div class="vazio">As mensagens automáticas aparecem aqui.</div>'; return; }

  let diaAnterior = '';
  const chat = $('#chat');
  const jaVistas = new Set([...chat.querySelectorAll('[data-msg]')].map((e) => e.dataset.msg + e.className));
  chat.innerHTML = msgs.map((m) => {
    const quando = momento(m);
    const dia = chaveDia(quando, fuso());
    const sep = dia !== diaAnterior ? `<div class="dia-chat">${esc(formatarData(quando, fuso()))}</div>` : '';
    diaAnterior = dia;
    const nome = rotulo(m.mensagem);
    if (m.status === 'pendente') {
      return `${sep}<div class="bolha programada" data-msg="${m.id}"><span class="rotulo">⏱ Programada · ${esc(nome)}</span>Sai ${esc(formatarDataHora(m.programadaPara, fuso()))}<span class="hora">na fila</span></div>`;
    }
    if (m.status === 'cancelada') {
      return `${sep}<div class="bolha cancelada" data-msg="${m.id}"><span class="rotulo">Não enviada · ${esc(m.motivoCancelamento || '')}</span>${esc(nome)}<span class="hora">${formatarHora(quando, fuso())}</span></div>`;
    }
    return `${sep}<div class="bolha" data-msg="${m.id}">${linkar(m.texto)}<span class="hora">${formatarHora(quando, fuso())} ✓✓</span></div>`;
  }).join('');
  chat.querySelectorAll('[data-msg]').forEach((e) => { if (jaVistas.has(e.dataset.msg + e.className)) e.style.animation = 'none'; });
  chat.scrollTop = chat.scrollHeight;
}

// ---------- eventos ----------
async function trocarCliente(id) {
  estado.cliente = id;
  estado.config = await estado.api.config(id);
  estado.site = { etapa: 'form' };
  estado.conversa = null;
  indiceExemplo = 0;
  document.querySelectorAll('#clientes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cliente === id));
  aplicarMarca();
  renderSite();
  await atualizarPainel();
}

function ligarEventos() {
  $('#exemplo').addEventListener('click', preencherExemplo);
  document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => { estado.aba = b.dataset.aba; renderPainel(); }));
  document.querySelectorAll('[data-avancar]').forEach((b) => b.addEventListener('click', async () => {
    const v = b.dataset.avancar;
    const antes = estado.painel.kpis.enviadas;
    await estado.api.avancar(estado.cliente, v === 'proximo' ? 'proximo' : Number(v));
    await atualizarPainel();
    const novas = estado.painel.kpis.enviadas - antes;
    toast(novas > 0 ? `Relógio avançou. <b>${novas} mensagem${novas > 1 ? 's' : ''}</b> ${novas > 1 ? 'saíram' : 'saiu'} da fila.` : 'Relógio avançou. Nada venceu neste intervalo.');
  }));
  $('#reiniciar').addEventListener('click', async () => {
    await estado.api.reiniciar(estado.cliente);
    estado.site = { etapa: 'form' };
    estado.conversa = null;
    $('#kpis').innerHTML = '';
    renderSite();
    await atualizarPainel();
    toast('Demonstração reiniciada.');
  });
  $('#painel').addEventListener('click', async (ev) => {
    const acao = ev.target.closest('[data-acao]');
    if (acao) {
      const id = acao.dataset.id;
      if (acao.dataset.acao === 'cancelar') await estado.api.cancelar(estado.cliente, id);
      else await estado.api.resultado(estado.cliente, id, acao.dataset.acao === 'compareceu');
      await atualizarPainel();
      toast({ cancelar: 'Cancelado. Lembretes suspensos e <b>convite para remarcar</b> programado.', compareceu: 'Atendido. O <b>pedido de avaliação</b> sai no horário.', faltou: 'Falta registrada. <b>Mensagem de resgate</b> programada.' }[acao.dataset.acao]);
      return;
    }
    const item = ev.target.closest('[data-lead]');
    if (item) { estado.conversa = item.dataset.lead; renderPainel(); renderChat(); }
  });
  $('#conversas').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-conversa]');
    if (b) { estado.conversa = b.dataset.conversa; renderChat(); renderPainel(); }
  });
}

async function iniciar() {
  estado.api = await criarApi();
  const clientes = await estado.api.clientes();
  const curtos = { 'clinica-odonto': 'Clínica', advocacia: 'Advocacia', contabilidade: 'Contabilidade' };
  $('#clientes').innerHTML = clientes.map((c) => `<button data-cliente="${c.id}" title="${esc(c.nome)}">${esc(curtos[c.id] || c.nicho)}</button>`).join('');
  $('#clientes').addEventListener('click', (ev) => { const b = ev.target.closest('[data-cliente]'); if (b) trocarCliente(b.dataset.cliente); });
  ligarEventos();
  await trocarCliente(new URLSearchParams(location.search).get('cliente') || clientes[0].id);
  if (estado.api.modo === 'servidor') setInterval(() => atualizarPainel().catch(() => {}), 8000);
}

iniciar().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('afterbegin', `<p style="padding:16px;background:#fde;margin:0">Erro ao iniciar a demonstração: ${esc(e.message)}</p>`);
});
