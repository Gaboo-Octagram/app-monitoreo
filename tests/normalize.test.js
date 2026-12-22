/* Pruebas de src/data/normalize.js (funciones puras, sin navegador). */
const N = require('../src/data/normalize.js');
let fails = 0, oks = 0;
function check(name, cond) { if (cond) oks++; else { fails++; console.log('FALLA ' + name); } }

// Días
check('day: fecha simple', N.day('2026-12-11') === '2026-12-11');
check('day: ISO con hora UTC', N.day('2026-12-11T00:00:00+00:00') === '2026-12-11');
check('day: ISO con Z', N.day('2026-12-11T23:30:00Z') === '2026-12-11');
check('day: vacío -> null', N.day(null) === null && N.day('') === null);
check('day: basura -> null', N.day('no es fecha') === null);
check('day: Date local', N.day(new Date(2026, 11, 11, 10)) === '2026-12-11');

// Marcas de tiempo: comparar como número, no como texto
const a = '2026-12-11T10:00:00Z', b = '2026-12-11T10:00:00.000+00:00';
check('ms: mismo instante con formatos distintos', N.ms(a) === N.ms(b));
check('ms: fracción de segundo es posterior', N.ms('2026-12-11T10:00:00.5Z') > N.ms(a));
check('texto: sí ordena mal ese caso (por eso no se compara como texto)', '2026-12-11T10:00:00.5Z' < a);
check('ms: vacío o basura -> 0', N.ms(null) === 0 && N.ms('') === 0 && N.ms('basura') === 0);

// IDs
check('id: recorta y pasa a minúscula', N.id(' ABC-123 ') === 'abc-123');
check('id: vacío/nulo -> null', N.id('') === null && N.id(undefined) === null && N.id(null) === null);

// Errores
check('error: sesión caducada', N.errorKind('JWT expired') === 'auth');
check('error: RLS', N.errorKind('new row violates row-level security policy for table "profiles"') === 'permission');
check('error: red', N.errorKind('TypeError: Failed to fetch') === 'network');
check('error: falta tabla', N.errorKind('Could not find the table public.audits') === 'schema');
check('error: cuota (por nombre)', N.errorKind({ name: 'QuotaExceededError', message: 'x' }) === 'quota');
check('error: cuota (código)', N.errorKind({ code: 'quota' }) === 'quota');
check('error: desconocido', N.errorKind('algo raro') === 'unknown');

console.log(`${fails ? 'FALLA' : 'OK'}  normalize: ${oks} OK, ${fails} con falla`);
process.exit(fails ? 1 : 0);
