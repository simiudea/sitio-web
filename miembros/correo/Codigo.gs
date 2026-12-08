/**
 * SIMI UdeA · Avisos por correo de la bandeja del espacio de miembros.
 * Corre en la cuenta grupo.simi@udea.edu.co (Google Apps Script) y envía desde ella:
 *  - tareas, comunicados y puntos para el Consejo nuevos -> a quienes los reciben
 *  - comentarios nuevos -> a quien creó la tarea y a quienes la reciben
 *  - cambios de estado (hecha, aprobada, rechazada…) -> a quien creó la tarea
 *
 * Configuración (una sola vez):
 *  1. Ajustes del proyecto > Propiedades del script > agregar SUPABASE_SECRET con la
 *     clave secreta de Supabase (Project Settings > API Keys > Secret keys).
 *  2. Elegir la función «instalar» y darle Ejecutar. Autorizar los permisos.
 */

var SUPABASE_URL = 'https://rxtptnjesbvxnqnulgqo.supabase.co';
var PORTAL = 'https://simiudea.com/miembros/';
var REMITENTE = 'UDEA: SEMILLERO DE INVESTIGACIÓN EN MEDICINA INTERNA';

var DESTINOS = {
  'todos': 'Todos los integrantes', 'rol:coord-general': 'Coordinación General', 'rol:vice-general': 'Vicecoordinación General',
  'rol:consejo': 'Consejo', 'grupo:oficinas': 'Todas las oficinas', 'grupo:dep-transparencia': 'Departamento de Transparencia y Trazabilidad',
  'grupo:dep-crecimiento': 'Departamento de Crecimiento Semillerista', 'rol:of-asuntos-generales': 'Oficina de Asuntos Generales',
  'rol:of-informes': 'Oficina de Informes a la Vicecoordinación', 'rol:of-tesoreria': 'Oficina de Tesorería',
  'rol:of-relaciones-externas': 'Oficina de Relaciones Externas', 'rol:of-permanencia': 'Oficina de Permanencia',
  'rol:of-gestion-documental': 'Oficina de Gestión Documental', 'rol:of-asuntos-comites': 'Oficina de Asuntos de Comités',
  'grupo:comites': 'Todos los comités', 'comite:academico': 'Comité Académico', 'comite:investigacion': 'Comité de Investigación',
  'comite:redes': 'Comité de Comunicaciones', 'rol:academico-coord': 'Coordinación del Comité Académico',
  'rol:investigacion-coord': 'Coordinación del Comité de Investigación', 'rol:redes-coord': 'Coordinación del Comité de Comunicaciones'
};
var TIPOS = { tarea: 'Tarea', comunicado: 'Comunicado', consejo: 'Punto para el Consejo' };
var ESTADOS = { pendiente: 'Pendiente', en_curso: 'En curso', hecha: 'Hecha', aprobado: 'Aprobado', rechazado: 'Rechazado', aplazado: 'Aplazado', archivada: 'Archivada' };

function clave_() {
  var k = PropertiesService.getScriptProperties().getProperty('SUPABASE_SECRET');
  if (!k) throw new Error('Falta la propiedad SUPABASE_SECRET en Ajustes del proyecto > Propiedades del script.');
  return k.trim();
}

function rpc_(nombre, cuerpo) {
  var k = clave_();
  var headers = { apikey: k };
  if (k.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + k; // clave service_role antigua
  var r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + nombre, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(cuerpo || {}),
    headers: headers, muteHttpExceptions: true
  });
  if (r.getResponseCode() >= 300) throw new Error(nombre + ': ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  var t = r.getContentText();
  return t ? JSON.parse(t) : null;
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
}

function destino_(d) {
  if (!d) return '';
  if (d.indexOf('miembro:') === 0) return 'ti';
  return DESTINOS[d] || d;
}

function fecha_(f) {
  if (!f) return '';
  var p = String(f).split('-');
  var meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return Number(p[2]) + ' de ' + meses[Number(p[1]) - 1] + ' de ' + p[0];
}

function firmaHtml_(t) {
  if (!t) return '';
  var lineas = String(t).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').split(/\r?\n/).filter(function (l) { return l.trim(); });
  if (!lineas.length) return '';
  var re = /(https?:\/\/[^\s<]+|www\.[^\s<]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;
  var html = lineas.map(function (l, i) {
    var e = esc_(l.trim()).replace(re, function (m) {
      var href = m.indexOf('@') > 0 && m.indexOf('http') !== 0 ? 'mailto:' + m : (m.indexOf('http') === 0 ? m : 'https://' + m);
      return '<a href="' + href + '" style="color:#066533">' + m + '</a>';
    });
    return i === 0 ? '<div style="font-weight:bold;color:#1d241f;font-size:14px">' + e + '</div>' : '<div>' + e + '</div>';
  }).join('');
  return '<div style="margin-top:18px;padding-top:10px;border-top:2px solid #F2C94C;font-size:13px;line-height:1.45;color:#5a625c">' + html + '</div>';
}

function armar_(x) {
  var tipo = TIPOS[x.tipo] || 'Tarea', enlace = PORTAL + '#/tarea/' + x.tarea_id, asunto, intro, cuerpo = '';
  if (x.clase === 'nueva') {
    asunto = '[SIMI] ' + tipo + ': ' + x.titulo;
    intro = esc_(x.autor || 'La coordinación') + ' envió ' + (x.tipo === 'comunicado' ? 'un comunicado' : x.tipo === 'consejo' ? 'un punto para el Consejo' : 'una tarea') +
            ' para <b>' + esc_(destino_(x.destino)) + '</b>.';
    if (x.descripcion) cuerpo += '<p style="white-space:normal">' + esc_(x.descripcion) + '</p>';
    var meta = [];
    if (x.prioridad === 'alta') meta.push('<b style="color:#D9661A">Prioridad alta</b>');
    if (x.fecha_limite) meta.push('Fecha límite: <b>' + fecha_(x.fecha_limite) + '</b>');
    if (meta.length) cuerpo += '<p>' + meta.join(' · ') + '</p>';
    cuerpo += firmaHtml_(x.firma);
  } else if (x.clase === 'comentario') {
    asunto = '[SIMI] Nuevo comentario: ' + x.titulo;
    intro = esc_(x.autor || 'Alguien') + ' comentó en «' + esc_(x.titulo) + '»:';
    cuerpo += '<blockquote style="margin:0;padding:10px 14px;border-left:4px solid #F2C94C;background:#fbf8ec">' + esc_(x.texto) + '</blockquote>';
  } else {
    asunto = '[SIMI] ' + (ESTADOS[x.estado] || x.estado) + ': ' + x.titulo;
    intro = 'Tu ' + tipo.toLowerCase() + ' «' + esc_(x.titulo) + '» cambió a <b>' + esc_(ESTADOS[x.estado] || x.estado) + '</b>.';
    if (x.resolucion) cuerpo += '<p><b>Respuesta:</b><br>' + esc_(x.resolucion) + '</p>';
  }
  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1d241f;max-width:560px">' +
    '<div style="background:#066533;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:bold;letter-spacing:.04em">SIMI · ESPACIO DE MIEMBROS</div>' +
    '<div style="border:1px solid #dfe8e1;border-top:0;padding:18px;border-radius:0 0 10px 10px">' +
    '<p style="margin-top:0">' + intro + '</p>' +
    (x.clase !== 'comentario' ? '<h2 style="font-size:18px;color:#066533;margin:12px 0">' + esc_(x.titulo) + '</h2>' : '') +
    cuerpo +
    '<p style="margin:22px 0 6px"><a href="' + enlace + '" style="background:#D9661A;color:#fff;text-decoration:none;padding:11px 18px;border-radius:999px;font-weight:bold">Abrir en el espacio de miembros</a></p>' +
    '<p style="font-size:12px;color:#5a625c;margin-top:18px">Recibes este correo por tu cargo en el Semillero de Investigación en Medicina Interna (SIMI) de la Universidad de Antioquia. Responde desde el espacio de miembros para que quede registro.</p>' +
    '</div></div>';
  var texto = asunto + '\n\n' + intro.replace(/<[^>]+>/g, '') + '\n\n' + (x.descripcion || x.texto || x.resolucion || '') +
              (x.firma ? '\n\n--\n' + String(x.firma).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') : '') + '\n\nAbrir: ' + enlace;
  return { asunto: asunto, html: html, texto: texto };
}

/** Revisa la bandeja y envía lo pendiente. La ejecuta el activador cada minuto. */
function enviarPendientes() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    var pendientes = rpc_('correo_pendientes') || [];
    var hechos = { nueva: [], comentario: [], estado: [] };
    var cupo = MailApp.getRemainingDailyQuota();
    pendientes.forEach(function (x) {
      var correos = (x.correos || []).filter(function (c) { return c && c.indexOf('@') > 0; });
      if (correos.length) {
        if (correos.length > cupo) return; // sin cupo hoy: queda para mañana
        var m = armar_(x);
        GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), m.asunto, m.texto,
          { bcc: correos.join(','), htmlBody: m.html, name: REMITENTE, noReply: false });
        cupo -= correos.length;
      }
      hechos[x.clase].push(x.ref);
    });
    Object.keys(hechos).forEach(function (c) { if (hechos[c].length) rpc_('correo_marcar', { p_clase: c, p_refs: hechos[c] }); });
    if (pendientes.length) console.log('Avisos procesados: ' + pendientes.length);
  } finally {
    lock.releaseLock();
  }
}

/** Ejecutar una vez: crea el activador cada minuto y envía un correo de prueba a esta cuenta. */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarPendientes') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarPendientes').timeBased().everyMinutes(1).create();
  var n = (rpc_('correo_pendientes') || []).length;
  GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[SIMI] Avisos por correo activados',
    'Los avisos de la bandeja del espacio de miembros ya se envían desde esta cuenta cada minuto.\n' +
    'Pendientes en este momento: ' + n + '.\nCupo de correos que quedan hoy: ' + MailApp.getRemainingDailyQuota() + '.', { name: REMITENTE });
  console.log('Listo. Pendientes: ' + n);
}

/** Para apagar los avisos. */
function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  console.log('Avisos por correo apagados.');
}
