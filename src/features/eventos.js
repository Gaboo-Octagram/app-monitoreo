/* =====================================================================
   Eventos de la interfaz (clics, cambios y envíos)
   ---------------------------------------------------------------------
   Un solo despachador por tipo de evento. Carga después de las vistas y
   de roles-catalogo.js, y antes de app.js. Las funciones de app.js y de
   las vistas se llaman en el momento del evento (lectura perezosa).
   ===================================================================== */
(() => {
'use strict';

const confirmBox = (...a) => window.SCApp.confirmBox(...a);
const formModal = (...a) => window.SCApp.formModal(...a);
const openLightbox = (...a) => window.SCApp.openLightbox(...a);
const pullCloudAudits = (...a) => window.SCApp.pullCloudAudits(...a);
const render = (...a) => window.SCApp.render(...a);
const saveAudit = (...a) => window.SCApp.saveAudit(...a);
const toast = (...a) => window.SCApp.toast(...a);
const wipeCloudHistory = (...a) => window.SCApp.wipeCloudHistory(...a);
const workerModal = (...a) => window.SCApp.workerModal(...a);
const areaForm = (...a) => window.SCViews.areaForm(...a);
const editAuditModal = (...a) => window.SCViews.editAuditModal(...a);
const exportCsv = (...a) => window.SCViews.exportCsv(...a);
const handleFiles = (...a) => window.SCViews.handleFiles(...a);
const handleImport = (...a) => window.SCViews.handleImport(...a);
const histListHTML = (...a) => window.SCViews.histListHTML(...a);
const impListHTML = (...a) => window.SCViews.impListHTML(...a);
const loadSample = (...a) => window.SCViews.loadSample(...a);
const openReport = (...a) => window.SCViews.openReport(...a);
const personForm = (...a) => window.SCViews.personForm(...a);
const redrawArea = (...a) => window.SCViews.redrawArea(...a);
const refreshHist = (...a) => window.SCViews.refreshHist(...a);
const refreshImported = (...a) => window.SCViews.refreshImported(...a);
const removeSample = (...a) => window.SCViews.removeSample(...a);
const shiftRef = (...a) => window.SCViews.shiftRef(...a);
const userAct = (...a) => window.SCViews.userAct(...a);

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

})();
