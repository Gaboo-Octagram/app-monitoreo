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

const dEnsure = id => { const d = drafts[id] = drafts[id] || {}; d.checks = d.checks || {}; d.workers = d.workers || {}; return d; };

const ui = {
  openAreas: new Set(), openDays: new Set(), closedObs: new Set(), invalid: new Set(), init: false,
  hist: { q: '', area: '', from: '', to: '', only: '' },
  auditDate: '',
  sum: { period: 'week', ref: todayISO(), weeks: 3, cat: 'trabajadores', heatOpen: {} },   // heatOpen: áreas abiertas o cerradas a mano en la tabla de calor
  cfgTab: 'areas', cfgArea: '', cfgSub: '', users: { list: null, loading: false, error: '' },
  groups: { open: new Set(), closed: new Set() }   // meses y semanas del Historial
};
