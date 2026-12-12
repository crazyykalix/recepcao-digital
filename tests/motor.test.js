import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montar, leadBase } from './ajuda.js';
import { HORA, DIA, MINUTO } from '../src/core/tempo.js';

const doLead = async (motor, leadId) => (await motor.store.listar('mensagens')).filter((m) => m.leadId === leadId);

test('lead novo: valida, qualifica, manda boas-vindas com horários e avisa a equipe', async () => {
  const { motor } = montar();
  const { lead, sugestoes } = await motor.novoLead(leadBase({ nome: 'marina duarte' }));
  assert.equal(lead.nome, 'Marina Duarte');
  assert.equal(lead.telefone, '5541900001234');
  assert.equal(lead.faixa, 'quente');
  assert.equal(sugestoes.length, 3);
  const msgs = await doLead(motor, lead.id);
  const boas = msgs.find((m) => m.mensagem === 'boas_vindas');
  assert.equal(boas.status, 'simulada');
  assert.match(boas.texto, /Oi, Marina!/);
  assert.match(boas.texto, /• \S+, \d{2}\/12 às \d{2}:\d{2}/);
  assert.match(boas.link, /^https:\/\/wa\.me\/5541900001234\?text=/);
  const alerta = msgs.find((m) => m.mensagem === 'alerta_equipe');
  assert.equal(alerta.destino, '5541900000001');
  assert.match(alerta.texto, /75 pts/);
});

test('recusa sem consentimento (LGPD) e com telefone inválido', async () => {
  const { motor } = montar();
  await assert.rejects(motor.novoLead(leadBase({ consentimento: false })), /LGPD/);
  await assert.rejects(motor.novoLead(leadBase({ telefone: '1234' })), /WhatsApp inválido/);
});

test('mesmo telefone não duplica o lead nem a sequência', async () => {
  const { motor } = montar();
  const a = await motor.novoLead(leadBase());
  const b = await motor.novoLead(leadBase({ mensagem: 'Esqueci de dizer: tenho pressa' }));
  assert.equal(a.lead.id, b.lead.id);
  assert.equal((await motor.store.listar('leads')).length, 1);
  assert.equal((await doLead(motor, a.lead.id)).filter((m) => m.mensagem === 'boas_vindas').length, 1);
});

test('follow-up sai se não agendar e é cancelado se agendar', async () => {
  const sem = montar();
  const l1 = (await sem.motor.novoLead(leadBase())).lead;
  await sem.avancar(DIA + MINUTO);
  assert.equal((await doLead(sem.motor, l1.id)).find((m) => m.mensagem === 'lembrete_agendar').status, 'simulada');

  const com = montar();
  const { lead, sugestoes } = await com.motor.novoLead(leadBase());
  await com.motor.agendar(lead.id, sugestoes[0].inicio);
  await com.avancar(4 * DIA);
  const lembrete = (await doLead(com.motor, lead.id)).find((m) => m.mensagem === 'lembrete_agendar');
  assert.equal(lembrete.status, 'cancelada');
  assert.equal(lembrete.motivoCancelamento, 'Agendou');
});

test('agendamento: confirma na hora, lembra 24h e 2h antes, pede avaliação depois', async () => {
  const { motor, avancar } = montar();
  const { lead } = await motor.novoLead(leadBase());
  const alvo = '2026-12-14T17:00:00.000Z'; // segunda 14h
  const { agendamento, ics } = await motor.agendar(lead.id, alvo);
  assert.match(ics, /DTSTART:20261214T170000Z/);
  const msgs = await doLead(motor, lead.id);
  const por = (n) => msgs.find((m) => m.mensagem === n);
  assert.equal(por('confirmacao').status, 'simulada');
  assert.match(por('confirmacao').texto, /segunda, 14\/12 às 14:00/);
  assert.equal(new Date(por('lembrete_24h').programadaPara).getUTCDay(), 6, 'lembrete de domingo vai para sábado');
  assert.equal(por('lembrete_2h').programadaPara, '2026-12-14T15:00:00.000Z');
  await avancar(5 * DIA);
  const depois = await doLead(motor, lead.id);
  for (const n of ['lembrete_24h', 'lembrete_2h', 'pos_atendimento']) assert.equal(depois.find((m) => m.mensagem === n).status, 'simulada', n);
  assert.equal(agendamento.status, 'confirmado');
});

test('não deixa marcar horário ocupado nem dois horários para a mesma pessoa', async () => {
  const { motor } = montar({ cliente: 'advocacia' }); // capacidade 1
  const a = (await motor.novoLead(leadBase({ servico: 'trabalhista' }))).lead;
  const b = (await motor.novoLead(leadBase({ servico: 'trabalhista', telefone: '41900005555', nome: 'Carlos Lima' }))).lead;
  const alvo = '2026-12-14T12:00:00.000Z'; // segunda 9h
  await motor.agendar(a.id, alvo);
  await assert.rejects(motor.agendar(b.id, alvo), /ocupado/);
  await assert.rejects(motor.agendar(a.id, '2026-12-15T12:00:00.000Z'), /já tem um horário/);
});

test('cancelamento suspende lembretes e convida para remarcar', async () => {
  const { motor, avancar } = montar();
  const { lead } = await motor.novoLead(leadBase());
  const { agendamento } = await motor.agendar(lead.id, '2026-12-14T17:00:00.000Z');
  await motor.cancelar(agendamento.id);
  await avancar(10 * MINUTO);
  const msgs = await doLead(motor, lead.id);
  assert.equal(msgs.find((m) => m.mensagem === 'lembrete_2h').status, 'cancelada');
  const remarcar = msgs.find((m) => m.mensagem === 'remarcar');
  assert.equal(remarcar.status, 'simulada');
  assert.match(remarcar.texto, /•/);
});

test('falta: cancela o pedido de avaliação e manda mensagem de resgate', async () => {
  const { motor, avancar } = montar();
  const { lead } = await motor.novoLead(leadBase());
  const { agendamento } = await motor.agendar(lead.id, '2026-12-10T19:00:00.000Z'); // hoje 16h
  await avancar(6 * HORA);
  await motor.marcarResultado(agendamento.id, false);
  await avancar(2 * HORA);
  const msgs = await doLead(motor, lead.id);
  assert.equal(msgs.find((m) => m.mensagem === 'falta').status, 'simulada');
  assert.equal(msgs.find((m) => m.mensagem === 'pos_atendimento').status, 'cancelada');
});

test('agendou em cima da hora: não programa lembrete que já passou', async () => {
  const { motor } = montar();
  const { lead } = await motor.novoLead(leadBase({ servico: 'avaliacao' }));
  await motor.agendar(lead.id, '2026-12-10T16:30:00.000Z'); // hoje 13h30, primeiro horário livre
  const msgs = await doLead(motor, lead.id);
  assert.ok(!msgs.some((m) => m.mensagem === 'lembrete_24h'));
  assert.ok(msgs.some((m) => m.mensagem === 'lembrete_2h'));
});

test('SAIR: descadastra e nada mais é enviado ao contato', async () => {
  const { motor, avancar } = montar();
  const { lead } = await motor.novoLead(leadBase());
  assert.equal(await motor.descadastrar('5541900001234'), 1);
  await avancar(5 * DIA);
  const pend = (await doLead(motor, lead.id)).filter((m) => m.para === 'lead' && m.mensagem !== 'boas_vindas');
  assert.ok(pend.every((m) => m.status === 'cancelada'));
  assert.equal((await motor.store.obter('leads', lead.id)).status, 'descadastrado');
});

test('IA é opcional: se falhar, o lead entra mesmo assim', async () => {
  const ia = { analisar: async () => { throw new Error('limite'); } };
  const { motor } = montar({ ia });
  const { lead } = await motor.novoLead(leadBase());
  assert.equal(lead.faixa, 'quente');
  assert.match(lead.ia.erro, /regras/);
});

test('painel consolida números', async () => {
  const { motor } = montar();
  const { lead, sugestoes } = await motor.novoLead(leadBase());
  await motor.novoLead(leadBase({ telefone: '41900007777', nome: 'Paulo Reis', servico: 'limpeza', urgencia: 'pesquisando', mensagem: '' }));
  await motor.agendar(lead.id, sugestoes[0].inicio);
  const p = await motor.painel();
  assert.equal(p.kpis.leads, 2);
  assert.equal(p.kpis.quentes, 1);
  assert.equal(p.kpis.agendados, 1);
  assert.equal(p.kpis.conversao, 50);
  assert.ok(p.kpis.minutosEconomizados > 0);
});

test('lead às 22h: boas-vindas sai na hora, follow-up respeita o horário comercial', async () => {
  const { motor } = montar({ inicio: '2026-12-11T01:00:00Z' }); // quinta 22h
  const { lead } = await motor.novoLead(leadBase());
  const msgs = await doLead(motor, lead.id);
  assert.equal(msgs.find((m) => m.mensagem === 'boas_vindas').status, 'simulada');
  const lembrete = msgs.find((m) => m.mensagem === 'lembrete_agendar');
  assert.equal(lembrete.programadaPara, '2026-12-11T11:00:00.000Z'.replace('11T11', '12T11')); // sexta 22h -> sábado 8h
});
