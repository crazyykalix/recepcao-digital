// Utilitários de data com fuso fixo (ex.: "-03:00" para Brasília).
// Funciona igual no Node e no navegador, sem dependências.

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const DIAS_EXTENSO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export const MINUTO = 60_000;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;

/** "-03:00" -> -180 */
export function offsetEmMinutos(fuso = '-03:00') {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(fuso);
  if (!m) throw new Error(`Fuso inválido: ${fuso}. Use o formato -03:00`);
  const total = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -total : total;
}

/** Partes da data no horário local do cliente. */
export function partesLocais(data, fuso) {
  const d = new Date(new Date(data).getTime() + offsetEmMinutos(fuso) * MINUTO);
  return {
    ano: d.getUTCFullYear(),
    mes: d.getUTCMonth() + 1,
    dia: d.getUTCDate(),
    hora: d.getUTCHours(),
    minuto: d.getUTCMinutes(),
    diaSemana: d.getUTCDay(),
    sigla: DIAS[d.getUTCDay()],
  };
}

/** Cria um Date a partir do horário local do cliente. */
export function deLocal(ano, mes, dia, hora, minuto, fuso) {
  return new Date(Date.UTC(ano, mes - 1, dia, hora, minuto) - offsetEmMinutos(fuso) * MINUTO);
}

/** "08:30" -> 510 */
export function hhmmParaMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!m) throw new Error(`Horário inválido: ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** "08:00-12:00, 13:30-18:00" -> [[480,720],[810,1080]] */
export function faixas(texto) {
  if (!texto) return [];
  return String(texto)
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)
    .map((f) => {
      const [a, b] = f.split('-').map(hhmmParaMin);
      if (!(b > a)) throw new Error(`Faixa de horário inválida: ${f}`);
      return [a, b];
    });
}

/** "+1d", "-24h", "+30m", "0m" -> milissegundos */
export function duracao(texto) {
  const m = /^([+-]?)(\d+)\s*(m|h|d)$/.exec(String(texto).trim());
  if (!m) throw new Error(`Duração inválida: ${texto}. Use +30m, -24h ou +2d`);
  const unidade = { m: MINUTO, h: HORA, d: DIA }[m[3]];
  return (m[1] === '-' ? -1 : 1) * Number(m[2]) * unidade;
}

const dois = (n) => String(n).padStart(2, '0');

export function formatarHora(data, fuso) {
  const p = partesLocais(data, fuso);
  return `${dois(p.hora)}:${dois(p.minuto)}`;
}

export function formatarData(data, fuso) {
  const p = partesLocais(data, fuso);
  return `${DIAS_EXTENSO[p.diaSemana]}, ${dois(p.dia)}/${dois(p.mes)}`;
}

export function formatarDataHora(data, fuso) {
  return `${formatarData(data, fuso)} às ${formatarHora(data, fuso)}`;
}

/** Chave do dia local, útil para agrupar: "2026-12-14" */
export function chaveDia(data, fuso) {
  const p = partesLocais(data, fuso);
  return `${p.ano}-${dois(p.mes)}-${dois(p.dia)}`;
}

/**
 * Empurra um envio para dentro da janela permitida (ex.: "08:00-20:00", seg a sáb).
 * Mensagem que cairia às 22h sai às 8h do próximo dia útil da janela.
 */
export function ajustarParaJanela(data, janela, fuso) {
  if (!janela) return new Date(data);
  const [ini, fim] = faixas(janela.horario || '08:00-20:00')[0];
  const dias = janela.dias || ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  let atual = new Date(data);
  for (let i = 0; i < 14; i++) {
    const p = partesLocais(atual, fuso);
    const min = p.hora * 60 + p.minuto;
    if (dias.includes(p.sigla)) {
      if (min < ini) return deLocal(p.ano, p.mes, p.dia, Math.floor(ini / 60), ini % 60, fuso);
      if (min < fim) return atual;
    }
    // vai para o início da janela no dia seguinte
    const amanha = deLocal(p.ano, p.mes, p.dia, 0, 0, fuso).getTime() + DIA;
    const pa = partesLocais(amanha, fuso);
    atual = deLocal(pa.ano, pa.mes, pa.dia, Math.floor(ini / 60), ini % 60, fuso);
    if (dias.includes(pa.sigla)) return atual;
  }
  return atual;
}

export { DIAS, DIAS_EXTENSO };
