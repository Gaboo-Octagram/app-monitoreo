/* =====================================================================
   Normalización de datos de la capa de datos (funciones puras)
   ---------------------------------------------------------------------
   Reglas que cumplen los proveedores (localStorage y Supabase):

   - Fechas de auditoría (día): 'YYYY-MM-DD'. Acepta también fechas ISO
     con hora y devuelve solo el día. Si no es válida, devuelve null.
   - Marcas de tiempo (updated_at, etc.): se comparan como número de
     milisegundos con ms(). NUNCA comparar como texto: 'Z' y '+00:00',
     o con y sin fracción de segundo, ordenan mal.
   - IDs: texto sin espacios y en minúscula; vacío o nulo → null.
   - Errores: siempre un Error con err.code, uno de:
     'auth' | 'permission' | 'network' | 'schema' | 'quota' | 'storage' | 'unknown'.

   Se usa en el navegador (window.SCNormalize) y en las pruebas de Node
   (module.exports).
   ===================================================================== */
(function () {
  'use strict';

  const N = {
    /* 'YYYY-MM-DD' o null. */
    day(v) {
      if (v instanceof Date) {
        if (isNaN(v)) return null;
        const p = n => String(n).padStart(2, '0');
        return v.getFullYear() + '-' + p(v.getMonth() + 1) + '-' + p(v.getDate());
      }
      if (v == null) return null;
      const m = String(v).trim().match(/^(\d{4}-\d{2}-\d{2})/);
      return m ? m[1] : null;
    },

    /* Milisegundos desde epoch; 0 si no hay una fecha válida. */
    ms(v) {
      if (v == null || v === '') return 0;
      const t = v instanceof Date ? v.getTime() : Date.parse(String(v).trim());
      return Number.isFinite(t) ? t : 0;
    },

    /* ID como texto normalizado, o null. */
    id(v) {
      if (v == null) return null;
      const s = String(v).trim().toLowerCase();
      return s === '' ? null : s;
    },

    /* Clasifica un error técnico (texto o Error) en un código estable. */
    errorKind(e) {
      const code = e && e.code;
      if (code === 'quota') return 'quota';
      if (code === 'storage') return 'storage';
      if (e && e.name === 'QuotaExceededError') return 'quota';
      const raw = String((e && (e.message || e.details || e.hint)) || e || '');
      if (/QuotaExceeded|quota/i.test(raw)) return 'quota';
      if (/JWT expired|invalid jwt|jwt malformed|expected 3 parts in jwt|not authenticated|invalid claim/i.test(raw)) return 'auth';
      if (/permission denied|row-level security|violates row-level|insufficient privilege/i.test(raw)) return 'permission';
      if (/failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(raw)) return 'network';
      if (/does not exist|schema cache|could not find the table/i.test(raw)) return 'schema';
      return 'unknown';
    }
  };

  if (typeof window !== 'undefined') window.SCNormalize = N;
  if (typeof module !== 'undefined' && module.exports) module.exports = N;
})();
