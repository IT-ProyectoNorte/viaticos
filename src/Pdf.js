/**
 * Pdf.js — calcula los días y arma el PDF de rendición de un período: resumen por día y detalle de cada salida
 * con tramos, km y mapa.
 */

/**
 * Valida el día que manda el cliente y recalcula todas las rutas en el servidor.
 * @param {{fecha: string, salidas: {motivo: string, paradas: Object[]}[]}} dia
 * @param {string} email mail del usuario (sale de la sesión, nunca del cliente)
 * @param {{conMapa: boolean}=} opciones conMapa (default true) agrega el mapa de cada salida
 * @return {Object} día calculado
 */
function prepararDia_(dia, email, opciones) {
  var c = obtenerConfig_();
  dia = dia || {};
  var conMapa = !opciones || opciones.conMapa !== false;

  var fecha = fechaClave_(dia.fecha);
  if (!fecha) throw new Error('La fecha no es válida.');
  var hoy = hoyClave_();
  if (fecha > hoy) throw new Error('No se pueden cargar recorridos de días futuros.');
  if (diasEntre_(fecha, hoy) > c.diasAtrasPermitidos) {
    throw new Error('Solo se pueden cargar recorridos de los últimos ' + c.diasAtrasPermitidos + ' días.');
  }

  var salidas = Array.isArray(dia.salidas) ? dia.salidas : [];
  if (salidas.length === 0) throw new Error('Cargá al menos una salida.');
  if (salidas.length > c.maxSalidasPorDia) {
    throw new Error('Como máximo se pueden cargar ' + c.maxSalidasPorDia + ' salidas por día.');
  }

  var kmTotal = 0;
  var calculadas = salidas.map(function (s, i) {
    var ruta;
    try {
      ruta = calcularRuta_(s && s.paradas, { conMapa: conMapa });
    } catch (e) {
      throw new Error('Salida ' + (i + 1) + ': ' + e.message);
    }
    kmTotal += ruta.km;
    return {
      numero: i + 1,
      motivo: textoLimpio_(s.motivo, 200),
      km: ruta.km,
      duracionMin: ruta.duracionMin,
      paradas: ruta.paradas,
      legs: ruta.legs,
      linkMapa: ruta.linkMapa,
      motor: ruta.motor,
      polyline: ruta.polyline || '',
      mapaBase64: ruta.mapaBase64,
      mapaTipo: ruta.mapaTipo
    };
  });

  return {
    fecha: fecha,
    email: email,
    salidas: calculadas,
    kmTotal: redondear_(kmTotal, 1)
  };
}

/**
 * Arma la rendición de un período con los días guardados (ya calculados en el servidor al guardarlos).
 * Los mapas se dibujan con la ruta guardada de cada salida: no se vuelve a calcular la ruta.
 * @return {Object} rendición lista para htmlPdfRendicion_
 */
function prepararRendicion_(datos, dias, desde, hasta) {
  var c = obtenerConfig_();
  var oficina = { lat: c.oficina.lat, lng: c.oficina.lng };
  var kmTotal = 0;
  var salidas = 0;
  var detalle = dias.map(function (d) {
    kmTotal += d.kmTotal;
    salidas += d.salidas.length;
    return {
      fecha: d.fecha,
      kmTotal: d.kmTotal,
      salidas: d.salidas.map(function (s, i) {
        return {
          numero: i + 1, motivo: s.motivo, km: s.km, paradas: s.paradas, legs: s.legs, motor: s.motor,
          mapaBase64: mapaRutaBase64_(oficina, s.paradas, s.polyline || ''), mapaTipo: 'image/png'
        };
      })
    };
  });
  return {
    nombre: datos.nombre,
    email: datos.email,
    desde: desde,
    hasta: hasta,
    dias: detalle,
    cantidadSalidas: salidas,
    kmTotal: redondear_(kmTotal, 1),
    generado: Utilities.formatDate(new Date(), ZONA_HORARIA, 'dd/MM/yyyy HH:mm')
  };
}

/** Genera el PDF de la rendición y devuelve {nombreArchivo, bytes}. */
function generarPdfRendicion_(r) {
  var html = htmlPdfRendicion_(r, logoDataUri_());
  var nombreArchivo = nombreArchivoRendicion_(r);
  var pdf = Utilities.newBlob(html, 'text/html', 'rendicion.html').getAs('application/pdf').setName(nombreArchivo);
  return { nombreArchivo: nombreArchivo, bytes: pdf.getBytes() };
}

function nombreArchivoRendicion_(r) {
  return 'Rendicion_km_' + r.desde + '_a_' + r.hasta + '_' + r.email.split('@')[0] + '.pdf';
}

/** Logo publicado junto con la página de bienvenida (Cloudflare Pages). */
var LOGO_URL = 'https://viaticos.proyectonorte.com.ar/logo-proyecto-norte.png';

/**
 * Logo como data URI, o '' si no se puede leer.
 * Usa LOGO_FILE_ID (Drive) si está cargado; si no, el logo publicado en LOGO_URL (cacheado 6 h).
 */
function logoDataUri_() {
  var id = obtenerConfig_().logoFileId;
  if (id) {
    try {
      var blob = DriveApp.getFileById(id).getBlob();
      return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
    } catch (e) {
      console.error('Logo (Drive): ' + e.message);
    }
  }
  var cache = CacheService.getScriptCache();
  var guardado = cache.get('logo-pdf');
  if (guardado) return guardado;
  try {
    var resp = UrlFetchApp.fetch(LOGO_URL, { muteHttpExceptions: true });
    var tipo = String(resp.getHeaders()['Content-Type'] || resp.getHeaders()['content-type'] || '');
    if (resp.getResponseCode() !== 200 || tipo.indexOf('image/') !== 0) return '';
    var uri = 'data:' + tipo.split(';')[0] + ';base64,' + Utilities.base64Encode(resp.getContent());
    try { cache.put('logo-pdf', uri, CACHE_SEGUNDOS); } catch (e) { /* no crítico */ }
    return uri;
  } catch (e) {
    console.error('Logo (web): ' + e.message);
    return '';
  }
}

var DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** 'yyyy-MM-dd' → 'lunes 24/11/2026'. */
function fechaConDia_(clave) {
  var p = clave.split('-').map(Number);
  return DIAS_SEMANA[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()] + ' ' + fechaVisible_(clave);
}

/**
 * HTML del PDF de rendición (lógica pura: testeable sin Google).
 * Primero el resumen del período (un renglón por día) y después el detalle de cada día con sus salidas,
 * tramos y mapas. El conversor de Apps Script soporta CSS simple: tablas, bordes, colores, page-break.
 */
function htmlPdfRendicion_(r, logoUri) {
  var e = escaparHtml_;
  var oficina = CONFIG.oficina.nombre;
  var partes = [];

  // Estética Proyecto Norte. Solo CSS simple: el conversor de Apps Script no carga fuentes web ni filtros
  // y descarta los colores de fondo, así que todo se resuelve con texto oscuro y bordes.
  partes.push(
    '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
    '@page{size:A4;margin:14mm}' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#2a2a2a}' +
    'table{border-collapse:collapse;width:100%}' +
    '.cab td{vertical-align:middle;padding:0}' +
    '.cab .marca{font-size:13pt;letter-spacing:1px;color:#2a2a2a}' +
    '.cab .tit{text-align:right}' +
    '.k{font-size:7.5pt;letter-spacing:2px;text-transform:uppercase;color:#69727d}' +
    '.t{font-size:15pt;font-weight:bold;letter-spacing:1px;text-transform:uppercase;margin:2px 0}' +
    '.raya{border-top:3px solid #d7191f;margin:10px 0 14px}' +
    '.datos td{padding:4px 0;vertical-align:top;border-bottom:1px solid #f0f0f1}' +
    '.datos td.et{width:30%;font-size:7.5pt;letter-spacing:1.5px;text-transform:uppercase;color:#69727d;padding-top:6px}' +
    '.total{margin:16px 0 4px;padding:10px 16px;color:#2a2a2a;border:1px solid #dcdde0;border-left:6px solid #d7191f}' +
    '.total b{font-size:20pt;letter-spacing:.5px}' +
    'h1{font-size:12pt;letter-spacing:2px;text-transform:uppercase;margin:0 0 4px;padding-bottom:6px;border-bottom:3px solid #d7191f}' +
    'h1 span{float:right;letter-spacing:.5px}' +
    'h2{font-size:10.5pt;letter-spacing:2px;text-transform:uppercase;margin:0 0 8px;padding-left:8px;border-left:4px solid #d7191f}' +
    'h2 span{font-weight:normal;letter-spacing:.5px;text-transform:none;color:#69727d}' +
    '.tramos th{color:#2a2a2a;font-size:7.5pt;letter-spacing:1.5px;text-transform:uppercase;padding:6px;text-align:left;border-bottom:2px solid #2a2a2a}' +
    '.tramos td{border-bottom:1px solid #dcdde0;padding:6px;text-align:left;vertical-align:top}' +
    '.tramos td.km,.tramos th.km{text-align:right;white-space:nowrap}' +
    '.tramos tr.tot td{font-weight:bold;border-bottom:none;border-top:2px solid #2a2a2a}' +
    '.salida{margin-top:16px;page-break-inside:avoid}' +
    '.dia{page-break-before:always}' +
    '.mapa{margin-top:8px;width:100%;max-width:640px;border:1px solid #dcdde0}' +
    '.pie{margin-top:22px;color:#69727d;font-size:7.5pt;line-height:1.4;border-top:1px solid #dcdde0;padding-top:8px}' +
    '.pie b{color:#2a2a2a;letter-spacing:1px;text-transform:uppercase}' +
    '</style></head><body>'
  );

  // Encabezado: logo a color sobre blanco (como en proyectonorte.com.ar) y título a la derecha.
  partes.push('<table class="cab"><tr>' +
    '<td class="marca">' + (logoUri
      ? '<img src="' + logoUri + '" style="height:46px">'
      : 'PROYECTO <b>NORTE</b>') + '</td>' +
    '<td class="tit"><div class="k">Viáticos por km</div><div class="t">Rendición de recorridos</div>' +
    '<div class="k">en auto particular</div></td></tr></table><div class="raya"></div>');

  partes.push('<table class="datos">' +
    fila_('Empleado', '<b>' + e(r.nombre) + '</b>') +
    fila_('Mail', e(r.email)) +
    fila_('Período', 'del ' + e(fechaVisible_(r.desde)) + ' al ' + e(fechaVisible_(r.hasta))) +
    fila_('Días con recorridos', r.dias.length + ' (' + r.cantidadSalidas + (r.cantidadSalidas === 1 ? ' salida)' : ' salidas)')) +
    fila_('Salida y regreso', e(oficina)) +
    '</table>');

  partes.push('<div class="total"><div class="k">Total del período</div><b>' + e(formatoKm_(r.kmTotal)) + '</b></div>');

  // Resumen: un renglón por día
  var resumen = '<h2 style="margin-top:20px">Resumen por día</h2><table class="tramos">' +
    '<tr><th>Fecha</th><th>Salidas</th><th>Motivo / obra</th><th class="km">Km</th></tr>';
  r.dias.forEach(function (d) {
    var motivos = d.salidas.map(function (s) { return s.motivo; }).filter(String).join(' · ');
    resumen += '<tr><td>' + e(fechaConDia_(d.fecha)) + '</td><td>' + d.salidas.length + '</td><td>' + e(motivos) + '</td>' +
      '<td class="km">' + e(formatoKm_(d.kmTotal)) + '</td></tr>';
  });
  resumen += '<tr class="tot"><td>Total</td><td>' + r.cantidadSalidas + '</td><td></td>' +
    '<td class="km">' + e(formatoKm_(r.kmTotal)) + '</td></tr></table>';
  partes.push(resumen);

  // Detalle de cada día (cada día arranca en una hoja nueva)
  r.dias.forEach(function (d) {
    partes.push('<div class="dia"><h1>' + e(fechaConDia_(d.fecha)) + ' <span>' + e(formatoKm_(d.kmTotal)) + '</span></h1>');
    d.salidas.forEach(function (s) { partes.push(htmlSalidaPdf_(s, oficina)); });
    partes.push('</div>');
  });

  var conOsm = r.dias.some(function (d) { return d.salidas.some(function (s) { return s.motor === 'osm'; }); });
  partes.push('<div class="pie"><b>Proyecto Norte</b> · Office Park, San Lorenzo Chico, Salta<br>' +
    'Generado automáticamente el ' + e(r.generado) + ' por el sistema de Viáticos por km. ' +
    (conOsm
      ? 'Los kilómetros corresponden a la ruta en auto más rápida sobre el mapa de OpenStreetMap (calculada con ' +
        'OpenRouteService) desde la oficina, pasando por las paradas en el orden cargado por el empleado, y de regreso a la oficina. '
      : 'Los kilómetros corresponden a la ruta en auto de Google Maps desde la oficina, pasando por las paradas en el orden ' +
        'cargado por el empleado (y por los puntos de paso definidos por la empresa), y de regreso a la oficina. ') +
    'Los días de esta rendición quedan marcados como rendidos en el sistema. No se aceptan PDF modificados a mano.</div>');

  partes.push('</body></html>');
  return partes.join('');
}

/** Bloque de una salida: tramos, total y mapa. */
function htmlSalidaPdf_(s, oficina) {
  var e = escaparHtml_;
  var html = '<div class="salida"><h2>Salida ' + s.numero + (s.motivo ? ' <span>— ' + e(s.motivo) + '</span>' : '') + '</h2>';
  html += '<table class="tramos"><tr><th>#</th><th>Desde</th><th>Hasta</th><th class="km">Km</th></tr>';
  var puntos = [oficina].concat(s.paradas.map(etiquetaPuntoPdf_)).concat([oficina]);
  s.legs.forEach(function (l, i) {
    html += '<tr><td>' + (i + 1) + '</td><td>' + e(puntos[i]) + '</td><td>' + e(puntos[i + 1]) + '</td>' +
      '<td class="km">' + e(formatoKm_(l.km)) + '</td></tr>';
  });
  html += '<tr class="tot"><td></td><td></td><td>Total salida ' + s.numero + '</td>' +
    '<td class="km">' + e(formatoKm_(s.km)) + '</td></tr></table>';
  if (s.mapaBase64) {
    html += '<img class="mapa" src="data:' + (s.mapaTipo || 'image/png') + ';base64,' + s.mapaBase64 + '">';
  }
  return html + '</div>';
}

/** "Caseros 500, Salta" en vez de "Caseros 500 (Caseros 500, Salta)". */
function etiquetaPuntoPdf_(p) {
  if (!p.direccion || p.direccion === p.nombre) return p.nombre;
  if (p.direccion.indexOf(p.nombre) === 0) return p.direccion;
  return p.nombre + ' (' + p.direccion + ')';
}

function fila_(etiqueta, valorHtml) {
  return '<tr><td class="et">' + etiqueta + '</td><td>' + valorHtml + '</td></tr>';
}
