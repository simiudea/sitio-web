/**
 * SIMI UdeA · Avisos por correo de la bandeja del espacio de miembros.
 * Corre en la cuenta grupo.simi@udea.edu.co (Google Apps Script) y envía desde ella:
 *  - tareas, comunicados y puntos para el Consejo nuevos -> a quienes los reciben
 *  - comentarios nuevos -> a quien creó la tarea y a quienes la reciben
 *  - cambios de estado (hecha, aprobada, rechazada…) -> a quien creó la tarea
 *  - reuniones: crea el evento en el Google Calendar de esta cuenta con enlace de Meet,
 *    invita a cada destinatario (invitación oficial de Google: Sí / No / Quizás) y
 *    envía recordatorios por correo 1 día y 1 hora antes
 *
 * Configuración (una sola vez):
 *  1. Ajustes del proyecto > Propiedades del script > agregar SUPABASE_SECRET con la
 *     clave secreta de Supabase (Project Settings > API Keys > Secret keys).
 *  2. Servicios (+) > Google Calendar API > Agregar (identificador: Calendar).
 *  3. Elegir la función «instalar» y darle Ejecutar. Autorizar los permisos.
 */

var SUPABASE_URL = 'https://rxtptnjesbvxnqnulgqo.supabase.co';
var PORTAL = 'https://simiudea.com/miembros/';
var REMITENTE = 'SEMILLERO DE INVESTIGACIÓN EN MEDICINA INTERNA - UNIVERSIDAD DE ANTIOQUIA';
var ZONA = 'America/Bogota';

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
    try { procesarReuniones_(); } catch (e) { console.error('Reuniones: ' + e.message); }
    try { enviarRecordatorios_(); } catch (e) { console.error('Recordatorios: ' + e.message); }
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
  var cal = typeof Calendar !== 'undefined';
  if (cal) Calendar.CalendarList.get('primary'); // pide el permiso de Calendar al autorizar
  var reu;
  try { reu = (rpc_('reunion_pendientes') || []).length + ' reunión(es) por programar.'; }
  catch (e) { reu = 'falta correr «SIMI - reuniones.sql» en Supabase.'; }
  GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[SIMI] Avisos por correo activados',
    'Los avisos de la bandeja del espacio de miembros ya se envían desde esta cuenta cada minuto.\n' +
    'Pendientes en este momento: ' + n + '.\nCupo de correos que quedan hoy: ' + MailApp.getRemainingDailyQuota() + '.\n\n' +
    'Reuniones con Google Meet: ' + (cal ? 'activas; ' + reu : 'FALTA agregar el servicio Google Calendar API (Servicios + en el editor) y volver a ejecutar «instalar».'),
    { name: REMITENTE });
  console.log('Listo. Pendientes: ' + n + '. Calendar: ' + (cal ? 'sí' : 'NO') + '. ' + reu);
}

// ---------------------------------------------------------------------
// Reuniones con Google Meet
// ---------------------------------------------------------------------
var DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function hora_(d) {
  var a = Utilities.formatDate(d, ZONA, 'a');
  return Utilities.formatDate(d, ZONA, 'h:mm') + (a === 'AM' ? ' a. m.' : ' p. m.');
}
function fechaHora_(iso) {
  var d = new Date(iso);
  return DIAS[Number(Utilities.formatDate(d, ZONA, 'u')) - 1] + ' ' + Utilities.formatDate(d, ZONA, 'd') + ' de ' +
         MESES[Number(Utilities.formatDate(d, ZONA, 'M')) - 1] + ' de ' + Utilities.formatDate(d, ZONA, 'yyyy') + ', ' + hora_(d);
}
function duracion_(min) {
  var h = Math.floor(min / 60), m = min % 60;
  return (h ? h + (h === 1 ? ' hora' : ' horas') : '') + (h && m ? ' y ' : '') + (m ? m + ' minutos' : '');
}
function meetDe_(ev) {
  if (ev.hangoutLink) return ev.hangoutLink;
  var eps = (ev.conferenceData && ev.conferenceData.entryPoints) || [];
  for (var i = 0; i < eps.length; i++) if (eps[i].entryPointType === 'video') return eps[i].uri;
  return null;
}

function eventoDe_(r, nuevo) {
  var yo = Session.getEffectiveUser().getEmail().toLowerCase();
  var ini = new Date(r.inicio), fin = new Date(ini.getTime() + r.duracion_min * 60000);
  var desc = (r.descripcion ? r.descripcion + '\n\n' : '') +
    'Programada por ' + (r.autor || 'un integrante') + ' desde el espacio de miembros del SIMI.\n' +
    'Entra con el mismo correo al que te llegó esta invitación y pasarás directo, sin esperar a que te acepten.\n' +
    PORTAL + '#/reunion/' + r.id;
  var ev = {
    summary: r.titulo,
    description: desc,
    start: { dateTime: ini.toISOString(), timeZone: ZONA },
    end: { dateTime: fin.toISOString(), timeZone: ZONA },
    attendees: (r.correos || []).filter(function (c) { return c && c.indexOf('@') > 0 && c.toLowerCase() !== yo; })
      .map(function (c) { return { email: c }; }),
    guestsCanInviteOthers: false,
    guestsCanSeeOtherGuests: true,
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 1440 }, { method: 'popup', minutes: 60 }] }
  };
  if (nuevo) ev.conferenceData = { createRequest: { requestId: r.id, conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  return ev;
}

/** Crea, actualiza o cancela en Google Calendar las reuniones programadas en el portal. */
function procesarReuniones_() {
  var lista = rpc_('reunion_pendientes') || [];
  if (!lista.length) return;
  if (typeof Calendar === 'undefined') {
    console.error('Hay reuniones por programar pero falta agregar el servicio Google Calendar API (Servicios +).');
    return;
  }
  lista.forEach(function (r) {
    try {
      if (r.accion === 'cancelar') {
        if (r.evento_id) {
          try { Calendar.Events.remove('primary', r.evento_id, { sendUpdates: 'all' }); }
          catch (e) { if (!/404|410|deleted|not found/i.test(e.message)) throw e; }
        }
        rpc_('reunion_marcar', { p_id: r.id, p_estado: 'cancelada', p_meet: null, p_evento: null, p_url: null, p_error: null });
        return;
      }
      var ev;
      if (r.accion === 'actualizar' && r.evento_id) {
        ev = Calendar.Events.patch(eventoDe_(r, false), 'primary', r.evento_id, { sendUpdates: 'all', conferenceDataVersion: 1 });
        if (!meetDe_(ev)) ev = Calendar.Events.patch({ conferenceData: eventoDe_(r, true).conferenceData }, 'primary', ev.id, { sendUpdates: 'none', conferenceDataVersion: 1 });
      } else {
        ev = Calendar.Events.insert(eventoDe_(r, true), 'primary', { sendUpdates: 'all', conferenceDataVersion: 1 });
      }
      var meet = meetDe_(ev);
      for (var i = 0; !meet && i < 3; i++) { Utilities.sleep(2000); ev = Calendar.Events.get('primary', ev.id); meet = meetDe_(ev); }
      rpc_('reunion_marcar', {
        p_id: r.id, p_estado: meet ? 'lista' : 'error', p_meet: meet, p_evento: ev.id, p_url: ev.htmlLink,
        p_error: meet ? null : 'Google creó el evento pero no generó el enlace de Meet. Ábrelo en el calendario de grupo.simi y agrega la videollamada.'
      });
      console.log('Reunión ' + r.accion + ': ' + r.titulo + ' -> ' + (meet || 'sin Meet'));
    } catch (e) {
      console.error('Reunión ' + r.titulo + ': ' + e.message);
      rpc_('reunion_marcar', { p_id: r.id, p_estado: 'error', p_meet: null, p_evento: null, p_url: null, p_error: String(e.message).slice(0, 300) });
    }
  });
}

function armarRecordatorio_(r) {
  var dia = r.clase === 'dia';
  var asunto = '[SIMI] Recordatorio: ' + r.titulo + (dia ? ' · mañana, ' + hora_(new Date(r.inicio)) : ' · empieza en 1 hora');
  var boton = r.meet_url
    ? '<p style="margin:20px 0 8px"><a href="' + r.meet_url + '" style="background:#066533;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold">Unirse con Google Meet</a></p>' +
      '<p style="font-size:13px;color:#5a625c;margin:6px 0">' + esc_(r.meet_url) + '</p>'
    : '';
  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1d241f;max-width:560px">' +
    '<div style="background:#066533;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:bold;letter-spacing:.04em">SIMI · RECORDATORIO DE REUNIÓN</div>' +
    '<div style="border:1px solid #dfe8e1;border-top:0;padding:18px;border-radius:0 0 10px 10px">' +
    '<p style="margin-top:0">' + (dia ? 'Mañana tienes esta reunión:' : 'Tu reunión empieza en una hora:') + '</p>' +
    '<h2 style="font-size:18px;color:#066533;margin:10px 0">' + esc_(r.titulo) + '</h2>' +
    '<p style="margin:4px 0"><b>' + esc_(fechaHora_(r.inicio)) + '</b> (hora de Colombia) · ' + duracion_(r.duracion_min) + '</p>' +
    (r.autor ? '<p style="margin:4px 0;color:#5a625c">Programada por ' + esc_(r.autor) + '</p>' : '') +
    (r.descripcion ? '<p style="white-space:normal">' + esc_(r.descripcion) + '</p>' : '') +
    boton +
    '<p style="font-size:13px;color:#5a625c">Entra con el mismo correo al que te llegó la invitación y pasarás directo, sin esperar a que te acepten.</p>' +
    '<p style="margin:16px 0 0;font-size:13px"><a href="' + PORTAL + '#/reunion/' + r.id + '" style="color:#D9661A;font-weight:bold">Ver en el espacio de miembros</a></p>' +
    '<p style="font-size:12px;color:#5a625c;margin-top:18px">Semillero de Investigación en Medicina Interna (SIMI) · Universidad de Antioquia.</p>' +
    '</div></div>';
  var texto = asunto + '\n\n' + r.titulo + '\n' + fechaHora_(r.inicio) + ' (hora de Colombia) · ' + duracion_(r.duracion_min) +
              (r.meet_url ? '\n\nUnirse: ' + r.meet_url : '') + '\n\nVer: ' + PORTAL + '#/reunion/' + r.id;
  return { asunto: asunto, html: html, texto: texto };
}

/** Recordatorios por correo: 1 día y 1 hora antes de cada reunión. */
function enviarRecordatorios_() {
  var lista = rpc_('reunion_recordatorios') || [];
  var cupo = MailApp.getRemainingDailyQuota();
  lista.forEach(function (r) {
    var correos = (r.correos || []).filter(function (c) { return c && c.indexOf('@') > 0; });
    if (correos.length > cupo) return;
    if (correos.length) {
      var m = armarRecordatorio_(r);
      GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), m.asunto, m.texto,
        { bcc: correos.join(','), htmlBody: m.html, name: REMITENTE });
      cupo -= correos.length;
    }
    rpc_('reunion_recordatorio_marcar', { p_id: r.id, p_clase: r.clase });
  });
}

/** Para apagar los avisos. */
function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  console.log('Avisos por correo apagados.');
}
