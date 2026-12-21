(() => {
'use strict';
const { viewHistorial, areaFindings, histListHTML, refreshHist, exportCsv, editAuditModal } = window.SCViews;
const { viewConfig, areaForm, userAct, personForm, BLOCK_TYPES, refreshImported, impListHTML, handleImport, handleFiles, loadSample, removeSample } = window.SCViews;
const { viewInicio, redrawArea } = window.SCViews;
const { shiftRef, viewResumen, openReport } = window.SCViews;

/* =====================================================================
   Sistema de Calidad — Control de Auditorías e Inspecciones  (v2)
   HTML + CSS + JS puro. Los datos se guardan en LocalStorage.
   ===================================================================== */

/* ---------- Utilidades y constantes ----------
   Viven en src/lib/util.js y src/lib/constants.js (se cargan antes). */

/* ---------- Almacenamiento (a través de la capa de datos) ---------- */
/* Las claves ya viven en src/data/local-storage-provider.js.
   Acá solo se usan las operaciones de alto nivel de AppData. */

/* ---------- Modelo de datos ----------
   seed(), normalizeDB(), migrateV1() y los valores por defecto viven en
   src/data/model.js. Acá solo se usan. */

/* ---------- Estado de datos ----------
   db, drafts y files (y el estado de la interfaz, ui) viven en src/state.js. */





setNotifiers({ toast: (m, t) => toast(m, t), catalogSync: () => catalogSyncSoon() });

/* ---------- Cálculos ---------- */
const bossName = id => (db.bosses.find(b => b.id === id) || {}).name || '';
const pct = entries => {
  const r = entries.filter(e => e.status === 'ok' || e.status === 'nok');
  return r.length ? Math.round(r.filter(e => e.status === 'ok').length / r.length * 100) : null;
};
const pctClass = p => p === null || p === undefined ? 'none' : p >= db.settings.goal ? 'ok' : p >= db.settings.goal - 15 ? 'warn' : 'nok';
const pillHTML = p => `<span class="pill ${pctClass(p)}">${p === null ? 'Sin datos' : p + '%'}</span>`;
const blockPct = b => b.pct != null ? b.pct : pct(b.entries);
const areaPct = r => r.notEvaluated ? null : avg((r.blocks || []).map(blockPct).filter(p => p !== null));

/* Modelo de una área a partir del borrador actual de Inicio */
function areaModel(a) {
  const d = drafts[a.id] || {}, checks = d.checks || {}, wst = d.workers || {};
  const workers = a.workerIds.map(id => db.workers.find(w => w.id === id)).filter(Boolean).map(w => ({ w, st: wst[w.id] || null }));
  const blocks = a.blocks.map(b => ({ b, label: blockLabel(b), items: b.items.map(it => ({ it, key: `${b.id}|${it.id}`, ans: checks[`${b.id}|${it.id}`] || null })) }));
  let total = 0, done = 0;
  blocks.forEach(x => x.items.forEach(i => { total++; if (i.ans) done++; }));
  const active = workers.filter(x => !(x.st && x.st.st === 'absent'));
  const absent = workers.length - active.length;
  total += active.length; done += active.filter(x => x.st && x.st.st === 'done').length;
  const touched = done > 0 || absent > 0;
  const status = total > 0 && done === total ? 'done' : touched ? 'review' : 'pending';
  const wEntries = [];
  workers.forEach(({ st }) => { if (st && st.st === 'done') db.params.forEach(p => { const r = st.items[p.id]; if (r) wEntries.push({ status: r.s }); }); });
  const wPct = pct(wEntries);
  const bPcts = blocks.map(x => pct(x.items.filter(i => i.ans).map(i => ({ status: i.ans.s }))));
  const general = avg([...(workers.length ? [wPct] : []), ...bPcts].filter(p => p !== null));
  return { a, workers, blocks, total, done, absent, touched, status, wPct, bPcts, general };
}

/* ---------- Toasts, modales y lightbox ---------- */
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type; el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}
function openLightbox(src) {
  const el = document.createElement('div'); el.className = 'lightbox';
  const img = document.createElement('img'); img.src = src; img.alt = 'Foto adjunta';
  const x = document.createElement('button'); x.className = 'icon-btn'; x.textContent = '×'; x.setAttribute('aria-label', 'Cerrar');
  el.append(img, x); el.addEventListener('click', () => el.remove()); document.body.appendChild(el);
}

let modalDismiss = null;
let modalPrevFocus = null;

function closeModal() {
  $('#modalRoot').innerHTML = '';
  const f = modalDismiss; modalDismiss = null;
  if (f) f();
  if (modalPrevFocus) {
    const el = modalPrevFocus;
    modalPrevFocus = null;
    try { el.focus({ preventScroll: true }); } catch (e) { /* el elemento ya no existe */ }
  }
}
function modal({ title, titleHTML, body, buttons = [], size = '', wide = false, onOpen, onDismiss }) {
  const root = $('#modalRoot');
  modalPrevFocus = document.activeElement;
  root.innerHTML = `<div class="overlay"><div class="modal ${wide ? 'wide' : size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><h3>${titleHTML || esc(title)}</h3><button class="icon-btn" data-m="close" aria-label="Cerrar">×</button></div>
    <div class="modal-body">${body}</div><div class="modal-foot"></div></div></div>`;
  modalDismiss = onDismiss || null;
  const m = $('.modal', root), foot = $('.modal-foot', root);
  buttons.forEach(b => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'btn ' + (b.cls || ''); el.textContent = b.label;
    el.onclick = async () => {
      const r = b.onClick ? await b.onClick(m) : undefined;
      if (r !== false) { modalDismiss = null; $('#modalRoot').innerHTML = ''; if (b.dismiss && onDismiss) onDismiss(); }
    };
    foot.appendChild(el);
  });
  $('[data-m=close]', root).onclick = closeModal;
  $('.overlay', root).addEventListener('mousedown', e => { if (e.target.classList.contains('overlay')) closeModal(); });
  if (onOpen) onOpen(m);
}
/* Si una foto de la nube no carga porque su enlace venció, pide un enlace nuevo para esa misma foto. */
document.addEventListener('error', async e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.renewed || !window.sb) return;
  const m = (img.getAttribute('src') || '').match(/\/audit-photos\/([^?]+)/);
  if (!m) return;
  img.dataset.renewed = '1';
  try {
    const { data } = await window.sb.storage.from('audit-photos').createSignedUrl(decodeURIComponent(m[1]), 3600);
    if (data && data.signedUrl) img.src = data.signedUrl;
  } catch (err) { console.warn('No se pudo renovar la foto:', err); }
}, true);

document.addEventListener('keydown', e => {
  const lightbox = $('.lightbox');
  if (e.key === 'Escape') {
    if (lightbox) { lightbox.remove(); return; }
    if ($('.overlay')) closeModal();
    return;
  }
  /* Tab no se escapa del diálogo abierto. */
  if (e.key !== 'Tab' || lightbox) return;
  const box = $('.modal');
  if (!box) return;
  const focusables = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', box)
    .filter(el => el.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0], last = focusables[focusables.length - 1];
  const outside = !box.contains(document.activeElement);
  if (e.shiftKey && (document.activeElement === first || outside)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || outside)) { e.preventDefault(); first.focus(); }
});

const confirmBox = (msg, ok = 'Confirmar', danger = false, title = 'Confirmar') => new Promise(res => {
  modal({
    title, body: msg.split('\n').map(l => `<p style="margin-bottom:6px">${esc(l)}</p>`).join(''), onDismiss: () => res(false),
    buttons: [{ label: 'Cancelar', dismiss: true }, { label: ok, cls: danger ? 'danger' : 'primary', onClick: () => { res(true); } }]
  });
});

function fieldHTML(f, val) {
  const v = val ?? f.default ?? '';
  const req = f.required ? 'required' : '';
  const label = `<span>${esc(f.label)}${f.required ? ' *' : ''}</span>`;
  if (f.type === 'select')
    return `<label class="field">${label}<select name="${f.name}" ${req}>${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
  if (f.type === 'checkboxes') {
    const sel = new Set(val || []);
    return `<div class="field">${label}<div class="checks">${f.options.length ? f.options.map(o => `<label><input type="checkbox" name="${f.name}" value="${esc(o.value)}" ${sel.has(o.value) ? 'checked' : ''}> ${esc(o.label)}</label>`).join('') : `<span class="muted">${esc(f.empty || 'Sin opciones disponibles')}</span>`}</div></div>`;
  }
  return `<label class="field">${label}<input type="${f.type || 'text'}" name="${f.name}" value="${esc(v)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${req}></label>`;
}
function formModal({ title, fields, values = {}, submitLabel = 'Guardar', onSubmit }) {
  modal({
    title, body: `<form class="form" onsubmit="return false">${fields.map(f => fieldHTML(f, values[f.name])).join('')}</form>`,
    buttons: [{ label: 'Cancelar' }, {
      label: submitLabel, cls: 'primary', onClick: m => {
        const form = $('form', m);
        if (!form.reportValidity()) return false;
        const data = {};
        fields.forEach(f => {
          if (f.type === 'checkboxes') data[f.name] = $$(`input[name="${f.name}"]:checked`, form).map(i => i.value);
          else data[f.name] = form.elements[f.name].value.trim();
        });
        return onSubmit(data);
      }
    }],
    onOpen: m => { const first = $('input[type=text],input:not([type]),textarea', m); if (first) first.focus(); }
  });
}

/* ---------- Fotos ----------
   compressImage() y thumbsHTML() viven en src/lib/photos.js. */

/* =====================================================================
   VISTA: INICIO
   ===================================================================== */
function overallStats() {
  const ms = db.areas.map(areaModel);
  return { total: ms.reduce((s, m) => s + m.total, 0), done: ms.reduce((s, m) => s + m.done, 0), areasDone: ms.filter(m => m.status === 'done').length, n: ms.length };
}
const auditDay = () => (ui.auditDate && ui.auditDate <= todayISO()) ? ui.auditDate : todayISO();
const overallHTML = () => { const o = overallStats(); return `<strong>Auditoría ${auditDay() === todayISO() ? 'de hoy' : 'del ' + fmtDate(auditDay())}:</strong> ${o.done}/${o.total} checks · ${o.areasDone} de ${o.n} ${plural(o.n, 'área completada', 'áreas completadas')}`; };

/* ----- Evaluación de un trabajador (parámetros globales) ----- */
function workerModal(areaId, wid) {
  const w = db.workers.find(x => x.id === wid);
  if (!db.params.length) return toast('Primero define los parámetros de personal en Configuración.', 'error');
  const cur = ((((drafts[areaId] || {}).workers || {})[wid]) || {}).items || {};
  const st = {}; db.params.forEach(p => { const c = cur[p.id]; st[p.id] = c ? { s: c.s, o: c.o || '', p: [], c: c.c || '' } : null; });
  let bad = null;
  const calc = () => pct(Object.values(st).filter(Boolean).map(x => ({ status: x.s })));
  const body = () => {
    const c = calc();
    return `<table class="wtable"><thead><tr><th>Parámetros globales</th><th class="c-ok">Cumple</th><th class="c-nok">No cumple</th><th>N/A</th></tr></thead><tbody>
      ${db.params.map(p => {
        const x = st[p.id];
        return `<tr class="${bad === p.id ? 'invalid' : ''}"><td>${esc(p.text)}</td>${[['ok', 'Cumple'], ['nok', 'No cumple'], ['na', 'N/A']].map(([s, l]) =>
          `<td><button type="button" class="rd ${s} ${x && x.s === s ? 'on' : ''}" data-wp="${p.id}" data-s="${s}" aria-pressed="${!!(x && x.s === s)}" aria-label="${l}: ${esc(p.text)}"></button></td>`).join('')}</tr>
          ${x && x.s === 'nok' ? `<tr class="obs-tr"><td colspan="4"><div class="obs-row"><input type="text" class="obs-in ${bad === p.id ? 'invalid' : ''}" data-wp-obs="${p.id}" value="${esc(x.o)}" placeholder="Observación para ${esc(p.text)}" aria-label="Observación"></div>
            <div class="obs-row"><input type="text" class="obs-in" data-wp-corr="${p.id}" value="${esc(x.c || '')}" placeholder="Acción correctiva (inmediata)" aria-label="Acción correctiva"></div></td></tr>` : ''}`;
      }).join('')}</tbody></table>
      <div class="wfoot-pct">PORCENTAJE<b class="p-${pctClass(c)}">${c === null ? '—' : c + '%'}</b></div>`;
  };
  const draw = () => { const m = $('.modal'); if (m) $('.modal-body', m).innerHTML = body(); };
  modal({
    title: `Higiene · ${w.name}`, titleHTML: `Higiene · <span>${esc(w.name)}</span>`, size: 'mid', body: body(),
    buttons: [{ label: 'Cancelar' }, {
      label: 'Guardar Check', cls: 'primary', onClick: async () => {
        const miss = db.params.find(p => !st[p.id]);
        if (miss) { bad = miss.id; draw(); toast('Marca todos los parámetros (usa N/A si no aplica).', 'error'); return false; }
        const noObs = db.params.find(p => st[p.id].s === 'nok' && !st[p.id].o.trim() && !st[p.id].p.length);
        if (noObs) { bad = noObs.id; draw(); toast('Agrega una observación en lo que no cumple.', 'error'); return false; }
        dEnsure(areaId).workers[wid] = { st: 'done', items: st };
        await saveDrafts(); redrawArea(areaId);
      }
    }],
    onOpen: m => {
      m.addEventListener('click', e => {
        const b = e.target.closest('[data-wp]');
        if (b) {
          const pid = b.dataset.wp, s = b.dataset.s, x = st[pid];
          st[pid] = x && x.s === s ? null : { s, o: x && s === 'nok' ? x.o : '', p: [], c: x && s === 'nok' ? (x.c || '') : '' };
          bad = null; return draw();
        }
        const rm = e.target.closest('[data-wp-rm]');
        if (rm) { st[rm.dataset.wpRm].p.splice(Number(rm.dataset.i), 1); draw(); }
      });
      m.addEventListener('input', e => { const t = e.target; if (t.dataset.wpObs) { st[t.dataset.wpObs].o = t.value; t.classList.remove('invalid'); } if (t.dataset.wpCorr) st[t.dataset.wpCorr].c = t.value; });
      m.addEventListener('change', async e => {
        const t = e.target; if (!t.dataset.wpPhoto) return;
        const f = t.files[0]; t.value = ''; if (!f) return;
        const x = st[t.dataset.wpPhoto];
        if (x.p.length >= MAX_PHOTOS) return toast(`Máximo ${MAX_PHOTOS} fotos por ítem.`, 'error');
        try { x.p.push(await compressImage(f)); draw(); } catch (err) { toast('No se pudo leer la imagen.', 'error'); }
      });
    }
  });
}

/* ----- Guardar la auditoría completa ----- */
function buildAreaResult(a) {
  const m = areaModel(a), boss = bossName(a.bossId);
  if (!m.touched) return { areaId: a.id, areaName: a.name, boss, notEvaluated: true, total: m.total, done: 0 };
  const blocks = [];
  if (m.workers.length) {
    const entries = [], absent = [];
    m.workers.forEach(({ w, st }) => {
      if (st && st.st === 'absent') absent.push({ id: w.id, name: w.name });
      else if (st && st.st === 'done') db.params.forEach(p => { const r = st.items[p.id]; if (r) entries.push({ k: p.id, w: w.id, worker: w.name, text: p.text, status: r.s, obs: r.o || '', corr: r.c || '', photos: [] }); });
    });
    blocks.push({ id: 'workers', type: 'trabajadores', label: 'Check Trabajadores', entries, absent });
  }
  m.blocks.forEach(x => blocks.push({ id: x.b.id, type: x.b.type, label: x.label,
    entries: x.items.filter(i => i.ans).map(i => ({ k: i.it.id, text: i.it.text, status: i.ans.s, obs: i.ans.o || '', corr: i.ans.c || '', photos: i.ans.p || [] })) }));
  return { areaId: a.id, areaName: a.name, boss, notEvaluated: false, total: m.total, done: m.done, blocks };
}
const resultDone = r => r.notEvaluated ? 0 : r.blocks.reduce((n, b) => n + (b.type === 'trabajadores' ? new Set(b.entries.map(e => e.w)).size : b.entries.length), 0);

function mergeResult(old, nw) {
  if (nw.notEvaluated) return old;
  if (old.notEvaluated) return nw;
  const blocks = old.blocks.map(ob => ({ ...ob, entries: [...ob.entries], absent: ob.absent ? [...ob.absent] : undefined }));
  nw.blocks.forEach(nb => {
    const ob = blocks.find(x => x.id === nb.id);
    if (!ob) { blocks.push(nb); return; }
    const keyOf = e => `${e.w || ''}|${e.k}`;
    const map = new Map(ob.entries.map(e => [keyOf(e), e]));
    nb.entries.forEach(e => map.set(keyOf(e), e));
    ob.entries = [...map.values()]; ob.label = nb.label;
    if (nb.type === 'trabajadores') {
      const evald = new Set(ob.entries.map(e => e.w)), ab = new Map();
      [...(ob.absent || []), ...(nb.absent || [])].forEach(x => { if (!evald.has(x.id)) ab.set(x.id, x); });
      ob.absent = [...ab.values()];
    }
  });
  const merged = { ...nw, blocks }; merged.done = resultDone(merged);
  return merged;
}

/* Sube la auditoría a la nube después de guardarla aquí. Si algo falla,
   la copia del navegador ya está a salvo: solo se avisa. */
async function syncToCloud(aud, retried) {
  if (!window.SupabaseWrite) return { skipped: 'sin-cliente' };
  try {
    const r = await SupabaseWrite.saveAudit(aud, db);
    if (r && r.skipped === 'conflicto' && !retried) {
      /* Otro dispositivo guardó este día: se baja, se une con lo de aquí y se reintenta. */
      await pullCloudAudits(true);
      return syncToCloud(aud, true);
    }
    if (r && r.ok) {
      aud.cloudId = r.auditId;
      aud.cloudUpdatedAt = r.updatedAt || aud.cloudUpdatedAt;
      aud.cloudSyncedAt = new Date().toISOString();
      try { await AppData.saveDB(db); } catch (e) { /* la copia local ya existe */ }
      if (r.failedPhotos) toast(`No se ${plural(r.failedPhotos, 'pudo', 'pudieron')} subir ${r.failedPhotos} ${plural(r.failedPhotos, 'foto', 'fotos')}.`, 'error');
      else toast(`También en la nube (${r.entries} ${plural(r.entries, 'check', 'checks')}${r.photos ? ` · ${r.photos} ${plural(r.photos, 'foto', 'fotos')}` : ''}).`);
    } else if (r && r.skipped === 'enviada') {
      toast('En la nube esta auditoría ya fue enviada; no se modificó.');
    } else if (r && r.skipped === 'rol') {
      toast('Tu rol no crea auditorías: quedó guardada en este navegador.');
    }
    return r || {};
  } catch (e) {
    toast(`Guardada en este navegador, pero no se pudo subir a la nube: ${e.message || 'error de conexión'}`, 'error');
    return { error: e.message || 'error' };
  }
}

async function saveAudit() {
  const models = db.areas.map(areaModel);
  if (!models.some(m => m.touched)) return toast('Aún no has evaluado nada.', 'error');
  /* Observación o foto obligatoria en cada "No conforme" */
  const missing = [];
  db.areas.forEach(a => { Object.entries((drafts[a.id] || {}).checks || {}).forEach(([k, v]) => { if (v.s === 'nok' && !(v.o || '').trim() && !(v.p || []).length) missing.push({ areaId: a.id, key: k }); }); });
  if (missing.length) {
    ui.invalid = new Set(missing.map(x => x.key)); missing.forEach(x => ui.openAreas.add(x.areaId));
    render(true);
    toast(`Falta la observación o una foto en ${missing.length} ${plural(missing.length, 'ítem no conforme', 'ítems no conformes')}.`, 'error');
    const first = $('.obs-in.invalid'); if (first) { first.scrollIntoView({ block: 'center' }); first.focus(); }
    return;
  }
  ui.invalid = new Set();
  /* Confirmación si quedan pendientes */
  const started = models.filter(m => m.touched), notStarted = models.filter(m => !m.touched);
  const pendChecks = started.reduce((s, m) => s + (m.total - m.done), 0);
  const absentN = models.reduce((s, m) => s + m.absent, 0);
  const lines = [];
  if (pendChecks) lines.push(`• ${pendChecks} ${plural(pendChecks, 'check sin evaluar', 'checks sin evaluar')} en áreas ya iniciadas.`);
  if (notStarted.length) lines.push(`• ${notStarted.length} ${plural(notStarted.length, 'área sin evaluar', 'áreas sin evaluar')}: ${notStarted.map(m => m.a.name).join(', ')}.`);
  if (absentN) lines.push(`• ${absentN} ${plural(absentN, 'trabajador ausente', 'trabajadores ausentes')} (quedará registrado).`);
  if (lines.length && !await confirmBox(`Hay pendientes en esta auditoría:\n${lines.join('\n')}\n¿Guardar de todas formas?`, 'Guardar igual', false, 'Hay pendientes')) return;

  const results = db.areas.map(buildAreaResult);
  const day = auditDay(), now = new Date().toISOString();
  const snapshot = JSON.stringify(db.audits);
  let aud = db.audits.find(r => r.date === day);
  if (aud) {
    const merged = db.areas.map((a, i) => { const old = aud.areas.find(r => r.areaId === a.id); return old ? mergeResult(old, results[i]) : results[i]; });
    const extra = aud.areas.filter(r => !db.areas.some(a => a.id === r.areaId));
    aud.areas = [...merged, ...extra]; aud.ts = now; aud.evaluator = db.settings.evaluator || aud.evaluator || '';
    delete aud.cloudSyncedAt; delete aud.cloudSkipped;   // cambió: hay que volver a subirla
  } else {
    aud = { id: uid(), date: day, ts: now, evaluator: db.settings.evaluator, areas: results };
    db.audits.push(aud);
  }
  if (!await save()) { db.audits = JSON.parse(snapshot); return; }
  saveDraftsSoon.cancel(); drafts = {}; await saveDrafts(); ui.openAreas = new Set(); ui.init = false; ui.auditDate = '';
  render();
  toast('Auditoría guardada en el Historial.');
  if (catalogRetry) adoptCloudCatalog();
  await syncToCloud(aud);
}

/* =====================================================================
   VISTA: HISTORIAL
   ===================================================================== */

/* =====================================================================
   VISTA: RESUMEN
   ===================================================================== */
function emptyState(title, text, btn, href) {
  return `<div class="card empty"><h3>${esc(title)}</h3><p>${esc(text)}</p>${btn ? `<a class="btn primary" href="${href}">${esc(btn)}</a>` : ''}</div>`;
}
const VIEWS = { inicio: viewInicio, historial: viewHistorial, resumen: viewResumen, config: viewConfig };
const TITLES = { inicio: 'Inicio', historial: 'Historial', resumen: 'Resumen', config: 'Configuración' };

function render(keepScroll) {
  const route = location.hash.replace('#/', '');
  let v = VIEWS[route] ? route : 'inicio';
  if (authRole === 'monitora' && v === 'config') { v = 'inicio'; history.replaceState(null, '', '#/inicio'); }   // el catálogo lo edita el administrador o la jefa
  if (headMode && v === 'inicio') { v = 'resumen'; history.replaceState(null, '', '#/resumen'); }
  const y = window.scrollY;
  $$('.nav a').forEach(a => { a.classList.toggle('active', a.dataset.view === v); a.hidden = (headMode && a.dataset.view === 'inicio') || (authRole === 'monitora' && a.dataset.view === 'config'); });
  $('#pageTitle').textContent = TITLES[v];
  document.title = `${TITLES[v]} · Sistema de Calidad`;
  $('#view').innerHTML = VIEWS[v]();
  $('#storeName').textContent = db.settings.store || 'Auditorías e Inspecciones';
  $('#todayLabel').textContent = longDate(new Date());
  $('#evaluatorLabel').textContent = db.settings.evaluator || 'Definir evaluador';
  window.scrollTo(0, keepScroll === true ? y : 0);
}
window.addEventListener('hashchange', () => render());

/* ---------- Eventos ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const { action, id } = el.dataset;
  const area = () => db.areas.find(a => a.id === id);
  switch (action) {
    /* Inicio */
    case 'toggle-area': ui.openAreas.has(id) ? ui.openAreas.delete(id) : ui.openAreas.add(id); redrawArea(id); break;
    case 'mark': {
      const { key, s } = el.dataset, d = dEnsure(id), cur = d.checks[key];
      if (cur && cur.s === s) delete d.checks[key];
      else d.checks[key] = s === 'ok' ? { s, o: '', p: [], c: '' } : { s, o: cur ? cur.o : '', p: cur ? cur.p : [], c: cur ? (cur.c || '') : '' };
      ui.invalid.delete(key); markDrafts(); redrawArea(id);
      if (s === 'nok' && d.checks[key]) { const inp = $$('[data-obs-input]', $(`[data-area="${id}"]`)).find(i => i.dataset.key === key); if (inp) inp.focus(); }
      break;
    }
    case 'rm-photo': { const d = dEnsure(id); d.checks[el.dataset.key].p.splice(Number(el.dataset.i), 1); markDrafts(); redrawArea(id); break; }
    case 'absent': {
      const wid = el.dataset.w, d = dEnsure(id), cur = d.workers[wid];
      if (cur && cur.st === 'absent') delete d.workers[wid];
      else if (cur && cur.st === 'done') {
        if (!await confirmBox('Este trabajador ya fue evaluado. ¿Marcarlo como ausente y descartar su evaluación?', 'Marcar ausente', true)) break;
        d.workers[wid] = { st: 'absent' };
      } else d.workers[wid] = { st: 'absent' };
      markDrafts(); redrawArea(id); break;
    }
    case 'eval-worker': workerModal(id, el.dataset.w); break;
    case 'zoom': openLightbox(el.src); break;
    case 'save-audit': saveAudit(); break;
    case 'discard':
      if (await confirmBox('¿Descartar todo lo que has marcado en esta auditoría sin guardar?', 'Descartar', true)) { saveDraftsSoon.cancel(); drafts = {}; await saveDrafts(); render(true); }
      break;
    /* Historial */
    case 'save-conf': {
      const a = db.audits.find(x => x.id === id), box = $(`[data-conf-note="${id}"]`);
      if (!a || !box) break;
      try {
        const r = await SupabaseWrite.saveConformity(a.cloudId || a.id, box.value);
        a.conformity = { note: r.note, by: r.by, at: new Date().toISOString() };
        $('#histList').innerHTML = histListHTML();
        toast('Auditoría confirmada.');
      } catch (e) { toast((e && e.message) || 'No se pudo guardar la conformidad.', 'error'); }
      break;
    }
    case 'hist-refresh': { const r = await pullCloudAudits(true); render(true); toast(r.changed ? 'Historial actualizado.' : 'Ya estaba al día.'); break; }
    case 'cloud-wipe': await wipeCloudHistory(); break;
    case 'toggle-grp': {
      const key = el.dataset.key, g = ui.groups, wasOpen = el.getAttribute('aria-expanded') === 'true';
      g.open.delete(key); g.closed.delete(key); (wasOpen ? g.closed : g.open).add(key);
      $('#histList').innerHTML = histListHTML(); break;
    }
    case 'toggle-day': ui.openDays.has(id) ? ui.openDays.delete(id) : ui.openDays.add(id); $('#histList').innerHTML = histListHTML(); break;
    case 'toggle-obs': ui.closedObs.has(el.dataset.key) ? ui.closedObs.delete(el.dataset.key) : ui.closedObs.add(el.dataset.key); $('#histList').innerHTML = histListHTML(); break;
    case 'edit-aud': editAuditModal(id); break;
    case 'del-aud': {
      const target = db.audits.find(r => r.id === id);
      if (await confirmBox('¿Eliminar esta auditoría del Historial? No se puede deshacer.', 'Eliminar', true)) {
        db.audits = db.audits.filter(r => r.id !== id);
        await save(); render(true); toast('Auditoría eliminada.');
        if (target && window.SupabaseWrite) {
          SupabaseWrite.removeAudit(target).catch(() =>
            toast('Se eliminó en este navegador, pero no se pudo borrar de la nube.', 'error'));
        }
      }
      break;
    }
    case 'hist-clear': ui.hist = { q: '', area: '', from: '', to: '', only: '' }; render(true); break;
    case 'export-csv': exportCsv(); break;
    /* Resumen */
    case 'cmp-weeks': ui.sum.weeks = Number(el.dataset.n) || 3; render(true); break;
    case 'cmp-cat': ui.sum.cat = el.dataset.cat; render(true); break;
    case 'heat-toggle': ui.sum.heatOpen[el.dataset.key] = el.getAttribute('aria-expanded') !== 'true'; render(true); break;
    case 'attn-go': {   // desde "Requiere atención": ir a esa categoría y abrir el área
      ui.sum.cat = el.dataset.cat; ui.sum.heatOpen[`${el.dataset.cat}|${el.dataset.area}`] = true; render(true);
      const row = document.querySelector(`.hm-area[data-area="${el.dataset.area}"]`);
      if (row) { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1600); }
      break;
    }
    case 'period': ui.sum.period = el.dataset.p; render(true); break;
    case 'period-nav': shiftRef(Number(el.dataset.dir)); render(true); break;
    case 'report': openReport(); break;
    case 'logo-clear': db.settings.reportLogo = ''; await save(); render(true); break;
    /* Configuración */
    case 'imp-pick': document.getElementById('reportImportInput')?.click(); break;
    case 'dl-import': {
      const im = (db.imported || []).find(x => x.id === id);
      if (im && im.filePath) { try { await SupabaseReports.download(im.filePath, im.fileName); } catch (e) { toast(e.message || String(e), 'error'); } }
      break;
    }
    case 'del-import': {
      const im = (db.imported || []).find(x => x.id === id);
      if (!im) break;
      if (!await confirmBox(`¿Eliminar el informe de la semana ${im.week} de ${im.areaName}? Se borra el archivo y sus porcentajes, también en la nube.`, 'Eliminar', true)) break;
      try { await SupabaseReports.remove(im.id, im.filePath); } catch (e) { toast(e.message || String(e), 'error'); break; }
      await refreshImported(true); render(true); toast('Informe eliminado.');
      break;
    }
    case 'audit-today': ui.auditDate = ''; render(true); break;
    case 'cfg-tab': ui.cfgTab = el.dataset.tab; if (ui.cfgTab === 'users') ui.users.list = null; render(true); if (ui.cfgTab === 'files') refreshImported(false); break;
    case 'reload-users': ui.users.list = null; render(true); break;
    case 'add-user':
      formModal({
        title: 'Nuevo usuario', submitLabel: 'Crear usuario',
        fields: [
          { name: 'full_name', label: 'Nombre completo', required: true, placeholder: 'Ej.: Gabriel Andrés Sanhueza Muñoz' },
          { name: 'username', label: 'Usuario (con el que entra)', required: true, placeholder: 'Ej.: GaSanhueza' },
          { name: 'role', label: 'Rol', type: 'select', options: SCUsers.ROLES.map(r => ({ value: r, label: SCUsers.ROLE_LABEL[r] })), default: 'monitora' },
          { name: 'password', label: 'Contraseña (mínimo 8 caracteres)', type: 'password', required: true },
          { name: 'password2', label: 'Repite la contraseña', type: 'password', required: true }
        ],
        onSubmit: d => {
          if (d.password !== d.password2) { toast('Las contraseñas no coinciden.', 'error'); return false; }
          if (d.password.length < 8) { toast('La contraseña debe tener al menos 8 caracteres.', 'error'); return false; }
          userAct(() => SCUsers.create({ full_name: d.full_name, username: d.username, role: d.role, password: d.password }), `Usuario "${d.username.toLowerCase()}" creado.`);
        }
      });
      break;
    case 'user-name': {
      const x = (ui.users.list || []).find(y => y.id === id);
      if (x) formModal({ title: 'Cambiar nombre', values: { full_name: x.full_name }, fields: [{ name: 'full_name', label: 'Nombre completo', required: true }], onSubmit: d => { userAct(() => SCUsers.rename(id, d.full_name), 'Nombre actualizado.'); } });
      break;
    }
    case 'user-pass': {
      const x = (ui.users.list || []).find(y => y.id === id);
      if (x) formModal({
        title: `Nueva contraseña para ${x.full_name}`, submitLabel: 'Cambiar contraseña',
        fields: [{ name: 'password', label: 'Contraseña nueva (mínimo 8 caracteres)', type: 'password', required: true }, { name: 'password2', label: 'Repítela', type: 'password', required: true }],
        onSubmit: d => {
          if (d.password !== d.password2) { toast('Las contraseñas no coinciden.', 'error'); return false; }
          if (d.password.length < 8) { toast('La contraseña debe tener al menos 8 caracteres.', 'error'); return false; }
          userAct(() => SCUsers.setPassword(id, d.password), 'Contraseña cambiada.');
        }
      });
      break;
    }
    case 'user-active': {
      const x = (ui.users.list || []).find(y => y.id === id), on = el.dataset.active === '1';
      if (x && (on || await confirmBox(`¿Desactivar a ${x.full_name}? No podrá entrar hasta que la actives de nuevo. Su historial se conserva.`, 'Desactivar', true)))
        userAct(() => SCUsers.setActive(id, on), on ? 'Usuario activado.' : 'Usuario desactivado.');
      break;
    }
    case 'add-area': areaForm(); break;
    case 'edit-area': areaForm(area()); break;
    case 'del-area':
      if (await confirmBox(`¿Eliminar el área "${area().name}"? El historial se conserva.`, 'Eliminar', true)) { db.areas = db.areas.filter(a => a.id !== id); delete drafts[id]; await saveDrafts(); await save(); render(true); }
      break;
    case 'add-worker': personForm('worker'); break;
    case 'edit-worker': personForm('worker', db.workers.find(w => w.id === id)); break;
    case 'del-worker':
      if (await confirmBox('¿Eliminar este trabajador? Se quitará de las áreas; el historial se conserva.', 'Eliminar', true)) { db.workers = db.workers.filter(w => w.id !== id); db.areas.forEach(a => { a.workerIds = a.workerIds.filter(x => x !== id); (a.subs || []).forEach(x => { x.workerIds = x.workerIds.filter(y => y !== id); }); }); await save(); render(true); }
      break;
    case 'add-boss': personForm('boss'); break;
    case 'edit-boss': personForm('boss', db.bosses.find(b => b.id === id)); break;
    case 'del-boss':
      if (await confirmBox('¿Eliminar este jefe? Las áreas a su cargo quedarán sin responsable.', 'Eliminar', true)) { db.bosses = db.bosses.filter(b => b.id !== id); db.areas.forEach(a => { if (a.bossId === id) a.bossId = ''; }); await save(); render(true); }
      break;
    case 'cfg-sub': ui.cfgSub = id || ''; render(true); break;
    case 'add-sub': case 'rename-sub': {
      const a = ensureSubs(db.areas.find(x => x.id === ui.cfgArea)), cur = action === 'rename-sub' ? a.subs.find(x => x.id === id) : null;
      formModal({
        title: cur ? 'Renombrar sub-área' : 'Nueva sub-área', values: cur ? { name: cur.name } : {},
        fields: [{ name: 'name', label: 'Nombre de la sub-área', required: true, placeholder: 'Ej.: Cuarto Frío' }],
        onSubmit: d => {
          const name = d.name.trim();
          if (a.subs.some(x => x !== cur && normName(x.name) === normName(name))) { toast('Ya existe una sub-área con ese nombre.', 'error'); return false; }
          if (cur) { cur.name = name; a.blocks.forEach(b => { if (b.subId === cur.id) b.sub = name; }); }
          else { const ns = { id: uid(), name, workerIds: [] }; a.subs.push(ns); ui.cfgSub = ns.id; BLOCK_TYPES.forEach(([t]) => a.blocks.push({ id: uid(), type: t, sub: name, subId: ns.id, items: [] })); }
          save().then(() => render(true));
        }
      });
      break;
    }
    case 'del-sub': {
      const a = db.areas.find(x => x.id === ui.cfgArea), sb2 = a.subs.find(x => x.id === id);
      if (sb2 && await confirmBox(`¿Eliminar la sub-área "${sb2.name}" con sus checklists? Sus trabajadores quedan sin sub-área. El historial se conserva.`, 'Eliminar', true)) {
        a.blocks = a.blocks.filter(b => b.subId !== id); a.subs = a.subs.filter(x => x.id !== id); ui.cfgSub = ''; await save(); render(true);
      }
      break;
    }
    case 'add-block-type': {
      const a = db.areas.find(x => x.id === ui.cfgArea), g = a.subs.find(x => x.id === ui.cfgSub);
      a.blocks.push({ id: uid(), type: el.dataset.type, sub: g ? g.name : '', subId: g ? g.id : '', items: [] }); await save(); render(true); break;
    }
    case 'sub-rm-worker': {
      const a = db.areas.find(x => x.id === ui.cfgArea), w = el.dataset.w;
      a.workerIds = a.workerIds.filter(x => x !== w); a.subs.forEach(x => { x.workerIds = x.workerIds.filter(y => y !== w); }); await save(); render(true); break;
    }
    case 'del-block':
      if (await confirmBox('¿Eliminar este bloque y todos sus ítems?', 'Eliminar', true)) { const a = db.areas.find(x => x.id === ui.cfgArea); a.blocks = a.blocks.filter(b => b.id !== id); await save(); render(true); }
      break;
    case 'edit-item': {
      const b = db.areas.find(x => x.id === ui.cfgArea).blocks.find(x => x.id === el.dataset.block), it = b.items.find(i => i.id === id);
      formModal({ title: 'Editar ítem', values: it, fields: [{ name: 'text', label: 'Texto del ítem', required: true }], onSubmit: async d => { it.text = d.text; await save(); render(true); } });
      break;
    }
    case 'del-item': { const b = db.areas.find(x => x.id === ui.cfgArea).blocks.find(x => x.id === el.dataset.block); b.items = b.items.filter(i => i.id !== id); await save(); render(true); break; }
    case 'edit-param': {
      const p = db.params.find(x => x.id === id);
      formModal({ title: 'Editar parámetro', values: p, fields: [{ name: 'text', label: 'Texto del parámetro', required: true }], onSubmit: async d => { p.text = d.text; await save(); render(true); } });
      break;
    }
    case 'del-param': db.params = db.params.filter(p => p.id !== id); await save(); render(true); break;
    case 'copy-checklist':
      formModal({
        title: 'Copiar checklist', submitLabel: 'Copiar',
        fields: [{ name: 'from', label: 'Copiar desde (reemplaza sub-áreas, checklists y trabajadores de esta área)', type: 'select', options: db.areas.filter(a => a.id !== ui.cfgArea).map(a => ({ value: a.id, label: a.name })) }],
        onSubmit: async d => {
          const src = db.areas.find(a => a.id === d.from), dst = db.areas.find(a => a.id === ui.cfgArea);
          dst.subs = (src.subs || []).map(x => ({ id: uid(), name: x.name, workerIds: [] }));
          dst.workerIds = []; dst.blocks = src.blocks.map(b => ({ id: uid(), type: b.type, sub: b.sub, subId: ((dst.subs.find(x => normName(x.name) === normName(b.sub))) || {}).id || '', items: b.items.map(i => ({ id: uid(), text: i.text })) }));
          await save(); render(true); toast('Checklist copiado.');
        }
      });
      break;
    case 'dl-file': { const f = files.find(x => x.id === id); download(f.name, f.data); break; }
    case 'del-file':
      if (await confirmBox('¿Eliminar este archivo?', 'Eliminar', true)) { files = files.filter(f => f.id !== id); await AppData.saveFiles(files); render(true); }
      break;
    case 'export': download(`respaldo-calidad-${todayISO()}.json`, 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ db, files }))); break;
    case 'load-sample': if (!db.areas.length) return toast('Crea al menos un área primero.', 'error'); await loadSample(); break;
    case 'remove-sample': await removeSample(); break;
    case 'reset':
      if (await confirmBox((catalogCloud ? 'Se borrarán las auditorías, borradores y archivos de este navegador. El catálogo (áreas, checks y trabajadores) se conserva porque está en la nube. ¿Continuar?' : 'Se borrarán TODAS las áreas, trabajadores, auditorías y archivos de este navegador. ¿Continuar?'), 'Borrar todo', true)) {
        const keep = catalogCloud ? { areas: db.areas, params: db.params, workers: db.workers, bosses: db.bosses } : null;
        db = seed(); if (keep) Object.assign(db, keep);
        saveDraftsSoon.cancel(); drafts = {}; files = []; ui.init = false; await save(); await saveDrafts(); await AppData.saveFiles(files); render(true); toast('Datos restablecidos.');
      }
      break;
  }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset && t.dataset.hist) { ui.hist[t.dataset.hist] = t.value; refreshHist(); }
  if (t.hasAttribute && t.hasAttribute('data-obs-input')) {
    const c = ((drafts[t.dataset.id] || {}).checks || {})[t.dataset.key];
    if (c) { c.o = t.value; markDrafts(); t.classList.remove('invalid'); ui.invalid.delete(t.dataset.key); }
  }
  if (t.hasAttribute && t.hasAttribute('data-corr-input')) {
    const c = ((drafts[t.dataset.id] || {}).checks || {})[t.dataset.key];
    if (c) { c.c = t.value; markDrafts(); }
  }
});
document.addEventListener('input', e => {
  if (e.target && e.target.id === 'impSearch') { impState.q = e.target.value; const l = $('#impList'); if (l) l.innerHTML = impListHTML(); }
});
document.addEventListener('change', async e => {
  const t = e.target, c = t.dataset && t.dataset.change;
  if (c === 'imp-area') { impState.uploadArea = t.value; render(true); return; }
  if (c === 'imp-filter-area') { impState.area = t.value; $('#impList').innerHTML = impListHTML(); return; }
  if (c === 'imp-filter-year') { impState.year = t.value; $('#impList').innerHTML = impListHTML(); return; }
  if (c === 'audit-date') { ui.auditDate = t.value && t.value <= todayISO() ? t.value : ''; render(true); return; }
  if (c === 'user-role') {
    const x = (ui.users.list || []).find(y => y.id === t.dataset.id);
    if (x && t.value !== x.role) userAct(() => SCUsers.setRole(x.id, t.value), `Rol de ${x.full_name}: ${SCUsers.ROLE_LABEL[t.value]}.`);
  }
  if (c === 'cfg-area') { ui.cfgArea = t.value; ui.cfgSub = ''; render(true); }
  if (c === 'sub-add-worker' && t.value) {
    const a = ensureSubs(db.areas.find(x => x.id === ui.cfgArea)), g = a.subs.find(x => x.id === ui.cfgSub);
    if (!a.workerIds.includes(t.value)) a.workerIds.push(t.value);
    if (g && !g.workerIds.includes(t.value)) g.workerIds.push(t.value);
    await save(); render(true);
  }
  if (t.dataset && t.dataset.sum === 'ref' && t.value) { ui.sum.ref = t.value; render(true); }
  if (t.id === 'fileInput') { handleFiles(t.files); t.value = ''; }
  if (t.id === 'reportImportInput') { const fl = [...t.files]; t.value = ''; handleImport(fl); }
  if (t.id === 'importInput' && t.files[0]) importBackup(t.files[0]);
  if (t.id === 'logoInput' && t.files[0]) { try { db.settings.reportLogo = await compressImage(t.files[0]); await save(); render(true); toast('Logo guardado.'); } catch (err) { toast('No se pudo leer la imagen.', 'error'); } t.value = ''; }
  if (t.hasAttribute && t.hasAttribute('data-photo-input')) {
    const f = t.files[0], { id, key } = t.dataset; t.value = ''; if (!f) return;
    const cur = ((drafts[id] || {}).checks || {})[key]; if (!cur) return;
    if ((cur.p || []).length >= MAX_PHOTOS) return toast(`Máximo ${MAX_PHOTOS} fotos por ítem.`, 'error');
    try { cur.p = [...(cur.p || []), await compressImage(f)]; ui.invalid.delete(key); markDrafts(); redrawArea(id); }
    catch (err) { toast('No se pudo leer la imagen.', 'error'); }
  }
});
document.addEventListener('submit', async e => {
  const f = e.target.dataset && e.target.dataset.form; if (!f) return;
  e.preventDefault();
  const text = e.target.elements.text ? e.target.elements.text.value.trim() : '';
  if (f === 'add-item') {
    const b = db.areas.find(x => x.id === ui.cfgArea).blocks.find(x => x.id === e.target.dataset.block);
    if (text) { b.items.push({ id: uid(), text }); await save(); render(true); const inp = $(`[data-form="add-item"][data-block="${b.id}"] input`); if (inp) inp.focus(); }
  }
  if (f === 'add-param' && text) { db.params.push({ id: uid(), text }); await save(); render(true); const inp = $('[data-form="add-param"] input'); if (inp) inp.focus(); }
  if (f === 'settings') {
    const el = e.target.elements, goal = Math.min(100, Math.max(1, Number(el.goal.value) || 90));
    Object.assign(db.settings, { evaluator: el.evaluator.value.trim(), store: el.store.value.trim(), goal,
      reportTitle: el.reportTitle.value.trim() || REPORT_DEFAULTS.reportTitle, reportRev: el.reportRev.value.trim() || REPORT_DEFAULTS.reportRev, reportDate: el.reportDate.value.trim() || REPORT_DEFAULTS.reportDate });
    await save(); render(true); toast('Ajustes guardados.');
  }
});

function importBackup(file) {
  const rd = new FileReader();
  rd.onload = async () => {
    try {
      const obj = JSON.parse(rd.result);
      if (!obj.db || !Array.isArray(obj.db.areas) || !Array.isArray(obj.db.audits)) throw new Error('formato');
      if (!await confirmBox('Restaurar este respaldo reemplazará los datos actuales. ¿Continuar?', 'Restaurar', true)) return;
      const isV1 = !obj.db.version || obj.db.version < 2;
      db = normalizeDB(isV1 ? migrateV1(obj.db) : obj.db); files = Array.isArray(obj.files) ? obj.files : []; drafts = {}; ui.init = false;
      await save(); await saveDrafts(); await AppData.saveFiles(files); render(true); toast('Respaldo restaurado.');
    } catch (err) { toast('El archivo no es un respaldo válido.', 'error'); }
  };
  rd.readAsText(file);
}

/* Si se cierra la pestaña o se cambia de aplicación, se escribe lo pendiente. */
function flushOnExit() {
  if (!draftsDirty) return;
  saveDraftsSoon.cancel();
  saveDrafts();
}
window.addEventListener('pagehide', flushOnExit);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushOnExit();
  else if (authRole) pullCloudAudits();
});

/* ---------- Reintento hacia la nube ----------
   Si una auditoría quedó sin subir (sin internet, sin sesión o un error
   pasajero), se vuelve a intentar al abrir la app y al iniciar sesión.
   No bloquea nada: si sigue sin poder, se reintenta más adelante. */
const pendingSync = () => db.audits.filter(a => !a.cloudSyncedAt && !a.cloudSkipped);

const SYNC_REASON = {
  'sin-cliente': 'No hay conexión con la base de datos. Recarga la página.',
  'sin-sesion': 'La sesión venció. Vuelve a entrar y luego sube los pendientes.',
  'sin-perfil': 'Tu usuario no está activo o no existe en el sistema.',
  'sin-local': 'Tu usuario no tiene local asignado.',
};
async function syncPending(limit = 5) {
  if (!window.SupabaseWrite || headMode) return { synced: 0, pending: pendingSync().length, reason: 'Esta cuenta no sube auditorías desde este equipo.' };
  let synced = 0, reason = '';
  for (const aud of pendingSync().slice(-limit)) {
    let r;
    try { r = await SupabaseWrite.saveAudit(aud, db); }
    catch (e) { reason = `${aud.date}: ${(e && e.message) || 'error desconocido al subir'}`; break; }
    if (r && r.skipped === 'conflicto') { await pullCloudAudits(true); try { r = await SupabaseWrite.saveAudit(aud, db); } catch (e) { reason = `${aud.date}: ${(e && e.message) || 'error al subir'}`; break; } }
    if (r && r.ok && r.failedPhotos) { reason = `${aud.date}: no se subieron ${r.failedPhotos} foto(s); queda pendiente para reintentar.`; break; }
    if (r && r.ok) { aud.cloudId = r.auditId; aud.cloudUpdatedAt = r.updatedAt || aud.cloudUpdatedAt; aud.cloudSyncedAt = new Date().toISOString(); delete aud.cloudSkipped; synced++; }
    else if (r && ['enviada', 'rol', 'sin-local'].includes(r.skipped)) aud.cloudSkipped = r.skipped;
    else { reason = SYNC_REASON[r && r.skipped] || `${aud.date}: no se pudo subir (${(r && r.skipped) || 'motivo desconocido'}).`; break; }
  }
  if (synced) { try { await AppData.saveDB(db); } catch (e) { /* queda en memoria */ } }
  return { synced, pending: pendingSync().length, reason };
}

window.SCSync = { pending: syncPending, count: () => pendingSync().length };

/* Al entrar con una cuenta, se sube lo que haya quedado pendiente. */
if (window.sb && sb.auth && sb.auth.onAuthStateChange) {
  sb.auth.onAuthStateChange((event, session) => {
    if (session) setTimeout(() => syncPending().catch(() => {}), 1200);
  });
}

/* ---------- Historial desde la nube (monitora y administrador) ----------
   La nube es la copia compartida entre dispositivos (tablet y computador).
   Al entrar, al volver a la app y con el botón "Actualizar" se baja y se une:
   - día solo en la nube → se agrega;
   - día igual y sin cambios locales → se toma el de la nube (renueva las fotos);
   - día con cambios locales y otro dispositivo guardó antes → se unen por área
     (lo de este dispositivo manda) y se vuelve a subir;
   - día que ya no existe en la nube (p. ej. borrado total) → se quita de aquí. */
let lastPull = 0, pulling = false;
const hasUrlPhotos = a => a.areas.some(r => !r.notEvaluated && (r.blocks || []).some(b => b.entries.some(e => (e.photos || []).some(p => /^https?:/.test(p)))));
const hasDataPhotos = a => a.areas.some(r => !r.notEvaluated && (r.blocks || []).some(b => b.entries.some(e => (e.photos || []).some(p => /^data:/.test(p)))));
const photoCount = a => a.areas.reduce((n, r) => n + (r.notEvaluated ? 0 : (r.blocks || []).reduce((m, b) => m + b.entries.reduce((k, e) => k + (e.photos || []).length, 0), 0)), 0);

async function pullCloudAudits(force) {
  if (force) for (let i = 0; pulling && i < 100; i++) await new Promise(r => setTimeout(r, 100));
  if (headMode || pulling || !window.SupabaseRead || !window.sb) return { changed: false };
  if (!force && Date.now() - lastPull < 60000) return { changed: false };
  pulling = true;
  let changed = false;
  try {
    const list = await SupabaseRead.audits();
    lastPull = Date.now();
    list.forEach(c => {
      const l = db.audits.find(a => a.date === c.date);
      if (!l) { db.audits.push(c); changed = true; return; }
      const dirty = !l.cloudSyncedAt, newer = !l.cloudUpdatedAt || c.updatedAt > l.cloudUpdatedAt;
      if (!dirty) {
        /* Si la nube devuelve menos fotos de las que hay aquí (p. ej. fallaron los enlaces),
           no se reemplaza la copia local: las fotos no se pierden por una lectura incompleta. */
        if (photoCount(c) < photoCount(l)) { console.warn('Fotos incompletas en la nube para', l.date); return; }
        /* Las fotos locales (base64) se cambian por las de la nube solo si la nube tiene todas:
           misma cantidad. Así se libera espacio del navegador sin perder ninguna foto. */
        const photosInCloud = hasDataPhotos(l) && photoCount(c) >= photoCount(l) && photoCount(l) > 0;
        /* La nube tiene más fotos que esta copia (p. ej. se perdieron aquí): se recuperan. */
        const photosMissingHere = photoCount(c) > photoCount(l);
        if (newer || hasUrlPhotos(l) || photosInCloud || photosMissingHere) { Object.assign(l, c, { id: l.id }); changed = true; }
      } else if (newer) {
        const byId = new Map(l.areas.map(r => [r.areaId, r]));
        const merged = c.areas.map(ca => byId.has(ca.areaId) ? mergeResult(ca, byId.get(ca.areaId)) : ca);
        const extra = l.areas.filter(r => !c.areas.some(ca => ca.areaId === r.areaId));
        l.areas = [...merged, ...extra]; l.cloudId = c.id; l.cloudUpdatedAt = c.updatedAt; changed = true;
      }
    });
    const oldest = list.length ? list[list.length - 1].date : '';
    const inCloud = new Set(list.map(c => c.date));
    const before = db.audits.length;
    db.audits = db.audits.filter(a => !(a.cloudSyncedAt && a.cloudId && !inCloud.has(a.date) && (list.length < 120 || a.date >= oldest)));
    if (db.audits.length !== before) changed = true;
    if (changed) { await save(); render(true); }
  } catch (e) {
    if (force) toast((e && e.message) || 'No se pudo actualizar desde la nube.', 'error');
  } finally { pulling = false; }
  return { changed };
}

/* Borrado total del historial en la nube: respaldo → frase de confirmación → borrado. */
async function wipeCloudHistory() {
  if (!window.SupabaseWrite || !window.sb) return toast('No hay conexión con la nube.', 'error');
  if (!await confirmBox('Se descargará un respaldo de todas las auditorías de la nube y luego podrás borrarlas definitivamente. ¿Continuar?', 'Descargar respaldo', false, 'Borrar historial')) return;
  let list;
  try { list = await SupabaseRead.audits(100000); } catch (e) { return toast((e && e.message) || 'No se pudo leer el historial.', 'error'); }
  if (!list.length) return toast('No hay auditorías en la nube.');
  const strip = a => ({ ...a, areas: a.areas.map(r => r.blocks ? { ...r, blocks: r.blocks.map(b => ({ ...b, entries: b.entries.map(e => ({ ...e, photos: (e.photos || []).length })) })) } : r) });
  download(`respaldo-historial-nube-${todayISO()}.json`, 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ exportedAt: new Date().toISOString(), nota: 'Las fotos no se incluyen; solo su cantidad.', audits: list.map(strip) })));
  formModal({
    title: `Borrar ${list.length} ${plural(list.length, 'auditoría', 'auditorías')} de la nube`, submitLabel: 'Borrar definitivamente',
    fields: [{ name: 'phrase', label: 'Escribe BORRAR TODO para confirmar', required: true }],
    onSubmit: async d => {
      if (d.phrase !== 'BORRAR TODO') { toast('La frase no coincide. No se borró nada.', 'error'); return false; }
      try {
        const r = await SupabaseWrite.deleteAllAudits(d.phrase);
        db.audits = []; ui.openDays = new Set(); await save(); render(true);
        toast(`Historial borrado (${r.deleted} ${plural(r.deleted, 'auditoría', 'auditorías')}).`);
      } catch (e) { toast((e && e.message) || 'No se pudo borrar el historial.', 'error'); return false; }
    }
  });
}

/* ---------- Roles y conformidad de la jefa ----------
   La jefa de calidad no evalúa ni configura: ve Resumen e Historial con las
   auditorías leídas desde la nube (solo lectura) y deja su conformidad diaria.
   Los datos de este navegador no se tocan mientras esté en ese modo. */
const HEAD_ROLE = 'jefa_calidad';
let headMode = false;
let confByDate = new Map();   // fecha → { note, by, at } (para monitora y administrador)
let authRole = null;

async function enterHeadMode() {
  if (headMode) return;
  headMode = true;
  AppData.setReadOnly(true);
  try {
    const [list, cat] = await Promise.all([SupabaseRead.audits(), SupabaseRead.catalog(window.sb)]);
    const goal = (list.find(a => a.goal) || {}).goal;
    db = normalizeDB({ ...seed(), areas: cat.areas, params: cat.params, workers: cat.workers, bosses: cat.bosses, audits: list });
    if (goal) db.settings.goal = goal;
  } catch (e) {
    toast((e && e.message) || 'No se pudieron leer las auditorías de la nube.', 'error');
  }
  if (!['resumen', 'historial', 'config'].includes(location.hash.replace('#/', ''))) location.hash = '#/resumen';
  if (db.areas.length) { catalogCloud = true; catalogSig = SupabaseCatalog.signature(db); }   // la jefa también edita el catálogo
  render();
}

async function refreshConformities() {
  if (headMode || !window.SupabaseRead || !window.sb) return;
  try { confByDate = await SupabaseRead.conformities(); if ($('#histList')) $('#histList').innerHTML = histListHTML(); }
  catch (e) { /* sin nube: se sigue sin conformidades */ }
}

/* ---------- Catálogo en la nube (administrador y monitora) ----------
   Con sesión, el catálogo (áreas, checks, trabajadores, jefes, parámetros) es
   el de la nube: se baja al entrar y cada cambio de Configuración se sube. */
let catalogCloud = false, catalogSig = '', catalogBusy = false, catalogRetry = false;
const hasDraftWork = () => Object.values(drafts || {}).some(d => d && (Object.keys(d.checks || {}).length || Object.keys(d.workers || {}).length));

async function adoptCloudCatalog() {
  if (catalogCloud || headMode || !window.SupabaseRead || !window.sb) return;
  if (hasDraftWork()) { catalogRetry = true; toast('Guarda la evaluación en curso para sincronizar el catálogo con la nube.', 'error'); return; }
  try {
    const cat = await SupabaseRead.catalog(window.sb);
    if (!cat.areas.length && !cat.params.length) return;      // la nube está vacía: se sigue con el local
    const byName = new Map(cat.areas.map(a => [norm(a.name), a.id]));
    const oldToNew = new Map(db.areas.map(a => [a.id, byName.get(norm(a.name))]).filter(x => x[1]));
    db.audits.forEach(a => a.areas.forEach(r => { if (oldToNew.has(r.areaId)) r.areaId = oldToNew.get(r.areaId); }));
    db.areas = cat.areas.map(ensureSubs); db.params = cat.params; db.workers = cat.workers; db.bosses = cat.bosses;
    catalogCloud = true; catalogRetry = false;
    catalogSig = SupabaseCatalog.signature(db);
    await save();
    render(true);
  } catch (e) { toast((e && e.message) || 'No se pudo leer el catálogo de la nube.', 'error'); }
}

async function pushCatalog() {
  if (!catalogCloud || authRole === 'monitora' || catalogBusy || !window.SupabaseCatalog) return;
  const sig = SupabaseCatalog.signature(db);
  if (sig === catalogSig) return;
  catalogBusy = true;
  try { const r = await SupabaseCatalog.push(db); if (r && r.ok) catalogSig = sig; }
  catch (e) { toast((e && e.message) || 'No se pudo guardar el catálogo en la nube.', 'error'); }
  finally { catalogBusy = false; }
}
const catalogSyncSoon = debounce(() => { pushCatalog(); }, 800);

window.addEventListener('sc-auth', () => {
  const role = window.SCAuth ? SCAuth.role() : null;
  if (role === authRole) return;
  authRole = role;
  if (role) refreshImported(true);
  if (role === HEAD_ROLE) enterHeadMode();
  else if (headMode) location.reload();   // vuelve a cargar los datos locales de este navegador
  else if (role) {
    refreshConformities();
    adoptCloudCatalog().finally(() => pullCloudAudits(true).then(() => syncPending().catch(() => {})));
  }
});

window.SCApp = {
  areaFindings,
  areaModel,
  areaPct,
  auditDay,
  blockPct,
  bossName,
  emptyState,
  formModal,
  modal,
  overallHTML,
  pct,
  pctClass,
  pillHTML,
  pullCloudAudits,
  render,
  resultDone,
  svg,
  toast,
  get authRole() { return authRole; },
  get confByDate() { return confByDate; },
  get headMode() { return headMode; },
};

/* ---------- Arranque ---------- */
async function boot() {
  try {
    await hydrate();
  } catch (e) {
    console.error('No se pudieron cargar los datos:', e);
    toast('No se pudieron cargar los datos guardados. Se parte de cero.', 'error');
    db = seed();
  }
  if (!location.hash) location.hash = '#/inicio';
  render();
  syncPending().catch(() => {});
}
/* Actualización en vivo: lo que guardan otros equipos aparece sin recargar. */
let headSig = '';
async function liveRefresh() {
  if (document.visibilityState !== 'visible' || !authRole || !window.sb) return;
  const view = location.hash.replace('#/', '');
  if (headMode) {
    try {
      const list = await SupabaseRead.audits();
      const sig = JSON.stringify(list.map(a => [a.id, a.updatedAt, a.done]));
      await refreshConformities();
      if (sig !== headSig) { headSig = sig; db.audits = list; if (view === 'historial' || view === 'resumen') render(true); }
    } catch (e) { /* sin red: se intenta en el próximo ciclo */ }
    return;
  }
  const r = await pullCloudAudits(false);   // todas las cuentas, cada 30 s mientras la página está visible
  if (r && r.changed && (view === 'historial' || view === 'resumen')) render(true);
  if (view === 'historial') await refreshConformities();
}
setInterval(() => liveRefresh().catch(() => {}), 30000);
window.addEventListener('focus', () => liveRefresh().catch(() => {}));

boot();

})();
