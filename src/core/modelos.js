// Renderização das mensagens: "Oi, {{primeiro_nome}}!" -> "Oi, Marina!"

export function renderizar(modelo, variaveis = {}) {
  return String(modelo ?? '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, chave) => {
    const valor = variaveis[chave];
    return valor === undefined || valor === null ? '' : String(valor);
  }).replace(/[ \t]+\n/g, '\n').trim();
}

/** Lista as variáveis usadas num modelo, para validar a configuração. */
export function variaveisDoModelo(modelo) {
  return [...String(modelo).matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi)].map((m) => m[1]);
}

export function primeiroNome(nome = '') {
  const p = String(nome).trim().split(/\s+/)[0] || '';
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

/** Normaliza telefone brasileiro para E.164 sem o "+": "(41) 99999-0000" -> "5541999990000" */
export function normalizarTelefone(texto, ddiPadrao = '55') {
  let d = String(texto ?? '').replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = ddiPadrao + d;
  if (d.startsWith('55')) {
    const resto = d.slice(2);
    if (resto.length !== 10 && resto.length !== 11) return null;
    if (resto.length === 11 && resto[2] !== '9') return null;
  }
  if (d.length < 11 || d.length > 15) return null;
  return d;
}

export function formatarTelefone(e164) {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(e164 || '');
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : `+${e164}`;
}

/** Link wa.me com o texto já preenchido: abre a conversa, não envia nada. */
export function linkWhatsApp(e164, texto) {
  return `https://wa.me/${e164}?text=${encodeURIComponent(texto)}`;
}
