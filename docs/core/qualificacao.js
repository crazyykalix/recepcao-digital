// Pontuação do lead por regras declaradas no JSON do cliente.
// Cada regra soma (ou subtrai) pontos e deixa um motivo legível para a equipe.

function normalizar(v) {
  return String(v ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function casa(regra, lead) {
  const valor = lead[regra.campo];
  if ('existe' in regra) return Boolean(valor && String(valor).trim()) === Boolean(regra.existe);
  if ('igual' in regra) return normalizar(valor) === normalizar(regra.igual);
  if ('em' in regra) return regra.em.map(normalizar).includes(normalizar(valor));
  if ('contem' in regra) {
    const texto = normalizar(valor);
    return [].concat(regra.contem).some((p) => texto.includes(normalizar(p)));
  }
  return false;
}

/**
 * @returns {{pontos:number, faixa:'quente'|'morno'|'frio', motivos:string[]}}
 */
export function qualificar(lead, config) {
  const q = config.qualificacao || {};
  const motivos = [];
  let pontos = 0;

  const servico = (config.servicos || []).find((s) => s.id === lead.servico);
  if (servico?.peso) {
    pontos += servico.peso;
    motivos.push(`${servico.nome} (+${servico.peso})`);
  }

  for (const regra of q.regras || []) {
    if (casa(regra, lead)) {
      pontos += regra.pontos;
      const sinal = regra.pontos >= 0 ? '+' : '';
      motivos.push(`${regra.motivo || regra.campo} (${sinal}${regra.pontos})`);
    }
  }

  pontos = Math.max(0, Math.min(100, pontos));
  const limites = q.faixas || { quente: 60, morno: 30 };
  const faixa = pontos >= limites.quente ? 'quente' : pontos >= limites.morno ? 'morno' : 'frio';
  return { pontos, faixa, motivos };
}
