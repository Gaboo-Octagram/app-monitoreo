/* =====================================================================
   Estado compartido de la app
   ---------------------------------------------------------------------
   db, drafts, files y ui. Se cargan después de model.js y util.js, y
   antes de app.js. hydrate(), save() y el resto de la lógica de
   guardado siguen en app.js.
   ===================================================================== */

let db = seed();
let drafts = {};
let files = [];
/* Estado del módulo de informes importados (Configuración). */
let impState = { uploadArea: '', q: '', area: '', year: '', loading: false, error: '' };

const dEnsure = id => { const d = drafts[id] = drafts[id] || {}; d.checks = d.checks || {}; d.workers = d.workers || {}; return d; };

const ui = {
  openAreas: new Set(), openDays: new Set(), closedObs: new Set(), invalid: new Set(), init: false,
  hist: { q: '', area: '', from: '', to: '', only: '' },
  auditDate: '',
  sum: { period: 'week', ref: todayISO(), weeks: 3, cat: 'trabajadores', heatOpen: {} },   // heatOpen: áreas abiertas o cerradas a mano en la tabla de calor
  cfgTab: 'areas', cfgArea: '', cfgSub: '', users: { list: null, loading: false, error: '' },
  groups: { open: new Set(), closed: new Set() }   // meses y semanas del Historial
};

/* Avisos de la interfaz: app.js los conecta al arrancar (setNotifiers). */
const notify = { toast: () => {}, catalogSync: () => {} };
function setNotifiers(n) { Object.assign(notify, n); }

async function hydrate() {
  const v2 = await AppData.loadDB();
  if (v2) {
    db = normalizeDB(v2);
  } else {
    const v1 = await AppData.loadLegacyDB();
    db = v1 ? normalizeDB(migrateV1(v1)) : seed();
    await save();
  }
  drafts = (await AppData.loadDrafts()) || {};
  files = (await AppData.loadFiles()) || [];
}

let savedTimer = null;
/* Aviso discreto de "Guardado" en la barra superior. */
function flashSaved() {
  const el = $('#saveState');
  if (!el) return;
  el.hidden = false;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => { el.hidden = true; }, 1500);
}

async function save() {
  try { await AppData.saveDB(db); flashSaved(); notify.catalogSync(); return true; }
  catch (e) { notify.toast(e.message || 'No se pudo guardar.', 'error'); return false; }
}

/* Los borradores no se escriben en cada clic: con fotos, cada escritura
   puede pesar varios MB. Se agrupan y se escriben a los 400 ms. */
let draftsDirty = false;

async function saveDrafts() {
  try { await AppData.saveDrafts(drafts); draftsDirty = false; flashSaved(); return true; }
  catch (e) { notify.toast(e.message || 'No se pudo guardar el borrador.', 'error'); return false; }
}

const saveDraftsSoon = debounce(() => { if (draftsDirty) saveDrafts(); }, 400);
const markDrafts = () => { draftsDirty = true; saveDraftsSoon(); };

/* Escribe ya lo pendiente: al guardar la auditoría, cambiar de pantalla
   o cerrar la pestaña. */
async function flushDrafts() {
  if (!draftsDirty) return;
  saveDraftsSoon.cancel();
  await saveDrafts();
}

/* Rol, conformidad y catálogo en la nube (roles-catalogo.js y app.js). */
let headMode = false;
let authRole = null;
let confByDate = new Map();   // fecha → { note, by, at } (para monitora y administrador)
let catalogCloud = false;
let catalogRetry = false;   // se reintenta el catálogo al guardar (app.js y roles-catalogo.js)
