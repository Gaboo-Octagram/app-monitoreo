/* =====================================================================
   Roles y catálogo en la nube
   ---------------------------------------------------------------------
   Conformidad de la jefa, modo jefa y sincronía del catálogo (áreas,
   trabajadores, ítems) con Supabase. headMode, authRole, confByDate y
   catalogCloud viven en state.js. Lo que vive en app.js entra por
   window.SCApp, de forma perezosa.
   ===================================================================== */
(() => {
'use strict';
// Vistas (se cargan antes): lectura perezosa desde window.SCViews.
const histListHTML = (...a) => window.SCViews.histListHTML(...a);
const refreshImported = (...a) => window.SCViews.refreshImported(...a);

const pullCloudAudits = (...a) => window.SCApp.pullCloudAudits(...a);
const render = (...a) => window.SCApp.render(...a);
const syncPending = (...a) => window.SCApp.syncPending(...a);
const toast = (...a) => window.SCApp.toast(...a);

/* ---------- Roles y conformidad de la jefa ----------
   La jefa de calidad no evalúa ni configura: ve Resumen e Historial con las
   auditorías leídas desde la nube (solo lectura) y deja su conformidad diaria.
   Los datos de este navegador no se tocan mientras esté en ese modo. */
const HEAD_ROLE = 'jefa_calidad';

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
let catalogSig = '', catalogBusy = false;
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
  render(true);   // el menú y las vistas dependen del rol: se redibujan al conocerlo
  if (role) refreshImported(true);
  if (role === HEAD_ROLE) enterHeadMode();
  else if (headMode) location.reload();   // vuelve a cargar los datos locales de este navegador
  else if (role) {
    refreshConformities();
    adoptCloudCatalog().finally(() => pullCloudAudits(true).then(() => syncPending().catch(() => {})));
  }
});



window.SCRolesCatalog = Object.assign(window.SCRolesCatalog || {}, { refreshConformities, adoptCloudCatalog, catalogSyncSoon });
})();
