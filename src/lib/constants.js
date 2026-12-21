/* =====================================================================
   Constantes de la interfaz
   ===================================================================== */

const CAT_LABEL = { trabajadores: 'Trabajadores', limpieza: 'Limpieza', orden: 'Orden' };
const MAX_PHOTOS = 3;
const STATUS_LABEL = { pending: 'Pendiente', review: 'En revisión', done: 'Completado' };
const COLORS = ['#f0b429', '#a779f5', '#2fd4a4', '#4c8dff', '#f0646d', '#38bdf8', '#fb923c'];
const ICONS = [
  '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1-3 4-3 7h3v11"/>',
  '<path d="M4 9l1-5h14l1 5M4 9v11h16V9M4 9a3 3 0 0 0 5.3 1.9 3 3 0 0 0 5.4 0A3 3 0 0 0 20 9M10 20v-5h4v5"/>',
  '<path d="M6 7h12l1 13H5L6 7zM9 7a3 3 0 0 1 6 0"/>',
  '<path d="M3 9l9-6 9 6v11H3V9zM9 20v-6h6v6"/>',
  '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8"/>'
];
// Bloques de Orden de la configuración (limpieza y orden). Lo usan Configuración y los eventos.
const BLOCK_TYPES = [['limpieza', 'Limpieza'], ['orden', 'Orden']];
