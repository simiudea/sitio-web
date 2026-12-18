/* SIMI UdeA · Cartas: PDF con el formato de las cartas del semillero (membrete, franja
   de logos, barra verde, número de página y bloques de firma) y limpieza de la imagen
   de la firma. Usa pdf-lib (ya está en ckm/certificados). Sin datos: todo lo recibe. */
(function () {
  "use strict";
  const BASE = new URL("../", document.currentScript ? document.currentScript.src : location.href).href; // raíz del sitio
  const PDFLIB = BASE + "ckm/certificados/pdf-lib.min.js";
  const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const ENTIDAD = "Semillero de Investigación en Medicina Interna\nUniversidad de Antioquia";

  // Página carta (612 × 792 pt), medidas tomadas de las cartas del SIMI
  const W = 612, H = 792, ML = 85, MR = 529, ANCHO = MR - ML;
  const TOP1 = 252, TOP = 84, BOTTOM = 688;
  const T = 12, LH = 14.2;          // cuerpo: Times 12
  const TS = 10.5, LHS = 12.4;      // bloque de firma
  const VERDE = [59 / 255, 134 / 255, 78 / 255];

  let libP = null;
  function cargarLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!libP) libP = new Promise((ok, ko) => {
      const s = document.createElement("script"); s.src = PDFLIB; s.onload = () => ok(window.PDFLib); s.onerror = () => { libP = null; ko(new Error("No se pudo cargar el generador de PDF. Revisa tu conexión.")); };
      document.head.appendChild(s);
    });
    return libP;
  }
  const cacheImg = {};
  async function bytes(url) {
    if (!cacheImg[url]) cacheImg[url] = fetch(url).then(r => { if (!r.ok) throw new Error("No se pudo cargar " + url); return r.arrayBuffer(); }).catch(e => { delete cacheImg[url]; throw e; });
    return cacheImg[url];
  }

  function fechaLarga(iso) {
    const p = String(iso || "").slice(0, 10).split("-").map(Number);
    if (p.length < 3 || !p[0]) return "";
    return MESES[p[1] - 1] + " " + p[2] + " de " + p[0];
  }

  // ---------- texto: **negrita**, «> » centrado, «- » viñeta ----------
  function runs(texto) {
    const out = []; const partes = String(texto).split("**");
    partes.forEach((t, i) => { if (t) out.push({ t, b: i % 2 === 1 }); });
    return out;
  }
  function palabras(rs) {
    const ws = []; let cur = null;
    for (const r of rs) {
      for (const ch of r.t) {
        if (/\s/.test(ch)) { cur = null; continue; }
        if (!cur) { cur = []; ws.push(cur); }
        const last = cur[cur.length - 1];
        if (last && last.b === r.b) last.t += ch; else cur.push({ t: ch, b: r.b });
      }
      // un cambio de negrita sin espacio sigue en la misma palabra
    }
    return ws;
  }

  async function generar(carta, firmantes, opts) {
    opts = opts || {};
    const L = await cargarLib();
    const { PDFDocument, StandardFonts, rgb, degrees } = L;
    const doc = await PDFDocument.create();
    doc.setTitle(carta.asunto || "Carta SIMI"); doc.setAuthor("Semillero de Investigación en Medicina Interna (SIMI) · Universidad de Antioquia");
    doc.setCreator("simiudea.com/miembros"); doc.setProducer("SIMI"); doc.setSubject(carta.consecutivo || "");
    const F = { r: await doc.embedFont(StandardFonts.TimesRoman), b: await doc.embedFont(StandardFonts.TimesRomanBold),
      i: await doc.embedFont(StandardFonts.TimesRomanItalic), h: await doc.embedFont(StandardFonts.Helvetica) };
    const [mem, fra] = await Promise.all([bytes(BASE + "assets/cartas/membrete.jpg"), bytes(BASE + "assets/cartas/franja-logos.jpg")]);
    const imgMem = await doc.embedJpg(mem), imgFra = await doc.embedJpg(fra);
    const NEGRO = rgb(0, 0, 0), GRIS = rgb(0.42, 0.45, 0.43), VER = rgb(VERDE[0], VERDE[1], VERDE[2]), VTXT = rgb(0.24, 0.47, 0.30);

    // caracteres que la fuente no puede escribir se cambian por equivalentes
    const okCh = {};
    function limpio(s, font) {
      let o = "";
      for (const ch0 of String(s)) {
        let ch = ch0;
        if (ch === "\t") ch = " ";
        if (okCh[ch] === undefined) { try { F.r.encodeText(ch); okCh[ch] = true; } catch (e) { okCh[ch] = false; } }
        if (!okCh[ch]) ch = ({ "≥": ">=", "≤": "<=", "→": "->", "✓": "v", "✔": "v", "−": "-", "‐": "-", "‑": "-", "′": "'", "″": '"' })[ch] || "";
        o += ch;
      }
      return o;
    }
    const wid = (t, b, size) => (b ? F.b : F.r).widthOfTextAtSize(t, size || T);

    let page = null, y = 0, n = 0;
    const paginas = [];
    function nuevaPagina() {
      page = doc.addPage([W, H]); n++; paginas.push(page);
      if (n === 1) {
        const mw = 342, mh = mw * imgMem.height / imgMem.width;
        page.drawImage(imgMem, { x: (W - mw) / 2, y: H - 26 - mh, width: mw, height: mh });
        y = TOP1;
      } else y = TOP;
      // barra verde lateral y franja inferior
      const top = n === 1 ? 240 : 95;
      page.drawRectangle({ x: W - 5.5, y: 0, width: 5.5, height: H - top, color: VER });
      page.drawRectangle({ x: 0, y: 0, width: W, height: 3.2, color: VER });
      const fw = 330, fh = fw * imgFra.height / imgFra.width;
      page.drawImage(imgFra, { x: (W - fw) / 2, y: 52, width: fw, height: fh });
      const l1a = "email: grupo.simi@udea.edu.co", l1b = "instagram: @simiudea", l2 = "Medellín · Antioquia · Colombia", fs = 8.6;
      const w1a = F.h.widthOfTextAtSize(l1a, fs), w1b = F.h.widthOfTextAtSize(l1b, fs), gap = 34;
      const x1 = (W - (w1a + gap + w1b)) / 2;
      page.drawText(l1a, { x: x1, y: 40, size: fs, font: F.h, color: VTXT });
      page.drawText(l1b, { x: x1 + w1a + gap, y: 40, size: fs, font: F.h, color: VTXT });
      page.drawText(l2, { x: (W - F.h.widthOfTextAtSize(l2, fs)) / 2, y: 28, size: fs, font: F.h, color: VTXT });
    }
    function asegurar(h) { if (y + h > BOTTOM) nuevaPagina(); }
    function texto(t, x, yy, size, font, color) { page.drawText(t, { x, y: H - yy, size, font, color: color || NEGRO }); }

    // párrafo con ajuste, negrita, justificado, centrado o viñeta
    function parrafo(raw, o) {
      o = o || {};
      let t = String(raw), centro = !!o.centro, vin = false;
      if (/^>\s?/.test(t)) { centro = true; t = t.replace(/^>\s?/, ""); }
      if (/^[-•]\s+/.test(t)) { vin = true; t = t.replace(/^[-•]\s+/, ""); }
      const size = o.size || T, lh = o.lh || LH, x0 = (o.x0 || ML) + (vin ? 18 : 0), ancho = (o.ancho || ANCHO) - (vin ? 18 : 0);
      const ws = palabras(runs(limpio(t)).map(r => (o.negrita ? { t: r.t, b: true } : r))).map(p => ({ p, w: p.reduce((a, s) => a + wid(s.t, s.b, size), 0) }));
      const esp = wid(" ", false, size);
      const lineas = []; let cur = [], cw = 0;
      for (const w of ws) {
        if (cur.length && cw + esp + w.w > ancho) { lineas.push(cur); cur = []; cw = 0; }
        cw += (cur.length ? esp : 0) + w.w; cur.push(w);
      }
      if (cur.length) lineas.push(cur);
      if (!lineas.length) { y += lh; return; }
      lineas.forEach((ln, i) => {
        asegurar(lh);
        y += lh;
        const total = ln.reduce((a, w) => a + w.w, 0), ult = i === lineas.length - 1;
        let gap = esp, x = x0;
        if (centro) x = x0 + (ancho - (total + esp * (ln.length - 1))) / 2;
        else if (o.derecha) x = x0 + ancho - (total + esp * (ln.length - 1));
        else if (!ult && ln.length > 1 && o.justificar !== false) gap = (ancho - total) / (ln.length - 1);
        if (vin && i === 0) texto("•", x - 12, y - 3, size, F.r);
        for (const w of ln) {
          for (const s of w.p) { texto(s.t, x, y - 3, size, s.b ? F.b : F.r); x += wid(s.t, s.b, size); }
          x += gap;
        }
      });
    }
    function bloque(lineasTxt, o) { String(lineasTxt || "").split(/\r?\n/).forEach((l, i) => l.trim() ? parrafo(l.trim(), Object.assign({ justificar: false }, o, i === 0 && o && o.primeraNegrita ? { negrita: true } : {})) : (y += LH)); }

    nuevaPagina();
    // fecha y ciudad, a la derecha
    parrafo(fechaLarga(carta.fecha), { derecha: true, justificar: false });
    parrafo(carta.ciudad || "Medellín, Antioquia", { derecha: true, justificar: false });
    y += LH * 2;
    if (carta.destinatario) { bloque(carta.destinatario, { primeraNegrita: true }); y += LH * 2; }
    parrafo("Asunto: " + (carta.asunto || ""), { justificar: true });
    y += LH;
    if (carta.saludo) { parrafo(carta.saludo, { justificar: false }); y += LH; }
    // cuerpo: párrafos separados por línea en blanco; dentro de un párrafo, cada salto de línea es un renglón
    const pars = String(carta.cuerpo || "").replace(/\r/g, "").split(/\n\s*\n/);
    pars.forEach((p, i) => {
      const lineas = p.split("\n").filter(l => l.trim());
      const lista = lineas.every(l => /^[-•]\s+/.test(l.trim()));
      lineas.forEach(l => parrafo(l.trim()));
      if (i < pars.length - 1) y += lista ? LH * 0.6 : LH;
    });
    y += LH;

    // ---------- firmas: dos columnas, como en las cartas del SIMI ----------
    const fs = (firmantes || []).slice().sort((a, b) => (a.orden || 0) - (b.orden || 0));
    const COLS = [[ML, 205], [312, 205]];
    // la despedida nunca queda sola: va en la misma página que la primera fila de firmas
    const fila1 = fs.length ? Math.max(...fs.slice(0, 2).map(f => altoBloque(f))) + 10 : 0;
    if (y + (carta.despedida ? LH : 0) + fila1 > BOTTOM) nuevaPagina();
    if (carta.despedida) parrafo(carta.despedida, { justificar: false });
    const imgs = await Promise.all(fs.map(async f => {
      if (!f.imagen) return null;
      try {
        const b = f.imagen instanceof ArrayBuffer ? f.imagen : await f.imagen.arrayBuffer();
        const u8 = new Uint8Array(b);
        return u8[0] === 0x89 ? await doc.embedPng(b) : await doc.embedJpg(b);
      } catch (e) { return null; }
    }));
    function altoBloque(f) {
      const ent = (f.entidad || ENTIDAD).split(/\r?\n/).filter(Boolean).length;
      return 62 + LHS * (1 + (f.identificacion ? 1 : 0) + (f.cargo ? 1 : 0) + ent) + 18;
    }
    y += 10;
    for (let i = 0; i < fs.length; i += 2) {
      const fila = fs.slice(i, i + 2);
      const alto = Math.max(...fila.map(altoBloque));
      asegurar(alto);
      const y0 = y;
      fila.forEach((f, k) => {
        const [x, w] = COLS[k], img = imgs[i + k];
        const yl = y0 + 62; // línea de firma
        if (img) {
          const s = Math.min(w * 0.88 / img.width, 58 / img.height), iw = img.width * s, ih = img.height * s;
          page.drawImage(img, { x: x + (w - iw) / 2, y: H - yl + 1, width: iw, height: ih });
        } else if (f.estado === "aprobada") {
          const t = "Firma aprobada" + (f.decidido_en ? " · " + new Date(f.decidido_en).toLocaleDateString("es-CO-u-nu-latn") : "");
          texto(limpio(t), x + (w - F.i.widthOfTextAtSize(limpio(t), 9)) / 2, yl - 8, 9, F.i, rgb(0.23, 0.53, 0.31));
        } else if (opts.borrador) {
          const t = f.estado === "rechazada" ? "Pidió cambios" : "Firma pendiente de aprobación";
          texto(t, x + (w - F.i.widthOfTextAtSize(t, 9)) / 2, yl - 8, 9, F.i, f.estado === "rechazada" ? rgb(0.75, 0.34, 0.08) : GRIS);
        }
        page.drawLine({ start: { x, y: H - yl }, end: { x: x + w, y: H - yl }, thickness: 0.8, color: NEGRO });
        let yy = yl;
        const ln = (t, b) => { yy += LHS; texto(limpio(t), x, yy - 2, TS, b ? F.b : F.r); };
        ln(f.nombre || f.nombre_actual || "", true);
        if (f.identificacion) ln(f.identificacion, true);
        if (f.cargo) ln(f.cargo, false);
        (f.entidad || ENTIDAD).split(/\r?\n/).filter(Boolean).forEach(l => ln(l, false));
      });
      y = y0 + alto;
    }

    // número de página, vertical junto a la barra verde
    paginas.forEach((p, i) => {
      const a = "Página", b = String(i + 1);
      p.drawText(a, { x: 584, y: 92, size: 9, font: F.h, color: NEGRO, rotate: degrees(90) });
      p.drawText(b, { x: 584, y: 92 + F.h.widthOfTextAtSize(a, 9) + 1, size: 15, font: F.h, color: NEGRO, rotate: degrees(90) });
    });
    if (opts.borrador) {
      paginas.forEach(p => p.drawText("VISTA PREVIA", { x: 150, y: 330, size: 64, font: F.h, color: rgb(0.85, 0.4, 0.1), opacity: 0.09, rotate: degrees(35) }));
    }
    return doc.save();
  }

  // ---------- firma: fondo transparente, recortada y liviana ----------
  async function procesarFirma(file) {
    if (!file || !/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw new Error("Sube una imagen PNG o JPG de tu firma.");
    if (file.size > 12 * 1024 * 1024) throw new Error("La imagen pesa más de 12 MB.");
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("No pudimos leer la imagen.")); i.src = url; });
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0, w, h);
      const d = cx.getImageData(0, 0, w, h), px = d.data;
      // fondo claro (papel) -> transparente; la tinta se conserva
      let minX = w, minY = h, maxX = -1, maxY = -1;
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
        const o = (yy * w + xx) * 4, lum = 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];
        let a = px[o + 3];
        if (lum >= 205) a = 0; else if (lum > 150) a = Math.round(a * (205 - lum) / 55);
        px[o + 3] = a;
        if (a > 40) { if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (yy < minY) minY = yy; if (yy > maxY) maxY = yy; }
      }
      if (maxX < 0 || (maxX - minX) < 20 || (maxY - minY) < 8) throw new Error("No encontramos el trazo de la firma. Usa una foto con fondo blanco y buena luz.");
      cx.putImageData(d, 0, 0);
      const pad = 6; minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
      const cw = maxX - minX + 1, ch = maxY - minY + 1, s = Math.min(1, 900 / cw, 360 / ch);
      const out = document.createElement("canvas"); out.width = Math.round(cw * s); out.height = Math.round(ch * s);
      out.getContext("2d").drawImage(cv, minX, minY, cw, ch, 0, 0, out.width, out.height);
      const blob = await new Promise(ok => out.toBlob(ok, "image/png"));
      return { blob, url: out.toDataURL("image/png"), ancho: out.width, alto: out.height };
    } finally { URL.revokeObjectURL(url); }
  }

  // ---------- ver el PDF como imágenes (funciona también en celulares) ----------
  let jsP = null;
  function cargarPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!jsP) jsP = new Promise((ok, ko) => {
      const s = document.createElement("script"); s.src = BASE + "ckm/certificados/pdf.min.js";
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + "ckm/certificados/pdf.worker.min.js"; ok(window.pdfjsLib); };
      s.onerror = () => { jsP = null; ko(new Error("No se pudo cargar el visor de PDF.")); };
      document.head.appendChild(s);
    });
    return jsP;
  }
  async function pintar(bytes, cont) {
    const lib = await cargarPdfJs();
    const pdf = await lib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
    const ancho = Math.max(280, Math.min(cont.clientWidth || 800, 900)), dpr = Math.min(2, window.devicePixelRatio || 1);
    for (let i = 1; i <= pdf.numPages; i++) {
      const pg = await pdf.getPage(i), v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: ancho / v0.width * dpr });
      const cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height; cv.className = "pdfpag";
      cv.style.width = ancho + "px"; cv.setAttribute("aria-label", "Página " + i);
      cont.appendChild(cv);
      await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
    }
    return pdf.numPages;
  }

  function nombreArchivo(carta) {
    const a = String(carta.asunto || "Carta").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w .,-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    return "SIMI - " + (carta.consecutivo ? carta.consecutivo + " - " : "") + a + ".pdf";
  }

  window.SIMI_CARTAS = { generar, procesarFirma, pintar, fechaLarga, nombreArchivo, ENTIDAD };
})();
