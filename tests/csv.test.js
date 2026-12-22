/* Pruebas de src/features/csv.js: escapado y protección contra inyección de fórmulas. */
const { cell, build } = require('../src/features/csv.js');
let fails = 0, oks = 0;
function check(name, cond) { if (cond) oks++; else { fails++; console.log('FALLA ' + name); } }

check('texto simple sin cambios', cell('Pasillo 3') === 'Pasillo 3');
check('número se convierte a texto', cell(42) === '42');
check('nulo es vacío', cell(null) === '' && cell(undefined) === '');
check('punto y coma se entrecomilla', cell('a;b') === '"a;b"');
check('comillas se duplican', cell('dijo "hola"') === '"dijo ""hola"""');
check('salto de línea se entrecomilla', cell('línea 1\nlínea 2') === '"línea 1\nlínea 2"');
check('fórmula con = se neutraliza', cell('=1+1') === "'=1+1");
check('+ se neutraliza', cell('+5') === "'+5");
check('- se neutraliza', cell('-cmd') === "'-cmd");
check('@ se neutraliza', cell('@SUM(A1)') === "'@SUM(A1)");
check('tab inicial se neutraliza', cell('\tx').startsWith("'"));
check('texto que contiene = pero no empieza con él no cambia', cell('ok=1') === 'ok=1');
check('fórmula con separador queda entre comillas y neutralizada', cell('=A1;B1') === "\"'=A1;B1\"");

const csv = build(['Nombre', 'Obs'], [['=2+2', 'bien'], ['Ana', 'ok']]);
check('build agrega BOM y separa con ;', csv.startsWith('\uFEFF') && csv.includes('Nombre;Obs\r\n'));
check('build neutraliza fórmulas en filas', csv.includes("'=2+2;bien") && !csv.includes('\r\n=2+2'));

console.log(`${fails ? 'FALLA' : 'OK'}  csv: ${oks} OK, ${fails} con falla`);
process.exit(fails ? 1 : 0);
