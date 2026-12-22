/* Pruebas de funciones puras de fecha y texto del informe semanal.
   Se ejecutan con dos zonas horarias (Chile tiene cambio de hora) para
   detectar errores de zona horaria o de horario de verano. */
const { execFileSync } = require('child_process');
const path = require('path');

if (process.env.INFORME_TZ_CHILD !== '1') {
  // Proceso hijo con TZ fijada antes de cargar el módulo.
  let fails = 0;
  for (const tz of ['America/Santiago', 'UTC']) {
    try {
      const out = execFileSync(process.execPath, [__filename], {
        env: { ...process.env, TZ: tz, INFORME_TZ_CHILD: '1' }, encoding: 'utf8'
      });
      process.stdout.write(out);
    } catch (e) { fails++; process.stdout.write(e.stdout || ''); }
  }
  process.exit(fails ? 1 : 0);
} else {
  const W = require(path.join(__dirname, '..', 'src', 'features', 'weekly-report.js'));
  let fails = 0, oks = 0;
  const check = (name, cond) => { if (cond) oks++; else { fails++; console.log('FALLA ' + name + ' [' + process.env.TZ + ']'); } };

  // Semana ISO
  check('2026-12-21 es semana 52 de 2026', JSON.stringify(W.isoWeek('2026-12-21')) === '{"year":2026,"week":52}');
  check('2027-01-01 (viernes) pertenece a semana 53 de 2026', JSON.stringify(W.isoWeek('2027-01-01')) === '{"year":2026,"week":53}');
  check('2026-01-01 (jueves) es semana 1 de 2026', JSON.stringify(W.isoWeek('2026-01-01')) === '{"year":2026,"week":1}');

  // Lunes de la semana, incluido domingo (día 0)
  check('lunes de 2026-12-21 es 2026-12-21', W.mondayOf('2026-12-21') === '2026-12-21');
  check('lunes de domingo 2026-12-27 es 2026-12-21', W.mondayOf('2026-12-27') === '2026-12-21');

  // Cambio de hora en Chile: primer domingo de septiembre (2026-09-06) y de abril (2026-04-05)
  check('addDays cruza cambio de hora de septiembre', W.addDays('2026-09-05', 1) === '2026-09-06' && W.addDays('2026-09-06', 1) === '2026-09-07');
  check('addDays cruza cambio de hora de abril', W.addDays('2026-04-04', 1) === '2026-04-05' && W.addDays('2026-04-05', 1) === '2026-04-06');
  check('mondayOf en semana de cambio de hora', W.mondayOf('2026-09-09') === '2026-09-07');
  check('iso ida y vuelta de parse', W.iso(W.parse('2026-03-29')) === '2026-03-29');
  check('isoWeek semana con cambio de hora', JSON.stringify(W.isoWeek('2026-04-05')) === '{"year":2026,"week":14}');

  // Texto de semanas y niveles
  check('words(1) = uno', W.words(1) === 'uno');
  check('words(21) = veintiuno', W.words(21) === 'veintiuno');
  check('words(35) = treinta y cinco', W.words(35) === 'treinta y cinco');
  check('levelOf 95 = Muy Satisfactorio', W.levelOf(95).key === 'muy');
  check('levelOf 70 = medio', W.levelOf(70).key === 'medio');
  check('levelOf 69 = insatisfactorio', W.levelOf(69).key === 'insat');
  check('levelOf null = null', W.levelOf(null) === null);

  console.log(`${fails ? 'FALLA' : 'OK'}  informe-fechas [${process.env.TZ}]: ${oks} OK, ${fails} con falla`);
  process.exit(fails ? 1 : 0);
}
