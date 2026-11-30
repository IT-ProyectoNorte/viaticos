/**
 * WebApp.js — entrada de la web app y funciones que llama la pantalla con google.script.run.
 * Toda función pública de acá valida al usuario con usuarioActual_(): cada empleado lee y escribe solo sus datos.
 */

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Viáticos por km — Proyecto Norte')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Datos para arrancar la pantalla, con los días guardados del empleado. */
function iniciar() {
  var email = usuarioActual_();
  var c = obtenerConfig_();
  var datos = leerDatos_(email);
  if (!datos.nombre) {
    // La primera vez, el nombre sale del directorio de Google Workspace (si se puede leer).
    var nombre = nombreDelDirectorio_(email);
    if (nombre) datos = modificarDatos_(email, function (d) { d.nombre = d.nombre || nombre; return d; });
  }
  return {
    email: email,
    hoy: hoyClave_(),
    oficina: c.oficina.nombre,
    oficinaLat: c.oficina.lat,
    oficinaLng: c.oficina.lng,
    limitesSalta: c.limitesSalta,
    mapsApiKey: c.mapsApiKey,
    maxParadas: c.maxParadas,
    maxSalidas: c.maxSalidasPorDia,
    diasAtras: c.diasAtrasPermitidos,
    maxDiasPorRendicion: c.maxDiasPorRendicion,
    vigenciaRendicionMeses: c.vigenciaRendicionMeses,
    lugaresEmpresa: c.lugaresEmpresa,
    maxMisLugares: c.maxMisLugares,
    resumen: resumenDatos_(datos)
  };
}

/** Lugar a partir del clic en el mapa: confirma que sea de Salta y trae la dirección. */
function lugarEnPunto(lat, lng) {
  usuarioActual_();
  return lugarDesdeCoordenadas_({ lat: aNumero_(lat), lng: aNumero_(lng), nombre: '' })[0];
}

/** Busca lugares en Salta. */
function buscarLugares(texto) {
  usuarioActual_();
  return buscarLugares_(texto);
}

/** Calcula una salida para mostrar en pantalla (km, tramos, mapa). */
function calcularSalida(paradas) {
  usuarioActual_();
  var r = calcularRuta_(paradas, { conMapa: true });
  return {
    km: r.km,
    duracionMin: r.duracionMin,
    legs: r.legs,
    linkMapa: r.linkMapa,
    mapaBase64: r.mapaBase64,
    mapaTipo: r.mapaTipo
  };
}

/** Guarda el nombre y apellido del empleado. */
function guardarNombre(nombre) {
  var email = usuarioActual_();
  nombre = textoLimpio_(nombre, 80);
  if (nombre.length < 3) throw new Error('Escribí tu nombre y apellido.');
  return resumenDatos_(modificarDatos_(email, function (d) { d.nombre = nombre; return d; }));
}

/**
 * Guarda un día. El servidor recalcula todas las rutas: nunca usa km enviados por el navegador.
 * fechaAnterior: la fecha con la que estaba guardado, si el empleado le cambió la fecha al editarlo.
 */
function guardarDia(dia, fechaAnterior) {
  var email = usuarioActual_();
  var preparado = prepararDia_(dia, email, { conMapa: false });
  var guardado = diaParaGuardar_(preparado, new Date().toISOString());
  var anterior = fechaClave_(fechaAnterior);
  var datos = modificarDatos_(email, function (d) { return guardarDiaEnDatos_(d, guardado, anterior); });
  return { fecha: guardado.fecha, kmTotal: guardado.kmTotal, resumen: resumenDatos_(datos) };
}

/** Un día guardado, para seguir editándolo. */
function abrirDia(fecha) {
  var email = usuarioActual_();
  var dia = leerDatos_(email).dias[fechaClave_(fecha)];
  if (!dia) throw new Error('Ese día no está guardado.');
  if (dia.rendicion) throw new Error('El ' + fechaVisible_(dia.fecha) + ' ya está rendido y no se puede cambiar.');
  return diaParaEditar_(dia);
}

/** Borra un día sin rendir. */
function borrarDia(fecha) {
  var email = usuarioActual_();
  var f = fechaClave_(fecha);
  return resumenDatos_(modificarDatos_(email, function (d) { return borrarDiaDeDatos_(d, f); }));
}

/**
 * Arma el PDF de rendición con los días sin rendir del período, lo guarda y marca esos días como rendidos.
 * El PDF se arma fuera del candado (tarda) y después se confirma que los días no hayan cambiado mientras tanto.
 */
function rendirPeriodo(desde, hasta) {
  var email = usuarioActual_();
  var c = obtenerConfig_();
  desde = fechaClave_(desde);
  hasta = fechaClave_(hasta);
  if (!desde || !hasta || desde > hasta) throw new Error('Revisá las fechas del período.');
  if (hasta > hoyClave_()) throw new Error('El período no puede terminar después de hoy.');

  var datos = leerDatos_(email);
  if (textoLimpio_(datos.nombre, 80).length < 3) throw new Error('Antes de rendir, escribí tu nombre y apellido.');
  var dias = diasPendientesEnPeriodo_(datos, desde, hasta);
  if (!dias.length) throw new Error('No tenés días sin rendir en ese período.');
  if (dias.length > c.maxDiasPorRendicion) {
    throw new Error('Una rendición puede tener hasta ' + c.maxDiasPorRendicion + ' días con recorridos y en ese período hay ' +
      dias.length + '. Elegí un período más corto.');
  }
  var versiones = dias.map(function (d) { return d.fecha + '|' + d.actualizado; }).join(',');

  var r = prepararRendicion_(datos, dias, desde, hasta);
  var pdf = generarPdfRendicion_(r);
  var archivoId = guardarPdfRendicion_(pdf.nombreArchivo, pdf.bytes);

  var rendicion = modificarDatos_(email, function (d) {
    var actuales = diasPendientesEnPeriodo_(d, desde, hasta);
    if (actuales.map(function (x) { return x.fecha + '|' + x.actualizado; }).join(',') !== versiones) {
      throw new Error('Tus días cambiaron mientras se armaba el PDF. Probá de nuevo.');
    }
    var nueva = registrarRendicion_(d, {
      desde: desde, hasta: hasta, fechas: actuales.map(function (x) { return x.fecha; }),
      kmTotal: r.kmTotal, generado: r.generado, descargada: hoyClave_(), archivoId: archivoId, nombreArchivo: pdf.nombreArchivo
    });
    datos = d;
    return nueva;
  });
  console.log(JSON.stringify({ evento: 'rendicion', email: email, numero: rendicion.numero, desde: desde, hasta: hasta,
    dias: rendicion.fechas.length, kmTotal: rendicion.kmTotal }));
  return {
    numero: rendicion.numero,
    nombreArchivo: pdf.nombreArchivo,
    base64: Utilities.base64Encode(pdf.bytes),
    kmTotal: rendicion.kmTotal,
    resumen: resumenDatos_(datos)
  };
}

/** Vuelve a descargar el PDF de una rendición anterior (el mismo archivo, sin cambios). */
function descargarRendicion(numero) {
  var email = usuarioActual_();
  var r = leerDatos_(email).rendiciones.filter(function (x) { return x.numero === Number(numero); })[0];
  if (!r) throw new Error('No encontramos esa rendición.');
  if (!rendicionVigente_(r, hoyClave_())) {
    throw new Error('Esa rendición ya venció: las rendiciones se ven durante ' + CONFIG.vigenciaRendicionMeses +
      ' meses. El PDF sigue guardado: si lo necesitás, pedilo a quien administra el sistema.');
  }
  return { nombreArchivo: r.nombreArchivo, base64: leerPdfRendicion_(r.archivoId), kmTotal: r.kmTotal };
}
