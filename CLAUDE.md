# Viáticos por km — Proyecto Norte

Web app para que cada empleado que usa su auto particular cargue los recorridos de cada día y, cada 15 días o a fin de mes,
descargue un PDF de rendición con los km, que después sube a su solicitud en el Portal de Servicios de Humand.
**Apps Script (web app independiente) + Google Maps** (búsqueda y mapa) **+ OpenStreetMap/OpenRouteService** (km). No hay planilla.

## Contexto de negocio (no cambiar sin consultar)

- **Carga diaria, rendición por período** (27/11/2026): cada día se guarda solo en la cuenta del empleado. Cuando quiere,
  elige un período (desde–hasta) y descarga **un PDF de rendición** con un resumen por día y el detalle de cada salida.
  Los días quedan **sin rendir** o **rendidos**; un día rendido no se puede editar ni borrar, y el PDF se puede volver a bajar igual.
  Las rendiciones se ven en la pestaña **Rendiciones**, por mes y con el desglose de días, durante **un año** desde que se
  descargan; después se ocultan (no se borran: el PDF sigue en el Drive de la cuenta dueña).
- **Toda salida sale de la oficina y vuelve a la oficina** (Office Park, San Lorenzo Chico, Salta). El empleado solo carga las paradas.
- **Solo paradas en la provincia de Salta.** **Se respeta el orden cargado** (no se optimiza).
- Los km salen de la **ruta en auto más rápida de OpenStreetMap** (igual que openstreetmap.org) (OpenRouteService; sin key, de Google Maps), nunca los declara el empleado. El servidor recalcula todo antes de armar el PDF.
- El PDF muestra **solo km** (sin montos) e incluye el mapa de cada salida.
- **Se guardan los días de cada empleado** (un JSON por mail en el Drive de la cuenta dueña) y los PDF de rendición.
  Cada uno ve y gestiona solo lo suyo. El gerente valida en Humand; Administración paga con la tarifa vigente fuera del sistema.
- Se entra con la cuenta de Google de **proyectonorte.com.ar**; el nombre se precarga desde el directorio de Google Workspace.
- El link a la web app está en el Portal de Servicios de Humand. Se usa mayormente desde la compu.

## Documentación

- `docs/ESPECIFICACION.md`: especificación funcional y técnica (v2).
- `docs/PLAN.md`: plan por fases con checklist. **Actualizarlo a medida que se avanza.**
- `docs/SETUP.md`: pasos manuales (clasp, logo, deploy, Humand).
- `docs/PENDIENTES.md`: decisiones tomadas y abiertas. **No asumir: preguntar al usuario.**

## Stack y convenciones

- Apps Script runtime V8, JavaScript plano (sin TypeScript ni bundler). Desarrollo local con `clasp` (`rootDir: src`).
- Archivos: `Config.js` (constantes + `validarConfig()`), `Util.js`, `Rutas.js` (búsqueda + ruta + mapa), `Pdf.js`, `Datos.js` (días guardados y rendiciones), `WebApp.js`, `Tests.js`, `Index.html`.
- Nombres de funciones y variables en español, en camelCase. Las funciones privadas terminan en `_` (así no se exponen a `google.script.run`).
- Toda función pública de la web app empieza con `usuarioActual_()`. Toda función pública de editor (validación, tests) empieza con `exigirDueno_()`: la web app corre como la cuenta dueña y cualquier usuario del dominio podría invocar funciones públicas.
- Separar la lógica pura de las llamadas a Google (por ejemplo `filtrarResultadosSalta_`, `htmlPdf_`) para poder testearla sin cuota.
- En la pantalla, los datos se insertan con `textContent` (nunca `innerHTML` con datos). En el PDF, todo pasa por `escaparHtml_()`.
- Fechas en zona `America/Argentina/Buenos_Aires`. km con 1 decimal.
- Tests: funciones `test_*` en `src/Tests.js`, todas juntas con `correrTests()` desde el editor o con `clasp run`.
- Idioma de la interfaz: español rioplatense y simple.

## Comandos

```bash
clasp push            # subir código
clasp open            # abrir editor
clasp deploy -i <DEPLOYMENT_ID> -d "descripcion"   # actualizar la web app sin cambiar la URL
clasp logs            # ver logs
```
