/* =====================================================================
   Vista Inicio: checklist de auditoría por área y trabajador.
   ---------------------------------------------------------------------
   Se carga después de state.js, lib/icons.js y antes de app.js. Lo que
   vive en app.js entra por window.SCApp, de forma perezosa.
   ===================================================================== */
(() => {
'use strict';

const areaModel = (...a) => window.SCApp.areaModel(...a);
const auditDay = (...a) => window.SCApp.auditDay(...a);
const emptyState = (...a) => window.SCApp.emptyState(...a);
const overallHTML = (...a) => window.SCApp.overallHTML(...a);
const pct = (...a) => window.SCApp.pct(...a);
const pctClass = (...a) => window.SCApp.pctClass(...a);

function viewInicio() {
  if (!db.areas.length) return emptyState('Aún no hay áreas', 'Crea las áreas del supermercado y sus checklists en Configuración.', 'Ir a Configuración', '#/config');
  if (!ui.init) { ui.init = true; ui.openAreas.add(db.areas[0].id); }
  const day = auditDay(), isToday = day === todayISO(), existing = db.audits.find(r => r.date === day);
  return `<div class="card audit-date">
      <label class="field"><span>Fecha de la evaluación</span><input type="date" data-change="audit-date" value="${day}" max="${todayISO()}"></label>
      ${isToday ? '' : `<button class="btn sm" data-action="audit-today">Volver a hoy</button>`}
      <p class="hint">${isToday ? 'Por defecto es hoy. Cámbiala si estás pasando una evaluación de otro día.' : `Estás registrando la evaluación del <b>${esc(longDate(new Date(day + 'T12:00:00')))}</b>.`}</p>
    </div>
    ${existing ? `<div class="banner">Ya hay una auditoría guardada el ${esc(fmtDate(day))} (${fmtTime(existing.ts)}). Al guardar, los resultados nuevos se combinarán con ella: no se crea otra fila en el Historial.</div>` : ''}
    <div class="toolbar"><div class="chip" id="overall">${overallHTML()}</div></div>
    <div id="areaList">${db.areas.map(areaCardHTML).join('')}</div>
    <div class="save-bar">
      <button class="btn ghost" data-action="discard">Descartar borrador</button>
      <button class="btn primary big" data-action="save-audit">${svg('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>', 18)} Guardar Auditoría Completa en Historial</button>
    </div>`;
}

function areaCardHTML(a) {
  const m = areaModel(a), open = ui.openAreas.has(a.id);
  const idx = Math.max(0, db.areas.findIndex(x => x.id === a.id));
  const p = m.total ? Math.round(m.done / m.total * 100) : 0;
  return `<section class="card area ${open ? 'open' : ''} ${m.status === 'done' ? 'is-done' : ''}" data-area="${a.id}">
    <button class="area-head" data-action="toggle-area" data-id="${a.id}" aria-expanded="${open}">
      <span class="ah-top"><span class="ico" style="--c:${COLORS[idx % COLORS.length]}">${svg(ICONS[idx % ICONS.length], 17)}</span>
        <h3>${esc(a.name)}</h3><span class="status ${m.status}">${STATUS_LABEL[m.status]}</span><span class="chev"></span></span>
      <span class="ah-prog"><span>Progreso general: <b>${p}%</b>${m.absent ? ` · ${m.absent} ${plural(m.absent, 'ausente', 'ausentes')}` : ''}</span><span>${m.done} / ${m.total} checks evaluados</span></span>
      <span class="bar"><i style="width:${p}%"></i></span>
    </button>
    ${open ? `<div class="area-body">${areaGroupsHTML(m)}</div>` : ''}
  </section>`;
}

/* Área con sub-áreas: un grupo por sub-área (sus trabajadores y sus checks). */
function areaGroupsHTML(m) {
  const a = m.a, subs = a.subs || [];
  if (!subs.length) return `<div class="blocks">${workersCardHTML(m)}${m.blocks.map((x, i) => blockCardHTML(m, x, m.bPcts[i])).join('')}</div>`;
  const groups = [{ id: '', name: 'General' }, ...subs].map(g => {
    const ws = m.workers.filter(x => ((subOfWorker(a, x.w.id) || {}).id || '') === g.id);
    const bs = m.blocks.map((x, i) => ({ x, i })).filter(({ x }) => (x.b.subId || '') === g.id);
    return { g, ws, bs };
  }).filter(({ g, ws, bs }) => g.id || ws.length || bs.length);
  return groups.map(({ g, ws, bs }) => `<div class="subgroup"><h4 class="subhead">${esc(g.name)}</h4><div class="blocks">${ws.length ? workersCardHTML(m, ws, g.id ? g.name : '') : ''}${bs.map(({ x, i }) => blockCardHTML(m, x, m.bPcts[i])).join('')}</div></div>`).join('');
}

function workersCardHTML(m, list, subName) {
  const a = m.a, workers = list || m.workers;
  if (!workers.length)
    return `<div class="bcard"><div class="bhead"><h4>Check Trabajadores</h4></div><p class="hint">Esta área no tiene trabajadores asignados. Asígnalos en Configuración → Áreas.</p></div>`;
  const gEntries = [];
  workers.forEach(({ st }) => { if (st && st.st === 'done') db.params.forEach(p => { const r = st.items[p.id]; if (r) gEntries.push({ status: r.s }); }); });
  const gPct = list ? pct(gEntries) : m.wPct;
  return `<div class="bcard"><div class="bhead"><h4>Check Trabajadores${subName ? ` (${esc(subName)})` : ''}</h4><div class="pctbox">% GENERAL<b class="p-${pctClass(gPct)}">${pctText(gPct)}</b></div></div>
    ${workers.map(({ w, st }) => {
      const items = st && st.st === 'done' ? db.params.map(p => st.items[p.id]).filter(Boolean).map(r => ({ status: r.s })) : [];
      const wp = pct(items), absent = st && st.st === 'absent', done = st && st.st === 'done';
      return `<div class="wrow"><div class="wtop"><span class="wname">${esc(w.name)}</span>
        ${absent ? '<span class="chip warn">Ausente</span>' : done ? `<span class="chip ok">Evaluado ${pctText(wp)}</span>` : ''}</div>
        <div class="wbtns"><button class="btn ${absent ? 'on-warn' : ''}" data-action="absent" data-id="${a.id}" data-w="${w.id}" aria-pressed="${!!absent}">${absent ? 'Quitar ausencia' : 'Ausente'}</button>
        <button class="btn primary" data-action="eval-worker" data-id="${a.id}" data-w="${w.id}">${done ? 'Editar' : 'Evaluar'}</button></div></div>`;
    }).join('')}</div>`;
}

function blockCardHTML(m, x, p) {
  const a = m.a, d = (drafts[a.id] || {}).checks || {};
  if (!x.items.length) return `<div class="bcard"><div class="bhead"><h4>${esc(x.label)}</h4></div><p class="hint">Sin ítems. Agrégalos en Configuración → Checklists.</p></div>`;
  return `<div class="bcard"><div class="bhead"><h4>${esc(x.label)}</h4><div class="pctbox">% ${x.b.type === 'orden' ? 'ORDEN' : 'LIMPIEZA'}<b class="p-${pctClass(p)}">${pctText(p)}</b></div></div>
    <div class="cgrid"><span class="ch">Ítem</span><span class="ch c ok">✓</span><span class="ch c nok">✕</span>
    ${x.items.map(i => {
      const st = i.ans ? i.ans.s : '', attrs = `data-id="${a.id}" data-key="${esc(i.key)}"`, bad = ui.invalid.has(i.key);
      return `<span class="crow-name ${bad ? 'invalid' : ''}">${esc(i.it.text)}</span>
        <button class="rd ok ${st === 'ok' ? 'on' : ''}" data-action="mark" data-s="ok" ${attrs} aria-pressed="${st === 'ok'}" aria-label="Conforme: ${esc(i.it.text)}"></button>
        <button class="rd nok ${st === 'nok' ? 'on' : ''}" data-action="mark" data-s="nok" ${attrs} aria-pressed="${st === 'nok'}" aria-label="No conforme: ${esc(i.it.text)}"></button>
        ${st === 'nok' ? `<div class="full obs-row"><input type="text" class="obs-in ${bad ? 'invalid' : ''}" data-obs-input ${attrs} value="${esc(i.ans.o)}" placeholder="Observación" aria-label="Observación">
          <label class="photo-btn" title="Tomar foto con la cámara" aria-label="Tomar foto con la cámara">${CAMERA}<input type="file" accept="image/*" capture="environment" hidden data-photo-input ${attrs}></label>
          <label class="photo-btn photo-alt" title="Elegir foto guardada" aria-label="Elegir foto guardada">Galería<input type="file" accept="image/*" hidden data-photo-input ${attrs}></label>
          ${thumbsHTML(i.ans.p, n => `data-action="rm-photo" ${attrs} data-i="${n}"`)}</div>
        <div class="full obs-row"><input type="text" class="obs-in" data-corr-input ${attrs} value="${esc(i.ans.c || '')}" placeholder="Acción correctiva (inmediata)" aria-label="Acción correctiva"></div>` : ''}`;
    }).join('')}</div></div>`;
}

function redrawArea(id) {
  const a = db.areas.find(x => x.id === id), el = $(`[data-area="${id}"]`);
  if (a && el) el.outerHTML = areaCardHTML(a);
  const o = $('#overall'); if (o) o.innerHTML = overallHTML();
}


window.SCViews = Object.assign(window.SCViews || {}, { viewInicio, redrawArea });
})();
