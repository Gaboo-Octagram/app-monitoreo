/* =====================================================================
   Fechas y periodos (funciones puras)
   ---------------------------------------------------------------------
   Se cargan después de lib/util.js y antes de app.js. parseISO, isoDate
   y MONTHS vienen de util.js.
   ===================================================================== */

const SHORT_MONTH = d => MONTHS[d.getMonth()].slice(0, 3);
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function weekStartISO(iso) { const d = parseISO(iso), k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return isoOf(d); }
function weekLabel(startIso) {
  const a = parseISO(startIso), b = parseISO(startIso); b.setDate(b.getDate() + 6);
  return a.getMonth() === b.getMonth() ? `Semana del ${a.getDate()} al ${b.getDate()} de ${MONTHS[b.getMonth()]}` : `Semana del ${a.getDate()} ${SHORT_MONTH(a)} al ${b.getDate()} ${SHORT_MONTH(b)}`;
}

function periodRange(period, ref) {
  const d = parseISO(ref); let a, b;
  if (period === 'day') { a = b = d; }
  else if (period === 'week') { a = new Date(d); a.setDate(d.getDate() - (d.getDay() + 6) % 7); b = new Date(a); b.setDate(a.getDate() + 6); }
  else if (period === 'month') { a = new Date(d.getFullYear(), d.getMonth(), 1); b = new Date(d.getFullYear(), d.getMonth() + 1, 0); }
  else { a = new Date(d.getFullYear(), 0, 1); b = new Date(d.getFullYear(), 11, 31); }
  return [isoDate(a), isoDate(b)];
}
function periodLabel(period, from, to) {
  const a = parseISO(from);
  if (period === 'day') return longDate(a);
  if (period === 'week') return `Semana del ${fmtDate(from)} al ${fmtDate(to)}`;
  if (period === 'month') return `${MONTHS[a.getMonth()][0].toUpperCase() + MONTHS[a.getMonth()].slice(1)} de ${a.getFullYear()}`;
  return `Año ${a.getFullYear()}`;
}
