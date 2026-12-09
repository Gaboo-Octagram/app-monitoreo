/* Resumen: tabla de calor por semanas (categoría × área × sub-área) y franja "Requiere atención".
   Datos ficticios. Semanas: hoy, -7 y -14 días (la más reciente va al final de la tabla). */
const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'src') + path.sep;
const raw = fs.readFileSync(dir + 'index.html', 'utf8');
const html = raw.replace('<link rel="stylesheet" href="styles.css">', '').replace(/<script[\s\S]*?<\/script>/g, '');
const scripts = [...raw.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1])
  .filter(s => !/supabaseClient\.js|auth\.js|^https?:/.test(s.replace('./', ''))).map(s => fs.readFileSync(path.join(dir, s), 'utf8'));
const errors = [], check = (n, c) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + n); if (!c) errors.push(n); };
const tick = (ms = 60) => new Promise(r => setTimeout(r, ms));
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayBack = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

const PAN = 'a-pan', TF = 'a-tf', SC = 's-cal', SF = 's-fri';
const ent = (text, status, extra) => Object.assign({ k: text, text, status, obs: status === 'nok' ? 'o' : '', photos: [] }, extra || {});
const blk = (type, label, entries) => ({ id: type + label, type, label, entries, absent: [] });

function makeDB(withImported) {
  const areas = [
    { id: PAN, name: 'Panadería', bossId: '', workerIds: [], subs: [], blocks: [] },
    { id: TF, name: 'Teja Food', bossId: '', workerIds: ['w1', 'w2'], subs: [{ id: SC, name: 'Cuarto Caliente', workerIds: ['w1'] }, { id: SF, name: 'Cuarto Frío', workerIds: ['w2'] }], blocks: [] }
  ];
  const week = (back, frioOk, withPan) => {
    const res = [];
    if (withPan) res.push({ areaId: PAN, areaName: 'Panadería', boss: '', notEvaluated: false, total: 2, done: 2, blocks: [blk('limpieza', 'Check Limpieza', [ent('a', 'ok'), ent('b', 'ok')])] });
    res.push({ areaId: TF, areaName: 'Teja Food', boss: '', notEvaluated: false, total: 8, done: 8, blocks: [
      blk('trabajadores', 'Check Trabajadores', [ent('p1', 'ok', { w: 'w1', worker: 'Ana' }), ent('p2', 'ok', { w: 'w1', worker: 'Ana' }), ent('p1', 'ok', { w: 'w2', worker: 'Beto' }), ent('p2', frioOk ? 'ok' : 'nok', { w: 'w2', worker: 'Beto' })]),
      blk('limpieza', 'Check Limpieza (Cuarto Caliente)', [ent('a', 'ok'), ent('b', 'ok')]),
      blk('limpieza', 'Check Limpieza (Cuarto Frío)', [ent('a', 'ok'), ent('b', frioOk ? 'ok' : 'nok')]),
      blk('orden', 'Check Orden', [ent('a', 'ok')])] });
    const d = dayBack(back);
    return { id: 'a' + back, date: iso(d), ts: d.toISOString(), evaluator: 'M', areas: res };
  };
  const db = { version: 2, settings: { evaluator: 'M', store: '', goal: 90 }, params: [], bosses: [], areas,
    workers: [{ id: 'w1', name: 'Ana', role: '' }, { id: 'w2', name: 'Beto', role: '' }],
    audits: [week(0, false, true), week(7, true, true), week(14, true, false)], imported: [] };
  if (withImported) db.imported = [{ id: 'im1', areaId: PAN, areaName: 'Panadería', start: iso(dayBack(14)), week: 1, year: 2026, rows: [{ type: 'limpieza', sub: '', pct: 80 }] }];
  return db;
}
async function open(db) {
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(w) { w.localStorage.setItem('sc_data_v2', JSON.stringify(db)); } });
  const w = dom.window, d = w.document;
  w.addEventListener('error', e => errors.push('window error: ' + e.message)); w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
  w.console.error = (...a) => errors.push('console.error: ' + a.join(' '));
  scripts.forEach(code => { const s = d.createElement('script'); s.textContent = code; d.body.appendChild(s); });
  await tick(); w.location.hash = '#/resumen'; await tick(100);
  return { d, w };
}
const click = async (w, el) => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await tick(60); };
const rowOf = (d, name) => [...d.querySelectorAll('.hm tbody tr')].find(r => r.firstElementChild.textContent.replace(/[▸▾]/g, '').trim().startsWith(name));
const cells = tr => [...tr.querySelectorAll('td.hm-c')].map(c => c.textContent.replace(/\s+/g, ' ').trim());
const tab = (d, t) => d.querySelector(`[data-action="cmp-cat"][data-cat="${t}"]`);

(async () => {
  let { d, w } = await open(makeDB(false));
  check('hay tres pestañas: Trabajadores, Limpieza y Orden', d.querySelectorAll('[data-action="cmp-cat"]').length === 3);
  check('hay botones de 2, 3 y 4 semanas y 3 está activo', d.querySelectorAll('[data-action="cmp-weeks"]').length === 3 && d.querySelector('[data-action="cmp-weeks"].on').dataset.n === '3');
  check('ya no hay gráficos de líneas por área', !d.querySelector('.cmp-svg'));
  check('la tabla tiene una columna por semana (3) más la del área', d.querySelectorAll('.hm thead th').length === 4);

  await click(w, tab(d, 'limpieza'));
  const pan = rowOf(d, 'Panadería');
  check('Limpieza: Panadería sin auditoría la semana más antigua muestra "—"', cells(pan)[0] === '—');
  check('Limpieza: Panadería 100% en las semanas siguientes', cells(pan)[1].startsWith('100%') && cells(pan)[2].startsWith('100%'));
  check('celda sin dato lleva la clase "none"', pan.querySelector('td.hm-c').classList.contains('none'));
  const tf = rowOf(d, 'Teja Food');
  check('Limpieza: Teja Food es el promedio de sus sub-áreas (100, 100, 75)', cells(tf).map(c => c.split('%')[0]).join(',') === '100,100,75');
  check('la última semana de Teja Food está bajo la meta (amarillo) y marca baja ↓', tf.querySelectorAll('td.hm-c')[2].classList.contains('warn') && /↓/.test(cells(tf)[2]));
  check('el grupo se abre solo porque Cuarto Frío está bajo la meta', !!rowOf(d, 'Cuarto Frío') && !!rowOf(d, 'Cuarto Caliente'));
  check('Cuarto Frío: 100, 100, 50 y rojo en la última semana', cells(rowOf(d, 'Cuarto Frío')).map(c => c.split('%')[0]).join(',') === '100,100,50' && rowOf(d, 'Cuarto Frío').querySelectorAll('td.hm-c')[2].classList.contains('nok'));
  check('la fila total existe', !!d.querySelector('.hm tfoot .hm-total'));

  const attn = d.querySelector('.attn');
  check('"Requiere atención" lista Cuarto Frío (Limpieza) y no repite el área', !!attn && /Teja Food · Cuarto Frío/.test(attn.textContent) && !/Teja Food(?! ·)/.test(attn.querySelector('.attn-list').textContent.replace(/Teja Food · /g, '')));
  check('"Requiere atención" no lista Panadería (está en meta)', !/Panadería/.test(attn.textContent));

  await click(w, rowOf(d, 'Teja Food').querySelector('.hm-tgl'));
  check('al cerrar el grupo se esconden las sub-áreas', !rowOf(d, 'Cuarto Frío') && !rowOf(d, 'Cuarto Caliente'));
  check('con el grupo cerrado y una alerta, la fila del área muestra un punto', !!rowOf(d, 'Teja Food').querySelector('.hm-dot'));
  await click(w, rowOf(d, 'Teja Food').querySelector('.hm-tgl'));
  check('al abrir de nuevo vuelven las sub-áreas', !!rowOf(d, 'Cuarto Frío'));

  await click(w, tab(d, 'trabajadores'));
  check('Trabajadores: Teja Food 100, 100, 75 (un solo bloque por área)', cells(rowOf(d, 'Teja Food')).map(c => c.split('%')[0]).join(',') === '100,100,75');
  check('Trabajadores: se reparte por la sub-área del trabajador (Caliente 100, Frío 50)', cells(rowOf(d, 'Cuarto Caliente'))[2].startsWith('100%') && cells(rowOf(d, 'Cuarto Frío'))[2].startsWith('50%'));
  check('Trabajadores: Panadería no aparece (no tiene esa categoría)', !rowOf(d, 'Panadería'));

  await click(w, tab(d, 'orden'));
  check('Orden: Teja Food 100% sin sub-áreas, grupo cerrado sin flecha', !rowOf(d, 'Teja Food').querySelector('.hm-tgl') && cells(rowOf(d, 'Teja Food'))[2].startsWith('100%'));

  await click(w, d.querySelector('[data-action="cmp-weeks"][data-n="2"]'));
  check('con 2 semanas la tabla tiene 2 columnas de semana', d.querySelectorAll('.hm thead th').length === 3);
  await click(w, d.querySelector('[data-action="cmp-weeks"][data-n="4"]'));
  check('con 4 semanas la tabla tiene 4 columnas de semana', d.querySelectorAll('.hm thead th').length === 5);

  const chip = d.querySelector('.attn-chip'), chipCat = chip.dataset.cat;
  await click(w, chip);
  check('al tocar una alerta se va a su categoría y se abre el área', d.querySelector('[data-action="cmp-cat"].on').dataset.cat === chipCat && !!rowOf(d, 'Cuarto Frío'));

  const mid = d.querySelector('.mid-wide');
  check('categoría y tendencia están en un solo bloque', !!mid && mid.querySelectorAll('.bar-row').length === 3);

  ({ d, w } = await open(makeDB(true)));
  await click(w, tab(d, 'limpieza'));
  check('un informe Word importado llena la semana (Panadería 80%)', cells(rowOf(d, 'Panadería'))[0].startsWith('80%'));
  check('el 80% importado se pinta amarillo', rowOf(d, 'Panadería').querySelector('td.hm-c').classList.contains('warn'));

  const ok = makeDB(false); ok.audits = [ok.audits[0]]; ok.audits[0].areas.forEach(r => r.blocks.forEach(bk => bk.entries.forEach(e => { e.status = 'ok'; e.obs = ''; })));
  ({ d, w } = await open(ok));
  check('todo en meta: la franja lo dice en vez de mostrar alertas', !!d.querySelector('.attn.good') && !d.querySelector('.attn-chip'));

  const empty = makeDB(false); empty.audits = [];
  ({ d, w } = await open(empty));
  check('sin auditorías: no falla y avisa en la franja y la tabla', !!d.querySelector('.attn.none') && /Sin evaluaciones/.test(d.querySelector('.cmp').textContent));

  console.log('\n' + (errors.length ? 'ERRORES:\n' + errors.join('\n') : 'TODO OK — sin errores de consola'));
  process.exit(errors.length ? 1 : 0);
})().catch(e => { console.log('EXCEPCIÓN', e); process.exit(2); });
