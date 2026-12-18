/* Historial entre dispositivos: bajar, unir, no pisar y quitar lo borrado. Supabase simulado. */
const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'src') + path.sep;
const raw = fs.readFileSync(dir + 'index.html', 'utf8');
const html = raw.replace('<link rel="stylesheet" href="styles.css">', '').replace(/<script[\s\S]*?<\/script>/g, '');
const scripts = [...raw.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1])
  .filter(s => !/supabaseClient\.js|auth\.js|^https?:/.test(s.replace('./', ''))).map(s => fs.readFileSync(path.join(dir, s), 'utf8'));
const errors = [];
const check = (n, c) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + n); if (!c) errors.push(n); };
const tick = (ms = 40) => new Promise(r => setTimeout(r, ms));
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const entry = (id, text, status, obs = '') => ({ id, item_id: null, param_id: null, worker_id: null, worker_name: '', item_text: text, status, observation: obs, created_at: '2026-10-30T10:00:00.00' + id.slice(-1) + 'Z', audit_photos: [] });
const cloudRow = (id, date, areaId, areaName, updated, entries) => ({ id, audit_date: date, evaluator_name: 'Tablet', goal: 90, created_at: date + 'T10:00:00Z', updated_at: updated, audit_conformity: null,
  audit_area_results: [{ id: 'r' + id, area_id: areaId, area_name: areaName, boss_name: '', not_evaluated: false, total_items: entries.length, done_items: entries.length, sort_order: 0,
    audit_blocks: [{ id: 'b' + id, block_type: 'limpieza', label: 'Check Limpieza', source_block_id: null, sort_order: 0, audit_entries: entries }], audit_absences: [] }] });

let cloud = [];
let signMode = 'ok';            // auditorías en la "nube"
const calls = [];
function from(table) {
  let op = 'select', filters = [];
  const api = { select() { return api; }, order() { return api; }, limit() { return api; },
    eq(c, v) { filters.push([c, v]); return api; }, in() { return api; }, single() { return api; },
    update() { op = 'update'; return api; }, insert(r) { op = 'insert'; api.rows = r; return api; }, delete() { op = 'delete'; return api; }, upsert() { op = 'upsert'; return api; },
    maybeSingle() { return api.then(r => ({ data: Array.isArray(r.data) ? (r.data[0] || null) : r.data, error: null })); },
    then(res, rej) {
      let data = [];
      if (table === 'profiles') data = [{ store_id: 'st', role: 'monitora', full_name: 'Moni', active: true }];
      else if (table === 'areas') data = [{ id: U(1), name: 'Panadería', boss_id: null, active: true, sort_order: 0 }, { id: U(2), name: 'Bodega', boss_id: null, active: true, sort_order: 1 }];
      else if (table === 'audits' && op === 'select') data = cloud.filter(a => filters.every(([c, v]) => (c === 'audit_date' ? a.audit_date === v : true))).map(a => ({ ...a }));
      else if (table === 'audits' && op === 'update') { calls.push('update-audit'); const a = cloud.find(x => filters.some(([c, v]) => c === 'id' && v === x.id)); if (a) { a.updated_at = new Date().toISOString(); data = { id: a.id, updated_at: a.updated_at }; } }
      else if (table === 'audits' && op === 'insert') { calls.push('insert-audit'); const n = { id: U(900), audit_date: api.rows.audit_date, updated_at: new Date().toISOString(), created_at: new Date().toISOString(), audit_area_results: [], audit_conformity: null }; cloud.push(n); data = { id: n.id, updated_at: n.updated_at }; }
      return Promise.resolve({ data, error: null }).then(res, rej);
    } };
  return api;
}
const fakeSb = () => ({ from, storage: { from: () => ({ createSignedUrls: (paths) => Promise.resolve(signMode === 'fail' ? { data: null, error: { message: 'firma fallida' } } : { data: paths.map(p => ({ path: p, signedUrl: 'https://storage.test/' + p + '?token=1', error: null })), error: null }), list: () => Promise.resolve({ data: [] }), remove: () => Promise.resolve({}) }) },
  auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' } } }, error: null }), onAuthStateChange() {} } });

function boot(local) {
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) { w.sb = fakeSb(); w.SCAuth = { role: () => 'monitora', signedIn: () => true }; if (local) w.localStorage.setItem('sc_data_v2', JSON.stringify(local)); } });
  const w = dom.window, d = w.document;
  w.addEventListener('error', e => errors.push('window error: ' + e.message));
  w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
  w.console.error = (...a) => errors.push('console.error: ' + a.join(' '));
  scripts.forEach(code => { const s = d.createElement('script'); s.textContent = code; d.body.appendChild(s); });
  return { w, d, $: q => d.querySelector(q), db: () => JSON.parse(w.localStorage.getItem('sc_data_v2')), login: async () => { await tick(80); w.dispatchEvent(new w.CustomEvent('sc-auth')); await tick(500); } };
}
const base = audits => ({ version: 2, settings: { evaluator: 'Moni', store: '', goal: 90 }, params: [], bosses: [], workers: [],
  areas: [{ id: U(1), name: 'Panadería', bossId: '', workerIds: [], blocks: [] }, { id: U(2), name: 'Bodega', bossId: '', workerIds: [], blocks: [] }], audits });
const localArea = (id, name, text, status) => ({ areaId: id, areaName: name, boss: '', notEvaluated: false, total: 1, done: 1, blocks: [{ id: 'limp', type: 'limpieza', label: 'Check Limpieza', entries: [{ k: 'k1', text, status, obs: '', photos: [] }] }] });


const photoRow = p => ({ storage_path: p });
const cloudAudit = (photos) => ({ id: U(500), audit_date: '2026-12-11', evaluator_name: 'Tablet', goal: 90, created_at: '2026-12-11T10:00:00Z', updated_at: '2026-12-11T12:00:00Z', audit_conformity: null,
  audit_area_results: [{ id: 'r500', area_id: U(2), area_name: 'Bodega', boss_name: '', not_evaluated: false, total_items: 1, done_items: 1, sort_order: 0,
    audit_blocks: [{ id: 'b500', block_type: 'limpieza', label: 'Check Limpieza', source_block_id: null, sort_order: 0,
      audit_entries: [{ id: 'e500', item_id: null, param_id: null, worker_id: null, worker_name: '', item_text: 'Basureros', status: 'nok', observation: '', corrective_action: '', created_at: '2026-12-11T10:00:00Z', audit_photos: photos.map(photoRow) }] }], audit_absences: [] }] });
const localAudit = (photos) => ({ id: 'L500', date: '2026-12-11', evaluator: 'Moni', goal: 90, createdAt: '2026-12-11T10:00:00Z', cloudId: U(500), cloudSyncedAt: '2026-12-11T12:00:01Z', cloudUpdatedAt: '2026-12-11T12:00:00Z',
  areas: [{ areaId: U(2), areaName: 'Bodega', boss: '', notEvaluated: false, total: 1, done: 1, blocks: [{ id: 'limp', type: 'limpieza', label: 'Check Limpieza', entries: [{ k: 'k1', text: 'Basureros', status: 'nok', obs: '', photos }] }] }] });
const localPhotos = a => a.areas[0].blocks[0].entries[0].photos;

(async () => {
  const DATA1 = 'data:image/jpeg;base64,AAAA', DATA2 = 'data:image/jpeg;base64,BBBB';

  /* 1. Recuperar: la nube tiene una foto y aquí no hay ninguna. */
  signMode = 'ok'; cloud = [cloudAudit(['p/1.jpg'])];
  let t = boot(base([localAudit([])])); await t.login();
  let p = localPhotos(t.db().audits[0]);
  check('Recupera fotos desde la nube cuando aquí no hay ninguna', p.length === 1 && /^https:/.test(p[0]));

  /* 2. Conservar: aquí hay dos copias locales y la nube solo devuelve una. */
  signMode = 'ok'; cloud = [cloudAudit(['p/1.jpg'])];
  t = boot(base([localAudit([DATA1, DATA2])])); await t.login();
  p = localPhotos(t.db().audits[0]);
  check('Conserva las copias locales si la nube tiene menos fotos', p.length === 2 && p.every(x => x.startsWith('data:')));

  /* 3. Liberar: aquí hay una copia en base64 y la nube tiene la misma foto. */
  signMode = 'ok'; cloud = [cloudAudit(['p/1.jpg'])];
  t = boot(base([localAudit([DATA1])])); await t.login();
  p = localPhotos(t.db().audits[0]);
  check('Cambia la copia base64 por el enlace de la nube cuando la nube tiene todas', p.length === 1 && /^https:/.test(p[0]));

  /* 4. Firma fallida: no se puede pedir enlaces; el enlace local no debe borrarse. */
  signMode = 'fail'; cloud = [cloudAudit(['p/1.jpg'])];
  t = boot(base([localAudit(['https://storage.test/p/1.jpg?token=viejo'])])); await t.login();
  p = localPhotos(t.db().audits[0]);
  check('Si falla la firma de enlaces, no borra el enlace local', p.length === 1 && p[0].includes('token=viejo'));
  signMode = 'ok';

  console.log(errors.length ? `\n${errors.length} falla(s)` : '\nTodo OK');
  process.exit(errors.length ? 1 : 0);
})();
