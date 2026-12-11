// Gera um convite .ics (calendário) para o paciente/cliente salvar o horário.

const fmt = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function gerarIcs({ id, inicio, fim, titulo, descricao, local, organizador }) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Recepcao Digital//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${id}@recepcao-digital`,
    `DTSTAMP:${fmt(Date.now())}`,
    `DTSTART:${fmt(inicio)}`,
    `DTEND:${fmt(fim)}`,
    `SUMMARY:${esc(titulo)}`,
    descricao ? `DESCRIPTION:${esc(descricao)}` : null,
    local ? `LOCATION:${esc(local)}` : null,
    organizador ? `ORGANIZER;CN=${esc(organizador)}:mailto:nao-responda@exemplo.com` : null,
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(titulo)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
}
