# Decisiones

Claude: si una decisión no está respondida, **preguntar**; no asumir.

## Respondidas

| # | Decisión | Respuesta |
|---|---|---|
| 1 | Oficina (salida y vuelta) | Office Park, San Lorenzo Chico, Salta · `-24.7979909, -65.4723851` |
| 2 | Google Workspace | Sí, `proyectonorte.com.ar` |
| 3 | Buscador de paradas | Escribir y elegir (Geocoder de Apps Script, sin costo), solo en la provincia de Salta |
| 4 | Orden de las paradas | El que carga el empleado |
| 5 | Frecuencia | Carga diaria y PDF de rendición por período que elige el empleado (desde–hasta, por defecto todo lo sin rendir). 27/11/2026: reemplaza al PDF por día |
| 6 | Contenido del PDF | Solo km (sin tarifa ni monto), con mapa por salida |
| 7 | Registro | 27/11/2026: se guardan los días de cada empleado "en su cuenta" (JSON por mail en el Drive de `it@`) y los PDF de rendición. En el navegador queda solo lo que se está cargando hasta que se guarda (se guarda solo). Cada uno ve solo lo suyo |
| 8 | Identificación del empleado | Cuenta de Google del dominio (ya obligatoria). Nombre precargado desde el directorio de Google Workspace; si no se puede leer, lo escribe una vez y queda en su cuenta |
| 9 | Dispositivo | Mayormente compu: solo descarga directa, sin mail |
| 10 | Acceso | Link desde el Portal de Servicios de Humand |
| 11 | Cuenta dueña del script | `it@proyectonorte.com.ar` |
| 13 | Elegir parada en un mapa | Sí, con el mapa de Google (Maps JavaScript API con key de Google Cloud y facturación). Ver SETUP §2b |
| 14 | Desvío de La Arbolada a la rotonda de San Luis | La vuelta desde La Arbolada (radio de 1,5 km) se fuerza por la colectora oeste con un punto de paso a la altura de Golohouse (`CONFIG.puntosDePaso`). Ida y vuelta pasa de 18,9 a 12,9 km (versión 4, 25/11/2026) |
| 15 | Motor de km | Waze no se puede usar (no tiene servicio para terceros). Se prueba **OpenStreetMap con ruta más corta** (OpenRouteService), que coincidió con Waze: La Cercanía → oficina 1,6 km (Google 2,8) y La Arbolada → oficina 6,4 km sin punto de paso (25/11/2026). Pendiente de probar con la key |
| 16 | Días rendidos | Bloqueados: no se editan ni se borran ni entran en otra rendición. El PDF de cada rendición se puede volver a descargar (el mismo archivo) |
| 17 | Rendiciones descargadas | Pestaña propia "Rendiciones", agrupadas por el mes en que termina el período, con desglose de días. Se ven un año desde la descarga; después se ocultan pero el PDF queda en el Drive de `it@` (30/11/2026) |
| 12 | Forma de subir el código | A mano en el editor de Apps Script (24/11/2026). `clasp login` mostró un redirect a `localhoost` (con doble "o") que no se pudo explicar, así que no se autorizó |

## Abiertas

| # | Decisión | Default propuesto | Respuesta |
|---|---|---|---|
| B | Logo para el PDF | Pedir el archivo (PNG o JPG) | |
| C | ¿El link se abre en una pestaña nueva o dentro de Humand (iframe)? | Pestaña nueva. Dentro de un iframe, Google bloquea el inicio de sesión | |
| D | ¿Peajes o estacionamiento? | No (fuera de alcance) | |
| E | ¿Quién crea y administra la key del mapa y la facturación en Google Cloud? | IT, con la cuenta `it@` (SETUP §2b) | |
