/* =====================================================================
   Sincronización con la nube
   ---------------------------------------------------------------------
   Reintento de auditorías pendientes (syncPending), descarga desde la
   nube (pullCloudAudits) y borrado del historial en la nube
   (wipeCloudHistory). Carga después de roles-catalogo.js y antes de
   app.js. Lo que vive en app.js entra por window.SCApp, de forma perezosa.
   ===================================================================== */
(() => {
'use strict';

const confirmBox = (...a) => window.SCApp.confirmBox(...a);
const formModal = (...a) => window.SCApp.formModal(...a);
const mergeResult = (...a) => window.SCApp.mergeResult(...a);
const render = (...a) => window.SCApp.render(...a);
const toast = (...a) => window.SCApp.toast(...a);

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
      const dirty = !l.cloudSyncedAt, newer = !l.cloudUpdatedAt || SCNormalize.ms(c.updatedAt) > SCNormalize.ms(l.cloudUpdatedAt);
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




window.SCSyncFns = Object.assign(window.SCSyncFns || {}, { syncPending, pullCloudAudits, wipeCloudHistory });
})();
