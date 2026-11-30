# Especificación — Viáticos por km (v3, 27/11/2026)

> **Cambio (27/11/2026):** los días se guardan en la cuenta de cada empleado y el PDF pasa a ser una **rendición por
> período** (desde–hasta) con resumen y detalle por día. Los días quedan sin rendir o rendidos (bloqueados).

> **Cambio de alcance (24/11/2026):** se dejó de lado el esquema de períodos quincenales, cierre automático,
> planilla de registro, tarifas y mails. Ahora el sistema solo calcula los km del día y entrega un PDF.
> El control y el pago quedan en Humand.

## 1. Actores

| Actor | Qué hace | Dónde |
|---|---|---|
| Empleado | Carga las salidas de cada día; cada 15 días o a fin de mes descarga el PDF de rendición y lo sube a su solicitud | Web app (link desde el Portal de Servicios de Humand) + Humand |
| Gerente | Valida la solicitud con el PDF adjunto | Humand (fuera de este sistema) |
| Administración | Calcula el pago con la tarifa vigente a partir de los km del PDF | Fuera de este sistema |

## 2. Flujo

```
Portal de Servicios (Humand) ──link──→ Web app (Apps Script)
                                        1. Nombre (precargado) y fecha
                                        2. Por cada salida: paradas en orden → "Calcular km" → km + mapa
                                        3. Con todas las salidas calculadas, el día se guarda solo en su cuenta
                                           (el servidor recalcula las rutas)
                                        4. "Mis días": elige el período → "Descargar PDF de rendición"
                                           → los días del PDF quedan rendidos
Empleado sube el PDF a su solicitud ←───┘
Gerente valida en Humand
```

## 3. Reglas

- **Toda salida arranca y termina en la oficina**: Office Park, San Lorenzo Chico, Salta (`-24.7979909, -65.4723851`).
- **Solo paradas en la provincia de Salta.** El buscador descarta resultados de otras provincias y el servidor rechaza coordenadas fuera del rectángulo de Salta.
- **Se respeta el orden en que el empleado cargó las paradas** (no se optimiza).
- Los km salen de la **ruta en auto más rápida sobre OpenStreetMap** (igual que openstreetmap.org) (OpenRouteService, `ORS_API_KEY`). Sin esa key, de la ruta en auto de Google Maps. El empleado no los declara.
- **Puntos de paso de la empresa** (solo con Google Maps) (`CONFIG.puntosDePaso`): corrigen desvíos que Google toma por defecto. Hoy hay uno: al salir de La Arbolada (radio 1,5 km) hacia un punto más al norte, la ruta va por la colectora oeste en vez de bajar a la rotonda de San Luis. No suman paradas ni filas al PDF.
- Hasta 8 salidas por día, de hasta 10 paradas cada una. Un día por fecha.
- **Un PDF de rendición por período** (desde–hasta, por defecto todo lo sin rendir), con hasta 31 días con recorridos.
- El PDF muestra **solo km**, sin montos.
- **Se guardan los días de cada empleado** y los PDF de rendición (ver §4b). Además queda una línea por rendición en los registros de ejecución de Apps Script.
- **Un día rendido no se puede editar ni borrar**, ni entra en otra rendición. Su PDF se puede volver a bajar durante un año.
- La fecha de un día no puede ser futura ni de más de 31 días atrás (para cargarlo o editarlo).
- El servidor **recalcula las rutas al guardar cada día**: nunca usa km enviados por el navegador. El PDF usa esos km y la ruta guardada para el mapa.

## 4. Web app

Deploy: **Ejecutar como: Yo (cuenta dueña)** y **Acceso: cualquier usuario de proyectonorte.com.ar**.
El mail del empleado sale de `Session.getActiveUser()` y no se puede cambiar. Si no es del dominio, se rechaza.

Pantalla única:
1. **Nombre y apellido**: precargado desde el directorio de Google Workspace (People API). Si no se puede leer, lo escribe una vez. Se guarda en su cuenta.
2. **Fecha**: hoy por defecto (vacía si hoy ya está guardado). Si elige una fecha que ya tiene guardada, se ofrece abrirla.
3. **Salidas** (tarjeta por salida):
   - Motivo u obra (opcional).
   - Origen y destino fijos = Oficina (no editables).
   - Buscador: escribe una dirección o lugar → **Buscar** → elige entre las coincidencias de Salta. Las coincidencias aproximadas se marcan como tales.
   - **📍 Elegir en el mapa**: abre un mapa de Google (Maps JavaScript API, `MAPS_API_KEY`) centrado en la oficina y
     limitado a Salta, con la oficina y las paradas ya cargadas marcadas. El empleado hace clic en el lugar, el servidor
     (`lugarEnPunto`) confirma que sea de Salta con `reverseGeocode` y trae la dirección, el empleado puede cambiar el nombre
     y la agrega. Sin key, el botón no se muestra.
   - También acepta **un link de Google Maps** (largo o corto de "Compartir → Copiar vínculo", `maps.app.goo.gl/...`) o **coordenadas** (`-24.79, -65.41`). Un link de recorrido (`/maps/dir/`) se rechaza porque tiene varios puntos.
   - **Lugares más concurridos**: lugares con nombre que define la empresa en `CONFIG.lugaresEmpresa` (los ven todos).
   - **Mis lugares**: con ☆ en una parada, el empleado la guarda con el nombre que quiera (hasta 30, en su navegador,
     `vk-mis-lugares-v1`); la parada toma ese nombre. Se borran con la ✕ del botón.
   - Chips de "Usados hace poco" (los últimos 12 lugares, guardados en el navegador), sin repetir los que ya tienen nombre.
   - Paradas ordenables (↑ ↓) y quitables (✕).
   - **Calcular km** → muestra km, minutos estimados, mapa y link a Google Maps. Si se cambian las paradas, hay que recalcular.
4. **+ Agregar otra salida**.
5. Barra inferior: total del día, estado ("Guardado en tu cuenta", "Sin guardar", error) y **Guardar día**. El día se guarda solo
   1,5 s después del último cambio, si todas las salidas tienen los km calculados.
6. La pantalla tiene tres pestañas: **Cargar día** (todo lo anterior, con la barra de abajo), **Mis días** (con la cantidad de
   días sin rendir) y **Rendiciones**; se recuerda la última pestaña usada. **Mis días**: días sin rendir (Editar, ✕ borrar)
   con el total y bloque **Rendir** con desde–hasta y "Descargar PDF de rendición" (pide confirmación: los días quedan rendidos).
7. **Rendiciones** (30/11/2026): las rendiciones descargadas agrupadas por mes (el mes en que termina el período, el más
   nuevo arriba, con cantidad y km del mes). Cada una muestra período, días, fecha de descarga, hasta cuándo se ve, km y el
   botón PDF (vuelve a bajar el mismo archivo); al tocarla se despliega el desglose por día (fecha, salidas, motivos, km).
   Se ven durante `vigenciaRendicionMeses` (12) desde que se descargaron; después se ocultan ellas y sus días, y ya no se
   pueden bajar desde la web app. No se borra nada: el PDF sigue en la carpeta de datos.

Lo que se está cargando también queda en el navegador (`vk-borrador-v1`, con los km pero sin mapa) hasta que se guarda:
si se cierra la pestaña, al volver sigue ahí. Los mapas se ven de nuevo con "Ver el mapa".

## 4b. Días guardados (`Datos.js`)

- Un archivo `viaticos-{mail}.json` por empleado en la carpeta **"Viáticos km — datos (no tocar)"** del Drive de `it@`
  (se crea sola; su id queda en la propiedad `DATOS_CARPETA_ID` y el de cada archivo en `DATOS_ARCHIVO:{mail}`).
- Contenido: nombre, días (salidas con paradas, km, tramos y la ruta acortada para el mapa; número de rendición si está rendido)
  y rendiciones (número, período, fechas, km, id del PDF guardado en la misma carpeta).
- El mail sale siempre de la sesión: nadie puede leer ni escribir los días de otro desde la web app.
- Lectura y escritura con `LockService` para que dos pestañas no se pisen. La rendición arma el PDF fuera del candado y
  después confirma que los días no hayan cambiado.
- Al rendir, a esos días se les borra la ruta (el mapa ya quedó en el PDF) para que el archivo no crezca.

## 5. Cálculo de ruta (`Rutas.js`)

- `Maps.newDirectionFinder()`: origen y destino = oficina, waypoints = paradas como `lat,lng`, modo `DRIVING`, `optimizeWaypoints=false`, región `ar`, idioma `es`.
- **Con `ORS_API_KEY` (OpenStreetMap):** `consultarOrs_` pide a OpenRouteService (`driving-car`, `preference: fastest`; la "más corta" metía el auto por calles internas) la ruta oficina → paradas → oficina; `leerRespuestaOrs_` (lógica pura) arma km y un tramo por parada. La foto del mapa sigue siendo de Google Static Maps con esa ruta (la polyline se simplifica con `acortarPolyline_` si es larga). No hay link a la ruta: OpenStreetMap no tiene uno público con varias paradas.
- Puntos de paso (`armarPuntosRuta_`, lógica pura): se agregan como waypoints y después `unirTramosDePaso_` une los dos tramos que Google parte en el punto de paso, así queda un tramo por parada. El link a Google Maps incluye los puntos de paso para mostrar la misma ruta.
- km = suma de `legs[].distance.value` / 1000, redondeado a 1 decimal. Total del día = suma de los km de cada salida.
- Mapa: `Maps.newStaticMap()` de 640×400 con la polyline y los marcadores (O = oficina, 1..9 = paradas, X = parada 10). Si la polyline es demasiado larga para la URL, se dibujan rectas entre las paradas.
- Cache (`CacheService`, 6 h) de rutas, mapas y búsquedas, para no gastar cuota.
- Buscador: `Maps.newGeocoder()` con `setBounds` sobre Salta. Si el texto no dice "Salta", se agrega ", Salta, Argentina". Se filtra por `administrative_area_level_1 = Salta`.
- Links de Google Maps (`leerUbicacionDeTexto_`, lógica pura): prioridad pin del lugar (`!3d…!4d…`) → `?q=lat,lng` →
  nombre del lugar (`/maps/place/Nombre`, se busca por texto) → `?q=texto` → centro del mapa (`@lat,lng`).
  Los links cortos se resuelven con `UrlFetchApp` siguiendo redirecciones solo a dominios de Google.
  Con coordenadas, `reverseGeocode` confirma que el punto es de la provincia de Salta y trae la dirección.
- **Cuotas**: el servicio Maps de Apps Script tiene un límite diario de consultas según el tipo de cuenta (verificar el vigente en la documentación de cuotas de Apps Script). Cada búsqueda nueva y cada ruta nueva consume una consulta. Los resultados que salen de la cache no consumen.

## 6. PDF de rendición (`Pdf.js`)

Se genera con HTML convertido a PDF (`Utilities.newBlob(html).getAs('application/pdf')`), se guarda en la carpeta de datos y se
devuelve al navegador en base64 para descargarlo. Nombre: `Rendicion_km_{desde}_a_{hasta}_{usuario}.pdf`.

Contenido:
- Encabezado con el logo de Proyecto Norte a color (de `LOGO_FILE_ID` si está cargado; si no, de `https://viaticos.proyectonorte.com.ar/logo-proyecto-norte.png`) y "RENDICIÓN DE RECORRIDOS", con línea roja.
- Estética: carbón y rojo, títulos en mayúsculas, Arial. Sin colores de fondo: el conversor de Apps Script los descarta.
- Empleado, mail, período, días con recorridos y salidas, y oficina de salida y regreso.
- **Total del período en km**, destacado.
- Resumen: un renglón por día (fecha con día de la semana, salidas, motivos, km) y total.
- Detalle: cada día en una hoja nueva; por salida, motivo, tabla de tramos (Desde → Hasta → km), total y mapa.
- Pie: fecha y hora de generación y aclaración de cómo se calcularon los km.

## 7. Seguridad

- Toda función pública de la web app valida que el usuario sea del dominio (`usuarioActual_()`).
- Las funciones de editor (`validarConfig`, tests) exigen la cuenta dueña (`exigirDueno_()`).
- Todo texto del usuario se escapa antes de entrar al PDF y en la pantalla se inserta con `textContent`.
- Permisos del script: `userinfo.email`, `drive.readonly` (leer el logo, los días y los PDF), `drive.file` (crear y
  actualizar solo los archivos que crea el propio script), `directory.readonly` (nombre del empleado) y
  `script.external_request` (OpenRouteService y links cortos de Google Maps). Servicios avanzados: Drive v3 y People v1.

## 8. Limitaciones conocidas

- El PDF de cada rendición queda guardado en el Drive de `it@`: ante una duda se puede comparar con el que se subió a Humand.
- Un mismo día no puede entrar en dos rendiciones. Igual, la duplicación entre solicitudes se controla en Humand.
- "Mis lugares" y "Usados hace poco" siguen en el navegador (no viajan con la cuenta).
- Si se abre desde la app de Humand en el celular, la descarga puede estar bloqueada. Se pensó para la compu.

## 9. Fuera de alcance

- Montos y tarifas, cierres automáticos y mails.
- Integración por API con Humand.
- Peajes y estacionamiento.
