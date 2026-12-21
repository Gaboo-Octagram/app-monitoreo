/* =====================================================================
   Vista Resumen: tabla de calor, comparativa por semanas, periodos,
   informe semanal por sala e impresión.
   ---------------------------------------------------------------------
   Se carga después de state.js y antes de app.js. Lo que vive en app.js
   (avisos, modales, sincronía, cálculos de porcentajes) entra por
   window.SCApp, de forma perezosa (solo cuando se usa).
   ===================================================================== */
(() => {
'use strict';

const areaFindings = (...a) => window.SCApp.areaFindings(...a);
const areaPct = (...a) => window.SCApp.areaPct(...a);
const blockPct = (...a) => window.SCApp.blockPct(...a);
const bossName = (...a) => window.SCApp.bossName(...a);
const modal = (...a) => window.SCApp.modal(...a);
const pct = (...a) => window.SCApp.pct(...a);
const pctClass = (...a) => window.SCApp.pctClass(...a);
const pillHTML = (...a) => window.SCApp.pillHTML(...a);
const pullCloudAudits = (...a) => window.SCApp.pullCloudAudits(...a);
const svg = (...a) => window.SCApp.svg(...a);
const toast = (...a) => window.SCApp.toast(...a);

function shiftRef(dir) {
  const d = parseISO(ui.sum.ref), p = ui.sum.period;
  if (p === 'day') d.setDate(d.getDate() + dir);
  else if (p === 'week') d.setDate(d.getDate() + 7 * dir);
  else if (p === 'month') d.setMonth(d.getMonth() + dir, 1);
  else d.setFullYear(d.getFullYear() + dir, 0, 1);
  ui.sum.ref = isoDate(d);
}

/* Cada "item" es una evaluación de un área en un día. */
function summaryData(daysFilter) {
  const [from, to] = periodRange(ui.sum.period, ui.sum.ref);
  const audits = db.audits.filter(a => a.date >= from && a.date <= to && (!daysFilter || daysFilter.includes(a.date)));
  const items = audits.flatMap(a => a.areas.filter(r => !r.notEvaluated).map(r => ({ date: a.date, r, p: areaPct(r) })));
  const byArea = [...new Set(items.map(i => i.r.areaId))].map(id => {
    const its = items.filter(i => i.r.areaId === id);
    return { id, name: its[0].r.areaName, count: its.length, checks: its.reduce((n, i) => n + i.r.blocks.reduce((m, b) => m + b.entries.length, 0), 0),
      nok: its.reduce((n, i) => n + areaFindings(i.r).length, 0), pct: avg(its.map(i => i.p).filter(x => x !== null)) };
  }).sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
  const byCat = ['trabajadores', 'limpieza', 'orden'].map(t => ({ name: CAT_LABEL[t], pct: avg(items.flatMap(i => i.r.blocks.filter(b => b.type === t).map(blockPct)).filter(x => x !== null)) }));
  const entries = items.flatMap(i => i.r.blocks.flatMap(b => b.entries.map(e => ({ ...e, type: b.type, label: b.label, area: i.r.areaName, date: i.date }))));
  const nokEntries = entries.filter(e => e.status === 'nok');
  const tally = (list, keyFn) => { const m = new Map(); list.forEach(e => { const k = keyFn(e); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  return { from, to, audits, items, total: avg(items.map(i => i.p).filter(x => x !== null)), byArea, byCat, entries, nokEntries,
    topFindings: tally(nokEntries, e => `${e.text}||${e.area}`).slice(0, 6), topWorkers: tally(nokEntries.filter(e => e.worker), e => e.worker).slice(0, 5) };
}

function trendPoints(s) {
  const p = ui.sum.period; if (p === 'day') return [];
  const pts = [];
  if (p === 'year') {
    const y = parseISO(s.from).getFullYear();
    for (let m = 0; m < 12; m++) {
      const pre = `${y}-${pad(m + 1)}`;
      pts.push({ label: MONTHS[m].slice(0, 3), title: `${MONTHS[m]} ${y}`, value: avg(s.items.filter(i => i.date.startsWith(pre)).map(i => i.p).filter(x => x !== null)) });
    }
  } else {
    for (let d = parseISO(s.from); isoDate(d) <= s.to; d.setDate(d.getDate() + 1)) {
      const iso = isoDate(d);
      pts.push({ label: `${d.getDate()}`, title: fmtDate(iso), value: avg(s.items.filter(i => i.date === iso).map(i => i.p).filter(x => x !== null)) });
    }
  }
  return pts;
}

function trendSVG(pts) {
  const W = 640, H = 170, L = 34, R = 10, T = 10, B = 26, n = pts.length;
  const x = i => L + (n <= 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1));
  const y = v => T + (100 - v) * (H - T - B) / 100;
  let g = '', path = '', prev = false;
  [0, 25, 50, 75, 100].forEach(v => { g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; });
  g += `<line class="goal" x1="${L}" x2="${W - R}" y1="${y(db.settings.goal)}" y2="${y(db.settings.goal)}"/>`;
  pts.forEach((p, i) => { if (p.value === null) { prev = false; return; } path += `${prev ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)} `; prev = true; });
  const step = Math.ceil(n / 8);
  const labels = pts.map((p, i) => i % step === 0 ? `<text class="axis" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>` : '').join('');
  const dots = pts.map((p, i) => p.value === null ? '' : `<circle class="dot" cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3.5"><title>${esc(p.title)}: ${p.value}%</title></circle>`).join('');
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tendencia del cumplimiento">${g}<path class="line" d="${path}"/>${dots}${labels}</svg>`;
}

const barRow = (label, p) => `<div class="bar-row"><span class="bar-label" title="${esc(label)}">${esc(label)}</span>
  <div class="bar-track"><div class="bar-fill ${pctClass(p)}" style="width:${p ?? 0}%"></div><span class="bar-goal" style="left:${db.settings.goal}%" title="Meta ${db.settings.goal}%"></span></div>
  <span class="bar-val">${pctText(p)}</span></div>`;

/* ---------- Tabla de calor: categoría × área (y sub-área) × semana ----------
   Termina en la semana de la fecha de referencia y mira N semanas hacia atrás (2, 3 o 4).
   Por cada categoría (Trabajadores, Limpieza, Orden): un porcentaje por área y semana; las áreas
   con sub-áreas traen además una fila por sub-área. Sin dato (null) = esa semana no se evaluó. */
const HEAT_TYPES = ['trabajadores', 'limpieza', 'orden'];
const HEAT_WARN_MIN = 70;   // 90 a 100 verde, 70 a 89 amarillo, menos de 70 rojo (los mismos niveles del informe semanal)
const heatClass = v => v === null || v === undefined ? 'none' : v >= db.settings.goal ? 'ok' : v >= HEAT_WARN_MIN ? 'warn' : 'nok';
const heatAlert = v => v !== null && v !== undefined && v < db.settings.goal;
const subFromLabel = label => { const m = /\((.+)\)\s*$/.exec(label || ''); return m ? m[1] : ''; };

/* Un bloque guardado → su % completo y, si corresponde, su % por sub-área.
   Limpieza y Orden ya vienen por sub-área (en la etiqueta). Trabajadores se guarda como un solo bloque
   por área: se reparte por la sub-área de cada trabajador. Los informes importados traen su sub-área aparte. */
function heatBlockParts(b, area) {
  const whole = blockPct(b);
  if (whole === null) return { whole, parts: [] };
  if (b.type === 'trabajadores' && !b.imported) {
    const subs = (area && area.subs) || [];
    if (!subs.length) return { whole, parts: [] };
    const groups = new Map();
    (b.entries || []).forEach(e => { const s = (subOfWorker(area, e.w) || {}).name || ''; if (!groups.has(s)) groups.set(s, []); groups.get(s).push(e); });
    return { whole, parts: [...groups].map(([sub, es]) => ({ sub, pct: pct(es) })).filter(x => x.sub && x.pct !== null) };
  }
  const sub = b.imported ? (b.sub || '') : subFromLabel(b.label);
  return { whole, parts: sub ? [{ sub, pct: whole }] : [] };
}

function heatData(n) {
  const last = weekStartISO(ui.sum.ref), weeks = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = parseISO(last); d.setDate(d.getDate() - 7 * i);
    const start = isoOf(d); d.setDate(d.getDate() + 6);
    weeks.push({ start, end: isoOf(d), label: weekLabel(start).replace('Semana del ', '') });
  }
  const audits = SCImport.all(db);
  const cats = HEAT_TYPES.map(type => {
    const areas = db.areas.map(a => {
      const cols = weeks.map(w => {
        const whole = [], bySub = new Map();
        audits.filter(x => x.date >= w.start && x.date <= w.end).forEach(x => x.areas.filter(r => r.areaId === a.id && !r.notEvaluated).forEach(r =>
          (r.blocks || []).filter(b => b.type === type).forEach(b => {
            const bp = heatBlockParts(b, a); if (bp.whole === null) return;
            whole.push(bp.whole);
            bp.parts.forEach(p => { if (!bySub.has(p.sub)) bySub.set(p.sub, []); bySub.get(p.sub).push(p.pct); });
          })));
        return { v: avg(whole), subs: bySub };
      });
      const known = (a.subs || []).map(s => s.name), rank = nm => { const i = known.indexOf(nm); return i < 0 ? 999 : i; };
      const names = [...new Set(cols.flatMap(c => [...c.subs.keys()]))].sort((x, y) => rank(x) - rank(y));
      return { id: a.id, name: a.name, vals: cols.map(c => c.v),
        subs: names.map(name => ({ name, vals: cols.map(c => c.subs.has(name) ? avg(c.subs.get(name)) : null) })) };
    }).filter(a => a.vals.some(v => v !== null));
    return { type, name: CAT_LABEL[type], areas };
  });
  return { weeks, cats };
}

/* Qué mirar primero: en la semana más reciente, lo que está bajo la meta o bajó 5 puntos o más
   frente a la semana anterior. Si una sub-área está marcada, no se repite su área. */
const ATTN_DROP = 5, ATTN_MAX = 6;
function attentionItems(d) {
  const n = d.weeks.length, items = [];
  d.cats.forEach(c => c.areas.forEach(a => {
    const mk = (sub, vals) => {
      const v = vals[n - 1], p = n > 1 ? vals[n - 2] : null;
      if (v === null) return null;
      const below = heatAlert(v), drop = p !== null && p - v >= ATTN_DROP;
      return below || drop ? { type: c.type, cat: c.name, areaId: a.id, area: a.name, sub, v, p, below, drop } : null;
    };
    const subItems = a.subs.map(s => mk(s.name, s.vals)).filter(Boolean);
    if (subItems.length) items.push(...subItems);
    else { const it = mk('', a.vals); if (it) items.push(it); }
  }));
  return items.sort((x, y) => x.v - y.v);
}

function attentionHTML(d) {
  const items = attentionItems(d), n = d.weeks.length, wl = d.weeks[n - 1].label;
  const hasData = d.cats.some(c => c.areas.some(a => a.vals[n - 1] !== null));
  if (!hasData) return `<div class="card attn none"><h3>Requiere atención</h3><p class="muted">Sin evaluaciones en la semana del ${esc(wl)}.</p></div>`;
  if (!items.length) return `<div class="card attn good"><h3>Requiere atención</h3><p>Todo en meta (${db.settings.goal}% o más) en la semana del ${esc(wl)}.</p></div>`;
  const chip = it => {
    const nm = it.sub ? `${it.area} · ${it.sub}` : it.area, why = it.below ? '' : ` (bajó ${it.p - it.v})`;
    return `<button class="attn-chip ${heatClass(it.v)}" data-action="attn-go" data-cat="${it.type}" data-area="${it.areaId}" title="Ver en la tabla">
      <span class="attn-nm">${esc(nm)}</span><small>${esc(it.cat)}</small><b>${it.v}%${it.drop ? ' ↓' : ''}</b>${why ? `<small>${why.trim()}</small>` : ''}</button>`;
  };
  const more = items.length - ATTN_MAX;
  return `<div class="card attn"><h3>Requiere atención<small>semana del ${esc(wl)} · bajo la meta de ${db.settings.goal}% o con una baja de ${ATTN_DROP} puntos o más</small></h3>
    <div class="attn-list">${items.slice(0, ATTN_MAX).map(chip).join('')}${more > 0 ? `<span class="muted attn-more">y ${more} más en la tabla</span>` : ''}</div></div>`;
}

const heatCell = (vals, i) => {
  const v = vals[i], p = i ? vals[i - 1] : null;
  if (v === null) return '<td class="hm-c none" title="Sin auditoría esa semana">—</td>';
  const ar = p === null ? '' : v > p ? ' <i class="up" aria-label="subió">↑</i>' : v < p ? ' <i class="dn" aria-label="bajó">↓</i>' : '';
  return `<td class="hm-c ${heatClass(v)}"${p === null ? '' : ` title="Semana anterior: ${p}%"`}>${v}%${ar}</td>`;
};

function heatTable(cat, d) {
  const n = d.weeks.length;
  if (!cat.areas.length) return '<p class="muted">Sin evaluaciones de esta categoría en estas semanas.</p>';
  const rows = cat.areas.map(a => {
    const key = `${cat.type}|${a.id}`, alert = a.subs.some(s => heatAlert(s.vals[n - 1]));
    const open = key in ui.sum.heatOpen ? ui.sum.heatOpen[key] : alert;   // se abre solo si una sub-área está bajo la meta
    const name = a.subs.length
      ? `<button class="hm-tgl" data-action="heat-toggle" data-key="${key}" aria-expanded="${open}"><span class="hm-chev" aria-hidden="true">${open ? '▾' : '▸'}</span>${esc(a.name)}${!open && alert ? '<span class="hm-dot" title="Una sub-área está bajo la meta" aria-label="Una sub-área está bajo la meta"></span>' : ''}</button>`
      : esc(a.name);
    const head = `<tr class="hm-area" data-area="${a.id}"><td>${name}</td>${d.weeks.map((_, i) => heatCell(a.vals, i)).join('')}</tr>`;
    const subs = open ? a.subs.map(s => `<tr class="hm-sub"><td>${esc(s.name)}</td>${d.weeks.map((_, i) => heatCell(s.vals, i)).join('')}</tr>`).join('') : '';
    return head + subs;
  }).join('');
  const total = d.weeks.map((_, i) => avg(cat.areas.map(a => a.vals[i]).filter(v => v !== null)));
  return `<div class="hm-wrap"><table class="hm" aria-label="${esc(cat.name)}: cumplimiento por área y semana">
    <thead><tr><th scope="col">Área</th>${d.weeks.map(w => `<th scope="col">${esc(w.label)}</th>`).join('')}</tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr class="hm-total"><td>Total ${esc(cat.name.toLowerCase())}</td>${d.weeks.map((_, i) => heatCell(total, i)).join('')}</tr></tfoot></table></div>`;
}

function weeksCompareHTML(d) {
  const n = ui.sum.weeks, cur = d.cats.find(c => c.type === ui.sum.cat) || d.cats[0];
  const tabs = d.cats.map(c => `<button class="seg-btn ${c.type === cur.type ? 'on' : ''}" role="tab" aria-selected="${c.type === cur.type}" data-action="cmp-cat" data-cat="${c.type}">${esc(c.name)}</button>`).join('');
  const legend = `<span class="cmp-key"><i class="hm-c ok"></i>${db.settings.goal} a 100</span><span class="cmp-key"><i class="hm-c warn"></i>${HEAT_WARN_MIN} a ${db.settings.goal - 1}</span><span class="cmp-key"><i class="hm-c nok"></i>menos de ${HEAT_WARN_MIN}</span><span class="cmp-key"><i class="hm-c none"></i>sin auditoría</span><span class="muted">↑ ↓ comparan con la semana anterior. Termina en la semana de la fecha elegida arriba.</span>`;
  return `<div class="section-head cmp-head"><h2>Comparativa por semanas</h2>
      <div class="cmp-ctl"><div class="seg" role="tablist" aria-label="Categoría">${tabs}</div>
      <div class="seg" role="group" aria-label="Semanas a comparar">${[2, 3, 4].map(k => `<button class="seg-btn ${n === k ? 'on' : ''}" data-action="cmp-weeks" data-n="${k}">${k} semanas</button>`).join('')}</div></div></div>
    <div class="cmp-legend">${legend}</div>
    <div class="card panel cmp">${heatTable(cur, d)}</div>`;
}

const trendHas = s => trendPoints(s).filter(x => x.value !== null).length >= 2;

function viewResumen() {
  const s = summaryData(), p = ui.sum.period;
  const periods = [['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']];
  const head = `<div class="period-bar">
    <div class="seg">${periods.map(([k, l]) => `<button class="seg-btn ${p === k ? 'on' : ''}" data-action="period" data-p="${k}">${l}</button>`).join('')}</div>
    <button class="btn sm" data-action="period-nav" data-dir="-1" aria-label="Período anterior">‹</button>
    <input type="date" data-sum="ref" value="${ui.sum.ref}" aria-label="Fecha de referencia">
    <button class="btn sm" data-action="period-nav" data-dir="1" aria-label="Período siguiente">›</button>
    <div class="range"><strong>${esc(periodLabel(p, s.from, s.to))}</strong>Meta de cumplimiento: ${db.settings.goal}%</div>
    <button class="btn primary" data-action="report" ${db.audits.length ? '' : 'disabled'}>Generar informe</button></div>`;
  const hd = heatData(ui.sum.weeks);   // la comparativa por semanas no depende del período de arriba: solo de la fecha elegida
  if (!s.items.length) return head + `<div class="card empty"><h3>Sin auditorías en este período</h3><p>Cambia el período o la fecha, o guarda una auditoría desde Inicio.</p></div>${attentionHTML(hd)}${weeksCompareHTML(hd)}`;
  const okN = s.entries.filter(e => e.status === 'ok').length;
  return head + `<div class="kpis">
    <div class="card kpi"><div class="label">Cumplimiento general</div><div class="value">${pctText(s.total)}</div><div class="sub2">${pillHTML(s.total)}</div></div>
    <div class="card kpi"><div class="label">Auditorías (días)</div><div class="value">${s.audits.length}</div><div class="sub2">${s.items.length} ${plural(s.items.length, 'evaluación de área', 'evaluaciones de área')}</div></div>
    <div class="card kpi"><div class="label">Checks evaluados</div><div class="value">${s.entries.length}</div><div class="sub2">${okN} conformes</div></div>
    <div class="card kpi"><div class="label">No conformidades</div><div class="value" style="color:${s.nokEntries.length ? 'var(--nok)' : 'inherit'}">${s.nokEntries.length}</div><div class="sub2">hallazgos registrados</div></div></div>
    ${attentionHTML(hd)}
    ${weeksCompareHTML(hd)}
    <div class="mid-grid">
      <div class="card panel"><h3>Hallazgos más repetidos</h3>${s.topFindings.length ? `<ul class="rank">${s.topFindings.map(([k, n]) => { const [t, a] = k.split('||'); return `<li><span>${esc(t)}<small>${esc(a)}</small></span><span class="count">${n}</span></li>`; }).join('')}</ul>` : '<p class="muted">Sin no conformidades en el período.</p>'}</div>
      <div class="card panel"><h3>Personal con más hallazgos</h3>${s.topWorkers.length ? `<ul class="rank">${s.topWorkers.map(([w, n]) => `<li><span>${esc(w)}</span><span class="count">${n}</span></li>`).join('')}</ul>` : '<p class="muted">Sin hallazgos asociados a personal.</p>'}</div>
      <div class="card panel mid-wide"><h3>Cumplimiento por categoría${p === 'day' || !trendHas(s) ? '' : `<small>y tendencia ${p === 'year' ? 'por mes' : 'por día'}</small>`}</h3>${s.byCat.map(c => barRow(c.name, c.pct)).join('')}
        ${p === 'day' ? '' : trendHas(s) ? `<div class="trend-box">${trendSVG(trendPoints(s))}</div>` : '<p class="muted trend-none">La tendencia aparece cuando hay al menos 2 ' + (p === 'year' ? 'meses' : 'días') + ' con auditorías en el período.</p>'}</div>
    </div>`;
}

/* ----- Informe semanal por sala ----- */
function reportMeta() {
  const st = db.settings;
  return { title: st.reportTitle, rev: st.reportRev, docDate: st.reportDate, logo: st.reportLogo, evaluator: st.evaluator, issued: todayISO() };
}
const weeklyHTML = (areaId, ref) => SCWeekly.html(SCWeekly.compute(db, areaId, ref), reportMeta());

function openReport() {
  let areaId = (db.areas.find(a => a.id === ui.reportArea) || db.areas[0] || {}).id, ref = ui.sum.ref || todayISO();
  const wk0 = weekStartISO(ref);
  if (!db.audits.some(a => weekStartISO(a.date) === wk0) && db.audits.length) ref = db.audits.map(a => a.date).sort().pop();   // sin auditorías esa semana: la última auditada
  const areaBtns = () => db.areas.map(a => `<button type="button" class="rep-area ${a.id === areaId ? 'on' : ''}" data-rep-area="${a.id}" aria-pressed="${a.id === areaId}">
      <b>${esc(a.name)}</b><small>${bossName(a.bossId) ? 'Jefe/a: ' + esc(bossName(a.bossId)) : 'Sin jefe asignado'}</small></button>`).join('');
  modal({
    title: 'Generar informe semanal', wide: true,
    body: `<p class="hint rep-tip">Al imprimir, en la ventana del navegador desmarca <b>“Encabezados y pies de página”</b>. Así no sale el enlace de la página al final.</p><div class="rep-pick"><div><p class="muted">1. Elige la sala:</p><div class="rep-areas" id="repAreas">${areaBtns()}</div></div>
      <label class="field"><span>2. Semana (cualquier día de esa semana)</span><input type="date" id="repRef" value="${ref}"></label></div>
      <div id="reportPreview" class="rep-preview"></div>`,
    buttons: [{ label: 'Cerrar' }, {
      label: 'Imprimir / Guardar PDF', cls: 'primary', onClick: () => {
        if (!areaId) { toast('No hay áreas configuradas.', 'error'); return false; }
        printReportWithPhotos(areaId, ref);
        return false;
      }
    }],
    onOpen: m => {
      const draw = () => { $('#reportPreview', m).innerHTML = areaId ? weeklyHTML(areaId, ref) : '<p class="muted">Primero crea áreas en Configuración.</p>'; };
      m.addEventListener('click', e => {
        const b = e.target.closest('[data-rep-area]'); if (!b) return;
        areaId = b.dataset.repArea; ui.reportArea = areaId; $('#repAreas', m).innerHTML = areaBtns(); draw();
      });
      m.addEventListener('change', e => { if (e.target.id === 'repRef' && e.target.value) { ref = e.target.value; draw(); } });
      draw();
    }
  });
}
/* Antes de imprimir: renueva los enlaces de las fotos (vencen a la hora) y espera a que carguen. */
async function printReportWithPhotos(areaId, ref) {
  if (window.SupabaseRead && window.sb) {
    try { await pullCloudAudits(true); } catch (e) { console.warn('No se pudieron renovar las fotos:', e); }
  }
  $('#printArea').innerHTML = weeklyHTML(areaId, ref);
  const pending = [...$('#printArea').querySelectorAll('img')].filter(img => /^https?:/.test(img.src) && !img.complete);
  if (pending.length) {
    await Promise.all(pending.map(img => new Promise(res => {
      img.addEventListener('load', res, { once: true });
      img.addEventListener('error', res, { once: true });
      setTimeout(res, 8000);
    })));
  }
  window.print();
}
window.addEventListener('afterprint', () => { $('#printArea').innerHTML = ''; });

/* =====================================================================
   VISTA: CONFIGURACIÓN
   ===================================================================== */

window.SCViews = Object.assign(window.SCViews || {}, { shiftRef, viewResumen, openReport });
})();
