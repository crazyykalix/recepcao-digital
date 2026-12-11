// Servidor HTTP sem dependências (node:http). Uma instância atende vários clientes:
// cada JSON em clientes/ vira /api/<id>/..., com dados separados em data/<id>.json.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Motor, ErroValidacao } from '../core/motor.js';
import { validarConfig, configPublica } from '../core/config.js';
import { StoreArquivo } from './store-arquivo.js';
import { criarCanal } from './whatsapp-cloud.js';
import { criarIa } from './gemini.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const PALAVRAS_SAIR = ['sair', 'parar', 'pare', 'stop', 'cancelar inscricao'];

export function carregarClientes(pasta = path.join(RAIZ, 'clientes')) {
  const mapa = new Map();
  for (const arq of fs.readdirSync(pasta).filter((f) => f.endsWith('.json'))) {
    const c = validarConfig(JSON.parse(fs.readFileSync(path.join(pasta, arq), 'utf8')));
    mapa.set(c.id, c);
  }
  return mapa;
}

export function criarServidor({ env = process.env, pastaDados = path.join(RAIZ, 'data'), clientes = carregarClientes() } = {}) {
  const demo = env.ENVIO_REAL !== '1';
  let deslocamentoMs = 0; // relógio virtual, só no modo demonstração
  const relogio = () => new Date(Date.now() + deslocamentoMs);
  const motores = new Map();

  function motor(id) {
    if (!clientes.has(id)) return null;
    if (!motores.has(id)) {
      const config = clientes.get(id);
      motores.set(id, new Motor({ config, store: new StoreArquivo(path.join(pastaDados, `${id}.json`)), canal: criarCanal(config, env), relogio, ia: criarIa(env) }));
    }
    return motores.get(id);
  }

  const json = (res, status, corpo) => {
    res.writeHead(status, { 'Content-Type': TIPOS['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(corpo));
  };

  const lerCorpo = (req) =>
    new Promise((ok, falha) => {
      let dados = '';
      req.on('data', (p) => {
        dados += p;
        if (dados.length > 100_000) falha(new ErroValidacao('Corpo muito grande'));
      });
      req.on('end', () => {
        try { ok(dados ? JSON.parse(dados) : {}); } catch { falha(new ErroValidacao('JSON inválido')); }
      });
    });

  function estatico(res, arquivo) {
    if (!arquivo.startsWith(RAIZ) || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) return json(res, 404, { erro: 'Não encontrado' });
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' });
    fs.createReadStream(arquivo).pipe(res);
  }

  function cors(req, res) {
    const origens = (env.CORS_ORIGENS || '*').split(',').map((s) => s.trim());
    const origem = req.headers.origin;
    if (origens.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
    else if (origem && origens.includes(origem)) res.setHeader('Access-Control-Allow-Origin', origem);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Painel-Token');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }

  const painelLiberado = (req) => !env.PAINEL_TOKEN || req.headers['x-painel-token'] === env.PAINEL_TOKEN;

  async function rotear(req, res) {
    const url = new URL(req.url, 'http://local');
    const p = url.pathname;
    cors(req, res);
    if (req.method === 'OPTIONS') return res.writeHead(204).end();

    // ---- arquivos ----
    if (p === '/' || p === '/index.html') return estatico(res, path.join(RAIZ, 'public/index.html'));
    if (p.startsWith('/core/')) return estatico(res, path.join(RAIZ, 'src', path.normalize(p)));
    if (!p.startsWith('/api/') && !p.startsWith('/webhook/')) return estatico(res, path.join(RAIZ, 'public', path.normalize(p)));

    // ---- webhook oficial do WhatsApp (descadastro por "SAIR") ----
    const wh = /^\/webhook\/([\w-]+)$/.exec(p);
    if (wh) {
      const m = motor(wh[1]);
      if (!m) return json(res, 404, { erro: 'Cliente não encontrado' });
      if (req.method === 'GET') {
        const ok = url.searchParams.get('hub.verify_token') === env.WHATSAPP_VERIFY_TOKEN && env.WHATSAPP_VERIFY_TOKEN;
        res.writeHead(ok ? 200 : 403).end(ok ? url.searchParams.get('hub.challenge') : 'token inválido');
        return;
      }
      const corpo = await lerCorpo(req);
      const msgs = (corpo.entry || []).flatMap((e) => e.changes || []).flatMap((c) => c.value?.messages || []);
      for (const msg of msgs) {
        const texto = String(msg.text?.body || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (PALAVRAS_SAIR.includes(texto)) await m.descadastrar(msg.from);
      }
      return json(res, 200, { ok: true });
    }

    // ---- API ----
    if (p === '/api/clientes') {
      return json(res, 200, { demo, clientes: [...clientes.values()].sort((a, b) => (a.id === 'clinica-odonto' ? -1 : b.id === 'clinica-odonto' ? 1 : a.id.localeCompare(b.id))).map((c) => ({ id: c.id, nome: c.empresa.nome, nicho: c.nicho })) });
    }
    const r = /^\/api\/([\w-]+)\/(.+)$/.exec(p);
    const m = r && motor(r[1]);
    if (!m) return json(res, 404, { erro: 'Cliente não encontrado' });
    const rota = `${req.method} ${r[2]}`;

    if (rota === 'GET config') return json(res, 200, configPublica(m.config));
    if (rota === 'GET horarios') {
      const lead = { servico: url.searchParams.get('servico'), preferencia: url.searchParams.get('preferencia') };
      return json(res, 200, { horarios: await m.sugestoes(lead, Number(url.searchParams.get('quantidade')) || 6) });
    }
    if (rota === 'POST leads') {
      const { lead, sugestoes } = await m.novoLead(await lerCorpo(req));
      return json(res, 201, { lead: { id: lead.id, primeiroNome: lead.nome.split(' ')[0], faixa: lead.faixa }, sugestoes });
    }
    if (rota === 'POST agendamentos') {
      const b = await lerCorpo(req);
      const { agendamento } = await m.agendar(b.leadId, b.inicio);
      return json(res, 201, { agendamento });
    }
    let a;
    if ((a = /^GET agendamentos\/([\w-]+)\/ics$/.exec(rota))) {
      const ag = await m.obterAgendamento(a[1]);
      const lead = await m.store.obter('leads', ag.leadId);
      res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="agendamento.ics"' });
      return res.end(m.ics(ag, lead));
    }

    // Daqui para baixo: rotas da equipe.
    if (!painelLiberado(req)) return json(res, 401, { erro: 'Token do painel inválido' });
    if ((a = /^POST agendamentos\/([\w-]+)\/cancelar$/.exec(rota))) return json(res, 200, await m.cancelar(a[1], 'Cancelado pela equipe'));
    if ((a = /^POST agendamentos\/([\w-]+)\/resultado$/.exec(rota))) {
      const b = await lerCorpo(req);
      return json(res, 200, await m.marcarResultado(a[1], Boolean(b.compareceu)));
    }
    if (rota === 'POST descadastrar') return json(res, 200, { leads: await m.descadastrar((await lerCorpo(req)).telefone) });
    if (rota === 'GET painel') return json(res, 200, { demo, ...(await m.painel()) });

    if (rota === 'POST relogio') {
      if (!demo) return json(res, 403, { erro: 'Relógio virtual só existe no modo demonstração' });
      const b = await lerCorpo(req);
      if (b.ate === 'proximo') {
        const prox = await m.proximoEnvio();
        if (prox) deslocamentoMs += Math.max(0, new Date(prox) - relogio());
      } else {
        deslocamentoMs += Math.max(0, Number(b.minutos) || 0) * 60_000;
      }
      for (const mm of motores.values()) await mm.processar();
      return json(res, 200, { agora: relogio().toISOString() });
    }
    if (rota === 'POST reiniciar') {
      if (!demo) return json(res, 403, { erro: 'Só no modo demonstração' });
      fs.rmSync(path.join(pastaDados, `${r[1]}.json`), { force: true });
      motores.delete(r[1]);
      deslocamentoMs = 0;
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { erro: 'Rota não encontrada' });
  }

  const servidor = http.createServer((req, res) => {
    rotear(req, res).catch((e) => {
      if (!res.headersSent) json(res, e.status || 500, { erro: e.status ? e.message : 'Erro interno', campo: e.campo });
      if (!e.status) console.error(e);
    });
  });

  // Processa a fila de mensagens a cada 30 segundos.
  const timer = setInterval(() => {
    for (const m of motores.values()) m.processar().catch((e) => console.error('[fila]', e.message));
  }, Number(env.INTERVALO_FILA_MS) || 30_000);
  servidor.on('close', () => clearInterval(timer));
  return servidor;
}
