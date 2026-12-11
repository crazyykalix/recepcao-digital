// Widget para colar no site do cliente:
// <div id="recepcao"></div>
// <script src="https://SEU-SERVIDOR/widget.js" data-cliente="clinica-odonto" data-alvo="#recepcao" defer></script>
(() => {
  const script = document.currentScript;
  const base = new URL(script.src).origin;
  const cliente = script.dataset.cliente;
  const alvo = document.querySelector(script.dataset.alvo || '#recepcao');
  if (!alvo || !cliente) return console.warn('[recepcao] informe data-cliente e um elemento alvo');

  const raiz = alvo.attachShadow({ mode: 'open' });
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const api = async (metodo, caminho, corpo) => {
    const r = await fetch(`${base}/api/${cliente}/${caminho}`, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.erro || 'Erro');
    return j;
  };
  const fmt = (iso, fuso) => {
    const [, sinal, h, m] = /([+-])(\d{2}):(\d{2})/.exec(fuso);
    const d = new Date(new Date(iso).getTime() + (sinal === '-' ? -1 : 1) * (h * 60 + Number(m)) * 60000);
    const dias = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
    return `${dias[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} às ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  };

  api('GET', 'config').then((c) => {
    const cor = c.marca?.corPrimaria || '#1F4E5F';
    const estilo = `<style>
      :host{all:initial;font:15px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#1d2b2a}
      .c{display:grid;gap:10px;max-width:420px}
      h3{margin:0;font-size:22px;color:${cor}}
      input,select,textarea{width:100%;box-sizing:border-box;font:inherit;padding:10px 12px;border:1px solid #cfd6d5;border-radius:10px}
      button{font:inherit;border:0;border-radius:10px;padding:12px;background:${cor};color:#fff;font-weight:600;cursor:pointer}
      .slot{background:#fff;color:#1d2b2a;border:1px solid #cfd6d5;text-align:left}
      .slot:hover{border-color:${cor}}
      small{color:#6b7776}.e{color:#b42318;min-height:1em;margin:0;font-size:13px}
      label.l{display:flex;gap:8px;font-size:12px;color:#556}</style>`;
    raiz.innerHTML = `${estilo}<form class="c">
      <h3>${esc(c.marca?.tituloFormulario || 'Agende seu horário')}</h3>
      <input name="nome" placeholder="Seu nome" required>
      <input name="telefone" placeholder="WhatsApp com DDD" inputmode="tel" required>
      <select name="servico">${c.servicos.map((s) => `<option value="${s.id}">${esc(s.nome)}</option>`).join('')}</select>
      <select name="urgencia">${(c.formulario?.urgencia || []).map((u) => `<option value="${u.id}">${esc(u.nome)}</option>`).join('')}</select>
      <textarea name="mensagem" rows="2" placeholder="Quer contar mais? (opcional)"></textarea>
      <label class="l"><input type="checkbox" name="consentimento" style="width:auto"> ${esc(c.textos?.consentimento || 'Aceito ser contatado pelo WhatsApp.')}</label>
      <p class="e"></p><button>Ver horários</button></form>`;
    const form = raiz.querySelector('form');
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(form);
      const dados = { ...Object.fromEntries(f), consentimento: f.get('consentimento') === 'on', origem: location.hostname };
      try {
        const { lead, sugestoes } = await api('POST', 'leads', dados);
        raiz.innerHTML = `${estilo}<div class="c"><h3>Escolha um horário, ${esc(lead.primeiroNome)}</h3>${sugestoes.map((h) => `<button class="slot" data-i="${h.inicio}">${fmt(h.inicio, c.fuso)}</button>`).join('')}<p class="e"></p></div>`;
        raiz.querySelectorAll('.slot').forEach((b) => b.addEventListener('click', async () => {
          try {
            const { agendamento } = await api('POST', 'agendamentos', { leadId: lead.id, inicio: b.dataset.i });
            raiz.innerHTML = `${estilo}<div class="c"><h3>Horário confirmado ✓</h3><p>${fmt(agendamento.inicio, c.fuso)}</p><small>A confirmação chega no seu WhatsApp.</small><a href="${base}/api/${cliente}/agendamentos/${agendamento.id}/ics">Salvar na agenda</a></div>`;
          } catch (e) { raiz.querySelector('.e').textContent = e.message; }
        }));
      } catch (e) { form.querySelector('.e').textContent = e.message; }
    });
  });
})();
