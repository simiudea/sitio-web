/* Generador de certificados — I Simposio CKM.
   Mismo diseño del Reconocimiento a ponentes: fondo (logos, firmas, marco)
   + texto vectorial + QR de verificación. Funciona en el navegador y en Node. */
(function (root) {
  const W = 792, H = 612;
  const VERDE = [6 / 255, 101 / 255, 51 / 255];
  const TINTA = [30 / 255, 42 / 255, 36 / 255];
  const GRIS = [89 / 255, 98 / 255, 92 / 255];
  const EV = ' el I Simposio Cardiorrenometabólico, realizado el 1 de diciembre de 2026';
  const ACAD = [['La presente constancia se expide por parte de los organizadores del I Simposio Cardiorrenometabólico, como reconocimiento a su participación y aporte académico.', 0]];
  const COMP = [['La presente constancia se expide por parte de los organizadores del I Simposio Cardiorrenometabólico, como reconocimiento a su participación y compromiso con el evento.', 0]];

  const ROLES = {
    asistente: { label: 'Asistente', titulo: 'Certificado de asistencia', p: [
      [['participó satisfactoriamente en calidad de ', 0], ['asistente', 1], [' en' + EV + ' en la Facultad de Medicina de la Universidad de Antioquia, con una intensidad horaria de 8 horas.', 0]],
      [['El presente certificado se expide por parte de los organizadores del I Simposio Cardiorrenometabólico, como constancia de su asistencia y participación académica.', 0]]] },
    ponente: { label: 'Ponente', titulo: 'Reconocimiento', p: [
      [['participó satisfactoriamente en calidad de ', 0], ['ponente', 1], [' en' + EV + ', contribuyendo al desarrollo académico y científico del evento.', 0]], ACAD] },
    panelista: { label: 'Panelista', titulo: 'Reconocimiento', p: [
      [['participó en calidad de ', 0], ['panelista', 1], [' en la sesión integradora del' + EV.replace(' el I', ' I') + ', contribuyendo al desarrollo académico y científico del evento.', 0]], ACAD] },
    moderacion: { label: 'Moderación', titulo: 'Reconocimiento', p: [
      [['participó satisfactoriamente en la ', 0], ['moderación académica', 1], [' del' + EV.replace(' el I', ' I') + ', contribuyendo al desarrollo académico y científico del evento.', 0]], ACAD] },
    coorganizacion: { label: 'Coorganización general', titulo: 'Reconocimiento', p: [
      [['participó en calidad de ', 0], ['coorganizadora general', 1], [' del' + EV.replace(' el I', ' I') + ', en representación del Capítulo Antioquia-Chocó de la Asociación Colombiana de Medicina Interna.', 0]],
      [['La presente constancia se expide por parte de los organizadores del I Simposio Cardiorrenometabólico, como reconocimiento a su liderazgo y compromiso con el evento.', 0]]] },
    organizacion: { label: 'Coordinación general', titulo: 'Reconocimiento', p: [
      [['hizo parte de la ', 0], ['coordinación general', 1], [' del' + EV.replace(' el I', ' I') + ' en la Facultad de Medicina de la Universidad de Antioquia, contribuyendo a su planeación y desarrollo.', 0]], COMP] },
    sala: { label: 'Coordinación de sala', titulo: 'Reconocimiento', p: [
      [['participó satisfactoriamente en la ', 0], ['coordinación de sala', 1], [' del' + EV.replace(' el I', ' I') + ', contribuyendo al desarrollo del evento.', 0]], COMP] },
    invitado: { label: 'Invitado especial', titulo: 'Reconocimiento', p: [
      [['participó en calidad de ', 0], ['invitado especial', 1], [' en' + EV + ' en la Facultad de Medicina de la Universidad de Antioquia, acompañando el desarrollo académico del evento.', 0]],
      [['La presente constancia se expide por parte de los organizadores del I Simposio Cardiorrenometabólico, como reconocimiento a su participación y acompañamiento.', 0]]] },
    voluntario: { label: 'Voluntariado', titulo: 'Reconocimiento', p: [
      [['participó satisfactoriamente como parte del ', 0], ['equipo de voluntariado', 1], [' del' + EV.replace(' el I', ' I') + ', contribuyendo al desarrollo del evento.', 0]], COMP] },
    apoyo: { label: 'Apoyo institucional', titulo: 'Reconocimiento', p: [
      [['brindó su ', 0], ['apoyo institucional', 1], [' al' + EV.replace(' el I', ' I') + ', y con él le dio aval, sentido y fuerza a este proyecto académico.', 0]],
      [['La presente constancia se expide por parte de los organizadores del I Simposio Cardiorrenometabólico, como reconocimiento a su respaldo y compromiso con el evento.', 0]]] },
    patrocinador: { label: 'Patrocinador', titulo: 'Reconocimiento', p: [
      [['participó en calidad de ', 0], ['patrocinador', 1], [' del' + EV.replace(' el I', ' I') + ', con el aporte de las escarapelas de identificación y los refrigerios para los asistentes.', 0]],
      [['La presente constancia se expide por parte de los organizadores del I Simposio Cardiorrenometabólico, como reconocimiento a su apoyo y compromiso con la formación académica.', 0]]] },
  };

  function qrPath(qrcode, text) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { d, n };
  }

  async function buildCert(PDFLib, fontkit, qrcode, res, p) {
    const { PDFDocument, rgb, setCharacterSpacing } = PDFLib;
    const role = ROLES[p.rol] || ROLES.asistente;
    const col = (c) => rgb(c[0], c[1], c[2]);
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    doc.setTitle(role.titulo + ' — I Simposio Cardiorrenometabólico');
    doc.setAuthor('SIMI · Universidad de Antioquia');
    doc.setSubject(p.nombre + ' · ' + role.label + ' · ' + p.codigo);
    doc.setKeywords(['verificación: ' + p.url]);
    doc.setCreator('I Simposio Cardiorrenometabólico');
    const f = {
      tit: await doc.embedFont(res.pfBI, { subset: true }),
      nom: await doc.embedFont(res.pfB, { subset: true }),
      r: await doc.embedFont(res.mR, { subset: true }),
      b: await doc.embedFont(res.mB, { subset: true }),
    };
    const page = doc.addPage([W, H]);
    const [tpl] = await doc.embedPdf(res.tpl, [0]);
    page.drawPage(tpl, { x: 0, y: 0, width: W, height: H });

    const text = (txt, font, size, x, yTop, color, sp = 0) => {
      if (sp) page.pushOperators(setCharacterSpacing(sp));
      page.drawText(txt, { x, y: H - yTop, size, font, color: col(color) });
      if (sp) page.pushOperators(setCharacterSpacing(0));
    };
    const width = (txt, font, size, sp = 0) => font.widthOfTextAtSize(txt, size) + sp * (txt.length - 1);
    const center = (txt, font, size, yTop, color, sp = 0) => text(txt, font, size, (W - width(txt, font, size, sp)) / 2, yTop, color, sp);

    center(role.titulo, f.tit, role.titulo.length > 16 ? 34 : 36, 153.4, VERDE);

    let ns = 30;
    while (ns > 18 && f.nom.widthOfTextAtSize(p.nombre, ns) > 620) ns -= 0.5;
    center(p.nombre, f.nom, ns, 269, TINTA);
    if (p.doc) center(p.tipo + ' ' + p.doc, f.r, 8.5, 305.1, GRIS, 1.6);

    const SZ = 10, MAXW = 600, LH = 15.6, lines = [];
    const wd = (w) => (w[1] ? f.b : f.r).widthOfTextAtSize(w[0], SZ);
    for (const par of role.p) {
      const words = [];
      for (const [t, bold] of par) for (const w of t.split(/(\s+)/)) if (w) words.push([w, bold]);
      let cur = [], cw = 0;
      for (const w of words) {
        const ww = wd(w);
        if (cw + ww > MAXW && /\S/.test(w[0]) && cur.length) {
          while (cur.length && !/\S/.test(cur[cur.length - 1][0])) cw -= wd(cur.pop());
          lines.push([cur, cw]); cur = []; cw = 0;
        }
        if (!cur.length && !/\S/.test(w[0])) continue;
        cur.push(w); cw += ww;
      }
      if (cur.length) lines.push([cur, cw]);
    }
    let y = 331.9;
    for (const [ws, lw] of lines) {
      let x = (W - lw) / 2;
      for (const [t, bold] of ws) {
        const font = bold ? f.b : f.r;
        page.drawText(t, { x, y: H - y, size: SZ, font, color: col(bold ? VERDE : TINTA) });
        x += font.widthOfTextAtSize(t, SZ);
      }
      y += LH;
    }

    // Bloque de verificación: QR + código
    const QS = 56, QX = 52, QY = 503;
    const { d, n } = qrPath(qrcode, p.url);
    page.drawSvgPath(d, { x: QX, y: H - QY, scale: QS / n, color: col(TINTA) });
    const TX = QX + QS + 10;
    text('VERIFICA ESTE CERTIFICADO', f.b, 5.5, TX, QY + 14, GRIS, 1.1);
    text(p.codigo, f.b, 8, TX, QY + 28, VERDE, 0.6);
    text('Escanea el código QR o ingresa', f.r, 6, TX, QY + 40, GRIS);
    text('el código en la página del simposio.', f.r, 6, TX, QY + 48.5, GRIS);

    return doc.save();
  }

  const api = { buildCert, ROLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : this);
