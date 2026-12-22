/* =====================================================================
   Exportar a CSV (se abre en Excel)
   ---------------------------------------------------------------------
   Usa punto y coma como separador (Excel en español) y agrega la marca
   de codificación para que las tildes se vean bien.
   ===================================================================== */
(function () {
  'use strict';

  /* Excel interpreta como fórmula una celda que empieza con = + - @ o tab/CR:
     se antepone una comilla simple para que quede como texto (inyección CSV). */
  const FORMULA_START = /^[=+\-@\t\r]/;

  function cell(value) {
    let text = String(value == null ? '' : value);
    if (FORMULA_START.test(text)) text = "'" + text;
    return /[";\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function build(headers, rows) {
    return '\uFEFF' + [headers, ...rows].map(row => row.map(cell).join(';')).join('\r\n');
  }

  function saveCsv(name, text) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    download(name, url);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  if (typeof window !== 'undefined') window.SCExport = { cell, build, saveCsv };
  if (typeof module !== 'undefined' && module.exports) module.exports = { cell, build };
})();
