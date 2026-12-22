# Despliegue y pruebas

## Cómo se publica
- Cloudflare publica la carpeta `src/` tal cual, **sin paso de build** (`wrangler.jsonc`).
- Producción es `main`. Las pruebas se hacen en `desarrollo` (que apunta a la base de pruebas).
- Los cambios entran a `desarrollo` por PR; `main` solo se actualiza cuando Gabriel lo pide.

## Configuración de Supabase (`src/supabaseClient.js`)
- Este archivo **sigue versionado a propósito**: como no hay build, Cloudflare necesita que esté en el repo para que la app funcione.
- `.gitignore` lo lista, pero eso no tiene efecto sobre un archivo que ya está en git. Por eso no se debe usar la regla para "ocultarlo".
- La clave `anon` es pública por diseño. La seguridad real está en las políticas RLS de Supabase (ver `docs/esquema-supabase.md`). Nunca subir la clave `service_role`.
- Para una copia nueva, usar `src/supabaseClient.example.js` como plantilla y completar URL y clave anon.
- Si algún día se agrega un paso de build, se puede sacar de git y leer la configuración desde variables de entorno.

## Base de datos
- `docs/schema.sql` es el esquema completo y se puede ejecutar en una base nueva.
- `docs/migraciones/001` a `006` son los cambios incrementales para bases existentes. Son idempotentes.
- `npm run test:schema` (en `tests/`) aplica `schema.sql` y las migraciones sobre PGlite y comprueba permisos RLS. Si se cambia el esquema, esta prueba debe seguir en verde.

## Pruebas
```
cd tests
npm install
npm test          # flujos de la app (jsdom), normalización, CSV y fechas del informe
npm run test:schema
```
- `npm test` no requiere conexión a Supabase.
- La prueba de importación omite el caso si faltan los archivos de ejemplo en `tests/fixtures/` (están excluidos de git por la regla `*.json`).

## Exportaciones CSV e informes
- `src/features/csv.js`: `cell()` neutraliza fórmulas (celdas que empiezan con `=`, `+`, `-`, `@`, tab o retorno de carro) anteponiendo una comilla simple. Probado en `tests/csv.test.js`.
- `src/features/weekly-report.js`: las funciones de fecha (`isoWeek`, `mondayOf`, `addDays`) se prueban en `tests/informe-fechas.test.js` con zona horaria de Chile y UTC, incluyendo los cambios de hora de abril y septiembre.
- Si se cambia `model.js`, correr `npm test` antes de publicar: esas pruebas detectan cambios que rompan exportaciones.
