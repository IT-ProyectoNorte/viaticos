/**
 * Datos.js — días guardados y rendiciones de cada empleado.
 *
 * Cada empleado tiene un archivo JSON propio en una carpeta del Drive de la cuenta dueña
 * ("Viáticos km — datos (no tocar)"). Nadie más lo ve desde la web app: cada uno lee y escribe solo lo suyo,
 * porque el mail sale de la sesión (usuarioActual_), nunca del navegador.
 * Los PDF de rendición quedan en la misma carpeta, para poder volver a descargarlos.
 *
 * Formato del archivo:
 * {
 *   version: 1, email, nombre,
 *   dias: { 'yyyy-MM-dd': { fecha, salidas: [{ motivo, km, duracionMin, paradas, legs: [{km}], motor, polyline }],
 *                           kmTotal, actualizado, rendicion: null | numero } },
 *   rendiciones: [{ numero, desde, hasta, fechas: [...], kmTotal, generado, descargada, archivoId, nombreArchivo }]
 *
 * Cada rendición se ve durante CONFIG.vigenciaRendicionMeses desde que se descargó. Después se oculta (ella y sus
 * días) y ya no se puede volver a bajar desde la web app, pero el PDF sigue guardado en la carpeta de datos.
 * }
 */

var DATOS_VERSION = 1;
var PROP_CARPETA = 'DATOS_CARPETA_ID';
var PROP_ARCHIVO = 'DATOS_ARCHIVO:'; // + email → id del archivo JSON del empleado

// ---------------------------------------------------------------------------
// Lógica pura (testeable sin Google)
// ---------------------------------------------------------------------------

function datosVacios_(email) {
  return { version: DATOS_VERSION, email: email, nombre: '', dias: {}, rendiciones: [] };
}

/** Deja los datos leídos con la forma esperada (archivo viejo, vacío o dañado). */
function normalizarDatos_(d, email) {
  var base = datosVacios_(email);
  if (!d || typeof d !== 'object') return base;
  base.nombre = textoLimpio_(d.nombre, 80);
  base.dias = (d.dias && typeof d.dias === 'object') ? d.dias : {};
  base.rendiciones = Array.isArray(d.rendiciones) ? d.rendiciones : [];
  return base;
}

/**
 * Día listo para guardar a partir del día preparado (prepararDia_): solo lo calculado en el servidor.
 * La polyline se guarda acortada para dibujar el mapa en el PDF de la rendición sin volver a calcular.
 */
function diaParaGuardar_(preparado, ahoraIso) {
  return {
    fecha: preparado.fecha,
    salidas: preparado.salidas.map(function (s) {
      return {
        motivo: s.motivo,
        km: s.km,
        duracionMin: s.duracionMin,
        paradas: s.paradas,
        legs: s.legs.map(function (l) { return { km: l.km }; }),
        motor: s.motor,
        polyline: acortarPolyline_(s.polyline || '', MAX_LARGO_POLYLINE)
      };
    }),
    kmTotal: preparado.kmTotal,
    actualizado: ahoraIso,
    rendicion: null
  };
}

/**
 * Guarda (o reemplaza) un día. fechaAnterior: la fecha con la que estaba guardado si el empleado le cambió
 * la fecha mientras lo editaba (se borra la versión vieja). Un día rendido no se puede tocar.
 */
function guardarDiaEnDatos_(datos, dia, fechaAnterior) {
  var existente = datos.dias[dia.fecha];
  if (existente && existente.rendicion) {
    throw new Error('El ' + fechaVisible_(dia.fecha) + ' ya está rendido y no se puede cambiar.');
  }
  if (existente && fechaAnterior !== dia.fecha) {
    throw new Error('Ya tenés guardado el ' + fechaVisible_(dia.fecha) + '. Abrilo desde "Mis días" para editarlo.');
  }
  if (fechaAnterior && fechaAnterior !== dia.fecha) {
    var anterior = datos.dias[fechaAnterior];
    if (anterior && anterior.rendicion) {
      throw new Error('El ' + fechaVisible_(fechaAnterior) + ' ya está rendido y no se puede cambiar.');
    }
    delete datos.dias[fechaAnterior];
  }
  datos.dias[dia.fecha] = dia;
  return datos;
}

function borrarDiaDeDatos_(datos, fecha) {
  var dia = datos.dias[fecha];
  if (!dia) throw new Error('Ese día no está guardado.');
  if (dia.rendicion) throw new Error('El ' + fechaVisible_(fecha) + ' ya está rendido y no se puede borrar.');
  delete datos.dias[fecha];
  return datos;
}

/** Días sin rendir entre desde y hasta (inclusive), ordenados por fecha. */
function diasPendientesEnPeriodo_(datos, desde, hasta) {
  return Object.keys(datos.dias).sort().filter(function (f) {
    return f >= desde && f <= hasta && !datos.dias[f].rendicion;
  }).map(function (f) { return datos.dias[f]; });
}

/**
 * Registra una rendición y bloquea sus días. Las polylines de esos días se borran:
 * el mapa ya quedó en el PDF guardado y así el archivo del empleado no crece de más.
 */
function registrarRendicion_(datos, rendicion) {
  rendicion.numero = datos.rendiciones.reduce(function (max, r) { return Math.max(max, r.numero || 0); }, 0) + 1;
  rendicion.fechas.forEach(function (f) {
    var dia = datos.dias[f];
    dia.rendicion = rendicion.numero;
    dia.salidas.forEach(function (s) { delete s.polyline; });
  });
  datos.rendiciones.push(rendicion);
  return rendicion;
}

/** 'yyyy-MM-dd' + n meses (si el día no existe en ese mes, el último del mes: 29/02 + 12 meses → 28/02). */
function sumarMeses_(clave, n) {
  var p = clave.split('-').map(Number);
  var total = p[0] * 12 + (p[1] - 1) + n;
  var anio = Math.floor(total / 12), mes = total % 12 + 1;
  var ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return anio + '-' + ('0' + mes).slice(-2) + '-' + ('0' + Math.min(p[2], ultimo)).slice(-2);
}

/** Fecha en que se descargó la rendición ('yyyy-MM-dd'). Las primeras solo tienen 'generado' ('dd/MM/yyyy HH:mm'). */
function fechaDescargaRendicion_(r) {
  if (r.descargada) return r.descargada;
  var m = String(r.generado || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? m[3] + '-' + m[2] + '-' + m[1] : r.hasta;
}

/** Hasta qué día (sin incluir) se ve la rendición. */
function venceRendicion_(r) {
  return sumarMeses_(fechaDescargaRendicion_(r), CONFIG.vigenciaRendicionMeses);
}

function rendicionVigente_(r, hoy) {
  return hoy < venceRendicion_(r);
}

function resumenDia_(f, d) {
  return {
    fecha: f,
    salidas: d.salidas.length,
    kmTotal: d.kmTotal,
    motivos: d.salidas.map(function (s) { return s.motivo; }).filter(String).join(' · '),
    rendicion: d.rendicion || null
  };
}

/**
 * Lo que ve la pantalla: días (más nuevos primero) y rendiciones vigentes (más nuevas primero) con su desglose,
 * sin polylines. Las rendiciones vencidas y sus días no aparecen. hoy: 'yyyy-MM-dd' (para los tests).
 */
function resumenDatos_(datos, hoy) {
  hoy = hoy || hoyClave_();
  var vencidas = {};
  var vigentes = datos.rendiciones.filter(function (r) {
    if (rendicionVigente_(r, hoy)) return true;
    vencidas[r.numero] = true;
    return false;
  });
  var dias = Object.keys(datos.dias).sort().reverse().filter(function (f) {
    return !vencidas[datos.dias[f].rendicion];
  }).map(function (f) { return resumenDia_(f, datos.dias[f]); });
  var pendientes = dias.filter(function (d) { return !d.rendicion; });
  return {
    nombre: datos.nombre,
    dias: dias,
    kmPendiente: redondear_(pendientes.reduce(function (t, d) { return t + d.kmTotal; }, 0), 1),
    rendiciones: vigentes.slice().reverse().map(function (r) {
      return {
        numero: r.numero, desde: r.desde, hasta: r.hasta, dias: r.fechas.length, kmTotal: r.kmTotal, generado: r.generado,
        mes: r.hasta.slice(0, 7), // se agrupa por el mes en que termina el período
        vence: venceRendicion_(r),
        detalle: r.fechas.filter(function (f) { return datos.dias[f]; }).map(function (f) { return resumenDia_(f, datos.dias[f]); })
      };
    })
  };
}

/** Día guardado → formato de la pantalla para seguir editándolo (sin mapa: se ve al recalcular). */
function diaParaEditar_(dia) {
  return {
    fecha: dia.fecha,
    salidas: dia.salidas.map(function (s) {
      return {
        motivo: s.motivo,
        paradas: s.paradas,
        resultado: { km: s.km, duracionMin: s.duracionMin, linkMapa: '', mapaBase64: '' }
      };
    })
  };
}

// ---------------------------------------------------------------------------
// Guardado en Drive (cuenta dueña)
// ---------------------------------------------------------------------------

/** Lee los datos del empleado (o datos vacíos si todavía no guardó nada). */
function leerDatos_(email) {
  var id = PropertiesService.getScriptProperties().getProperty(PROP_ARCHIVO + email);
  if (!id) return datosVacios_(email);
  var texto = DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8');
  var datos;
  try { datos = JSON.parse(texto); } catch (e) {
    console.error('Datos dañados de ' + email + ' (' + id + '): ' + e.message);
    throw new Error('No se pudieron leer tus días guardados. Avisá a IT.');
  }
  return normalizarDatos_(datos, email);
}

function escribirDatos_(email, datos) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PROP_ARCHIVO + email);
  var blob = Utilities.newBlob(JSON.stringify(datos), 'application/json', 'viaticos-' + email + '.json');
  if (id) {
    Drive.Files.update({}, id, blob);
  } else {
    var archivo = Drive.Files.create({ name: 'viaticos-' + email + '.json', parents: [carpetaDatos_()], mimeType: 'application/json' }, blob);
    props.setProperty(PROP_ARCHIVO + email, archivo.id);
  }
}

/** Lee, modifica y guarda con un candado: dos pestañas abiertas no se pisan. */
function modificarDatos_(email, cambio) {
  var candado = LockService.getScriptLock();
  if (!candado.tryLock(20000)) throw new Error('El sistema está ocupado. Probá de nuevo en unos segundos.');
  try {
    var datos = leerDatos_(email);
    var resultado = cambio(datos);
    escribirDatos_(email, datos);
    return resultado;
  } finally {
    candado.releaseLock();
  }
}

/** Carpeta de datos en el Drive de la cuenta dueña (se crea la primera vez). */
function carpetaDatos_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PROP_CARPETA);
  if (id) return id;
  var carpeta = Drive.Files.create({ name: 'Viáticos km — datos (no tocar)', mimeType: 'application/vnd.google-apps.folder' });
  props.setProperty(PROP_CARPETA, carpeta.id);
  return carpeta.id;
}

/** Guarda el PDF de una rendición y devuelve su id. */
function guardarPdfRendicion_(nombreArchivo, bytes) {
  var blob = Utilities.newBlob(bytes, 'application/pdf', nombreArchivo);
  return Drive.Files.create({ name: nombreArchivo, parents: [carpetaDatos_()], mimeType: 'application/pdf' }, blob).id;
}

function leerPdfRendicion_(archivoId) {
  return Utilities.base64Encode(DriveApp.getFileById(archivoId).getBlob().getBytes());
}

// ---------------------------------------------------------------------------
// Nombre del empleado desde el directorio de Google Workspace
// ---------------------------------------------------------------------------

/** Nombre y apellido de la cuenta en el directorio, o '' si no se puede leer. */
function nombreDelDirectorio_(email) {
  try {
    var r = People.People.searchDirectoryPeople({
      query: email,
      readMask: 'names,emailAddresses',
      sources: ['DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE']
    });
    var persona = (r.people || []).filter(function (p) {
      return (p.emailAddresses || []).some(function (e) { return String(e.value).toLowerCase() === email; });
    })[0];
    var n = persona && persona.names && persona.names[0];
    return n ? textoLimpio_(n.displayName || ((n.givenName || '') + ' ' + (n.familyName || '')), 80) : '';
  } catch (e) {
    console.error('Directorio (' + email + '): ' + e.message);
    return '';
  }
}
