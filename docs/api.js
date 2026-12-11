// Uma interface, dois motores:
//  - "servidor": fala com o Node (npm start), dados em data/<cliente>.json
//  - "navegador": roda o mesmo motor aqui mesmo (GitHub Pages), dados no localStorage
// A tela não sabe a diferença.

async function http(metodo, url, corpo) {
  const r = await fetch(url, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(json.erro || `Erro ${r.status}`), { campo: json.campo });
  return json;
}

function apiServidor(info) {
  return {
    modo: 'servidor',
    demo: info.demo,
    clientes: async () => info.clientes,
    config: (c) => http('GET', `api/${c}/config`),
    novoLead: (c, dados) => http('POST', `api/${c}/leads`, dados),
    horarios: async (c, servico, preferencia) => (await http('GET', `api/${c}/horarios?servico=${servico}&preferencia=${preferencia || ''}&quantidade=6`)).horarios,
    agendar: (c, leadId, inicio) => http('POST', `api/${c}/agendamentos`, { leadId, inicio }),
    cancelar: (c, id) => http('POST', `api/${c}/agendamentos/${id}/cancelar`, {}),
    resultado: (c, id, compareceu) => http('POST', `api/${c}/agendamentos/${id}/resultado`, { compareceu }),
    painel: (c) => http('GET', `api/${c}/painel`),
    avancar: (c, quanto) => http('POST', `api/${c}/relogio`, quanto === 'proximo' ? { ate: 'proximo' } : { minutos: quanto }),
    reiniciar: (c) => http('POST', `api/${c}/reiniciar`, {}),
    ics: async (c, id) => (await fetch(`api/${c}/agendamentos/${id}/ics`)).text(),
  };
}

async function apiNavegador() {
  const [{ Motor }, { StoreMemoria, CanalDemo }, { validarConfig }] = await Promise.all([
    import('./core/motor.js'),
    import('./core/adaptadores.js'),
    import('./core/config.js'),
  ]);
  const lista = await (await fetch('clientes/index.json')).json();
  const configs = new Map();
  for (const id of lista) configs.set(id, validarConfig(await (await fetch(`clientes/${id}.json`)).json()));

  const CHAVE = 'recepcao-digital:v1';
  const salvo = JSON.parse(localStorage.getItem(CHAVE) || '{}');
  let deslocamento = salvo.deslocamento || 0;
  const relogio = () => new Date(Date.now() + deslocamento);
  const motores = new Map();
  const stores = new Map();

  const persistir = () => {
    const dados = {};
    for (const [id, s] of stores) dados[id] = s.exportar();
    localStorage.setItem(CHAVE, JSON.stringify({ deslocamento, dados }));
  };
  const motor = (id) => {
    if (!motores.has(id)) {
      const store = new StoreMemoria(salvo.dados?.[id] || {});
      stores.set(id, store);
      motores.set(id, new Motor({ config: configs.get(id), store, canal: new CanalDemo(), relogio }));
    }
    return motores.get(id);
  };
  const comPersistencia = (fn) => async (...args) => {
    try { return await fn(...args); } finally { persistir(); }
  };

  return {
    modo: 'navegador',
    demo: true,
    clientes: async () => lista.map((id) => ({ id, nome: configs.get(id).empresa.nome, nicho: configs.get(id).nicho })),
    config: async (c) => configs.get(c),
    novoLead: comPersistencia(async (c, dados) => {
      const { lead, sugestoes } = await motor(c).novoLead(dados);
      return { lead: { id: lead.id, primeiroNome: lead.nome.split(' ')[0], faixa: lead.faixa }, sugestoes };
    }),
    horarios: (c, servico, preferencia) => motor(c).sugestoes({ servico, preferencia }, 6),
    agendar: comPersistencia((c, leadId, inicio) => motor(c).agendar(leadId, inicio)),
    cancelar: comPersistencia((c, id) => motor(c).cancelar(id, 'Cancelado pela equipe')),
    resultado: comPersistencia((c, id, ok) => motor(c).marcarResultado(id, ok)),
    painel: async (c) => ({ demo: true, ...(await motor(c).painel()) }),
    avancar: comPersistencia(async (c, quanto) => {
      if (quanto === 'proximo') {
        const prox = await motor(c).proximoEnvio();
        if (prox) deslocamento += Math.max(0, new Date(prox) - relogio());
      } else deslocamento += quanto * 60_000;
      for (const m of motores.values()) await m.processar();
    }),
    reiniciar: async (c) => {
      motores.delete(c);
      stores.delete(c);
      if (salvo.dados) delete salvo.dados[c];
      deslocamento = 0;
      persistir();
    },
    ics: async (c, id) => {
      const m = motor(c);
      const ag = await m.obterAgendamento(id);
      return m.ics(ag, await m.store.obter('leads', ag.leadId));
    },
  };
}

export async function criarApi() {
  try {
    const r = await fetch('api/clientes');
    if (r.ok && r.headers.get('content-type')?.includes('json')) return apiServidor(await r.json());
  } catch { /* sem servidor: roda no navegador */ }
  return apiNavegador();
}
