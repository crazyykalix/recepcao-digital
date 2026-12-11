import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validarConfig } from '../src/core/config.js';
import { CanalWhatsAppCloud, criarCanal } from '../src/node/whatsapp-cloud.js';
import { CanalDemo } from '../src/core/adaptadores.js';
import { criarServidor } from '../src/node/servidor.js';
import { carregar, leadBase } from './ajuda.js';

test('configuração com erro aponta exatamente o problema', () => {
  const c = carregar('clinica-odonto');
  c.mensagens.boas_vindas = 'Oi {{apelido}}';
  c.sequencias.novo_lead.push({ quando: 'logo', mensagem: 'nao_existe' });
  assert.throws(() => validarConfig(c), (e) => e.erros.length === 3 && /\{\{apelido\}\}/.test(e.message));
});

test('sem ENVIO_REAL=1 o canal é SEMPRE demonstração', () => {
  assert.ok(criarCanal({}, { WHATSAPP_TOKEN: 'x', WHATSAPP_PHONE_ID: 'y' }) instanceof CanalDemo);
  assert.throws(() => criarCanal({}, { ENVIO_REAL: '1' }), /obrigatórios/);
});

test('API oficial: usa modelo aprovado com parâmetros na ordem certa', async () => {
  let pedido;
  const fetchImpl = async (url, op) => { pedido = { url, corpo: JSON.parse(op.body), auth: op.headers.Authorization }; return { ok: true, json: async () => ({ messages: [{ id: 'wamid.1' }] }) }; };
  const canal = new CanalWhatsAppCloud({ token: 'tk', phoneId: '123', modelos: { lembrete_24h: { nome: 'lembrete_consulta', parametros: ['primeiro_nome', 'data_hora'] } }, fetchImpl });
  const r = await canal.enviar({ para: '5541900001234', texto: '...', mensagem: 'lembrete_24h', variaveis: { primeiro_nome: 'Marina', data_hora: 'segunda, 14/12 às 14:00' } });
  assert.equal(r.idExterno, 'wamid.1');
  assert.match(pedido.url, /graph\.facebook\.com\/v\d+\.\d+\/123\/messages$/);
  assert.equal(pedido.auth, 'Bearer tk');
  assert.equal(pedido.corpo.template.name, 'lembrete_consulta');
  assert.deepEqual(pedido.corpo.template.components[0].parameters.map((p) => p.text), ['Marina', 'segunda, 14/12 às 14:00']);
});

test('servidor: formulário -> horários -> agendamento -> painel -> .ics -> SAIR', async (t) => {
  const pastaDados = fs.mkdtempSync(path.join(os.tmpdir(), 'recepcao-'));
  const env = { WHATSAPP_VERIFY_TOKEN: 'segredo', PAINEL_TOKEN: 'painel123', INTERVALO_FILA_MS: '600000' };
  const srv = criarServidor({ env, pastaDados }).listen(0);
  t.after(() => { srv.close(); fs.rmSync(pastaDados, { recursive: true, force: true }); });
  await new Promise((ok) => srv.once('listening', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const req = (p, op = {}) => fetch(base + p, { ...op, headers: { 'Content-Type': 'application/json', ...(op.headers || {}) } });

  const pagina = await req('/');
  assert.match(await pagina.text(), /Recepção Digital/);
  assert.equal((await req('/../package.json')).status, 404);

  const r1 = await req('/api/clinica-odonto/leads', { method: 'POST', body: JSON.stringify(leadBase()) });
  assert.equal(r1.status, 201);
  const { lead, sugestoes } = await r1.json();

  const r2 = await req('/api/clinica-odonto/agendamentos', { method: 'POST', body: JSON.stringify({ leadId: lead.id, inicio: sugestoes[0].inicio }) });
  assert.equal(r2.status, 201);
  const { agendamento } = await r2.json();

  assert.equal((await req('/api/clinica-odonto/painel')).status, 401);
  const painel = await (await req('/api/clinica-odonto/painel', { headers: { 'X-Painel-Token': 'painel123' } })).json();
  assert.equal(painel.kpis.agendados, 1);
  assert.equal(painel.demo, true);

  const ics = await req(`/api/clinica-odonto/agendamentos/${agendamento.id}/ics`);
  assert.match(await ics.text(), /BEGIN:VEVENT/);

  const erro = await req('/api/clinica-odonto/leads', { method: 'POST', body: JSON.stringify(leadBase({ consentimento: false })) });
  assert.equal(erro.status, 400);
  assert.equal((await erro.json()).campo, 'consentimento');

  const verif = await req('/webhook/clinica-odonto?hub.mode=subscribe&hub.verify_token=segredo&hub.challenge=42');
  assert.equal(await verif.text(), '42');
  const sair = { entry: [{ changes: [{ value: { messages: [{ from: '5541900001234', text: { body: 'Sair' } }] } }] }] };
  await req('/webhook/clinica-odonto', { method: 'POST', body: JSON.stringify(sair) });
  const depois = await (await req('/api/clinica-odonto/painel', { headers: { 'X-Painel-Token': 'painel123' } })).json();
  assert.equal(depois.leads[0].status, 'descadastrado');
  assert.ok(fs.existsSync(path.join(pastaDados, 'clinica-odonto.json')));
});
