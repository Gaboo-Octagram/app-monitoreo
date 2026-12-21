/* =====================================================================
   Vista Historial: listado por día, filtros, exportación CSV y edición de auditorías.
   ---------------------------------------------------------------------
   Se carga después de state.js y antes de app.js. Lo que vive en app.js
   entra por window.SCApp (funciones de forma perezosa; variables que
   cambian, como headMode o authRole, por getters).
   ===================================================================== */
(() => {
'use strict';
// Lectura perezosa: window.SCApp lo define app.js, que se carga después.
const app = new Proxy({}, { get: (_, k) => window.SCApp[k] });

const areaPct = (...a) => window.SCApp.areaPct(...a);
const blockPct = (...a) => window.SCApp.blockPct(...a);
const emptyState = (...a) => window.SCApp.emptyState(...a);
const modal = (...a) => window.SCApp.modal(...a);
const pctClass = (...a) => window.SCApp.pctClass(...a);
const pillHTML = (...a) => window.SCApp.pillHTML(...a);
const render = (...a) => window.SCApp.render(...a);
const resultDone = (...a) => window.SCApp.resultDone(...a);
const toast = (...a) => window.SCApp.toast(...a);

function viewHistorial() {
  const f = ui.hist;
  return `<div class="card filters">
    <label class="field grow"><span>Buscar</span><input type="search" data-hist="q" value="${esc(f.q)}" placeholder="Área, trabajador, observación, fecha…"></label>
    <label class="field"><span>Área</span><select data-hist="area"><option value="">Todas</option>${db.areas.map(a => `<option value="${a.id}" ${f.area === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Desde</span><input type="date" data-hist="from" value="${f.from}"></label>
    <label class="field"><span>Hasta</span><input type="date" data-hist="to" value="${f.to}"></label>
    <label class="field"><span>Resultado</span><select data-hist="only"><option value="">Todos</option><option value="nok" ${f.only === 'nok' ? 'selected' : ''}>Con hallazgos</option><option value="ok" ${f.only === 'ok' ? 'selected' : ''}>Sin hallazgos</option></select></label>
    <button class="btn" data-action="hist-clear">Limpiar filtros</button>
    <button class="btn" data-action="export-csv" title="Descarga las auditorías filtradas para Excel">Exportar CSV</button>
    ${app.authRole === 'monitora' || app.authRole === 'administrador' ? '<button class="btn" data-action="hist-refresh" title="Trae lo guardado desde otros dispositivos">Actualizar desde la nube</button>' : ''}
  </div><div id="histList">${histListHTML()}</div>`;
}

function areaFindings(r) {
  if (r.notEvaluated) return [];
  return r.blocks.flatMap(b => b.entries.filter(e => e.status === 'nok').map(e => ({
    label: b.type === 'trabajadores' ? `Trabajador: ${e.worker} • ${e.text}` : `${b.label.replace('Check ', '')} • ${e.text}`, obs: e.obs, corr: e.corr || '', photos: e.photos || []
  })));
}

function filteredAudits() {
  const f = ui.hist, q = norm(f.q), out = [];
  db.audits.forEach(a => {
    if ((f.from && a.date < f.from) || (f.to && a.date > f.to)) return;
    let areas = a.areas;
    if (f.area) areas = areas.filter(r => r.areaId === f.area && !r.notEvaluated);
    if (!areas.length) return;
    const hasNok = areas.some(r => areaFindings(r).length);
    if (f.only === 'nok' && !hasNok) return;
    if (f.only === 'ok' && (hasNok || areas.every(r => r.notEvaluated))) return;
    if (q) {
      const hay = norm([a.evaluator, a.date, fmtDate(a.date), ...areas.flatMap(r => [r.areaName, r.boss, ...(r.notEvaluated ? ['no evaluada'] : r.blocks.flatMap(b => [b.label, ...(b.absent || []).map(x => 'ausente ' + x.name), ...b.entries.flatMap(e => [e.text, e.worker, e.obs])]))])].join(' '));
      if (!hay.includes(q)) return;
    }
    out.push({ a, areas });
  });
  return out.sort((x, y) => y.a.date.localeCompare(x.a.date) || y.a.ts.localeCompare(x.a.ts));
}

/* ---------- Historial agrupado: mes → semana → día ----------
   El mes más reciente y su semana más reciente se abren solos; el resto
   queda cerrado. Con filtros activos se abre todo, para ver los resultados. */
const filtersActive = () => Object.values(ui.hist).some(Boolean);
const auditAvg = areas => avg(areas.filter(r => !r.notEvaluated).map(areaPct).filter(x => x !== null));

function groupHTML(kind, key, title, items, inner, open) {
  const p = avg(items.map(({ areas }) => auditAvg(areas)).filter(x => x !== null));
  return `<section class="grp grp-${kind} ${open ? 'open' : ''}">
    <button class="grp-head" data-action="toggle-grp" data-key="${esc(key)}" aria-expanded="${open}">
      <span class="grp-title">${esc(title)}</span><span class="muted">${items.length} ${plural(items.length, 'auditoría', 'auditorías')}</span>
      <span class="push">${pillHTML(p)}<span class="chev"></span></span></button>
    ${open ? `<div class="grp-body">${inner}</div>` : ''}</section>`;
}

function histListHTML() {
  if (!db.audits.length) return emptyState('Sin auditorías todavía', 'Cuando guardes una auditoría desde Inicio, aparecerá aquí.', 'Ir a Inicio', '#/inicio');
  const list = filteredAudits();
  if (!list.length) return `<div class="card empty"><h3>Sin resultados</h3><p>Prueba con otros filtros.</p></div>`;
  const all = filtersActive(), g = ui.groups;
  const months = new Map();                     // mes → semana → [auditorías] (ya vienen de la más nueva a la más antigua)
  list.forEach(it => {
    const m = it.a.date.slice(0, 7), w = weekStartISO(it.a.date);
    if (!months.has(m)) months.set(m, new Map());
    if (!months.get(m).has(w)) months.get(m).set(w, []);
    months.get(m).get(w).push(it);
  });
  const firstMonth = [...months.keys()][0], firstWeek = [...months.get(firstMonth).keys()][0];
  const isOpen = (key, byDefault) => all || (g.open.has(key) ? true : g.closed.has(key) ? false : byDefault);
  const body = [...months].map(([m, weeks]) => {
    const mKey = `m|${m}`, d = parseISO(m + '-01');
    const inner = [...weeks].map(([w, items]) => {
      const wKey = `w|${w}`;
      return groupHTML('week', wKey, weekLabel(w), items, items.map(({ a, areas }) => dayCardHTML(a, areas)).join(''), isOpen(wKey, m === firstMonth && w === firstWeek));
    }).join('');
    const mItems = [...weeks.values()].flat();
    return groupHTML('month', mKey, `${MONTHS[d.getMonth()][0].toUpperCase() + MONTHS[d.getMonth()].slice(1)} de ${d.getFullYear()}`, mItems, inner, isOpen(mKey, m === firstMonth));
  }).join('');
  return `<div class="list-head"><span>${list.length} ${plural(list.length, 'auditoría', 'auditorías')}</span></div>${body}`;
}

/* Al escribir en "Buscar" no hace falta redibujar en cada tecla. */
const refreshHist = debounce(() => {
  const list = $('#histList');
  if (list) list.innerHTML = histListHTML();
}, 180);

/* ---------- Exportar el historial filtrado a CSV (Excel) ---------- */
const CSV_HEADERS = ['Fecha', 'Hora', 'Evaluador', 'Área', 'Categoría', 'Ítem', 'Trabajador', 'Resultado', 'Observación', 'Acción correctiva', 'Fotos'];

function auditCsvRows(list) {
  const rows = [];
  list.forEach(({ a, areas }) => {
    const time = a.ts ? fmtTime(a.ts) : '';
    areas.forEach(r => {
      if (r.notEvaluated) {
        rows.push([a.date, time, a.evaluator || '', r.areaName, '', '— Área no evaluada', '', '', '', '', '']);
        return;
      }
      r.blocks.forEach(b => {
        const cat = CAT_LABEL[b.type] || b.type;
        b.entries.forEach(e => rows.push([
          a.date, time, a.evaluator || '', r.areaName, cat, e.text, e.worker || '',
          e.status === 'ok' ? 'Conforme' : e.status === 'nok' ? 'No conforme' : 'N/A',
          e.obs || '', e.corr || '', (e.photos || []).length
        ]));
        (b.absent || []).forEach(x => rows.push([
          a.date, time, a.evaluator || '', r.areaName, cat, 'Trabajador ausente', x.name, 'Ausente', '', '', 0
        ]));
      });
    });
  });
  return rows;
}

function exportCsv() {
  const list = filteredAudits();
  if (!list.length) return toast('No hay auditorías para exportar con estos filtros.', 'error');
  const rows = auditCsvRows(list);
  if (!rows.length) return toast('No hay resultados para exportar.', 'error');
  SCExport.saveCsv(`auditorias-${todayISO()}.csv`, SCExport.build(CSV_HEADERS, rows));
  toast(`${rows.length} ${plural(rows.length, 'fila exportada', 'filas exportadas')} a CSV.`);
}

function dayCardHTML(a, areas) {
  const open = ui.openDays.has(a.id);
  const ev = areas.filter(r => !r.notEvaluated);
  const nf = ev.reduce((n, r) => n + areaFindings(r).length, 0);
  const p = avg(ev.map(areaPct).filter(x => x !== null));
  return `<article class="card day ${open ? 'open' : ''}" data-day="${a.id}">
    <button class="day-head" data-action="toggle-day" data-id="${a.id}" aria-expanded="${open}">
      <span class="datechip">${CAL} ${fmtDateSlash(a.date)}, ${fmtTime(a.ts)}</span>
      <span class="ev">Evaluador: <b>${esc(a.evaluator || 'Inspector no especificado')}</b></span>
      <span class="push">${nf ? `<span class="chip nok">${nf} ${plural(nf, 'hallazgo', 'hallazgos')}</span>` : '<span class="chip ok">Sin hallazgos</span>'}${pillHTML(p)}<span class="chev"></span></span>
    </button>
    ${open ? `<div class="day-body"><div class="hcards">${areas.map(r => histAreaCard(a, r)).join('')}</div>
      ${confHTML(a)}
      ${canEditHistory() ? `<div class="day-actions"><button class="btn sm" data-action="edit-aud" data-id="${a.id}">Editar</button><button class="btn sm danger" data-action="del-aud" data-id="${a.id}">Eliminar</button></div>` : ''}</div>` : ''}
  </article>`;
}

/* Editar o eliminar un día completo desde el Historial: solo el administrador.
   (La monitora corrige en Inicio antes de guardar; la jefa solo confirma.)
   Sin sesión (modo local de este navegador) se mantiene como antes. */
const canEditHistory = () => !app.headMode && (app.authRole === null || app.authRole === 'administrador');

/* Conformidad diaria de la jefa: opcional, una sola observación, sin hilo. */
function confHTML(a) {
  const c = a.conformity || app.confByDate.get(a.date) || null;
  if (app.headMode) {
    return `<div class="conf"><label class="field"><span>Comentario de la jefa de calidad (opcional)</span>
      <textarea data-conf-note="${a.id}" rows="2" maxlength="500" placeholder="Observación (opcional)">${esc(c ? c.note : '')}</textarea></label>
      <div class="conf-row"><button class="btn sm primary" data-action="save-conf" data-id="${a.id}">${c ? 'Actualizar confirmación' : 'Confirmar'}</button>
      ${c ? `<span class="muted">Dada por ${esc(c.by || 'la jefa de calidad')}</span>` : ''}</div></div>`;
  }
  return c ? `<div class="conf"><span class="chip ok">Conforme</span> <span class="muted">${esc(c.by || 'Jefa de calidad')}</span>${c.note ? `<p>${esc(c.note)}</p>` : ''}</div>` : '';
}

function histAreaCard(a, r) {
  if (r.notEvaluated)
    return `<div class="hcard na"><div class="hc-name"><b>${esc(r.areaName)}</b></div><div class="na-box"><b>No evaluada</b>Esta área no fue evaluada en esta auditoría.</div></div>`;
  const p = areaPct(r), fs = areaFindings(r), key = `${a.id}|${r.areaId}`, open = !ui.closedObs.has(key);
  const absent = r.blocks.flatMap(b => b.absent || []);
  const partial = r.total && resultDone(r) < r.total;
  return `<div class="hcard">
    <div class="hc-top">
      <div class="hc-main"><small>PORCENTAJE GENERAL DEL ÁREA</small><em>(${esc(r.areaName)})</em><strong class="p-${pctClass(p)}">${pctText(p)}</strong>${partial ? `<span class="chip warn">Parcial ${resultDone(r)}/${r.total}</span>` : ''}</div>
      <div class="hc-blocks">${r.blocks.map(b => { const bp = blockPct(b); return `<div class="hc-b"><span>${esc(b.label)}</span><b class="p-${pctClass(bp)}">${pctText(bp)}</b></div>`; }).join('')}</div>
    </div>
    ${absent.length ? `<div class="hc-abs">Ausentes: ${esc(absent.map(x => x.name).join(', '))}</div>` : ''}
    <div class="${open ? 'open' : ''}"><button class="hc-obs-head" data-action="toggle-obs" data-key="${esc(key)}" aria-expanded="${open}">Observaciones <span class="cnt">(${fs.length})</span><span class="chev"></span></button>
    ${open ? (fs.length ? fs.map(f => `<div class="find"><div class="f-top">${WARN}<span>${esc(f.label)}</span></div>
      <div class="f-obs">Observación: ${f.obs ? esc(f.obs) : 'Sin observación registrada'}</div>
      <div class="f-act">Acción correctiva: ${f.corr ? esc(f.corr) : 'Sin acción registrada'}</div>
      ${f.photos.length ? `<div class="f-ph">${f.photos.map((p, i) => `<img class="thumb" src="${esc(p)}" alt="Foto ${i + 1}" data-action="zoom">`).join('')}</div>` : ''}</div>`).join('')
      : `<div class="allok">${partial ? 'Sin no conformidades en lo evaluado.' : '100% cumplido. No se registraron acciones correctivas.'}</div>`) : ''}</div>
  </div>`;
}

function editAuditModal(id) {
  const a = db.audits.find(x => x.id === id);
  let html = '';
  a.areas.forEach((r, ri) => {
    if (r.notEvaluated) return;
    html += `<div class="edit-group">${esc(r.areaName)}</div>`;
    r.blocks.forEach((b, bi) => b.entries.forEach((e, ei) => {
      const path = `${ri}.${bi}.${ei}`;
      html += `<div class="edit-row"><div>${esc(e.text)}<small>${esc(b.label)}${e.worker ? ' · ' + esc(e.worker) : ''}${(e.photos || []).length ? ' · con foto' : ''}</small></div>
        <select data-ea-s="${path}"><option value="ok" ${e.status === 'ok' ? 'selected' : ''}>Conforme</option><option value="nok" ${e.status === 'nok' ? 'selected' : ''}>No conforme</option>${b.type === 'trabajadores' ? `<option value="na" ${e.status === 'na' ? 'selected' : ''}>N/A</option>` : ''}</select>
        <input class="obs-in2" type="text" data-ea-o="${path}" value="${esc(e.obs)}" placeholder="Observación (o foto, si no cumple)">
        <input class="obs-in2" type="text" data-ea-c="${path}" value="${esc(e.corr || '')}" placeholder="Acción correctiva"></div>`;
    }));
  });
  modal({
    title: `Editar auditoría · ${fmtDate(a.date)}`, wide: true,
    body: `<div class="form"><label class="field" style="max-width:260px"><span>Evaluador</span><input type="text" id="eaEv" value="${esc(a.evaluator)}"></label>${html || '<p class="muted">No hay áreas evaluadas para editar.</p>'}</div>`,
    buttons: [{ label: 'Cancelar' }, {
      label: 'Guardar cambios', cls: 'primary', onClick: async m => {
        const upd = [];
        for (const [ri, r] of a.areas.entries()) { if (r.notEvaluated) continue;
          for (const [bi, b] of r.blocks.entries()) for (const [ei, e] of b.entries.entries()) {
            const path = `${ri}.${bi}.${ei}`, s = $(`[data-ea-s="${path}"]`, m).value, o = $(`[data-ea-o="${path}"]`, m).value.trim();
            if (s === 'nok' && !o && !(e.photos || []).length) { $(`[data-ea-o="${path}"]`, m).focus(); toast('Falta la observación de un ítem no conforme.', 'error'); return false; }
            upd.push([e, s, s === 'nok' ? o : '', s === 'nok' ? $(`[data-ea-c="${path}"]`, m).value.trim() : '']);
          } }
        upd.forEach(([e, s, o, c]) => { e.status = s; e.obs = o; e.corr = c; if (s !== 'nok') e.photos = []; });
        a.evaluator = $('#eaEv', m).value.trim();
        await save(); render(true); toast('Auditoría actualizada.');
      }
    }]
  });
}

window.SCViews = Object.assign(window.SCViews || {}, { viewHistorial, areaFindings, histListHTML, refreshHist, exportCsv, editAuditModal });
})();
