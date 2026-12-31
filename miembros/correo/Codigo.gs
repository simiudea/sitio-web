/**
 * SIMI UdeA · Avisos por correo de la bandeja del espacio de miembros.
 * Corre en la cuenta grupo.simi@udea.edu.co (Google Apps Script) y envía desde ella:
 *  - tareas, comunicados y puntos para el Consejo Superior nuevos -> a quienes los reciben
 *  - comentarios nuevos -> a quien creó la tarea y a quienes la reciben
 *  - cambios de estado (hecha, aprobada, rechazada…) -> a quien creó la tarea
 *  - reuniones: crea el evento en el Google Calendar de esta cuenta con enlace de Meet,
 *    invita a cada destinatario (invitación oficial de Google: Sí / No / Quizás) y
 *    envía recordatorios por correo 1 día y 1 hora antes
 *  - cartas: avisa a cada firmante que tiene una carta por aprobar, avisa a quien la redactó
 *    cuando todas las firmas están aprobadas o alguien pide cambios, y envía la carta (correo
 *    HTML con la identidad del SIMI y el PDF adjunto), un correo por destinatario.
 *  - remitente: quien envía una carta, tarea o comunicado elige «Enviar desde». Por defecto
 *    sale desde esta cuenta (grupo.simi@udea.edu.co). Si eligió una dirección @simiudea.com,
 *    sale por Resend (servicio de envío con el dominio verificado); si Resend falla, no hay
 *    clave o se acabó el cupo del día, sale desde esta cuenta. Las respuestas siempre llegan a
 *    grupo.simi@udea.edu.co (las de @simiudea.com por el reenvío de ImprovMX).
 *
 * Horario: revisa cada minuto, pero solo envía entre 6:30 a. m. y 7:30 p. m. (hora de
 * Colombia). Lo que llegue fuera de esa franja espera a las 6:30 a. m. A esta cuenta
 * solo le llega un correo al día (6 a. m.) confirmando que el servicio sigue activo.
 *
 * Configuración (una sola vez):
 *  1. Ajustes del proyecto > Propiedades del script > agregar SUPABASE_SECRET con la
 *     clave secreta de Supabase (Project Settings > API Keys > Secret keys).
 *  2. Servicios (+) > Google Calendar API > Agregar (identificador: Calendar).
 *  3. Elegir la función «instalar» y darle Ejecutar. Autorizar los permisos.
 *  4. (Opcional, remitentes @simiudea.com) Propiedades del script > agregar RESEND_API_KEY con
 *     la clave de Resend (permiso «Sending access»). La función «probarResend» manda un
 *     correo de prueba desde cartas@simiudea.com a esta cuenta.
 *  5. (Opcional, reenvío de correos desde el espacio de miembros) Propiedades del script >
 *     agregar IMPROVMX_API_KEY con la clave de ImprovMX (Panel de ImprovMX > API). Con ella,
 *     lo que la Coordinación cambie en Mi perfil > Reenvío de correos se aplica en ImprovMX
 *     en menos de un minuto (a cualquier hora). No hace falta volver a ejecutar «instalar».
 */

var SUPABASE_URL = 'https://rxtptnjesbvxnqnulgqo.supabase.co';
var PORTAL = 'https://simiudea.com/miembros/';
var REMITENTE = 'GRUPO DE INVESTIGACIÓN MEDICINA INTERNA'; // nombre visible del remitente
var ZONA = 'America/Bogota';
var FRANJA = ['06:30', '19:30']; // horario de envío
var SITIO = 'https://simiudea.com/';
var CORREO_SIMI = 'grupo.simi@udea.edu.co';
var DOMINIO_PROPIO = '@simiudea.com';      // remitentes que salen por Resend
var RESEND_TOPE_DIA = 95, RESEND_TOPE_MES = 2900; // plan gratis: 100/día y 3.000/mes (deja margen)

var DESTINOS = {
  'todos': 'Todos los integrantes', 'rol:coord-general': 'Coordinación General', 'rol:vice-general': 'Vicecoordinación General',
  'rol:consejo': 'Consejo Superior', 'grupo:oficinas': 'Todas las oficinas', 'grupo:dep-transparencia': 'Departamento de Transparencia y Trazabilidad',
  'grupo:dep-crecimiento': 'Departamento de Crecimiento Semillerista', 'rol:of-asuntos-generales': 'Oficina de Asuntos Generales',
  'rol:of-informes': 'Oficina de Informes a la Vicecoordinación', 'rol:of-tesoreria': 'Oficina de Tesorería',
  'rol:of-relaciones-externas': 'Oficina de Relaciones Externas', 'rol:of-permanencia': 'Oficina de Permanencia',
  'rol:of-gestion-documental': 'Oficina de Gestión Documental', 'rol:of-asuntos-comites': 'Oficina de Asuntos de Comités',
  'grupo:comites': 'Todos los comités', 'comite:academico': 'Comité Académico', 'comite:investigacion': 'Comité de Investigación',
  'comite:redes': 'Comité de Comunicaciones', 'rol:academico-coord': 'Coordinación del Comité Académico',
  'rol:investigacion-coord': 'Coordinación del Comité de Investigación', 'rol:redes-coord': 'Coordinación del Comité de Comunicaciones'
};
var TIPOS = { tarea: 'Tarea', comunicado: 'Comunicado', consejo: 'Punto para el Consejo Superior' };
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

// ---------------------------------------------------------------------
// Envío con remitente elegible (grupo.simi por Gmail, @simiudea.com por Resend)
// ---------------------------------------------------------------------
function resendClave_() {
  var k = PropertiesService.getScriptProperties().getProperty('RESEND_API_KEY');
  return k ? k.trim() : null;
}

/** Uso de Resend en el día (UTC, como lo cuenta Resend) y en el mes. */
function usoResend_() {
  var p = PropertiesService.getScriptProperties(), dia = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd');
  var u = {}; try { u = JSON.parse(p.getProperty('RESEND_USO') || '{}'); } catch (e) { }
  if (u.dia !== dia) { u.nd = 0; u.dia = dia; }
  if (u.mes !== dia.slice(0, 6)) { u.nm = 0; u.mes = dia.slice(0, 6); }
  return u;
}
function sumarResend_(n) {
  var u = usoResend_(); u.nd += n; u.nm += n;
  PropertiesService.getScriptProperties().setProperty('RESEND_USO', JSON.stringify(u));
}
function cabeResend_(n) { var u = usoResend_(); return u.nd + n <= RESEND_TOPE_DIA && u.nm + n <= RESEND_TOPE_MES; }

function enviarResend_(clave, desde, para, bcc, o) {
  var cuerpo = {
    from: '"' + REMITENTE + '" <' + desde + '>', to: para, subject: o.asunto, html: o.html, text: o.texto,
    reply_to: [o.responderA || desde]
  };
  if (bcc && bcc.length) cuerpo.bcc = bcc;
  if (o.adjunto) cuerpo.attachments = [{ filename: o.adjunto.getName(), content: Utilities.base64Encode(o.adjunto.getBytes()) }];
  var headers = { Authorization: 'Bearer ' + clave };
  var r = UrlFetchApp.fetch('https://api.resend.com/emails', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(cuerpo), headers: headers, muteHttpExceptions: true
  });
  if (r.getResponseCode() >= 300) throw new Error('Resend ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
}

function enviarGmail_(para, bcc, o) {
  var op = { htmlBody: o.html, name: REMITENTE };
  if (bcc && bcc.length) op.bcc = bcc.join(',');
  if (o.adjunto) op.attachments = [o.adjunto];
  if (o.responderGmail) op.replyTo = o.responderGmail;
  GmailApp.sendEmail(para.join(','), o.asunto, o.texto, op);
}

/**
 * Envía un correo. o = { desde, para: [..], bcc: [..], asunto, texto, html, adjunto, responderGmail }.
 * Devuelve la dirección desde la que salió de verdad.
 */
function enviar_(o) {
  var para = o.para || [], bcc = o.bcc || [], desde = String(o.desde || '').trim().toLowerCase();
  var propio = desde && desde.slice(-DOMINIO_PROPIO.length) === DOMINIO_PROPIO;
  if (propio) {
    var clave = resendClave_();
    if (!clave) console.warn('Falta RESEND_API_KEY: sale desde ' + CORREO_SIMI + ' en vez de ' + desde + '.');
    else {
      // Resend admite hasta 50 destinatarios por correo: se parte en grupos
      var grupos = [], i;
      if (!bcc.length) grupos.push({ para: para, bcc: [] });
      for (i = 0; i < bcc.length; i += 45) grupos.push({ para: para, bcc: bcc.slice(i, i + 45) });
      for (i = 0; i < grupos.length; i++) {
        var g = grupos[i], n = g.para.length + g.bcc.length;
        if (!cabeResend_(n)) { console.warn('Cupo diario de Resend lleno: el resto sale desde ' + CORREO_SIMI + '.'); break; }
        try { enviarResend_(clave, desde, g.para, g.bcc, o); sumarResend_(n); }
        catch (e) { console.error(e.message + ' · el resto sale desde ' + CORREO_SIMI + '.'); break; }
      }
      if (i === grupos.length) return desde;
      // lo que no salió por Resend sale por Gmail
      var resto = grupos.slice(i);
      resto.forEach(function (g, k) { if (k === 0 || g.bcc.length) enviarGmail_(g.para, g.bcc, o); });
      return CORREO_SIMI;
    }
  }
  enviarGmail_(para, bcc, o);
  return CORREO_SIMI;
}

/** Ejecutar a mano: correo de prueba desde cartas@simiudea.com (por Resend) a esta cuenta. */
function probarResend() {
  var clave = resendClave_();
  if (!clave) { console.log('Falta la propiedad RESEND_API_KEY en Propiedades del script.'); return; }
  var html = '<p>Prueba de envío desde <b>cartas@simiudea.com</b> por Resend.</p><p>Responde este correo: la respuesta debe llegar a ' + CORREO_SIMI + '.</p>';
  enviarResend_(clave, 'cartas@simiudea.com', [CORREO_SIMI], [], { asunto: '[SIMI] Prueba de remitente cartas@simiudea.com', html: html, texto: html.replace(/<[^>]+>/g, '') });
  sumarResend_(1);
  console.log('Enviado. Revisa la bandeja de ' + CORREO_SIMI + ' (y spam). Uso de Resend hoy: ' + usoResend_().nd + '/' + RESEND_TOPE_DIA + '.');
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\n/g, '<br>');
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
    intro = esc_(x.autor || 'La coordinación') + ' envió ' + (x.tipo === 'comunicado' ? 'un comunicado' : x.tipo === 'consejo' ? 'un punto para el Consejo Superior' : 'una tarea') +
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
    '<p style="font-size:12px;color:#5a625c;margin-top:18px">Recibes este correo por tu cargo en el Grupo de Investigación en Medicina Interna · SIMI de la Universidad de Antioquia. Responde desde el espacio de miembros para que quede registro.</p>' +
    '</div></div>';
  var texto = asunto + '\n\n' + intro.replace(/<[^>]+>/g, '') + '\n\n' + (x.descripcion || x.texto || x.resolucion || '') +
              (x.firma ? '\n\n--\n' + String(x.firma).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') : '') + '\n\nAbrir: ' + enlace;
  return { asunto: asunto, html: html, texto: texto };
}

function enFranja_() {
  var hm = Utilities.formatDate(new Date(), ZONA, 'HH:mm');
  return hm >= FRANJA[0] && hm <= FRANJA[1];
}

/** Revisa la bandeja y envía lo pendiente. La ejecuta el activador cada minuto. */
function enviarPendientes() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    try { procesarReenvios_(); } catch (e) { console.error('Reenvíos: ' + e.message); } // no envía correos: va a cualquier hora
    if (!enFranja_()) return; // fuera del horario de envío: nada sale hasta las 6:30 a. m.
    var pendientes = rpc_('correo_pendientes') || [];
    var hechos = { nueva: [], comentario: [], estado: [] };
    var cupo = MailApp.getRemainingDailyQuota();
    pendientes.forEach(function (x) {
      var correos = (x.correos || []).filter(function (c) { return c && c.indexOf('@') > 0; });
      if (correos.length) {
        if (correos.length > cupo) return; // sin cupo hoy: queda para mañana
        var m = armar_(x);
        var desde = enviar_({ desde: x.remitente, para: [CORREO_SIMI], bcc: correos, asunto: m.asunto, texto: m.texto, html: m.html });
        if (desde === CORREO_SIMI) cupo -= correos.length;
        if (x.remitente && desde !== x.remitente) console.warn('Aviso «' + x.titulo + '» salió desde ' + desde + ' (pedido: ' + x.remitente + ').');
      }
      hechos[x.clase].push(x.ref);
    });
    Object.keys(hechos).forEach(function (c) { if (hechos[c].length) rpc_('correo_marcar', { p_clase: c, p_refs: hechos[c] }); });
    if (pendientes.length) console.log('Avisos procesados: ' + pendientes.length);
    try { procesarReuniones_(); } catch (e) { console.error('Reuniones: ' + e.message); }
    try { enviarRecordatorios_(); } catch (e) { console.error('Recordatorios: ' + e.message); }
    try { procesarCartas_(); } catch (e) { console.error('Cartas: ' + e.message); }
  } finally {
    lock.releaseLock();
  }
}

/**
 * Ejecutar una vez: crea los activadores (revisión cada minuto y resumen diario a las 6 a. m.).
 * No envía correos: el resultado queda en el «Registro de ejecución» de abajo.
 */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'enviarPendientes' || f === 'resumenDiario') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarPendientes').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('resumenDiario').timeBased().everyDays(1).atHour(6).nearMinute(0).inTimezone(ZONA).create();
  var e = estado_();
  console.log('Listo. Activadores: cada minuto + resumen diario 6 a. m.');
  e.lineas.forEach(function (l) { console.log(l); });
}

/** Revisa que todo esté conectado (Supabase, Calendar, cupo de correos). */
function estado_() {
  var lineas = [], ok = true;
  try { lineas.push('Bandeja: conectada (' + (rpc_('correo_pendientes') || []).length + ' avisos pendientes).'); }
  catch (e) { ok = false; lineas.push('Bandeja: ERROR al conectar con Supabase: ' + e.message); }
  if (typeof Calendar === 'undefined') { ok = false; lineas.push('Reuniones: FALTA agregar el servicio Google Calendar API (Servicios +) y volver a ejecutar «instalar».'); }
  else {
    try { Calendar.CalendarList.get('primary'); lineas.push('Reuniones: Google Calendar conectado.'); }
    catch (e) { ok = false; lineas.push('Reuniones: Google Calendar sin permiso: ' + e.message); }
  }
  try { rpc_('reunion_pendientes'); } catch (e) { ok = false; lineas.push('Reuniones: falta correr «SIMI - reuniones.sql» en Supabase.'); }
  try { rpc_('servicio_resumen'); } catch (e) { ok = false; lineas.push('Horario: falta correr «SIMI - horario de envio.sql» en Supabase.'); }
  try { rpc_('carta_avisos'); lineas.push('Cartas: conectadas.'); }
  catch (e) { ok = false; lineas.push('Cartas: falta correr «SIMI - cartas.sql» en Supabase.'); }
  var u = usoResend_();
  lineas.push(resendClave_() ? 'Remitentes @simiudea.com (Resend): clave configurada · usados hoy ' + u.nd + '/' + RESEND_TOPE_DIA + ', este mes ' + u.nm + '/' + RESEND_TOPE_MES + '.'
    : 'Remitentes @simiudea.com: sin clave de Resend (todo sale desde ' + CORREO_SIMI + ').');
  try { rpc_('reenvio_pendientes'); lineas.push(improvmxClave_() ? 'Reenvío de correos (ImprovMX): clave configurada.' : 'Reenvío de correos: sin clave IMPROVMX_API_KEY (el panel solo muestra, no cambia).'); }
  catch (e) { lineas.push('Reenvío de correos: falta correr «SIMI - reenvios de correo.sql» en Supabase.'); }
  lineas.push('Cupo de correos que quedan hoy: ' + MailApp.getRemainingDailyQuota() + '.');
  return { ok: ok, lineas: lineas };
}

/** Un solo correo al día (6 a. m.) a esta cuenta: el servicio sigue activo las próximas 24 horas. */
function resumenDiario() {
  var e = estado_(), r = null;
  try { r = rpc_('servicio_resumen'); } catch (x) { }
  var hoy = [];
  if (r) {
    if (r.tareas_hoy) hoy.push(r.tareas_hoy + ' tarea(s) o comunicado(s) programados para hoy.');
    if (r.invitaciones_hoy) hoy.push(r.invitaciones_hoy + ' invitación(es) a reuniones programadas para hoy.');
    (r.reuniones_hoy || []).forEach(function (x) { hoy.push('Reunión: ' + x.titulo + ' · ' + hora_(new Date(x.inicio))); });
    if (r.cartas_hoy) hoy.push(r.cartas_hoy + ' carta(s) por enviar hoy.');
    if (r.cartas_por_firmar) hoy.push(r.cartas_por_firmar + ' firma(s) de cartas pendientes de aprobación.');
    if (r.errores) hoy.push('Atención: ' + r.errores + ' reunión(es) con error al crearse en Calendar (revísalas en el portal).');
  }
  var asunto = '[SIMI] Servicio de avisos activo · ' + fechaHora_(new Date().toISOString()).split(',')[0] + (e.ok ? '' : ' · REVISAR');
  var texto = 'El servicio de avisos del espacio de miembros está activo y funcionará las próximas 24 horas.\n' +
    'Revisa cada minuto y envía entre 6:30 a. m. y 7:30 p. m.\n\n' + e.lineas.join('\n') +
    (hoy.length ? '\n\nHoy:\n- ' + hoy.join('\n- ') : '\n\nHoy no hay envíos programados ni reuniones.') + '\n\n' + PORTAL;
  GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), asunto, texto, { name: REMITENTE });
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
  var ini = new Date(r.inicio), ahora = new Date();
  var mismoDia = Utilities.formatDate(ini, ZONA, 'yyyy-MM-dd') === Utilities.formatDate(ahora, ZONA, 'yyyy-MM-dd');
  var faltan = Math.round((ini.getTime() - ahora.getTime()) / 60000);
  var cuando = faltan <= 75 ? 'empieza en ' + (faltan >= 55 ? '1 hora' : faltan + ' minutos')
             : (mismoDia ? 'hoy, ' : (r.clase === 'dia' ? 'mañana, ' : '')) + hora_(ini);
  var dia = !mismoDia;
  var asunto = '[SIMI] Recordatorio: ' + r.titulo + ' · ' + cuando;
  // Solo enlaces https de Meet; cualquier otra cosa no se pone como botón
  if (r.meet_url && !/^https:\/\/meet\.google\.com\//.test(String(r.meet_url))) r.meet_url = null;
  var boton = r.meet_url
    ? '<p style="margin:20px 0 8px"><a href="' + esc_(r.meet_url) + '" style="background:#066533;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold">Unirse con Google Meet</a></p>' +
      '<p style="font-size:13px;color:#5a625c;margin:6px 0">' + esc_(r.meet_url) + '</p>'
    : '';
  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1d241f;max-width:560px">' +
    '<div style="background:#066533;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:bold;letter-spacing:.04em">SIMI · RECORDATORIO DE REUNIÓN</div>' +
    '<div style="border:1px solid #dfe8e1;border-top:0;padding:18px;border-radius:0 0 10px 10px">' +
    '<p style="margin-top:0">' + (faltan <= 75 ? 'Tu reunión ' + cuando + ':' : dia ? 'Mañana tienes esta reunión:' : 'Hoy tienes esta reunión:') + '</p>' +
    '<h2 style="font-size:18px;color:#066533;margin:10px 0">' + esc_(r.titulo) + '</h2>' +
    '<p style="margin:4px 0"><b>' + esc_(fechaHora_(r.inicio)) + '</b> (hora de Colombia) · ' + duracion_(r.duracion_min) + '</p>' +
    (r.autor ? '<p style="margin:4px 0;color:#5a625c">Programada por ' + esc_(r.autor) + '</p>' : '') +
    (r.descripcion ? '<p style="white-space:normal">' + esc_(r.descripcion) + '</p>' : '') +
    boton +
    '<p style="font-size:13px;color:#5a625c">Entra con el mismo correo al que te llegó la invitación y pasarás directo, sin esperar a que te acepten.</p>' +
    '<p style="margin:16px 0 0;font-size:13px"><a href="' + PORTAL + '#/reunion/' + r.id + '" style="color:#D9661A;font-weight:bold">Ver en el espacio de miembros</a></p>' +
    '<p style="font-size:12px;color:#5a625c;margin-top:18px">Grupo de Investigación en Medicina Interna · SIMI · Universidad de Antioquia.</p>' +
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

// ---------------------------------------------------------------------
// Cartas con membrete
// ---------------------------------------------------------------------
var LOGO_MEMBRETE = SITIO + 'assets/cartas/membrete-correo.png';
var LOGO_FRANJA = SITIO + 'assets/cartas/franja-logos-correo.png';

function cajaSimi_(titulo, cuerpo) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;color:#1d241f;max-width:560px">' +
    '<div style="background:#066533;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:bold;letter-spacing:.04em">' + titulo + '</div>' +
    '<div style="border:1px solid #dfe8e1;border-top:0;padding:18px;border-radius:0 0 10px 10px">' + cuerpo +
    '<p style="font-size:12px;color:#5a625c;margin-top:18px">Grupo de Investigación en Medicina Interna · SIMI · Universidad de Antioquia.</p></div></div>';
}

function armarAvisoCarta_(x) {
  var enlace = PORTAL + '#/carta/' + x.carta_id, asunto, intro, extra = '';
  if (x.clase === 'firma') {
    asunto = '[SIMI] Carta por aprobar: ' + x.asunto;
    intro = esc_(x.autor || 'La Coordinación General') + ' te pide aprobar tu firma en esta carta' + (x.version > 1 ? ' (versión ' + x.version + ', se actualizó)' : '') + ':';
    extra = '<p style="font-size:13px;color:#5a625c">Tu firma solo aparece en la carta cuando la apruebas desde el espacio de miembros. Si algo debe cambiar, usa «Pedir cambios».</p>';
  } else if (x.clase === 'lista') {
    asunto = '[SIMI] Firmas completas: ' + x.asunto;
    intro = 'Todas las firmas de esta carta están aprobadas. Ya la puedes enviar:';
  } else {
    asunto = '[SIMI] Piden cambios en la carta: ' + x.asunto;
    intro = esc_(x.nombre || 'Un firmante') + ' pidió cambios antes de firmar:';
    extra = '<blockquote style="margin:0;padding:10px 14px;border-left:4px solid #F2C94C;background:#fbf8ec">' + esc_(x.comentario) + '</blockquote>';
  }
  var html = cajaSimi_('SIMI · CARTAS',
    '<p style="margin-top:0">' + intro + '</p>' +
    '<h2 style="font-size:18px;color:#066533;margin:12px 0">' + esc_(x.asunto) + '</h2>' +
    '<p style="margin:0 0 12px;color:#5a625c;font-size:13px">' + esc_(x.consecutivo || '') + '</p>' + extra +
    '<p style="margin:22px 0 6px"><a href="' + enlace + '" style="background:#D9661A;color:#fff;text-decoration:none;padding:11px 18px;border-radius:999px;font-weight:bold">Abrir la carta</a></p>');
  var texto = asunto + '\n\n' + intro.replace(/<[^>]+>/g, '') + '\n' + x.asunto + (x.comentario ? '\n\n«' + x.comentario + '»' : '') + '\n\nAbrir: ' + enlace;
  return { asunto: asunto, html: html, texto: texto };
}

function armarCarta_(d) {
  var mensaje = d.mensaje_correo ? esc_(d.mensaje_correo)
    : 'Reciba un cordial saludo. En nombre del Grupo de Investigación en Medicina Interna · SIMI de la Facultad de Medicina de la Universidad de Antioquia, adjuntamos la carta <b>«' + esc_(d.asunto) + '»</b>.';
  var html =
    '<div style="background:#f3f8f4;padding:18px 8px">' +
    '<div style="font-family:Georgia,\'Times New Roman\',serif;color:#1d241f;max-width:600px;margin:0 auto;background:#fff;border:1px solid #dfe8e1">' +
    '<div style="text-align:center;padding:22px 16px 10px"><img src="' + LOGO_MEMBRETE + '" width="250" alt="Grupo de Investigación en Medicina Interna · Facultad de Medicina, Universidad de Antioquia" style="max-width:70%;height:auto"></div>' +
    '<div style="height:4px;background:#3b864e"></div>' +
    '<div style="padding:24px 28px 8px;font-size:16px;line-height:1.55">' +
    '<p style="margin-top:0">' + mensaje + '</p>' +
    '<table role="presentation" style="border-collapse:collapse;width:100%;margin:18px 0;background:#f6fbf7;border:1px solid #cfe5d5;border-radius:8px"><tr>' +
    '<td style="padding:14px 16px;font-family:Arial,Helvetica,sans-serif">' +
    '<div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#3b864e;font-weight:bold">Carta adjunta en PDF</div>' +
    '<div style="font-size:16px;font-weight:bold;color:#066533;margin-top:4px">' + esc_(d.asunto) + '</div>' +
    '<div style="font-size:12.5px;color:#5a625c;margin-top:4px">' + esc_(d.pdf_nombre || d.consecutivo || '') + '</div></td></tr></table>' +
    (d.interno ? '<p style="font-size:14px;color:#5a625c">También la encuentras en el <a href="' + PORTAL + '#/carta/' + d.carta_id + '" style="color:#066533">espacio de miembros</a>.</p>' : '') +
    '<p style="font-size:14px;color:#5a625c">Para responder, escriba a <a href="mailto:' + CORREO_SIMI + '" style="color:#066533">' + CORREO_SIMI + '</a> (responder a este correo también llega allí).</p>' +
    '<p style="margin:22px 0 4px">Atentamente,</p>' +
    '<p style="margin:0 0 18px"><b>Grupo de Investigación en Medicina Interna · SIMI</b><br>Facultad de Medicina, Universidad de Antioquia</p>' +
    '</div>' +
    '<div style="text-align:center;padding:16px 12px 12px;border-top:1px solid #dfe8e1"><img src="' + LOGO_FRANJA + '" width="420" alt="Universidad de Antioquia · REDSIN · Fundación UdeA · Medicina Interna UdeA" style="max-width:100%;height:auto">' +
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#3d7a4d;margin-top:8px">' + CORREO_SIMI + ' · instagram @simiudea · <a href="' + SITIO + '" style="color:#3d7a4d">simiudea.com</a><br>Medellín · Antioquia · Colombia</div></div>' +
    '<div style="height:5px;background:#3b864e"></div>' +
    '</div></div>';
  var texto = (d.mensaje_correo || 'Reciba un cordial saludo. En nombre del Grupo de Investigación en Medicina Interna · SIMI de la Universidad de Antioquia, adjuntamos la carta «' + d.asunto + '».') +
    '\n\nCarta adjunta en PDF: ' + d.asunto + ' (' + (d.consecutivo || '') + ')\n\nPara responder, escriba a ' + CORREO_SIMI +
    '.\n\nAtentamente,\nGrupo de Investigación en Medicina Interna · SIMI\nFacultad de Medicina, Universidad de Antioquia\n' + SITIO;
  return { asunto: d.asunto, html: html, texto: texto };
}

/** Avisos de firma y envío de cartas (solo dentro de la franja; lo llama enviarPendientes). */
function procesarCartas_() {
  var cupo = MailApp.getRemainingDailyQuota();
  // 1. avisos internos
  var avisos = rpc_('carta_avisos') || [], hechos = { firma: [], lista: [], cambios: [] };
  avisos.forEach(function (x) {
    if (cupo < 1) return;
    if (x.correo && x.correo.indexOf('@') > 0) {
      var m = armarAvisoCarta_(x);
      GmailApp.sendEmail(x.correo, m.asunto, m.texto, { htmlBody: m.html, name: REMITENTE });
      cupo--;
    }
    hechos[x.clase].push(x.ref);
  });
  Object.keys(hechos).forEach(function (c) { if (hechos[c].length) rpc_('carta_aviso_marcar', { p_clase: c, p_refs: hechos[c] }); });
  // 2. cartas por enviar: un correo por destinatario, con el PDF adjunto
  var envios = rpc_('carta_envios_pendientes') || [];
  if (!envios.length) return;
  var pdfs = {};
  envios.forEach(function (d) {
    if (cupo < 1) return; // sin cupo hoy: sigue mañana
    try {
      if (!pdfs[d.carta_id]) {
        var b64 = rpc_('carta_pdf_servicio', { p_id: d.carta_id });
        if (!b64) throw new Error('La carta no tiene PDF.');
        pdfs[d.carta_id] = Utilities.newBlob(Utilities.base64Decode(b64), 'application/pdf', d.pdf_nombre || 'Carta SIMI.pdf');
      }
      var m = armarCarta_(d);
      var desde = enviar_({ desde: d.remitente, para: [d.correo], asunto: m.asunto, texto: m.texto, html: m.html,
                            adjunto: pdfs[d.carta_id], responderGmail: CORREO_SIMI });
      if (desde === CORREO_SIMI) cupo--;
      rpc_('carta_envio_marcar', { p_dest: d.id, p_error: null, p_desde: desde });
      console.log('Carta enviada: ' + d.asunto + ' -> ' + d.correo + ' (desde ' + desde + ')');
    } catch (e) {
      console.error('Carta ' + d.asunto + ' -> ' + d.correo + ': ' + e.message);
      rpc_('carta_envio_marcar', { p_dest: d.id, p_error: String(e.message).slice(0, 300) });
    }
  });
}

/** Para apagar los avisos. */
function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  console.log('Avisos por correo apagados.');
}

// ---------------------------------------------------------------------
// Reenvío de correos del dominio propio (ImprovMX), administrado desde el portal.
// El portal deja los cambios «por aplicar» en Supabase; aquí se aplican con la
// API de ImprovMX (la clave solo vive en las Propiedades del script).
// ---------------------------------------------------------------------
var IMPROVMX_API = 'https://api.improvmx.com/v4';
function dominioPropio_() { return DOMINIO_PROPIO.replace(/^@/, ''); }
function improvmxClave_() {
  var k = PropertiesService.getScriptProperties().getProperty('IMPROVMX_API_KEY');
  return k ? k.trim() : '';
}
function improvmx_(metodo, ruta, cuerpo) {
  var o = {
    method: metodo, muteHttpExceptions: true,
    headers: { Authorization: 'Basic ' + Utilities.base64Encode('api:' + improvmxClave_()) }
  };
  if (cuerpo) { o.contentType = 'application/json'; o.payload = JSON.stringify(cuerpo); }
  var r = UrlFetchApp.fetch(IMPROVMX_API + '/domains/' + encodeURIComponent(dominioPropio_()) + ruta, o);
  var c = r.getResponseCode(), t = r.getContentText(), j = null;
  try { j = t ? JSON.parse(t) : null; } catch (e) { }
  if (c >= 300) {
    var m = (j && (j.error || j.message)) || '';
    if (j && j.errors) m = (m ? m + ' ' : '') + Object.keys(j.errors).map(function (k) { return k + ': ' + [].concat(j.errors[k]).join(', '); }).join('; ');
    if (!m) m = t.slice(0, 200);
    throw new Error('ImprovMX ' + c + ': ' + m);
  }
  return j;
}
function improvmxLista_() {
  var todos = [], pag = 1, j;
  do {
    j = improvmx_('get', '/aliases?limit=200&page=' + pag);
    todos = todos.concat((j && j.aliases) || []);
    pag++;
  } while (j && j.aliases && j.aliases.length === 200 && pag < 20);
  return todos.map(function (a) { return { alias: a.alias, forward: a.forward, id: String(a.id) }; });
}
function procesarReenvios_() {
  var p = rpc_('reenvio_pendientes') || {};
  var cambios = p.cambios || [];
  if (!improvmxClave_()) {
    if (p.leer) rpc_('reenvio_sincronizar', { p_dominio: dominioPropio_(), p_lista: null, p_error: 'Falta la clave IMPROVMX_API_KEY en las Propiedades del script.', p_archivo: CORREO_SIMI });
    return;
  }
  var lista = null;
  if (cambios.length || p.leer) {
    try { lista = improvmxLista_(); }
    catch (e) { rpc_('reenvio_sincronizar', { p_dominio: dominioPropio_(), p_lista: null, p_error: String(e.message).slice(0, 300), p_archivo: CORREO_SIMI }); return; }
  }
  cambios.forEach(function (c) {
    var actual = lista.filter(function (a) { return a.alias === c.alias; })[0];
    var id = (actual && actual.id) || c.proveedor_id || null;
    try {
      if (c.estado === 'por_borrar') {
        if (actual) improvmx_('delete', '/aliases/' + encodeURIComponent(actual.id));
      } else if (actual) {
        improvmx_('put', '/aliases/' + encodeURIComponent(actual.id), { forward: c.destinos.join(',') });
      } else {
        var n = improvmx_('post', '/aliases', { alias: c.alias, forward: c.destinos.join(',') });
        id = n && n.alias ? String(n.alias.id) : id;
      }
      rpc_('reenvio_marcar', { p_alias: c.alias, p_destinos: c.destinos, p_proveedor_id: id, p_error: null });
      console.log('Reenvío ' + c.alias + '@' + dominioPropio_() + (c.estado === 'por_borrar' ? ' borrado.' : ' → ' + c.destinos.join(', ')));
    } catch (e) {
      rpc_('reenvio_marcar', { p_alias: c.alias, p_destinos: c.destinos, p_proveedor_id: id, p_error: String(e.message).slice(0, 300) });
    }
  });
  if (cambios.length) { try { lista = improvmxLista_(); } catch (e) { lista = null; } }
  if (lista) rpc_('reenvio_sincronizar', { p_dominio: dominioPropio_(), p_lista: lista, p_error: null, p_archivo: CORREO_SIMI });
}
