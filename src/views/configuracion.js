/* =====================================================================
   Vista Configuración: áreas, trabajadores, jefes, checklists, usuarios, informes importados y datos.
   ---------------------------------------------------------------------
   Se carga después de state.js y antes de app.js. Lo que vive en app.js
   entra por window.SCApp (funciones de forma perezosa; variables que
   cambian, como headMode o authRole, por getters).
   ===================================================================== */
(() => {
'use strict';
// Lectura perezosa: window.SCApp lo define app.js, que se carga después.
const app = new Proxy({}, { get: (_, k) => window.SCApp[k] });

const bossName = (...a) => window.SCApp.bossName(...a);
const formModal = (...a) => window.SCApp.formModal(...a);
const modal = (...a) => window.SCApp.modal(...a);
const pct = (...a) => window.SCApp.pct(...a);
const render = (...a) => window.SCApp.render(...a);
const resultDone = (...a) => window.SCApp.resultDone(...a);
const toast = (...a) => window.SCApp.toast(...a);

const CFG_TABS = [['areas', 'Áreas'], ['workers', 'Trabajadores'], ['bosses', 'Jefes responsables'], ['checklists', 'Sub-áreas y checklists'], ['params', 'Parámetros de personal'], ['files', 'Archivos'], ['users', 'Usuarios'], ['general', 'General']];

/* La jefa solo edita el catálogo; archivos, respaldo y borrado local son del administrador / modo sin conexión. */
const cfgTabs = () => CFG_TABS.filter(([k]) => (app.headMode ? !['files', 'general', 'users'].includes(k) : k !== 'users' || app.authRole === 'administrador'));
function viewConfig() {
  if (!cfgTabs().some(([k]) => k === ui.cfgTab)) ui.cfgTab = 'areas';
  return `<div class="tabs" role="tablist">${cfgTabs().map(([k, l]) => `<button class="tab ${ui.cfgTab === k ? 'active' : ''}" role="tab" data-action="cfg-tab" data-tab="${k}">${l}</button>`).join('')}</div>${cfgTabHTML()}`;
}
function cfgTabHTML() {
  return ({ areas: cfgAreas, workers: cfgWorkers, bosses: cfgBosses, checklists: cfgChecklists, params: cfgParams, files: cfgFiles, users: cfgUsers, general: cfgGeneral })[ui.cfgTab]();
}
const sectionHead = (title, btn) => `<div class="section-head"><h2>${title}</h2>${btn || ''}</div>`;
const tableWrap = (heads, rows, empty) => rows.length
  ? `<div class="card table-wrap"><table class="table"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  : `<div class="card empty"><p>${empty}</p></div>`;
const rowBtns = (kind, id) => `<td class="actions"><button class="btn sm" data-action="edit-${kind}" data-id="${id}">Editar</button> <button class="btn sm ghost" data-action="del-${kind}" data-id="${id}">Eliminar</button></td>`;

function cfgAreas() {
  return sectionHead('Áreas del supermercado', `<button class="btn primary" data-action="add-area">+ Nueva área</button>`) +
    tableWrap(['Área', 'Responsable', 'Trabajadores', 'Sub-áreas', ''], db.areas.map(a => `<tr>
      <td><strong>${esc(a.name)}</strong></td><td>${esc(bossName(a.bossId)) || '<span class="muted">—</span>'}</td>
      <td>${a.workerIds.filter(id => db.workers.some(w => w.id === id)).length}</td>
      <td class="muted">${a.subs && a.subs.length ? a.subs.map(x => esc(x.name)).join(' · ') : '<span class="muted">Sin sub-áreas</span>'}</td>${rowBtns('area', a.id)}</tr>`), 'Aún no hay áreas. Crea la primera.');
}
function areaForm(a) {
  formModal({
    title: a ? 'Editar área' : 'Nueva área', values: a ? { name: a.name, bossId: a.bossId } : {},
    fields: [
      { name: 'name', label: 'Nombre del área', required: true, placeholder: 'Ej.: Panadería' },
      { name: 'bossId', label: 'Jefe responsable', type: 'select', options: [{ value: '', label: 'Sin asignar' }, ...db.bosses.map(b => ({ value: b.id, label: b.name }))] }
    ],
    onSubmit: async d => {
      if (a) Object.assign(a, d);
      else db.areas.push({ id: uid(), ...d, workerIds: [], subs: [], blocks: defaultBlocks() });
      await save(); render(true);
    }
  });
}

/* ----- Usuarios (solo administrador; pasa por la Edge Function admin-users) ----- */
async function loadUsers() {
  const u = ui.users; u.loading = true; u.error = '';
  try { u.list = await SCUsers.list(); } catch (e) { u.error = e.message; u.list = u.list || []; }
  u.loading = false;
  if (ui.cfgTab === 'users' && location.hash === '#/config') render(true);
}
const userRoleSelect = x => `<select data-change="user-role" data-id="${x.id}" aria-label="Rol de ${esc(x.full_name)}" ${x.is_me ? 'disabled title="No puedes cambiar tu propio rol"' : ''}>${SCUsers.ROLES.map(r => `<option value="${r}" ${r === x.role ? 'selected' : ''}>${esc(SCUsers.ROLE_LABEL[r])}</option>`).join('')}</select>`;
function cfgUsers() {
  const u = ui.users;
  if (!u.list && !u.loading) loadUsers();
  const head = sectionHead('Usuarios', `<div style="display:flex;gap:8px"><button class="btn" data-action="reload-users">Actualizar</button><button class="btn primary" data-action="add-user">+ Nuevo usuario</button></div>`);
  const note = `<p class="hint" style="margin:-4px 0 12px">Cada persona entra con su <b>usuario</b> y su contraseña. El rol decide qué ve y qué puede hacer; se puede cambiar cuando haga falta. Desactivar bloquea el acceso sin borrar su historial.</p>`;
  if (!u.list) return head + note + `<div class="card empty"><p>${u.error ? esc(u.error) : 'Cargando usuarios…'}</p></div>`;
  return head + note + (u.error ? `<div class="banner" role="alert">${esc(u.error)}</div>` : '') + tableWrap(['Nombre', 'Usuario', 'Rol', 'Estado', 'Último acceso', ''], u.list.map(x => `<tr>
    <td><b>${esc(x.full_name || '—')}</b>${x.is_me ? ' <span class="muted">(tú)</span>' : ''}</td>
    <td>${esc(x.username)}</td><td>${userRoleSelect(x)}</td>
    <td>${x.active ? '<span class="pill ok">Activo</span>' : '<span class="pill nok">Desactivado</span>'}</td>
    <td class="muted">${x.last_sign_in_at ? esc(fmtDate(x.last_sign_in_at.slice(0, 10))) : 'Nunca'}</td>
    <td class="actions"><button class="btn sm" data-action="user-name" data-id="${x.id}">Nombre</button> <button class="btn sm" data-action="user-pass" data-id="${x.id}">Contraseña</button>${x.is_me ? '' : ` <button class="btn sm ghost" data-action="user-active" data-id="${x.id}" data-active="${x.active ? '0' : '1'}">${x.active ? 'Desactivar' : 'Activar'}</button>`}</td></tr>`), 'Sin usuarios.');
}
const userAct = async (fn, okMsg) => {
  try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(e.message, 'error'); }
  await loadUsers();
};

function cfgWorkers() {
  return sectionHead('Trabajadores', `<button class="btn primary" data-action="add-worker">+ Nuevo trabajador</button>`) +
    tableWrap(['Nombre', 'Cargo', 'Área › sub-área', ''], db.workers.map(w => `<tr><td><strong>${esc(w.name)}</strong></td><td>${esc(w.role) || '<span class="muted">—</span>'}</td>
      <td>${esc(db.areas.filter(a => a.workerIds.includes(w.id)).map(a => a.name + ((subOfWorker(a, w.id) || {}).name ? ' › ' + subOfWorker(a, w.id).name : '')).join(', ')) || '<span class="muted">Sin área</span>'}</td>${rowBtns('worker', w.id)}</tr>`), 'Aún no hay trabajadores. Agrégalos y luego asígnalos a un área.');
}
function personForm(kind, p) {
  const isW = kind === 'worker';
  formModal({
    title: `${p ? 'Editar' : 'Nuevo'} ${isW ? 'trabajador' : 'jefe responsable'}`, values: p || {},
    fields: [{ name: 'name', label: 'Nombre completo', required: true }, { name: 'role', label: 'Cargo', placeholder: isW ? 'Ej.: Panadero' : 'Ej.: Jefe de Panadería' }],
    onSubmit: async d => {
      const list = isW ? db.workers : db.bosses;
      if (p) Object.assign(p, d); else list.push({ id: uid(), ...d });
      await save(); render(true);
    }
  });
}
function cfgBosses() {
  return sectionHead('Jefes responsables', `<button class="btn primary" data-action="add-boss">+ Nuevo jefe</button>`) +
    tableWrap(['Nombre', 'Cargo', 'Áreas a cargo', ''], db.bosses.map(b => `<tr><td><strong>${esc(b.name)}</strong></td><td>${esc(b.role) || '<span class="muted">—</span>'}</td>
      <td>${esc(db.areas.filter(a => a.bossId === b.id).map(a => a.name).join(', ')) || '<span class="muted">Sin áreas</span>'}</td>${rowBtns('boss', b.id)}</tr>`), 'Aún no hay jefes. Agrégalos para asignarlos como responsables de un área.');
}

const BLOCK_TYPES = [['limpieza', 'Limpieza'], ['orden', 'Orden']];
const cfgGroups = a => {
  const hasGeneral = !a.subs.length || a.blocks.some(b => !b.subId) || a.workerIds.some(w => db.workers.some(x => x.id === w) && !subOfWorker(a, w));
  return [...(hasGeneral ? [{ id: '', name: a.subs.length ? 'General' : 'Toda el área' }] : []), ...a.subs];
};
const groupWorkers = (a, g) => a.workerIds.map(id => db.workers.find(w => w.id === id)).filter(w => w && (subOfWorker(a, w.id) || { id: '' }).id === g.id);

function blockCardHTML2(b) {
  return `<div class="card cl-col"><div class="cl-top"><div><h3>${esc(b.type === 'orden' ? 'Check Orden' : 'Check Limpieza')}</h3><p>${b.items.length} ${plural(b.items.length, 'ítem', 'ítems')}</p></div>
      <div><button class="btn sm ghost" data-action="del-block" data-id="${b.id}">Eliminar</button></div></div>
    ${b.items.length ? b.items.map(it => `<div class="cl-item"><span>${esc(it.text)}</span>
      <button class="btn sm ghost" data-action="edit-item" data-block="${b.id}" data-id="${it.id}">Editar</button>
      <button class="btn sm ghost" data-action="del-item" data-block="${b.id}" data-id="${it.id}" aria-label="Eliminar ítem">✕</button></div>`).join('') : '<p class="hint">Sin ítems todavía.</p>'}
    <form class="cl-add" data-form="add-item" data-block="${b.id}"><input type="text" name="text" placeholder="Nuevo ítem…" aria-label="Nuevo ítem de ${esc(blockLabel(b))}" required><button class="btn sm primary">Agregar</button></form></div>`;
}

function cfgChecklists() {
  if (!db.areas.length) return `<div class="card empty"><p>Crea al menos un área para armar sus checklists.</p></div>`;
  if (!db.areas.some(a => a.id === ui.cfgArea)) ui.cfgArea = db.areas[0].id;
  const a = ensureSubs(db.areas.find(x => x.id === ui.cfgArea));
  const groups = cfgGroups(a);
  if (!groups.some(g => g.id === ui.cfgSub)) ui.cfgSub = groups.length ? groups[0].id : '';
  const g = groups.find(x => x.id === ui.cfgSub) || { id: '', name: '' };
  const isSub = !!g.id, blocks = a.blocks.filter(b => (b.subId || '') === g.id);
  const mine = groupWorkers(a, g), free = db.workers.filter(w => !a.workerIds.includes(w.id));
  const missing = BLOCK_TYPES.filter(([t]) => !blocks.some(b => b.type === t));
  return `<div class="section-head"><label class="inline-field">Área
      <select data-change="cfg-area">${db.areas.map(x => `<option value="${x.id}" ${x.id === a.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-action="add-sub">+ Sub-área</button>
      <button class="btn" data-action="copy-checklist" ${db.areas.length < 2 ? 'disabled' : ''}>Copiar desde otra área</button></div></div>
    <p class="hint" style="margin-top:-4px">Si el área tiene sub-áreas (por ejemplo Cuarto Caliente y Cuarto Frío), cada una lleva sus trabajadores y sus checklists de Limpieza y Orden. Cada trabajador está en una sola sub-área. Los parámetros de higiene son globales (pestaña <b>Parámetros de personal</b>).</p>
    <div class="sub-tabs" role="tablist" aria-label="Sub-áreas de ${esc(a.name)}">${groups.map(x => `<button class="sub-tab ${x.id === g.id ? 'active' : ''}" role="tab" aria-selected="${x.id === g.id}" data-action="cfg-sub" data-id="${x.id}">${esc(x.name)}<small>${groupWorkers(a, x).length} ${plural(groupWorkers(a, x).length, 'trabajador', 'trabajadores')}</small></button>`).join('')}</div>
    <div class="sub-panel">
      <div class="sub-head"><h3>${esc(isSub ? g.name : (a.subs.length ? 'General (sin sub-área)' : a.name))}</h3>
        ${isSub ? `<div><button class="btn sm" data-action="rename-sub" data-id="${g.id}">Renombrar</button> <button class="btn sm ghost" data-action="del-sub" data-id="${g.id}">Eliminar sub-área</button></div>` : ''}</div>
      <div class="card cl-col sub-workers"><div class="cl-top"><div><h3>Trabajadores${isSub ? ' de esta sub-área' : ''}</h3><p>${mine.length} ${plural(mine.length, 'asignado', 'asignados')}</p></div></div>
        ${mine.length ? `<div class="chips">${mine.map(w => `<span class="chip-w">${esc(w.name)}<button class="x" data-action="sub-rm-worker" data-w="${w.id}" aria-label="Quitar a ${esc(w.name)}">✕</button></span>`).join('')}</div>` : '<p class="hint">Sin trabajadores asignados.</p>'}
        <label class="inline-field">Agregar trabajador
          <select data-change="sub-add-worker" ${free.length ? '' : 'disabled'}><option value="">${free.length ? 'Elegir…' : 'No quedan trabajadores sin área (créalos en Trabajadores)'}</option>${free.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></label></div>
      ${blocks.length ? `<div class="cl-grid">${blocks.map(blockCardHTML2).join('')}</div>` : '<div class="card empty"><p>Sin checklists en esta sección.</p></div>'}
      ${missing.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${missing.map(([t, l]) => `<button class="btn" data-action="add-block-type" data-type="${t}">+ Checklist de ${l}</button>`).join('')}</div>` : ''}
    </div>`;
}

function cfgParams() {
  return sectionHead('Parámetros de personal (globales)') +
    `<p class="hint" style="margin-top:-4px">Son los mismos para todos los trabajadores de todas las áreas. Al evaluar a una persona se responde cada uno con Cumple, No cumple o N/A.</p>
    <div class="card cl-col" style="max-width:640px">
      ${db.params.length ? db.params.map(p => `<div class="cl-item"><span>${esc(p.text)}</span>
        <button class="btn sm ghost" data-action="edit-param" data-id="${p.id}">Editar</button>
        <button class="btn sm ghost" data-action="del-param" data-id="${p.id}" aria-label="Eliminar parámetro">✕</button></div>`).join('') : '<p class="hint">Sin parámetros todavía.</p>'}
      <form class="cl-add" data-form="add-param"><input type="text" name="text" placeholder="Nuevo parámetro…" aria-label="Nuevo parámetro" required><button class="btn sm primary">Agregar</button></form></div>`;
}

const IMP_CAT = { trabajadores: 'Presentación Personal', limpieza: 'Limpieza', orden: 'Orden' };
const canWriteReports = () => !app.headMode && app.authRole === 'administrador';

/* Trae los informes desde Supabase (si hay sesión) y reemplaza la copia del navegador. */
async function refreshImported(silent) {
  if (!window.SupabaseReports || !app.authRole || app.headMode) return;
  impState.loading = true; impState.error = '';
  try { const list = await SupabaseReports.list(); if (list) db.imported = list; }
  catch (e) { impState.error = e.message || String(e); }
  finally { impState.loading = false; }
  if (!silent) render(true);
}

function impListHTML() {
  const all = db.imported || [];
  const q = SCImport.norm(impState.q);
  const list = all.filter(im =>
    (!impState.area || im.areaId === impState.area) &&
    (!impState.year || String(im.year) === impState.year) &&
    (!q || SCImport.norm(`${im.fileName || ''} ${im.areaName} semana ${im.week} ${im.year}`).includes(q)));
  if (!list.length) return `<p class="muted">${all.length ? 'Ningún informe coincide con la búsqueda.' : 'Aún no hay informes subidos.'}</p>`;
  const areas = [...new Set(list.map(x => x.areaName))].sort((x, y) => x.localeCompare(y));
  return areas.map(an => {
    const items = list.filter(x => x.areaName === an);
    const years = [...new Set(items.map(x => x.year))].sort((x, y) => y - x);
    return `<details class="imp-area" open><summary><b>${esc(an)}</b> <span class="muted">${items.length} ${plural(items.length, 'informe', 'informes')}</span></summary>
      ${years.map(y => {
        const ws = items.filter(x => x.year === y).sort((x, z) => z.week - x.week);
        return `<details class="imp-year" open><summary>${y} <span class="muted">${ws.length} ${plural(ws.length, 'semana', 'semanas')}</span></summary>
          <ul class="imp-weeks">${ws.map(im => `<li><span><b>Semana ${im.week}</b> · <span class="muted">${esc(im.fileName || 'sin archivo')}${im.fileSize ? ' · ' + fmtSize(im.fileSize) : ''}</span></span>
            <span class="imp-acts">${im.filePath ? `<button class="btn sm" data-action="dl-import" data-id="${im.id}">Descargar</button>` : ''}${canWriteReports() ? ` <button class="btn sm ghost" data-action="del-import" data-id="${im.id}">Eliminar</button>` : ''}</span></li>`).join('')}</ul>
        </details>`;
      }).join('')}
    </details>`;
  }).join('');
}

function cfgImported() {
  const canW = canWriteReports();
  const areaOpts = (sel) => db.areas.map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
  const years = [...new Set((db.imported || []).map(x => x.year))].sort((x, y) => y - x);
  const upload = !window.SupabaseReports ? '' : !app.authRole ? `<p class="hint">Para subir informes necesitas iniciar sesión: se guardan en la nube para que se vean desde cualquier equipo.</p>` : !canW ? '' : `
    <div class="dropzone imp-upload">
      <p style="margin-bottom:10px">Primero elige el área y luego sube sus informes Word (.docx), de una o varias semanas. Se guardan en la nube y de cada uno se toman los porcentajes para el Resumen y el informe semanal. Máximo 10 MB por archivo.</p>
      <div class="imp-top">
        <label class="field"><span>Área</span><select data-change="imp-area"><option value="">— elegir —</option>${areaOpts(impState.uploadArea)}</select></label>
        <button class="btn primary" data-action="imp-pick" ${impState.uploadArea ? '' : 'disabled'}>Seleccionar archivos Word</button>
        <input type="file" id="reportImportInput" accept=".docx" multiple hidden>
      </div></div>`;
  const status = impState.loading ? `<p class="hint">Cargando informes desde la nube…</p>` : impState.error ? `<p class="hint" style="color:var(--bad,#ff8a8a)">${esc(impState.error)}</p>` : '';
  return sectionHead('Informes semanales anteriores (Word)') + upload + status + `
    <div class="imp-filters">
      <input type="search" id="impSearch" placeholder="Buscar por área, semana, año o nombre de archivo" value="${esc(impState.q)}" aria-label="Buscar informes">
      <select data-change="imp-filter-area" aria-label="Filtrar por área"><option value="">Todas las áreas</option>${areaOpts(impState.area)}</select>
      <select data-change="imp-filter-year" aria-label="Filtrar por año"><option value="">Todos los años</option>${years.map(y => `<option value="${y}" ${String(y) === impState.year ? 'selected' : ''}>${y}</option>`).join('')}</select>
    </div>
    <div id="impList">${impListHTML()}</div>`;
}
function cfgFiles() {
  return cfgImported() + '<div style="margin-top:28px"></div>' + sectionHead('Otros archivos de apoyo') +
    `<div class="dropzone"><p style="margin-bottom:10px">Sube otros archivos (PDF, Excel, imágenes). Máximo 1,5 MB por archivo. Los informes semanales van arriba.</p>
      <label class="btn primary" style="cursor:pointer">Seleccionar archivos<input type="file" id="fileInput" multiple hidden></label></div>` +
    tableWrap(['Archivo', 'Tamaño', 'Subido', ''], files.map(f => `<tr><td><strong>${esc(f.name)}</strong></td><td>${fmtSize(f.size)}</td><td>${fmtDate(f.date)}</td>
      <td class="actions"><button class="btn sm" data-action="dl-file" data-id="${f.id}">Descargar</button> <button class="btn sm ghost" data-action="del-file" data-id="${f.id}">Eliminar</button></td></tr>`), 'Todavía no hay archivos guardados.');
}

function importReview(items) {
  const yearNow = new Date().getFullYear();
  const subOptions = (area, cur) => {
    const names = (area ? area.subs : []).map(x => x.name);
    const match = names.find(n => SCImport.norm(n) === SCImport.norm(cur));
    return `<select data-imp-f="sub">${cur && !match ? `<option value="${esc(cur)}" selected>${esc(cur)} (sin coincidencia)</option>` : ''}<option value="" ${!cur ? 'selected' : ''}>—</option>${names.map(n => `<option value="${esc(n)}" ${n === match ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  };
  const card = (it, i) => {
    const area = db.areas.find(a => a.id === it.areaId);
    const real = area && it.week ? db.audits.some(a => a.date >= SCImport.weekStart(it.year, it.week) && a.date <= isoOf(new Date(parseISO(SCImport.weekStart(it.year, it.week)).getTime() + 6 * 864e5)) && a.areas.some(r => r.areaId === area.id && !r.notEvaluated)) : false;
    return `<section class="card imp-card" data-imp="${i}">
      <h4>${esc(it.name)}</h4>
      ${it.error ? `<p class="hint" style="color:var(--bad,#ff8a8a)">${esc(it.error)}</p>` : `
      <div class="imp-top">
        <label class="field"><span>Área</span><select data-imp-f="area"><option value="">— elegir —</option>${db.areas.map(a => `<option value="${a.id}" ${a.id === it.areaId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Semana</span><input type="number" min="1" max="53" data-imp-f="week" value="${it.week || ''}"></label>
        <label class="field"><span>Año</span><input type="number" min="2000" max="2100" data-imp-f="year" value="${it.year}"></label>
      </div>
      ${it.warning ? `<p class="hint" style="color:var(--warn,#f5c451)">${esc(it.warning)}</p>` : ''}
      ${!it.areaId ? `<p class="hint">No encontré el área "${esc(it.areaName)}" en tu catálogo. Elígela para poder guardar.</p>` : ''}
      ${real ? `<p class="hint">Ojo: esa semana ya tiene auditorías reales de esta área; los valores se mezclarían con los importados.</p>` : ''}
      <table class="tbl imp-tbl"><thead><tr><th>Categoría</th><th>Sub-área</th><th>% semana</th></tr></thead><tbody>${it.rows.map((r, j) => `<tr data-r="${j}"><td>${esc(IMP_CAT[r.type])}</td><td>${subOptions(area, r.sub)}</td><td><input type="number" min="0" max="100" data-imp-f="pct" value="${r.pct}"> %</td></tr>`).join('')}</tbody></table>`}
    </section>`;
  };
  const body = it => `<p class="hint" style="padding-top:0">Revisa que cada área, semana y porcentaje coincida con el Word. Solo se guardan los informes con área elegida.</p>${it.map(card).join('')}`;
  const readOK = it => it.filter(x => !x.error && x.areaId && x.week >= 1 && x.week <= 53 && x.rows.length);
  modal({
    title: 'Revisar informes a importar', wide: true, body: body(items),
    buttons: [{ label: 'Cancelar' }, {
      label: 'Subir informes', cls: 'primary', onClick: async () => {
        const ok = readOK(items);
        if (!ok.length) { toast('No hay informes listos: elige el área y revisa la semana.', 'error'); return false; }
        if (ok.some(x => x.rows.some(r => !(r.pct >= 0 && r.pct <= 100)))) { toast('Hay porcentajes fuera de 0 a 100.', 'error'); return false; }
        let n = 0;
        for (const x of ok) {
          try {
            await SupabaseReports.save(x.file, { areaId: x.areaId, year: x.year, week: x.week, start: SCImport.weekStart(x.year, x.week),
              rows: x.rows.map(r => ({ type: r.type, sub: r.sub || '', pct: r.pct })) });
            n++;
          } catch (e) { toast(`${x.name}: ${e.message || e}`, 'error'); }
        }
        await refreshImported(true);
        render(true);
        if (!n) return false;
        toast(`${n} ${plural(n, 'informe subido', 'informes subidos')}.`);
      }
    }],
    onOpen: m => {
      const redraw = () => { $('.modal-body', m).innerHTML = body(items); };
      m.addEventListener('change', e => {
        const t = e.target, f = t.dataset.impF, c = t.closest('[data-imp]'); if (!f || !c) return;
        const it = items[+c.dataset.imp];
        if (f === 'area') { it.areaId = t.value; it.rows.forEach(r => { const a = db.areas.find(y => y.id === it.areaId); const mt = a && a.subs.find(x => SCImport.norm(x.name) === SCImport.norm(r.sub)); if (mt) r.sub = mt.name; }); redraw(); }
        else if (f === 'week') { it.week = parseInt(t.value, 10) || 0; redraw(); }
        else if (f === 'year') { it.year = parseInt(t.value, 10) || yearNow; redraw(); }
        else { const r = it.rows[+t.closest('tr').dataset.r]; if (f === 'pct') r.pct = parseFloat(t.value); else r.sub = t.value; }
      });
    }
  });
}
async function handleImport(list) {
  const items = [], yearNow = new Date().getFullYear(), preset = impState.uploadArea;
  for (const file of [...list]) {
    const it = { name: file.name, file, areaName: '', areaId: '', week: 0, year: yearNow, rows: [], error: '' };
    if (file.size > SupabaseReports.MAX) it.error = `Supera 10 MB (${fmtSize(file.size)}). No se puede subir.`;
    try {
      if (!it.error) {
        const rep = SCImport.parseReport(await SCImport.readDocx(await file.arrayBuffer()));
        it.areaName = rep.areaName; it.week = rep.week; it.rows = rep.rows;
        if (rep.dups) it.warning = `Se omitieron ${rep.dups} valor${rep.dups === 1 ? '' : 'es'} repetido${rep.dups === 1 ? '' : 's'} (misma categoría y sub-área). Revisa que los porcentajes coincidan con el Word.`;
        if (!rep.rows.length) it.error = 'No encontré porcentajes en este archivo. ¿Es un informe semanal con "Semana N: 95%"?';
      }
    } catch (e) { it.error = e.message || 'No se pudo leer el archivo. Debe ser un Word (.docx).'; }
    const a = preset ? db.areas.find(x => x.id === preset)
      : db.areas.find(x => SCImport.norm(x.name) === SCImport.norm(it.areaName)) || db.areas.find(x => { const p1 = SCImport.norm(x.name), p2 = SCImport.norm(it.areaName); return p1 && p2 && (p1.includes(p2) || p2.includes(p1)); });
    if (a) { it.areaId = a.id; it.rows.forEach(r => { const mt = a.subs.find(x => SCImport.norm(x.name) === SCImport.norm(r.sub)); if (mt) r.sub = mt.name; }); }
    items.push(it);
  }
  if (items.length) importReview(items);
}

function handleFiles(list) {
  const MAX = 1.5 * 1024 * 1024;
  [...list].forEach(file => {
    if (file.size > MAX) return toast(`"${file.name}" supera 1,5 MB y no se guardó.`, 'error');
    const rd = new FileReader();
    rd.onload = async () => {
      const entry = { id: uid(), name: file.name, type: file.type, size: file.size, date: todayISO(), data: rd.result };
      files.push(entry);
      try { await AppData.saveFiles(files); }
      catch (e) { files.pop(); toast(e.message || 'No se pudo guardar el archivo.', 'error'); return; }
      if (ui.cfgTab === 'files') render(true);
      toast(`"${file.name}" guardado.`);
    };
    rd.readAsDataURL(file);
  });
}

/* Espacio que ocupan los datos en este navegador (aprox.). */
function localStorageBytes() {
  let total = 0;
  try {
    Object.keys(localStorage).forEach(k => {
      const v = localStorage.getItem(k);
      total += (k.length + (v ? v.length : 0)) * 2;
    });
  } catch (e) { /* almacenamiento bloqueado */ }
  return total;
}

function cfgGeneral() {
  const s = db.settings;
  const hasSample = db.audits.some(r => r.sample) || db.workers.some(w => w.sample);
  const used = localStorageBytes();
  const nearLimit = used > 4 * 1024 * 1024;
  return sectionHead('Ajustes generales') + `<form class="card settings-grid" data-form="settings">
      <label class="field"><span>Nombre de la monitora / evaluador</span><input type="text" name="evaluator" value="${esc(s.evaluator)}" placeholder="Aparecerá en auditorías e informes"></label>
      <label class="field"><span>Nombre del local</span><input type="text" name="store" value="${esc(s.store)}" placeholder="Ej.: Supermercado Centro"></label>
      <label class="field"><span>Meta de cumplimiento (%)</span><input type="number" name="goal" min="1" max="100" value="${s.goal}"></label>
      <label class="field wide"><span>Informe: título del encabezado</span><input type="text" name="reportTitle" value="${esc(s.reportTitle)}"></label>
      <label class="field"><span>Informe: revisión (Rev)</span><input type="text" name="reportRev" value="${esc(s.reportRev)}"></label>
      <label class="field"><span>Informe: fecha del encabezado</span><input type="text" name="reportDate" value="${esc(s.reportDate)}" placeholder="dd.mm.aaaa"></label>
      <div class="field"><span>Informe: logo del encabezado</span><div class="logo-row">${s.reportLogo ? `<img class="logo-prev" src="${esc(s.reportLogo)}" alt="Logo actual"><button type="button" class="btn sm" data-action="logo-clear">Quitar logo</button>` : '<small class="muted">Sin logo (se usa un recuadro genérico)</small>'}
        <label class="btn sm" style="cursor:pointer">Subir logo<input type="file" id="logoInput" accept="image/*" hidden></label></div></div>
      <div style="display:flex;align-items:flex-end"><button class="btn primary">Guardar ajustes</button></div></form>` +
    sectionHead('Respaldo y datos') + `<div class="card panel"><p class="muted" style="margin-bottom:12px">Los datos viven solo en este navegador. Descarga un respaldo de vez en cuando, y úsalo para llevar la información a otro computador.<br>
      <span class="${nearLimit ? 'p-nok' : ''}">Espacio usado: <b>${fmtSize(used)}</b>${nearLimit ? ' · cerca del límite del navegador. Descarga un respaldo y elimina fotos o archivos antiguos.' : ''}</span></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-action="export">Descargar respaldo</button>
        <label class="btn" style="cursor:pointer">Restaurar respaldo<input type="file" id="importInput" accept=".json,application/json" hidden></label>
        <button class="btn" data-action="${hasSample ? 'remove-sample' : 'load-sample'}">${hasSample ? 'Quitar datos de ejemplo' : 'Cargar datos de ejemplo'}</button>
        <button class="btn danger" data-action="reset">Borrar todo</button></div></div>` +
    (app.authRole === 'administrador' ? sectionHead('Historial en la nube (administrador)') + `<div class="card panel"><p class="muted" style="margin-bottom:12px">Borra todas las auditorías, fotos y conformidades de la nube, para empezar desde cero. Antes se descarga un respaldo y debes escribir BORRAR TODO. El catálogo no se toca.</p>
      <button class="btn danger" data-action="cloud-wipe">Borrar historial completo…</button></div>` : '');
}

/* ----- Datos de ejemplo ----- */
async function loadSample() {
  let seedN = 42;
  const rnd = () => { seedN |= 0; seedN = seedN + 0x6D2B79F5 | 0; let t = Math.imul(seedN ^ seedN >>> 15, 1 | seedN); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const mk = x => { const [name, role] = x.split('|'); return { id: uid(), name, role, sample: true }; };
  const bosses = ['Marcela Soto|Jefa de Panificación', 'Cristián Muñoz|Jefe de Carnes', 'Patricia Rojas|Jefa de Sala'].map(mk);
  const workers = ['Ana Paredes|Panadera', 'Luis Carrasco|Pastelero', 'Javiera Núñez|Ayudante', 'Pedro Vidal|Carnicero', 'Rosa Fuentes|Rotisera', 'Matías Leiva|Reponedor', 'Camila Soto|Cajera', 'Diego Araya|Bodeguero'].map(mk);
  db.bosses.push(...bosses); db.workers.push(...workers);
  db.areas.forEach((a, i) => { if (!a.bossId) a.bossId = bosses[i % 3].id; if (!a.workerIds.length && workers[i * 2]) a.workerIds = [workers[i * 2].id, workers[i * 2 + 1] && workers[i * 2 + 1].id].filter(Boolean); });
  const obsList = ['Residuo acumulado bajo el mesón', 'Falta rotulado en productos', 'Uniforme incompleto', 'Basurero sin tapa', 'Pasillo con cajas', 'Utensilios sin sanitizar', ''];
  const entry = (k, text, extra, level) => { const ok = rnd() < level; return { k, text, ...extra, status: ok ? 'ok' : 'nok', obs: ok ? '' : obsList[Math.floor(rnd() * obsList.length)], corr: ok ? '' : 'Se informó al jefe de área', photos: [] }; };
  for (let back = 45; back >= 1; back--) {
    const d = new Date(); d.setDate(d.getDate() - back);
    if (d.getDay() === 0) continue;
    d.setHours(17 + Math.floor(rnd() * 4), Math.floor(rnd() * 60));
    const areas = db.areas.map(a => {
      const r = rnd(), boss = bossName(a.bossId);
      if (r < .12) return { areaId: a.id, areaName: a.name, boss, notEvaluated: true, total: 0, done: 0 };
      const partial = r < .2, level = .7 + (back < 20 ? .13 : 0) + rnd() * .12, keep = () => !partial || rnd() < .6;
      const blocks = [];
      const ws = a.workerIds.map(id => db.workers.find(w => w.id === id)).filter(Boolean);
      if (ws.length) {
        const entries = [], absent = [];
        ws.forEach(w => { if (rnd() < .08) absent.push({ id: w.id, name: w.name }); else if (keep()) db.params.forEach(p => { if (rnd() < .1) entries.push({ k: p.id, w: w.id, worker: w.name, text: p.text, status: 'na', obs: '', photos: [] }); else entries.push(entry(p.id, p.text, { w: w.id, worker: w.name }, level)); }); });
        blocks.push({ id: 'workers', type: 'trabajadores', label: 'Check Trabajadores', entries, absent });
      }
      a.blocks.forEach(b => blocks.push({ id: b.id, type: b.type, label: blockLabel(b), entries: b.items.filter(keep).map(it => entry(it.id, it.text, {}, level)) }));
      const res = { areaId: a.id, areaName: a.name, boss, notEvaluated: false, total: 0, blocks };
      res.done = resultDone(res); res.total = Math.max(res.done, blocks.reduce((n, b) => n + (b.type === 'trabajadores' ? ws.length : b.entries.length), 0));
      return res;
    });
    db.audits.push({ id: uid(), date: isoDate(d), ts: d.toISOString(), evaluator: db.settings.evaluator, areas, sample: true });
  }
  await save(); render(true); toast('Datos de ejemplo cargados. Puedes quitarlos cuando quieras.');
}
async function removeSample() {
  const ids = new Set(db.workers.filter(w => w.sample).map(w => w.id)), bids = new Set(db.bosses.filter(b => b.sample).map(b => b.id));
  db.audits = db.audits.filter(r => !r.sample);
  db.workers = db.workers.filter(w => !w.sample); db.bosses = db.bosses.filter(b => !b.sample);
  db.areas.forEach(a => { a.workerIds = a.workerIds.filter(id => !ids.has(id)); if (bids.has(a.bossId)) a.bossId = ''; });
  await save(); render(true); toast('Datos de ejemplo eliminados.');
}

/* =====================================================================
   ENRUTADOR Y RENDER
   ===================================================================== */

window.SCViews = Object.assign(window.SCViews || {}, { viewConfig, areaForm, userAct, personForm, BLOCK_TYPES, refreshImported, impListHTML, handleImport, handleFiles, loadSample, removeSample });
})();
