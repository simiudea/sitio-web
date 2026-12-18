/* SIMI · Editor visual de la página («✎ Editar página»).

   Para todos los visitantes: aplica el diseño guardado en Supabase (tabla «textos»).
   Para quien tiene el permiso «textos» y sesión iniciada en /miembros: editor tipo lienzo a pantalla completa
   (seleccionar, escribir, arrastrar, redimensionar, colores, fondos, bordes, imágenes, columnas, duplicar,
   eliminar, deshacer y rehacer, vista de PC y de celular, versiones).

   Cómo se guarda (tabla «textos», columna pagina = ruta de la página):
   - clave «diseno»: un JSON (columna estilo) con TODO el diseño: textos, estilos por tamaño de pantalla
     (b = todas, pc = solo PC, cel = solo celular), imágenes, enlaces, orden de los bloques, duplicados,
     elementos nuevos y eliminados. Cada elemento se identifica por su ruta en la página original
     (p. ej. «main>section:3>div>article:2») y una huella de su contenido (fp): si la página cambia y la
     huella ya no coincide, ese cambio no se aplica (así nunca cae en el lugar equivocado).
   - clave «seccion:#id» con estilo {h:true}: sección completa oculta (igual que antes).
   - Filas antiguas, una por texto con su huella del texto original: se siguen aplicando; al guardar con
     este editor pasan al JSON «diseno» y se borran.
   Idiomas (10 dic 2026): la página se escribe en español; i18n.js la traduce al inglés con su diccionario.
   En el editor, el botón ES | EN elige qué idioma se edita. Lo escrito en inglés va en «en» (misma forma que «tx»);
   estilos, imágenes, orden y lo demás son los mismos en los dos idiomas.
   El editor abre la misma página dentro de un marco con «?simi-lienzo=1»: este archivo hace de lienzo
   dentro del marco (selección, escritura, arrastre) y de panel fuera de él (estado, deshacer, guardar). */
(function () {
  "use strict";
  if (window.__simiEditor) return;
  window.__simiEditor = true;

  // ===================== 0. Configuración =====================
  var SB = "https://rxtptnjesbvxnqnulgqo.supabase.co";
  var KEY = "sb_publishable_wiGxtkGgCsDMos9mDTIQgQ_9xCEAM0V";
  var LS = "sb-rxtptnjesbvxnqnulgqo-auth-token";
  var CDN = "/vendor/supabase-2.120.1.js"; // copia propia y fija (antes jsDelivr @2 sin verificación)
  var BUCKET = "sitio";
  var PUB = SB + "/storage/v1/object/public/" + BUCKET + "/";
  var PAGE = window.SIMI_PAGINA || (location.pathname.replace(/index\.html$/, "") || "/"); // la versión B fija «/b/» aunque se muestre como simiudea.com
  var CACHE = "simi-diseno:" + PAGE, LSS = "simi-secciones:" + PAGE, SEC = "seccion:";
  var LIENZO = false;
  try { LIENZO = new URLSearchParams(location.search).get("simi-lienzo") === "1" && window.parent !== window && !!window.parent.SIMI_EDITOR; } catch (e) { LIENZO = false; }
  // Otra página del sitio que el editor abre a escondidas para «Buscar y reemplazar en todo el sitio»
  var ESCANEO = false;
  try { ESCANEO = !LIENZO && new URLSearchParams(location.search).get("simi-escaneo") === "1" && window.parent !== window && !!window.parent.SIMI_EDITOR; } catch (e) { ESCANEO = false; }

  var I18N = window.SIMI_I18N || null, EN = !!(I18N && I18N.lang === "en"); // idioma en que se ve esta página
  var INLINE = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, BR: 1, A: 1, SPAN: 1, SMALL: 1, SUP: 1, SUB: 1, MARK: 1 };
  // Lo que el editor nunca toca. #stage, #who y las tarjetas de #grid (versión A) las cambia la página sola.
  var NOEDIT = "script,style,noscript,template,link,meta,iframe,object,embed,video,audio,canvas,select,textarea,input,button,form,br,wbr,[data-no-edit],simi-editor,simi-lienzo,simi-idioma,#simi-ed,#simi-sec,#stage,#who,#grid>*";
  var DINAMICO = "[data-no-edit],#stage,#who,#grid>*"; // zonas que arma el código de la página
  var COLORES = { v: "#066533", o: "#9a7400", n: "#1d241f", g: "#5a625c", b: "#ffffff", r: "#D9661A" }; // editor anterior
  var ALIN = { l: "left", c: "center", r: "right", j: "justify" };
  var LADOS = ["top", "right", "bottom", "left"];

  // ===================== 1. Utilidades =====================
  function norm(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); }
  function huella(t) {
    var s = norm(t), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function joinKey(base, seg) {
    if (base === "@") return seg;
    return (base.charAt(0) === "~" && base.indexOf("|") < 0) ? base + "|" + seg : base + ">" + seg;
  }
  function padreOriginal(k) {
    if (k === "@") return null;
    var bar = k.indexOf("|"), gt = k.lastIndexOf(">");
    if (bar >= 0) return gt > bar ? k.slice(0, gt) : k.slice(0, bar);
    if (k.charAt(0) === "~") return null;
    return gt < 0 ? "@" : k.slice(0, gt);
  }
  function esDesc(k, a) { return k === a || k.indexOf(a + ">") === 0 || k.indexOf(a + "|") === 0; }
  function remap(k, de, a) { return k === de ? a : joinKey(a, k.slice(de.length + 1)); }
  function generado(k) { return k.charAt(0) === "~"; }
  function raizGen(k) { var b = k.indexOf("|"); return b < 0 ? k : k.slice(0, b); }
  function nuevoId(p) { return "~" + p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3); }
  function clonar(o) { return JSON.parse(JSON.stringify(o)); }
  function obj(x) { return x && typeof x === "object" && !Array.isArray(x) ? x : {}; }
  function vacioObj(o) { for (var k in o) return false; return true; }
  function estable(o) {
    return JSON.stringify(o, function (k, v) {
      if (v && typeof v === "object" && !Array.isArray(v)) { var r = {}; Object.keys(v).sort().forEach(function (x) { r[x] = v[x]; }); return r; }
      return v;
    });
  }
  function escHTML(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function ICONO(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>"; }
  var ICO = {
    pc: ICONO('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
    cel: ICONO('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'),
    deshacer: ICONO('<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12h-2" transform="translate(0 -6)"/>'),
    rehacer: ICONO('<path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 12h2" transform="translate(0 -6)"/>'),
    ojo: ICONO('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    mover: ICONO('<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>'),
    padre: ICONO('<path d="M12 19V6M6 11l6-6 6 6"/>'),
    arriba: ICONO('<path d="M6 15l6-6 6 6"/>'),
    abajo: ICONO('<path d="M6 9l6 6 6-6"/>'),
    duplicar: ICONO('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    basura: ICONO('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    restaurar: ICONO('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
    gotero: ICONO('<path d="M14 4l6 6-2 2-6-6zM12 6l-8 8v4h4l8-8"/>'),
    flecha: ICONO('<path d="M6 9l6 6 6-6"/>'),
    izq: ICONO('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>'),
    centro: ICONO('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>'),
    der: ICONO('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>'),
    just: ICONO('<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>'),
    texto: ICONO('<path d="M5 6h14M5 10h14M5 14h9"/>'),
    titulo: ICONO('<path d="M6 5v14M18 5v14M6 12h12"/>'),
    boton: ICONO('<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8"/>'),
    imagen: ICONO('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>'),
    caja: ICONO('<rect x="4" y="4" width="16" height="16" rx="3"/>'),
    espacio: ICONO('<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>'),
    linea: ICONO('<path d="M4 12h16"/>'),
    lapiz: ICONO('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
    enlace: ICONO('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    ayuda: ICONO('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.4v.6"/><path d="M12 16.8v.2"/>'),
    quitarF: ICONO('<path d="M5 5h11M10.5 5L8 19"/><path d="M14 14l6 6M20 14l-6 6"/>'),
    brocha: ICONO('<rect x="3" y="3" width="14" height="6" rx="1.5"/><path d="M17 6h3v5h-8v3"/><rect x="10.5" y="14" width="3" height="7" rx="1"/>'),
    codigo: ICONO('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'),
    iguales: ICONO('<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')
  };

  // ===================== 2. Textos sueltos y estado original =====================
  // Un texto que comparte caja con un ícono (p. ej. «Contacto» junto a su ícono) se envuelve en <simi-t>
  // para poder editarlo sin tocar el ícono. Se hace igual para todos, así las claves coinciden siempre.
  (function envolver(el) {
    var hayTexto = false, mixto = false, n;
    for (n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && norm(n.nodeValue)) hayTexto = true;
      else if (n.nodeType === 1 && !INLINE[n.tagName]) mixto = true;
    }
    if (hayTexto && mixto && el !== document.body) {
      [].slice.call(el.childNodes).forEach(function (t) {
        if (t.nodeType === 3 && norm(t.nodeValue)) { var w = document.createElement("simi-t"); el.insertBefore(w, t); w.appendChild(t); }
      });
    }
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
      if (c.tagName === "SIMI-T" || c.matches(NOEDIT) || c.tagName.toLowerCase() === "svg") continue;
      envolver(c);
    }
  })(document.body);

  var DOC0 = document.implementation.createHTMLDocument("");
  var PRISTINE = DOC0.importNode(document.body, true); // copia inerte: no carga imágenes ni corre nada
  var K2E = Object.create(null), E2K = new WeakMap();
  function registrar(el, k) {
    var cuenta = Object.create(null);
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
      var tag = c.tagName.toLowerCase();
      cuenta[tag] = (cuenta[tag] || 0) + 1;
      if (c.matches(NOEDIT)) continue;
      var ck = joinKey(k, tag + (cuenta[tag] > 1 ? ":" + cuenta[tag] : ""));
      K2E[ck] = c; E2K.set(c, ck);
      if (tag !== "svg") registrar(c, ck);
    }
  }
  function reRegistrar(el) {
    var k = E2K.get(el); if (!k || k === "@") return;
    for (var x in K2E) if (x !== k && esDesc(x, k)) delete K2E[x];
    registrar(el, k);
  }
  K2E["@"] = document.body; E2K.set(document.body, "@");
  registrar(document.body, "@");
  if (I18N) I18N.onBloque = function (el) { if (E2K.has(el)) reRegistrar(el); }; // un bloque traducido entero cambia sus hijos

  function ubicarEn(raiz, rel) {
    var el = raiz, ps = rel.split(">");
    for (var i = 0; i < ps.length && el; i++) {
      var m = ps[i].split(":"), tag = m[0], n = +(m[1] || 1), hit = null;
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName.toLowerCase() === tag && --n === 0) { hit = c; break; }
      el = hit;
    }
    return el;
  }
  var PLANT = {
    p: '<p class="simi-nuevo">Escribe aquí tu texto.</p>',
    h: '<h3 class="simi-nuevo">Nuevo título</h3>',
    btn: '<a class="btn simi-nuevo simi-nbtn" href="#">Botón</a>',
    img: '<img class="simi-nuevo simi-nimg" alt="">',
    caja: '<div class="simi-nuevo simi-ncaja"><p>Nueva caja: escribe aquí.</p></div>',
    esp: '<div class="simi-nuevo simi-nesp" aria-hidden="true"></div>',
    hr: '<hr class="simi-nuevo simi-nhr">'
  };
  Object.keys(PLANT).forEach(function (t) { PLANT[t + "2"] = PLANT[t].replace('class="', 'class="simi-n2 ').replace(' href="#"', ''); }); // agregados desde el 11 dic 2026
  var PCACHE = {};
  function plantilla(t) {
    if (!PLANT[t]) return null;
    if (!PCACHE[t]) { var d = DOC0.createElement("div"); d.innerHTML = PLANT[t]; PCACHE[t] = d.firstElementChild; }
    return PCACHE[t];
  }
  // Elemento original (inerte) que corresponde a una clave, también dentro de duplicados.
  function pristineOf(k, m, prof) {
    if ((prof || 0) > 30) return null;
    if (k === "@") return PRISTINE;
    if (!generado(k)) return ubicarEn(PRISTINE, k);
    var bar = k.indexOf("|"), raiz = bar < 0 ? k : k.slice(0, bar), rel = bar < 0 ? "" : k.slice(bar + 1), base = null;
    if (raiz.charAt(1) === "d") { var d = m && m.dup[raiz]; if (!d) return null; base = pristineOf(d.de, m, (prof || 0) + 1); }
    else if (raiz.charAt(1) === "n") { var n = m && m.nuevo[raiz]; if (!n) return null; base = plantilla(n.t + (n.v === 2 ? "2" : "")); }
    if (!base) return null;
    return rel ? ubicarEn(base, rel) : base;
  }
  function hijosPristinos(m, p) {
    var pe = pristineOf(p, m, 0); if (!pe) return [];
    var out = [], cuenta = {};
    for (var c = pe.firstElementChild; c; c = c.nextElementSibling) {
      var tag = c.tagName.toLowerCase(); cuenta[tag] = (cuenta[tag] || 0) + 1;
      if (c.matches(NOEDIT)) continue;
      out.push(joinKey(p, tag + (cuenta[tag] > 1 ? ":" + cuenta[tag] : "")));
    }
    return out;
  }
  var HCACHE = Object.create(null), FCACHE = Object.create(null);
  function hashOrig(k) {
    if (k in HCACHE) return HCACHE[k];
    var p = ubicarEn(PRISTINE, k);
    return (HCACHE[k] = p ? huella(p.textContent) : null);
  }
  function textoVisible(el, max) {
    var out = "";
    (function rec(n) {
      for (var c = n.firstChild; c && out.length < max * 6; c = c.nextSibling) {
        if (c.nodeType === 3) out += c.nodeValue;
        else if (c.nodeType === 1 && !c.matches(NOEDIT)) rec(c);
      }
    })(el);
    return norm(out).slice(0, max);
  }
  function fpDe(k) {
    if (k in FCACHE) return FCACHE[k];
    var p = k === "@" ? PRISTINE : ubicarEn(PRISTINE, k);
    if (!p) return (FCACHE[k] = null);
    var s = p.tagName.toLowerCase() + "|" + (p.id || "") + "|";
    if (p.tagName === "IMG") s += (p.getAttribute("src") || "").split("/").pop();
    else { var t = textoVisible(p, 60); s += t ? t : "." + (p.getAttribute("class") || ""); }
    return (FCACHE[k] = huella(s));
  }

  // ===================== 3. Saneamiento =====================
  var HREF_OK = /^(https?:|mailto:|tel:|#|\/|\.\.?\/|[\w-]+\/|[\w-]+\.html)/i;
  var COLOR_RE = /^(#[0-9a-f]{3,8}|transparent|currentcolor|rgba?\(\s*\d{1,3}(\.\d+)?\s*,\s*\d{1,3}(\.\d+)?\s*,\s*\d{1,3}(\.\d+)?\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
  var IMG_RE = new RegExp("^(" + PUB.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\w\\-./]+|/assets/[\\w\\-./]+|(\\.\\./)*assets/[\\w\\-./]+)$");
  var SEGRE = "[a-z][a-z0-9-]*(?::\\d+)?", RELRE = SEGRE + "(?:>" + SEGRE + ")*";
  var KRE = new RegExp("^(?:@|" + RELRE + "|~[dn][a-z0-9]{4,12}(?:\\|" + RELRE + ")?)$");
  function okK(k) { return typeof k === "string" && k.length <= 400 && KRE.test(k); }
  function rango(min, max, dec) { var f = Math.pow(10, dec || 0); return function (v) { return typeof v === "number" && isFinite(v) && v >= min && v <= max ? Math.round(v * f) / f : undefined; }; }
  function uno() { var l = [].slice.call(arguments); return function (v) { return l.indexOf(v) >= 0 ? v : undefined; }; }
  function col(v) { return typeof v === "string" && COLOR_RE.test(v.trim()) ? v.trim() : undefined; }
  function med(v) { return typeof v === "string" && /^(auto|\d{1,4}(\.\d{1,2})?(px|%|vw|vh))$/.test(v) ? v : undefined; }
  function urlImg(v) { return typeof v === "string" && v.length < 600 && IMG_RE.test(v) ? v : undefined; }
  function sino(v) { return v === true || v === false ? v : undefined; }
  var FUENTES = {
    m: ["Montserrat", "Montserrat,system-ui,sans-serif", "Montserrat:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,400;1,700"],
    t: ["Tinos", "Tinos,'Times New Roman',serif", "Tinos:ital,wght@0,400;0,700;1,400;1,700"],
    p: ["Poppins", "Poppins,system-ui,sans-serif", "Poppins:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,400"],
    o: ["Open Sans", "'Open Sans',system-ui,sans-serif", "Open+Sans:ital,wght@0,300;0,400;0,600;0,700;0,800;1,400"],
    r: ["Raleway", "Raleway,system-ui,sans-serif", "Raleway:ital,wght@0,300;0,400;0,600;0,700;0,800;0,900;1,400"],
    l: ["Lora", "Lora,Georgia,serif", "Lora:ital,wght@0,400;0,600;0,700;1,400"],
    f: ["Playfair Display", "'Playfair Display',Georgia,serif", "Playfair+Display:ital,wght@0,400;0,600;0,700;0,800;0,900;1,400"],
    s: ["Sistema", "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif"],
    g: ["Georgia", "Georgia,'Times New Roman',serif"]
  };
  var PROPS = {
    color: col, bg: col, bgi: urlImg, bgo: rango(0, 0.85, 2), bgs: uno("cover", "contain"), sk: col, fl: col,
    bga: rango(0, 0.95, 2), bgc: col, bgp: uno("center", "top", "bottom", "left", "right"), bgf: sino,
    bw: rango(0, 24), bs: uno("solid", "dashed", "dotted", "double", "none"), bc: col, br: rango(0, 999),
    sh: rango(0, 3), op: rango(0, 1, 2),
    ff: function (v) { return FUENTES[v] ? v : undefined; },
    fs: rango(6, 220, 1), fw: uno(300, 400, 500, 600, 700, 800, 900), fi: sino,
    tt: uno("none", "uppercase", "lowercase", "capitalize"), td: uno("none", "underline", "line-through"),
    ta: uno("left", "center", "right", "justify"), lh: rango(0.7, 3.5, 2), ls: rango(-5, 40, 1),
    pt: rango(0, 400), pr: rango(0, 400), pb: rango(0, 400), pl: rango(0, 400),
    mt: rango(-400, 800), mb: rango(-400, 800), ml: rango(-400, 800), mr: rango(-400, 800), mx: uno("l", "c", "r"),
    w: med, mw: med, h: med, mh: med,
    ar: uno("auto", "1/1", "4/3", "3/4", "16/9", "9/16", "3/2", "2/3", "21/9"), of: uno("cover", "contain", "fill"),
    lay: uno("normal", "apilar", "cols", "fila"), cols: rango(1, 12), gap: rango(0, 200),
    ai: uno("start", "center", "end", "stretch"), jc: uno("start", "center", "end", "space-between", "space-around"),
    span: rango(1, 12), tx: rango(-3000, 3000), ty: rango(-3000, 3000), rot: rango(-180, 180), z: rango(-20, 200), zp: sino,
    oc: sino
  };
  var TIPOS = { p: 1, h: 1, btn: 1, img: 1, caja: 1, esp: 1, hr: 1 };
  function limpiarProps(o) {
    var r = {};
    if (!o || typeof o !== "object") return r;
    for (var p in PROPS) if (Object.prototype.hasOwnProperty.call(o, p)) { var v = PROPS[p](o[p]); if (v !== undefined) r[p] = v; }
    return r;
  }
  function modeloVacio() { return { v: 1, tx: {}, en: {}, st: {}, img: {}, lnk: {}, dup: {}, nuevo: {}, orden: {}, del: {}, fp: {}, sec: {} }; }
  function limpiarModelo(m) {
    var r = modeloVacio(), k, o;
    if (!m || typeof m !== "object") return r;
    var tx = obj(m.tx), st = obj(m.st), im = obj(m.img), ln = obj(m.lnk), du = obj(m.dup), nu = obj(m.nuevo), or = obj(m.orden), de = obj(m.del), fp = obj(m.fp), se = obj(m.sec);
    for (k in tx) if (okK(k) && obj(tx[k]) && typeof tx[k].h === "string" && tx[k].h.length <= 40000) {
      r.tx[k] = { h: limpiar(tx[k].h) };
      if (typeof tx[k].o === "string" && /^[0-9a-f]{8}$/.test(tx[k].o)) r.tx[k].o = tx[k].o;
    }
    var en = obj(m.en);
    for (k in en) if (okK(k) && obj(en[k]) && typeof en[k].h === "string" && en[k].h.length <= 40000) {
      r.en[k] = { h: limpiar(en[k].h) };
      if (typeof en[k].o === "string" && /^[0-9a-f]{8}$/.test(en[k].o)) r.en[k].o = en[k].o;
      if (en[k].a === 1) r.en[k].a = 1;
      if (typeof en[k].de === "string" && /^[0-9a-f]{8}$/.test(en[k].de)) r.en[k].de = en[k].de;
    }
    for (k in st) if (okK(k)) {
      o = {};
      ["b", "pc", "cel"].forEach(function (s) { var p = limpiarProps(st[k] && st[k][s]); if (!vacioObj(p)) o[s] = p; });
      if (!vacioObj(o)) r.st[k] = o;
    }
    for (k in im) if (okK(k) && obj(im[k])) {
      o = {}; var s = urlImg(im[k].src);
      if (s) o.src = s;
      if (typeof im[k].alt === "string") o.alt = im[k].alt.slice(0, 300);
      if (!vacioObj(o)) r.img[k] = o;
    }
    for (k in ln) if (okK(k) && typeof ln[k] === "string" && HREF_OK.test(ln[k].trim()) && !/[\s"'<>`]/.test(ln[k].trim())) r.lnk[k] = ln[k].trim().slice(0, 600);
    for (k in du) if (/^~d[a-z0-9]{4,12}$/.test(k) && obj(du[k]) && okK(du[k].de) && raizGen(du[k].de) !== k) r.dup[k] = { de: du[k].de };
    for (k in nu) if (/^~n[a-z0-9]{4,12}$/.test(k) && obj(nu[k]) && TIPOS[nu[k].t]) { r.nuevo[k] = { t: nu[k].t }; if (nu[k].v === 2) r.nuevo[k].v = 2; }
    for (k in or) if (okK(k) && Array.isArray(or[k])) {
      var vistos = {};
      r.orden[k] = or[k].filter(function (x) { if (!okK(x) || vistos[x] || x === k) return false; vistos[x] = 1; return true; }).slice(0, 600);
    }
    for (k in de) if (okK(k) && de[k] === true) r.del[k] = true;
    for (k in fp) if (okK(k) && typeof fp[k] === "string" && /^[0-9a-f]{8}$/.test(fp[k])) r.fp[k] = fp[k];
    for (k in se) if (k.indexOf(SEC) === 0 && k.length < 300 && se[k] === true) r.sec[k] = true;
    return r;
  }
  function colorDeEstilo(s) { var m = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(s || ""); return m ? col(m[1].trim()) || null : null; }
  function limpiar(html) {
    var t = document.createElement("template"); t.innerHTML = html;
    (function pasar(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || !INLINE[c.tagName]) {
          if (c.nodeType === 1 && !c.matches("script,style,iframe,object,embed,template")) {
            pasar(c);
            if (/^(DIV|P)$/.test(c.tagName) && c.previousSibling) n.insertBefore(document.createElement("br"), c);
            while (c.firstChild) n.insertBefore(c.firstChild, c);
          }
          n.removeChild(c); return;
        }
        var href = c.tagName === "A" ? (c.getAttribute("href") || "") : null;
        var target = c.tagName === "A" ? c.getAttribute("target") : null;
        var color = c.tagName === "SPAN" ? colorDeEstilo(c.getAttribute("style")) : null;
        var cls = c.getAttribute("class");
        while (c.attributes.length) c.removeAttribute(c.attributes[0].name);
        if (cls && /^[\w -]{1,120}$/.test(cls)) c.setAttribute("class", cls); // las clases de la página dan el formato (no ejecutan nada)
        if (href !== null && HREF_OK.test(href.trim())) {
          c.setAttribute("href", href.trim());
          if (target === "_blank") { c.setAttribute("target", "_blank"); c.setAttribute("rel", "noopener"); }
        }
        if (color) c.setAttribute("style", "color:" + color);
        pasar(c);
      });
    })(t.content);
    return t.innerHTML;
  }

  // ---------- Bloques de texto (lo que se edita escribiendo) ----------
  function esTextoEl(el) {
    if (!norm(el.textContent)) return false;
    var hijos = el.getElementsByTagName("*");
    for (var i = 0; i < hijos.length; i++) if (!INLINE[hijos[i].tagName]) return false;
    for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && norm(c.nodeValue)) return true;
    for (c = el.firstElementChild; c; c = c.nextElementSibling) { var d = getComputedStyle(c).display; if (d !== "inline" && d !== "contents" && d !== "none") return false; }
    return true;
  }
  function bloquesTexto() {
    var S = new Set();
    (function rec(el) {
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
        if (!E2K.has(c)) continue;
        var t = c.tagName.toLowerCase();
        if (t === "img" || t === "svg" || t === "hr") continue;
        if (esTextoEl(c)) S.add(c); else rec(c);
      }
    })(document.body);
    return S;
  }
  function nombreEl(e, TXT) {
    var t = e.tagName.toLowerCase(), c = " " + (e.getAttribute("class") || "") + " ";
    if (/ (btn|cert-btn|login|cert-mini|simi-nbtn) /.test(c)) return "Botón";
    if (/ simi-ncaja /.test(c)) return "Caja";
    if (/ simi-nesp /.test(c)) return "Espacio";
    if (e.id === "top" || / top /.test(c)) return "Barra superior";
    if (t === "header" && e.parentElement && e.parentElement.closest("section")) return "Encabezado de la sección";
    var n = { section: "Sección", img: "Imagen", svg: "Ícono", p: "Párrafo", ul: "Lista", ol: "Lista", li: "Elemento de lista", a: "Enlace", nav: "Menú", header: "Encabezado", footer: "Pie de página", figure: "Figura", figcaption: "Pie de foto", article: "Tarjeta", aside: "Panel lateral", main: "Contenido", hr: "Línea", small: "Texto pequeño", "simi-t": "Texto", b: "Texto destacado", strong: "Texto destacado" }[t];
    if (n) return n;
    if (/^h[1-6]$/.test(t)) return "Título";
    if (/ card /.test(c)) return "Tarjeta";
    if (TXT && TXT.has(e)) return "Texto";
    var nh = 0, solo = null;
    for (var h = e.firstElementChild; h; h = h.nextElementSibling) if (E2K.has(h) || h.matches(DINAMICO)) { nh++; solo = h; }
    if (nh === 1 && solo.tagName.toLowerCase() === "svg") return "Caja del ícono";
    if (nh === 1 && solo.tagName === "IMG") return "Caja de la imagen";
    var d = getComputedStyle(e).display;
    if (nh > 1 && d.indexOf("grid") >= 0) return "Cuadrícula";
    if (nh > 1 && d.indexOf("flex") >= 0) return "Grupo";
    return "Bloque";
  }

  // ---------- Buscar y reemplazar dentro de los textos (sin tocar el formato) ----------
  function esLetra(c) { return !!c && c.toLowerCase() !== c.toUpperCase(); }
  function coincidencias(s, q, op) { // [inicio, fin] de cada vez que aparece q en s
    var out = [], re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), op.mayus ? "g" : "gi"), m;
    while ((m = re.exec(s))) {
      var i = m.index, f = i + m[0].length;
      if (!op.palabra || (!esLetra(s.charAt(i - 1)) && !esLetra(s.charAt(f)))) out.push([i, f]);
      if (!m[0].length) re.lastIndex++;
    }
    return out;
  }
  function nodosDeTexto(raiz) {
    var out = [], w = (raiz.ownerDocument || document).createTreeWalker(raiz, 4, null), n;
    while ((n = w.nextNode())) out.push(n);
    return out;
  }
  function adaptarMayus(m, r) { // «miembros» → «integrantes», «MIEMBROS» → «INTEGRANTES»
    if (m.length > 1 && m === m.toUpperCase() && m !== m.toLowerCase()) return r.toUpperCase();
    if (m === m.toLowerCase() && m !== m.toUpperCase()) return r.toLowerCase();
    if (esLetra(m.charAt(0)) && m.charAt(0) === m.charAt(0).toUpperCase() && esLetra(r.charAt(0))) return r.charAt(0).toUpperCase() + r.slice(1);
    return r;
  }
  function contarEn(el, q, op) { var n = 0; nodosDeTexto(el).forEach(function (t) { n += coincidencias(t.nodeValue, q, op).length; }); return n; }
  function reemplazarEn(el, q, r, op) { // trabaja sobre una copia: devuelve el HTML nuevo y cuántas veces cambió
    var c = el.cloneNode(true), n = 0;
    nodosDeTexto(c).forEach(function (t) {
      var s = t.nodeValue, pos = coincidencias(s, q, op), out = "", ult = 0;
      if (!pos.length) return;
      pos.forEach(function (p) { out += s.slice(ult, p[0]) + (op.mayus ? r : adaptarMayus(s.slice(p[0], p[1]), r)); ult = p[1]; });
      t.nodeValue = out + s.slice(ult); n += pos.length;
    });
    return { h: limpiar(c.innerHTML), n: n };
  }
  function muestraDe(el, q, op) {
    var s = norm(el.textContent), p = coincidencias(s, q, op)[0];
    if (!p) return s.slice(0, 70);
    var ini = Math.max(0, p[0] - 28), fin = Math.min(s.length, p[1] + 28);
    return (ini > 0 ? "…" : "") + s.slice(ini, fin) + (fin < s.length ? "…" : "");
  }
  function ponerTexto(m, k, h) { // guarda el texto de un elemento (o lo quita si volvió a ser el original)
    var p = pristineOf(k, m, 0), orig = p ? limpiar(p.innerHTML) : null;
    if (orig !== null && norm(h) === norm(orig)) delete m.tx[k];
    else m.tx[k] = generado(k) ? { h: h } : { h: h, o: hashOrig(k) };
  }
  // Lo que se guarda en la fila «diseno»: el modelo limpio y las huellas de los elementos que usa
  function paraGuardar(m0) {
    var m = limpiarModelo(m0), usadas = {};
    m.fp = {};
    ["tx", "en", "st", "img", "lnk", "del", "orden"].forEach(function (map) { Object.keys(m[map]).forEach(function (k) { usadas[k] = 1; }); });
    Object.keys(m.orden).forEach(function (p) { m.orden[p].forEach(function (k) { usadas[k] = 1; }); });
    Object.keys(m.dup).forEach(function (d) { usadas[m.dup[d].de] = 1; });
    Object.keys(usadas).forEach(function (k) { if (k !== "@" && !generado(k)) { var f = fpDe(k); if (f) m.fp[k] = f; } });
    var diseno = clonar(m); delete diseno.sec;
    var vacio = ["tx", "en", "st", "img", "lnk", "dup", "nuevo", "orden", "del"].every(function (x) { return vacioObj(diseno[x]); });
    return { m: m, diseno: diseno, vacio: vacio };
  }
  // Páginas que cargan editor.js (las nuevas también se descubren solas siguiendo los enlaces)
  var PAGINAS_SITIO = ["/", "/b/", "/ckm/", "/ckm/certificados/"].concat(["aristizabal", "bernal", "bohorquez", "builes", "calderon", "cano", "delaespriella", "garcia", "gomez", "hernandez", "jaramillo", "leal", "martinez", "morillo", "narvaez", "pacheco", "ramirez", "renteria", "sussmann", "villa", "zapata"].map(function (n) { return "/ckm/ponentes/" + n + "/"; }));
  var NOMBRES_PAGINA = { "/": "Página principal (versión A)", "/b/": "Versión B", "/ckm/": "Simposio CKM", "/ckm/certificados/": "Certificados del simposio" };
  function tituloPagina() {
    if (NOMBRES_PAGINA[PAGE]) return NOMBRES_PAGINA[PAGE];
    var h = document.querySelector("h1"), t = norm((h && h.textContent) || document.title || PAGE).slice(0, 60);
    return /^\/ckm\/ponentes\//.test(PAGE) ? "Ponente: " + t : t;
  }

  // ===================== 4. Aplicar un diseño a esta página =====================
  var SOMBRAS = ["none", "0 4px 14px -6px rgba(0,0,0,.28)", "0 14px 34px -12px rgba(0,0,0,.35)", "0 26px 60px -18px rgba(0,0,0,.5)"];
  var DESV = "opacity:.38!important;outline:2px dashed #D9661A!important;outline-offset:-2px!important";
  function rgbDe(c) { // «#rrggbb» o «#rgb» → «r,g,b»
    var h = String(c || "").replace("#", ""); if (h.length === 3) h = h.split("").map(function (x) { return x + x; }).join("");
    if (!/^[0-9a-f]{6}$/i.test(h)) return "0,0,0";
    return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }).join(",");
  }
  function decl(p, inl) {
    var d = [];
    function add(a, v) { d.push(a + ":" + v + "!important"); }
    if (p.color) add("color", p.color);
    if (p.sk) add("stroke", p.sk);
    if (p.fl) add("fill", p.fl);
    if (p.bgi) { // capas, de arriba abajo: color encima (bgc+bgo), velo del color de fondo (= transparencia de la foto), la foto
      var capas = [], velo = function (c, a) { var x = rgbDe(c); return "linear-gradient(rgba(" + x + "," + a + "),rgba(" + x + "," + a + "))"; };
      if (p.bgo) capas.push(velo(p.bgc || "#000000", p.bgo));
      if (p.bga) capas.push(velo(p.bg && p.bg !== "transparent" ? p.bg : "#ffffff", p.bga));
      capas.push('url("' + p.bgi + '")');
      add("background-image", capas.join(","));
      add("background-size", p.bgs || "cover"); add("background-position", p.bgp || "center"); add("background-repeat", "no-repeat");
      if (p.bgf) add("background-attachment", "fixed");
    } else if (p.bg) add("background-image", "none");
    if (p.bg) add("background-color", p.bg);
    if (p.bw != null) { add("border-width", p.bw + "px"); add("border-style", p.bs || (p.bw ? "solid" : "none")); }
    else if (p.bs) add("border-style", p.bs);
    if (p.bc) add("border-color", p.bc);
    if (p.br != null) add("border-radius", p.br + "px");
    if (p.sh != null) add("box-shadow", SOMBRAS[p.sh]);
    if (p.op != null) add("opacity", p.op);
    if (p.ff) add("font-family", FUENTES[p.ff][1]);
    if (p.fs) add("font-size", p.fs + "px");
    if (p.fw) add("font-weight", p.fw);
    if (p.fi != null) add("font-style", p.fi ? "italic" : "normal");
    if (p.tt) add("text-transform", p.tt);
    if (p.td) add("text-decoration", p.td);
    if (p.ta) add("text-align", p.ta);
    if (p.lh) add("line-height", p.lh);
    if (p.ls != null) add("letter-spacing", p.ls + "px");
    ["pt", "pr", "pb", "pl"].forEach(function (x, i) { if (p[x] != null) add("padding-" + LADOS[i], p[x] + "px"); });
    if (p.mt != null) add("margin-top", p.mt + "px");
    if (p.mb != null) add("margin-bottom", p.mb + "px");
    if (p.mx) { add("margin-left", p.mx === "l" ? "0" : "auto"); add("margin-right", p.mx === "r" ? "0" : "auto"); }
    else { if (p.ml != null) add("margin-left", p.ml + "px"); if (p.mr != null) add("margin-right", p.mr + "px"); }
    if (p.w) add("width", p.w);
    if (p.mw) add("max-width", p.mw);
    if (p.h) add("height", p.h);
    if (p.mh) add("min-height", p.mh);
    if (p.ar) add("aspect-ratio", p.ar === "auto" ? "auto" : p.ar.replace("/", " / "));
    if (p.of) add("object-fit", p.of);
    var lay = p.lay || (p.cols ? "cols" : null);
    if (lay === "cols") { add("display", "grid"); add("grid-template-columns", "repeat(" + (p.cols || 2) + ",minmax(0,1fr))"); }
    else if (lay === "fila") { add("display", "flex"); add("flex-direction", "row"); add("flex-wrap", "wrap"); }
    else if (lay === "apilar") { add("display", "flex"); add("flex-direction", "column"); }
    else if (lay === "normal") add("display", "block");
    if (p.gap != null) add("gap", p.gap + "px");
    if (p.ai) add("align-items", p.ai);
    if (p.jc) add("justify-content", p.jc);
    if (p.span) add("grid-column", "span " + p.span);
    if (inl && !lay && (p.tx || p.ty || p.rot || p.w || p.h || p.mh)) add("display", "inline-block"); // sin caja no se mueve, gira ni cambia de tamaño
    if (p.tx || p.ty) add("translate", (p.tx || 0) + "px " + (p.ty || 0) + "px");
    if (p.rot) add("rotate", p.rot + "deg");
    if (p.z != null) { add("z-index", p.z); if (p.zp) add("position", "relative"); }
    return d.join(";");
  }
  function mezclar(a, b) { var r = {}, k; for (k in a || {}) r[k] = a[k]; for (k in b || {}) r[k] = b[k]; return r; }
  function ocultoEn(st, s) { return st[s] && "oc" in st[s] ? !!st[s].oc : !!(st.b && st.b.oc); }

  var R = { sig: null, gen: [], tocados: {}, tx: {}, img: {}, lnk: {}, css: null, valido: {} };
  var SIDS = Object.create(null), nsid = 0;
  function sid(k) { return SIDS[k] || (SIDS[k] = "s" + (++nsid).toString(36)); }
  function vale(k, m) {
    if (k in R.valido) return R.valido[k];
    R.valido[k] = false; // si hay un ciclo, queda inválido
    var ok;
    if (k === "@") ok = true;
    else if (!generado(k)) ok = !m.fp[k] || m.fp[k] === fpDe(k);
    else {
      var r = raizGen(k);
      ok = r.charAt(1) === "d" ? !!(m.dup[r] && vale(m.dup[r].de, m)) : !!m.nuevo[r];
      if (ok && k !== r) ok = vale(r, m);
    }
    return (R.valido[k] = ok);
  }
  function colocar(pe, lista) {
    var set = new Set(lista), ultimo = -1, hijos = pe.children;
    for (var i = 0; i < hijos.length; i++) if (set.has(hijos[i])) ultimo = i;
    var marca = ultimo >= 0 ? hijos[ultimo].nextElementSibling : null;
    lista.forEach(function (e) { if (e !== marca) pe.insertBefore(e, marca); });
  }
  function quitarIds(e) { e.removeAttribute("id"); e.querySelectorAll("[id]").forEach(function (x) { x.removeAttribute("id"); }); }
  function reconstruir(m) {
    R.gen.forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
    R.gen = [];
    for (var x in K2E) if (generado(x)) delete K2E[x];
    Object.keys(R.tocados).forEach(function (p) {
      var pe = K2E[p]; if (!pe) return;
      colocar(pe, hijosPristinos(m, p).map(function (k) { return K2E[k]; }).filter(Boolean));
    });
    R.tocados = {};
    Object.keys(m.dup).concat(Object.keys(m.nuevo)).forEach(function (g) {
      if (!vale(g, m)) return;
      var p = pristineOf(g, m, 0); if (!p) return;
      var e = document.importNode(p, true);
      quitarIds(e);
      e.setAttribute("data-simi-gen", "");
      K2E[g] = e; E2K.set(e, g); registrar(e, g);
      R.gen.push(e);
    });
    Object.keys(m.orden).forEach(function (p) {
      if (!vale(p, m)) return;
      var pe = K2E[p]; if (!pe) return;
      var lista = [];
      m.orden[p].forEach(function (k) { var e = vale(k, m) && K2E[k]; if (e && e !== pe && !e.contains(pe) && lista.indexOf(e) < 0) lista.push(e); });
      colocar(pe, lista);
      R.tocados[p] = 1;
      lista.forEach(function (e) { var po = padreOriginal(E2K.get(e)); if (po && !generado(po)) R.tocados[po] = 1; });
    });
  }
  function profundidad(k) { return (k.match(/[>|]/g) || []).length; }
  function porProf(a, b) { return profundidad(a) - profundidad(b); }
  // Texto en inglés de una clave: lo escrito en inglés en el editor; si no hay, el texto editado en español
  // traducido con el diccionario (o, si el diccionario no lo tiene, en español y marcado como «falta»).
  function vigente(k, t) { return t && (generado(k) || !t.o || t.o === hashOrig(k)); }
  function planoDe(h) { return new DOMParser().parseFromString("<body>" + h, "text/html").body.textContent; }
  // huella del español vigente de una clave (el editado o el original): dice si el inglés quedó desactualizado
  function huellaEs(k, m) {
    var t = m.tx[k]; if (vigente(k, t)) return huella(planoDe(t.h));
    var p = pristineOf(k, m, 0); return p ? huella(p.textContent) : null;
  }
  function enDesact(k, m) { var e = m.en[k]; return !!(e && e.de && e.de !== huellaEs(k, m)); }
  // ---------- Traducción automática del español editado ----------
  // Usa el traductor que Chrome trae integrado en computador (gratis, sin claves, traduce en el propio equipo).
  // Lo traducido se marca con a:1; lo que se escribe a mano en EN no lleva «a» y nunca se pisa solo.
  var TRAD = null;
  function conPlazo(p, ms) { return Promise.race([Promise.resolve(p), new Promise(function (ok) { setTimeout(function () { ok(null); }, ms); })]); }
  function traductor() {
    if (TRAD) return TRAD;
    var o = { sourceLanguage: "es", targetLanguage: "en" };
    if (!window.Translator || !window.Translator.create) return (TRAD = Promise.resolve(null));
    TRAD = conPlazo(window.Translator.availability ? window.Translator.availability(o) : "available", 5000).then(function (a) {
      return !a || a === "unavailable" ? null : window.Translator.create(o); // la primera vez Chrome descarga el paquete es→en
    }).catch(function () { TRAD = null; return null; });
    return TRAD;
  }
  function traducirHtml(tr, h) { // traduce cada trozo de texto y conserva negritas, enlaces, etc.
    var d = new DOMParser().parseFromString("<body>" + h, "text/html"), w = d.createTreeWalker(d.body, 4), n, nodos = [];
    while ((n = w.nextNode())) if (/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(n.nodeValue)) nodos.push(n);
    return Promise.all(nodos.map(function (n) {
      var x = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.nodeValue);
      return conPlazo(tr.translate(x[2]), 15000).then(function (t) { if (typeof t !== "string") throw new Error("sin respuesta"); n.nodeValue = x[1] + t + x[3]; });
    })).then(function () { return limpiar(d.body.innerHTML); });
  }
  // Qué textos necesitan inglés nuevo: español editado sin inglés, o con inglés automático de un español anterior.
  // «solo» = una clave a la fuerza (botón «Traducir de nuevo»), aunque su inglés sea a mano.
  function pendientesEn(m, solo) {
    var out = [];
    if (!solo) Object.keys(m.en).forEach(function (k) { if (m.en[k].a && !m.tx[k]) out.push({ k: k, quitar: true }); });
    Object.keys(m.tx).forEach(function (k) {
      if (solo && k !== solo) return;
      var e = m.en[k], t = m.tx[k], hs = huella(planoDe(t.h));
      if (!solo && e && (!e.a || e.de === hs)) return;
      out.push({ k: k, es: t.h, de: hs, o: t.o });
    });
    return out;
  }
  function traducirModelo(m, solo) { // → Promise<{cambios, n, falta}>
    var lista = pendientesEn(m, solo), trad = lista.filter(function (x) { return !x.quitar; });
    if (!lista.length) return Promise.resolve({ cambios: [], n: 0, falta: 0 });
    return (trad.length ? conPlazo(traductor(), 30000) : Promise.resolve(null)).then(function (tr) {
      return Promise.all(trad.map(function (x) { return tr ? traducirHtml(tr, x.es).then(function (h) { x.h = h; return x; }, function () { return null; }) : null; }));
    }).then(function (res) {
      var hechos = res.filter(Boolean);
      return { cambios: lista.filter(function (x) { return x.quitar; }).concat(hechos), n: hechos.length, falta: trad.length - hechos.length };
    });
  }
  function ponerCambiosEn(m, cambios) { // solo si el español no volvió a cambiar mientras se traducía
    cambios.forEach(function (x) {
      if (x.quitar) { if (m.en[x.k] && m.en[x.k].a && !m.tx[x.k]) delete m.en[x.k]; return; }
      if (!m.tx[x.k] || huella(planoDe(m.tx[x.k].h)) !== x.de) return;
      var e = { h: x.h, a: 1, de: x.de }; if (x.o) e.o = x.o; m.en[x.k] = e;
    });
  }
  function textoEn(k, m) {
    if (vigente(k, m.en[k])) return { h: m.en[k].h, desact: enDesact(k, m) };
    var t = m.tx[k];
    if (!vigente(k, t)) return null;
    var v = I18N.html(t.h);
    return v != null ? { h: v } : { h: t.h, falta: true };
  }
  function aplicarTextos(m, op) {
    var activo = op.editando && !op.forzarTexto ? document.activeElement : null, quiere = {};
    if (EN) Object.keys(m.tx).concat(Object.keys(m.en)).forEach(function (k) { if (!quiere[k] && vale(k, m)) { var x = textoEn(k, m); if (x) quiere[k] = x; } });
    else Object.keys(m.tx).forEach(function (k) { if (vale(k, m) && vigente(k, m.tx[k])) quiere[k] = { h: m.tx[k].h }; });
    Object.keys(R.tx).filter(function (k) { return !quiere[k]; }).sort(porProf).forEach(function (k) {
      var e = K2E[k], p = pristineOf(k, m, 0);
      if (!e || !p || e === activo) return;
      if (e.innerHTML !== p.innerHTML) { e.innerHTML = p.innerHTML; reRegistrar(e); }
      if (EN) I18N.traducir(e);
      e.removeAttribute("data-simi-falta-en"); e.removeAttribute("data-simi-desact-en");
    });
    R.tx = {};
    Object.keys(quiere).sort(porProf).forEach(function (k) {
      var e = K2E[k];
      if (!e) return;
      R.tx[k] = 1;
      if (LIENZO && EN && quiere[k].falta && op.editando) e.setAttribute("data-simi-falta-en", ""); else e.removeAttribute("data-simi-falta-en");
      if (LIENZO && EN && quiere[k].desact && op.editando) e.setAttribute("data-simi-desact-en", ""); else e.removeAttribute("data-simi-desact-en");
      if (e === activo) return;
      if (e.innerHTML !== quiere[k].h) { e.innerHTML = quiere[k].h; reRegistrar(e); }
    });
  }
  var VACIA = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#f3f8f4"/><path d="M230 270l60-70 45 50 32-32 63 52z" fill="#b9d3bf"/><circle cx="268" cy="160" r="24" fill="#b9d3bf"/><text x="320" y="335" text-anchor="middle" font-family="Montserrat,Arial,sans-serif" font-size="24" font-weight="700" fill="#3b864e">Elige una imagen</text></svg>');
  function aplicarAtributos(m, editando) {
    var claves = {}, k;
    for (k in R.img) claves[k] = 1;
    for (k in m.img) claves[k] = 1;
    R.img = {};
    Object.keys(claves).forEach(function (k) {
      var e = K2E[k]; if (!e || e.tagName !== "IMG") return;
      var d = vale(k, m) ? m.img[k] : null, p = pristineOf(k, m, 0);
      var fuera = { src: p && p.getAttribute("src"), srcset: p && p.getAttribute("srcset"), sizes: p && p.getAttribute("sizes"), alt: p && p.getAttribute("alt") };
      if (d && d.src) { fuera.src = d.src; fuera.srcset = null; fuera.sizes = null; }
      if (d && typeof d.alt === "string") fuera.alt = d.alt;
      if (d) R.img[k] = 1;
      ["src", "srcset", "sizes", "alt"].forEach(function (a) {
        var v = fuera[a];
        if (v == null) { if (e.hasAttribute(a)) e.removeAttribute(a); } else if (e.getAttribute(a) !== v) e.setAttribute(a, v);
      });
    });
    for (k in m.nuevo) if (m.nuevo[k].t === "img") {
      var e = K2E[k]; if (!e) continue;
      var tiene = m.img[k] && m.img[k].src;
      if (!tiene) e.setAttribute("src", VACIA);
      e.classList.toggle("simi-sin-foto", !tiene && !editando);
    }
    claves = {};
    for (k in R.lnk) claves[k] = 1;
    for (k in m.lnk) claves[k] = 1;
    R.lnk = {};
    Object.keys(claves).forEach(function (k) {
      var e = K2E[k]; if (!e || e.tagName !== "A") return;
      var p = pristineOf(k, m, 0), v = vale(k, m) && m.lnk[k] ? m.lnk[k] : (p && p.getAttribute("href"));
      if (vale(k, m) && m.lnk[k]) R.lnk[k] = 1;
      if (v == null) e.removeAttribute("href"); else if (e.getAttribute("href") !== v) e.setAttribute("href", v);
    });
  }
  var HEREDA = { color: 1, ff: 1, fs: 1, fw: 1, fi: 1, tt: 1, ta: 1, lh: 1, ls: 1, oc: 1 }; // pasan al texto sin caja propia
  var INL = window.WeakMap ? new WeakMap() : null;
  function movido(st) { return ["b", "pc", "cel"].some(function (a) { return st[a] && (st[a].tx || st[a].ty || st[a].rot || st[a].w || st[a].h || st[a].mh); }); }
  function enLinea(e) { // ¿es «en línea» por naturaleza? (se mide una vez, antes de que el editor le ponga caja)
    if (e.tagName === "SIMI-T") return true;
    if (!INL) return getComputedStyle(e).display === "inline";
    if (!INL.has(e)) INL.set(e, getComputedStyle(e).display === "inline");
    return INL.get(e);
  }
  function necesitaCaja(st) {
    return ["b", "pc", "cel"].some(function (a) { return st[a] && Object.keys(st[a]).some(function (p) { return !HEREDA[p]; }); });
  }
  function generarCSS(m, editando) {
    var base = [], pc = [], cel = [], k, e, s;
    for (k in m.st) {
      if (!vale(k, m) || !(e = K2E[k])) continue;
      s = sid(k); if (e.getAttribute("data-sk") !== s) e.setAttribute("data-sk", s);
      var st = m.st[k], sel = '[data-sk="' + s + '"]', d, inl = movido(st) && enLinea(e);
      // un texto suelto (<simi-t>) con fondo, borde, márgenes o posición necesita caja propia, como en el editor
      if (e.tagName === "SIMI-T" && necesitaCaja(st)) base.push(sel + "{display:inline;min-width:auto}");
      if (st.b && (d = decl(st.b, inl))) base.push(sel + "{" + d + "}");
      if (st.pc && (d = decl(mezclar(st.b, st.pc), inl))) pc.push(sel + "{" + d + "}");
      if (st.cel && (d = decl(mezclar(st.b, st.cel), inl))) cel.push(sel + "{" + d + "}");
      if (ocultoEn(st, "pc")) pc.push(sel + "{" + (editando ? DESV : "display:none!important") + "}");
      if (ocultoEn(st, "cel")) cel.push(sel + "{" + (editando ? DESV : "display:none!important") + "}");
    }
    for (k in m.del) {
      if (!vale(k, m) || !(e = K2E[k])) continue;
      s = sid(k); if (e.getAttribute("data-sk") !== s) e.setAttribute("data-sk", s);
      base.push('[data-sk="' + s + '"][data-sk]{display:none!important}');
    }
    return base.join("\n") + (pc.length ? "\n@media (min-width:1024px){\n" + pc.join("\n") + "\n}" : "") + (cel.length ? "\n@media (max-width:1023.98px){\n" + cel.join("\n") + "\n}" : "");
  }
  function cargarFuentes(m) {
    var usadas = {};
    for (var k in m.st) ["b", "pc", "cel"].forEach(function (s) { var f = m.st[k][s] && m.st[k][s].ff; if (f && FUENTES[f][2]) usadas[f] = 1; });
    Object.keys(usadas).forEach(function (f) {
      var id = "simi-fuente-" + f;
      if (document.getElementById(id) || document.querySelector('link[href*="family=' + FUENTES[f][0].replace(/ /g, "+") + '"]')) return;
      var l = document.createElement("link"); l.id = id; l.rel = "stylesheet";
      l.href = "https://fonts.googleapis.com/css2?family=" + FUENTES[f][2] + "&display=swap";
      document.head.appendChild(l);
    });
  }
  // Secciones completas ocultas (claves «seccion:#id»)
  function secciones() {
    return Array.prototype.filter.call(document.querySelectorAll("section"), function (el) {
      return E2K.has(el) && !el.closest("[data-simi-gen]") && !(el.parentElement && el.parentElement.closest("section"));
    });
  }
  function claveSec(el) { return SEC + (el.id ? "#" + el.id : (E2K.get(el) || "")); }
  function nombreSec(el) {
    var h = el.querySelector("h1,h2,h3");
    return norm(el.getAttribute("aria-label") || (h && h.textContent) || el.id || "Sección sin título").slice(0, 70);
  }
  function aplicarSecciones(sec, editando) {
    secciones().forEach(function (el) {
      var oc = !!sec[claveSec(el)];
      el.classList.toggle("simi-sec-off", oc && !editando);
      el.classList.toggle("simi-sec-oculta", oc && !!editando);
      if (el.id) document.querySelectorAll('nav a[href="#' + el.id + '"]').forEach(function (a) { a.classList.toggle("simi-sec-off", oc && !editando); });
    });
  }
  var estiloBase = document.createElement("style");
  estiloBase.id = "simi-base";
  estiloBase.textContent =
    // <simi-t> no debe cambiar nada para los visitantes: sin caja propia, el texto se ve como antes
    "simi-t{display:contents}" +
    ".simi-sec-off.simi-sec-off{display:none!important}.simi-sin-foto.simi-sin-foto{display:none!important}" +
    "section.simi-sec-oculta{opacity:.38!important;outline:3px dashed #D9661A;outline-offset:-3px;background-image:repeating-linear-gradient(135deg,rgba(217,102,26,.07) 0 14px,transparent 14px 28px)!important}" +
    ":where(.simi-nuevo){box-sizing:border-box}" +
    ":where(.simi-nbtn){display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border-radius:999px;background:#3b864e;color:#fff;text-decoration:none;font:800 13px/1 Montserrat,system-ui,sans-serif;letter-spacing:.05em;text-transform:uppercase}" +
    ":where(.simi-nimg){display:block;width:100%;height:auto;border-radius:16px}" +
    ":where(.simi-nesp){display:block;height:32px}" +
    ":where(.simi-ncaja){display:block;padding:18px;border:1.5px solid #dfe8e1;border-radius:22px;background:#fff}" +
    ":where(.simi-nhr){border:0;border-top:2px solid #dfe8e1;margin:16px 0}" +
    // agregados desde el 11 dic 2026: centrados y con aire (el texto corrido sigue a la izquierda)
    ".simi-n2{margin-top:20px;margin-bottom:20px}h3.simi-n2{text-align:center}" +
    ".simi-nbtn.simi-n2{display:flex;width:fit-content;margin-left:auto;margin-right:auto}" +
    ".simi-nimg.simi-n2{margin-left:auto;margin-right:auto;max-width:100%}.simi-ncaja.simi-n2{padding:28px}" +
    ".simi-nesp.simi-n2{height:40px;margin:0}.simi-nhr.simi-n2{margin:28px auto}";
  document.head.appendChild(estiloBase);

  function render(m, op) {
    op = op || {};
    var editando = !!op.editando;
    R.valido = {};
    var sig = JSON.stringify([m.dup, m.nuevo, m.orden, m.fp]);
    if (sig !== R.sig) { reconstruir(m); R.sig = sig; }
    aplicarTextos(m, op);
    aplicarAtributos(m, editando);
    if (!R.css) { R.css = document.createElement("style"); R.css.id = "simi-diseno"; document.head.appendChild(R.css); }
    var css = generarCSS(m, editando);
    if (R.css.textContent !== css) R.css.textContent = css;
    cargarFuentes(m);
    aplicarSecciones(m.sec, editando);
  }

  // Filas guardadas → modelo (incluye las filas del editor anterior)
  function medir(el) {
    var s = el.getAttribute("data-sk"); if (s) el.removeAttribute("data-sk");
    var cs = getComputedStyle(el), r = { fs: parseFloat(cs.fontSize) || 16, mt: parseFloat(cs.marginTop) || 0, mb: parseFloat(cs.marginBottom) || 0 };
    if (s) el.setAttribute("data-sk", s);
    return r;
  }
  var VIEJAS = [];
  function desdeFilas(filas) {
    var m = modeloVacio(), viejas = [];
    filas.forEach(function (f) { if (f.clave === "diseno" && f.estilo) m = limpiarModelo(f.estilo); });
    m.sec = {};
    filas.forEach(function (f) {
      if (!f || typeof f.clave !== "string" || f.clave === "diseno") return;
      if (f.clave.indexOf(SEC) === 0) { if (f.estilo && f.estilo.h === true) m.sec[f.clave] = true; return; }
      if (!okK(f.clave)) return;
      viejas.push(f.clave);
      if (!m.tx[f.clave] && typeof f.html === "string" && /^[0-9a-f]{8}$/.test(f.orig_hash || "")) m.tx[f.clave] = { h: limpiar(f.html), o: f.orig_hash };
      var e = f.estilo || {}, b = {};
      if (ALIN[e.a]) b.ta = ALIN[e.a];
      if (COLORES[e.c]) b.color = COLORES[e.c];
      if (e.h === true) b.oc = true;
      var el = K2E[f.clave];
      if (el && (e.s || e.mt || e.mb)) {
        var me = medir(el);
        if (typeof e.s === "number") b.fs = Math.round(me.fs * e.s * 10) / 10;
        if (typeof e.mt === "number") b.mt = Math.round(me.mt + e.mt);
        if (typeof e.mb === "number") b.mb = Math.round(me.mb + e.mb);
      }
      b = limpiarProps(b);
      if (!vacioObj(b) && !(m.st[f.clave] && m.st[f.clave].b)) { m.st[f.clave] = m.st[f.clave] || {}; m.st[f.clave].b = b; }
    });
    VIEJAS = viejas;
    return m;
  }

  // ===================== 5. Visitantes: aplicar lo guardado =====================
  var GUARDADO = modeloVacio(), ABIERTO = false, cargaLista, cargaHecha = false;
  var CARGA = new Promise(function (ok) { cargaLista = ok; });
  // ===================== 5b. Código insertado por la administración =====================
  // Bloques {id, n, html, css, js, donde: despues|antes|dentro|final, k, on}. ?sin-codigo=1 en la dirección no corre ninguno (por si alguno daña la página); el editor igual los lista para apagarlos.
  var CODIGO = [], codigoCargado = false;
  function leerCodigo() {
    codigoCargado = false;
    return fetch(SB + "/rest/v1/codigo_pagina?select=bloques&pagina=eq." + encodeURIComponent(PAGE), { headers: { apikey: KEY }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (f) { if (Array.isArray(f)) { CODIGO = f[0] && Array.isArray(f[0].bloques) ? f[0].bloques : []; codigoCargado = true; } })
      .catch(function () { });
  }
  function cargarCodigo() {
    var apagado = /[?&]sin-codigo=1/.test(location.search); // no corre ningún bloque, pero el editor igual los lista para apagarlos o corregirlos
    leerCodigo().then(function () { if (!apagado) CODIGO.forEach(function (b) { if (b && b.on) ponerCodigo(b); }); });
  }
  function idCodigo(b) { return String((b && b.id) || "").replace(/[^\w-]/g, ""); }
  function quitarCodigo(id) { document.querySelectorAll('[data-simi-codigo="' + id + '"]').forEach(function (n) { n.remove(); }); }
  function ponerCodigo(b) {
    var id = idCodigo(b); if (!id) return;
    quitarCodigo(id);
    if (b.css) { var st = document.createElement("style"); st.setAttribute("data-simi-codigo", id); st.textContent = b.css; document.head.appendChild(st); }
    if (b.html) {
      var w = document.createElement("div"); w.className = "simi-codigo"; w.setAttribute("data-simi-codigo", id); w.setAttribute("data-no-edit", "");
      w.innerHTML = b.html;
      var ref = b.k ? K2E[b.k] : null;
      if (ref && ref.isConnected && ref !== document.body && b.donde === "antes") ref.parentNode.insertBefore(w, ref);
      else if (ref && ref.isConnected && (b.donde === "dentro" || ref === document.body)) ref.appendChild(w);
      else if (ref && ref.isConnected && b.donde !== "final") ref.parentNode.insertBefore(w, ref.nextSibling);
      else (document.querySelector("main") || document.body).appendChild(w);
    }
    if (b.js) {
      var sc = document.createElement("script"); sc.setAttribute("data-simi-codigo", id);
      sc.textContent = "(function(){try{\n" + b.js + "\n}catch(e){console.error('[SIMI código " + id + "]',e);if(window.SIMI_CODIGO_ERR)window.SIMI_CODIGO_ERR('" + id + "',e);}})();";
      document.body.appendChild(sc);
    }
  }
  if (LIENZO) { iniciarLienzo(); cargarCodigo(); return; }
  if (ESCANEO) { iniciarEscaneo(); return; }
  try {
    var c0 = JSON.parse(localStorage.getItem(CACHE) || "null");
    if (c0) render(limpiarModelo(c0), {});
    else {
      var viejo = JSON.parse(localStorage.getItem(LSS) || "[]");
      if (Array.isArray(viejo) && viejo.length) { var m0 = modeloVacio(); viejo.forEach(function (k) { if (typeof k === "string") m0.sec[k] = true; }); render(m0, {}); }
    }
  } catch (e) { }
  fetch(SB + "/rest/v1/textos?select=clave,html,orig_hash,estilo&pagina=eq." + encodeURIComponent(PAGE), { headers: { apikey: KEY } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (filas) {
      if (!Array.isArray(filas)) return;
      GUARDADO = desdeFilas(filas);
      cargaHecha = true;
      if (!ABIERTO) render(GUARDADO, {});
      try { localStorage.setItem(CACHE, JSON.stringify(GUARDADO)); localStorage.removeItem(LSS); } catch (e) { }
    })
    .catch(function () { })
    .then(function () { cargaLista(); });
  cargarCodigo();

  // ===================== 6. Quien edita: botón «Editar página» =====================
  var tieneSesion = false;
  try { tieneSesion = !!localStorage.getItem(LS); } catch (e) { }
  if (!tieneSesion) return;
  function cargarSDK(cb) {
    if (window.supabase) return cb();
    var s = document.createElement("script"); s.src = CDN; s.onload = cb; document.head.appendChild(s);
  }
  cargarSDK(function () {
    var sb = window.supabase.createClient(SB, KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    sb.auth.getSession().then(function (res) {
      if (!res.data.session) return;
      sb.rpc("tiene_permiso", { p: "textos" }).then(function (r) {
        if (r.data === true) return montarBoton(sb);
        if (r.error) sb.rpc("es_admin").then(function (r2) { if (r2.data === true) montarBoton(sb); });
      });
    });
  });
  function montarBoton(sb) {
    var css = document.createElement("style");
    css.textContent = "#simi-ed{position:fixed;z-index:2147483000;right:18px;bottom:18px}" +
      "#simi-ed button{display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:10px 16px 10px 14px;font:600 13px/1 Inter,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;cursor:pointer;color:#fff;background:#066533;box-shadow:0 6px 18px rgba(16,24,40,.22)}" +
      "#simi-ed button:hover{background:#054f28}#simi-ed svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}";
    document.head.appendChild(css);
    var caja = document.createElement("div"); caja.id = "simi-ed";
    var b = document.createElement("button"); b.type = "button"; var rot = ICO.lapiz + "<span>Editar página</span>"; b.innerHTML = rot;
    b.addEventListener("click", function () { b.disabled = true; b.textContent = "Abriendo…"; CARGA.then(function () { b.disabled = false; b.innerHTML = rot; abrirEditor(sb); }); });
    caja.appendChild(b); document.body.appendChild(caja);
  }

  // ===================== 7. Editor (panel, fuera del marco) =====================
  function abrirEditor(sb) {
    if (ABIERTO) return;
    ABIERTO = true;
    var SWATCH = ["#066533", "#3b864e", "#2a6a3b", "#F2C94C", "#D9661A", "#a3381a", "#1d241f", "#5a625c", "#dfe8e1", "#f3f8f4", "#ffffff", "transparent"];
    // Lo que cambia de tamaño o posición se ajusta por pantalla; color, letra, bordes e imágenes valen para todas.
    var DISPOSICION = { lay: 1, cols: 1, gap: 1, ai: 1, jc: 1, span: 1, w: 1, mw: 1, h: 1, mh: 1, tx: 1, ty: 1, rot: 1, mx: 1, fs: 1, pt: 1, pr: 1, pb: 1, pl: 1, mt: 1, mb: 1, ml: 1, mr: 1, z: 1, zp: 1 };
    var B = podar(limpiarModelo(GUARDADO));
    var guardadoJSON = estable(B), viejas = VIEJAS.slice(), secGuardadas = clonar(B.sec);
    var hist = [], fut = [], ultimo = { clave: null, t: 0 };
    var lengua = EN ? "en" : "es"; // idioma que se edita en el lienzo
    var disp = "pc", vista = false, sel = null, info = null, lienzo = null, tab = "diseno", firma = null, CTRL = [], plegado = {};
    var guardando = false, aviso0 = "";
    var bases = {}, sugActual = null, escaneoCb = null, pintarResActual = function () { };
    var br = { q: "", r: "", sitio: false, palabra: true, mayus: true, res: null, ocupado: false, prog: "" };

    // ---------- interfaz ----------
    var host = document.createElement("simi-editor");
    host.id = "simi-host";
    host.style.cssText = "position:fixed;inset:0;z-index:2147483600;display:block";
    var raiz = host.attachShadow({ mode: "open" });
    var fuentesLink = document.createElement("link");
    fuentesLink.rel = "stylesheet";
    fuentesLink.href = "https://fonts.googleapis.com/css2?" + Object.keys(FUENTES).filter(function (f) { return FUENTES[f][2]; }).map(function (f) { return "family=" + FUENTES[f][2]; }).join("&") + "&family=Inter:wght@400;500;600&display=swap";
    document.head.appendChild(fuentesLink);
    raiz.innerHTML = '<style>' + CSS_PANEL() + '</style>' +
      '<div class="ed">' +
      '<header class="top">' +
      '<div class="marca"><span class="logo">' + ICO.lapiz + '</span><span class="mt"><b>Editar página</b><small>' + escHTML(PAGE === "/" ? "simiudea.com" : "simiudea.com" + PAGE) + '</small></span></div>' +
      '<div class="seg nivel" role="group" aria-label="Nivel de edición"><button data-nivel="basico" title="Básico: textos, fotos, enlaces y ocultar">Básico</button><button data-nivel="diseno" title="Diseño: además mover, tamaños, colores, fondos y agregar">Diseño</button><button data-nivel="avanzado" title="Avanzado: todos los detalles, columnas, números exactos y código">Avanzado</button></div>' +
      '<span class="div"></span>' +
      '<div class="seg disp" role="group" aria-label="Pantalla"><button data-disp="pc" class="on" title="Ver y editar como en un computador">' + ICO.pc + '<span>PC</span></button><button data-disp="cel" title="Ver y editar como en un celular">' + ICO.cel + '<span>Celular</span></button></div>' +
      '<div class="seg lengua" role="group" aria-label="Idioma que editas"><button data-lang="es" title="Editar el texto en español">ES</button><button data-lang="en" title="Editar el texto en inglés (estilos, imágenes y orden son los mismos en los dos idiomas)">EN</button></div>' +
      '<label class="ir"><span>Ir a</span><select aria-label="Ir a una sección"></select></label>' +
      '<div class="seg hist"><button data-a="deshacer" title="Deshacer (Ctrl+Z)">' + ICO.deshacer + '</button><button data-a="rehacer" title="Rehacer (Ctrl+Y)">' + ICO.rehacer + '</button></div>' +
      '<span class="estado" aria-live="polite"></span>' +
      '<button class="tg" data-a="vista" title="Ver la página como la verá un visitante">' + ICO.ojo + '<span>Vista previa</span></button>' +
      '<button class="ib" data-a="ayuda" title="Cómo se usa el editor" aria-label="Ayuda">' + ICO.ayuda + '</button>' +
      '<button class="bt sec" data-a="descartar">Descartar</button>' +
      '<button class="bt pri" data-a="guardar" title="Guardar (Ctrl+S)">Guardar</button>' +
      '<button class="bt sec" data-a="salir">Salir</button>' +
      '</header>' +
      '<div class="ctx" role="toolbar" aria-label="Formato de lo seleccionado"></div>' +
      '<main class="area"><div class="marco"><iframe title="Página en edición"></iframe></div><div class="cargando">Cargando la página…</div><div class="sug" role="status" hidden></div></main>' +
      '<aside class="panel"><nav class="tabs"><button data-tab="diseno" class="on">Diseño</button><button data-tab="agregar">Agregar</button><button data-tab="pagina">Página</button></nav><div class="cuerpo"></div></aside>' +
      '<div class="toast" role="status"></div><div class="modal" hidden></div>' +
      '<input type="file" class="archivo" accept="image/png,image/jpeg,image/webp,image/gif" hidden>' +
      '</div>';
    document.body.appendChild(host);
    var $ = function (s) { return raiz.querySelector(s); };
    var area = $(".area"), marco = $(".marco"), iframe = $("iframe"), cuerpo = $(".cuerpo"), estado = $(".estado"), irSel = $(".ir select"), archivo = $(".archivo"), ctx = $(".ctx");
    var escribiendo = false, pop = null, borradorVisto = false, borradorPendiente = false, BORR = "simi-borrador:" + PAGE, borrT = null;
    // código insertado: solo la administración o la Coordinación General (lo controla la base, no solo esta pantalla)
    var puedeCod = false, codSinSQL = false, codEd = null, codProbado = false;
    sb.rpc("puede_codigo").then(function (r) {
      if (!r.error) { puedeCod = r.data === true; return; }
      return sb.rpc("es_admin").then(function (r2) { codSinSQL = r2.data === true; });
    }).then(function () { if ((puedeCod || codSinSQL) && lienzo) pintarPanel(true); }, function () { });
    var nivel = "diseno"; try { nivel = localStorage.getItem("simi-editor-nivel") || "diseno"; } catch (e) { } if (nivel !== "basico" && nivel !== "avanzado") nivel = "diseno";
    var overflowAntes = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    var boton = document.getElementById("simi-ed"); if (boton) boton.style.display = "none";

    window.SIMI_EDITOR = {
      listo: function (api, pagina) {
        if (pagina !== PAGE) { toast("La página del marco no coincide; recarga e intenta de nuevo.", true); return; }
        lienzo = api; $(".cargando").hidden = true; escribiendo = false;
        if (lienzo.nivel) lienzo.nivel(nivel);
        ajustar(); refrescar({ forzar: true }); poblarIr();
        if (!borradorVisto) { borradorVisto = true; ofrecerBorrador(); }
      },
      evento: function (tipo, datos) {
        var d = {}; try { d = JSON.parse(datos || "{}"); } catch (e) { }
        if (tipo === "sel") {
          if (sugActual && d.k !== sugActual.k && Date.now() - sugActual.t > 600) ocultarSug(); // siguió con otra cosa
          sel = d.k || null; info = d.info || null;
          if (sel && info && info.texto && !(sel in bases)) bases[sel] = lienzo.textoPlano(sel); // cómo estaba antes de escribir
          pintarPanel(true);
        }
        else if (tipo === "texto") { textoDesdeLienzo(d.k, d.h, d.lang, d.igual); if (d.fin && d.lang !== "en") sugerir(d.k, d.h); }
        else if (tipo === "mover") mover(d.k, d.ref, d.pos);
        else if (tipo === "tam") tamano(d);
        else if (tipo === "nudge") empujar(d.k, d.dx, d.dy);
        else if (tipo === "libre") desplazar(d.k, d.dx, d.dy);
        else if (tipo === "girar") { if (d.k) cambiar(function (m) { ponerEn(m, d.k, "rot", d.rot || undefined); }); }
        else if (tipo === "modo") { escribiendo = !!d.escribiendo; pintarCtx(); }
        else if (tipo === "coderr") toast("El JS del código falló: " + d.m, true);
        else if (tipo === "atajo") atajo(d.a);
      },
      escaneo: function (pagina, api, error) { if (escaneoCb) escaneoCb(pagina, api, error); }
    };
    function cargarLienzo() {
      var u = new URL(location.href);
      u.searchParams.set("simi-lienzo", "1");
      u.searchParams.set("lang", lengua);
      lienzo = null; $(".cargando").hidden = false;
      iframe.src = (window.SIMI_PAGINA || u.pathname) + u.search + (window.SIMI_SLUG_ACTUAL ? "#" + window.SIMI_SLUG_ACTUAL() : "");
    }
    cargarLienzo();

    // ---------- tamaño del lienzo ----------
    function ajustar() {
      var W = area.clientWidth - 32, H = area.clientHeight - 32;
      if (W < 50 || H < 50) return;
      var w, h, s;
      if (disp === "cel") { w = 390; h = 844; s = Math.min(1, H / (h + 38), W / (w + 20)); marco.classList.add("cel"); }
      else { w = Math.max(W, 1100); s = Math.min(1, W / w); h = H / s; marco.classList.remove("cel"); }
      // el marco del teléfono escala con el lienzo; arriba deja la franja de la barra de estado (como un teléfono real)
      var pt = disp === "cel" ? 28 * s : 0, pl = disp === "cel" ? 10 * s : 0;
      marco.style.padding = disp === "cel" ? pt + "px " + pl + "px " + pl + "px" : "";
      iframe.style.width = w + "px"; iframe.style.height = h + "px";
      marco.style.width = (w * s + 2 * pl) + "px";
      marco.style.height = (h * s + pt + pl) + "px";
      iframe.style.transform = "scale(" + s + ")";
    }
    window.addEventListener("resize", ajustar);
    // «Ir a» y los enlaces internos hacen scrollIntoView dentro del marco, y el navegador también desplaza
    // estas cajas recortadas del panel: el lienzo se correría y taparía la parte de arriba. Se mantienen fijas.
    [area, marco].forEach(function (c) { c.addEventListener("scroll", function () { if (c.scrollTop || c.scrollLeft) { c.scrollTop = 0; c.scrollLeft = 0; } }); });

    // ---------- modelo, deshacer y rehacer ----------
    function podar(m) { // quita lo que ya no corresponde a la página (huella distinta)
      R.valido = {};
      ["tx", "en", "st", "img", "lnk", "del"].forEach(function (map) { Object.keys(m[map]).forEach(function (k) { if (!vale(k, m) || ((map === "tx" || map === "en") && !generado(k) && m[map][k].o && m[map][k].o !== hashOrig(k))) delete m[map][k]; }); });
      Object.keys(m.orden).forEach(function (p) { if (!vale(p, m)) { delete m.orden[p]; return; } m.orden[p] = m.orden[p].filter(function (k) { return vale(k, m); }); });
      Object.keys(m.dup).forEach(function (d) { if (!vale(d, m)) delete m.dup[d]; });
      R.valido = {};
      return m;
    }
    function sucio() { return estable(B) !== guardadoJSON; }
    function flush() { if (lienzo) try { lienzo.flush(); } catch (e) { } }
    function cambiar(fn, coalesce, op) {
      op = op || {};
      if (!op.sinFlush) flush();
      var antes = JSON.stringify(B), ahora = Date.now();
      var r = fn(B);
      if (r && typeof r === "object") B = r;
      B = limpiarModelo(B);
      if (JSON.stringify(B) === antes) return false;
      if (!coalesce || coalesce !== ultimo.clave || ahora - ultimo.t > 1200) { hist.push(antes); if (hist.length > 300) hist.shift(); }
      ultimo = { clave: coalesce || null, t: ahora };
      fut = [];
      refrescar(op);
      return true;
    }
    function refrescar(op) {
      op = op || {};
      if (lienzo && !op.sinRender) lienzo.render(JSON.stringify(B), JSON.stringify({ vista: vista, forzar: !!op.forzar }));
      pintarBarra();
      if (op.sinPanel) return;
      if (lienzo) { var i = lienzo.info(sel || ""); info = i ? JSON.parse(i) : null; if (!info) sel = null; }
      pintarPanel(false);
    }
    function deshacer() {
      flush(); ocultarSug();
      if (!hist.length) return toast("No hay nada que deshacer.");
      fut.push(JSON.stringify(B)); B = JSON.parse(hist.pop()); ultimo = { clave: null, t: 0 };
      refrescar({ forzar: true });
    }
    function rehacer() {
      flush(); ocultarSug();
      if (!fut.length) return toast("No hay nada que rehacer.");
      hist.push(JSON.stringify(B)); B = JSON.parse(fut.pop()); ultimo = { clave: null, t: 0 };
      refrescar({ forzar: true });
    }
    function ambito(p) { return disp === "cel" ? "cel" : (DISPOSICION[p] ? "pc" : "b"); }
    function leer(k, p) {
      var s = B.st[k] || {}, a = ambito(p);
      if (s[a] && p in s[a]) return s[a][p];
      if (a !== "b" && s.b && p in s.b) return s.b[p];
      return undefined;
    }
    function ponerEn(m, k, p, v) {
      var a = ambito(p);
      m.st[k] = m.st[k] || {}; m.st[k][a] = m.st[k][a] || {};
      if (v === undefined || v === null || v === "") {
        delete m.st[k][a][p];
        if (a === "pc" && m.st[k].b) delete m.st[k].b[p]; // en PC, «quitar» quita también lo que venía para todas
      } else m.st[k][a][p] = v;
    }
    function poner(k, p, v, co) { if (!k) return; cambiar(function (m) { ponerEn(m, k, p, v); }, co || ("p:" + k + ":" + p)); }
    function ponerVarios(k, obj2, co) { if (!k) return; cambiar(function (m) { for (var p in obj2) ponerEn(m, k, p, obj2[p]); }, co || ("pv:" + k + ":" + Object.keys(obj2).join())); }
    function padreEf(m, k) {
      for (var p in m.orden) if (m.orden[p].indexOf(k) >= 0) return p;
      return padreOriginal(k);
    }
    function hijosEf(m, p) { return m.orden[p] ? m.orden[p].slice() : hijosPristinos(m, p); }
    function quitarDeListas(m, k) { for (var p in m.orden) m.orden[p] = m.orden[p].filter(function (x) { return x !== k; }); }

    function textoDesdeLienzo(k, h, lengua, igual) {
      if (!k || typeof h !== "string") return;
      if (lengua === "en") return cambiar(function (m) { // texto en inglés: «igual» = no difiere de la traducción automática
        if (igual) { delete m.en[k]; return; }
        var e = { h: h, de: huellaEs(k, m) }; if (!generado(k)) e.o = hashOrig(k);
        if (!e.de) delete e.de;
        m.en[k] = e;
      }, "en:" + k, { sinRender: true, sinFlush: true, sinPanel: true });
      cambiar(function (m) { ponerTexto(m, k, h); }, "tx:" + k, { sinRender: true, sinFlush: true, sinPanel: true });
    }
    // ---------- «Cambiar también allí»: la palabra que se cambió aparece en otros textos ----------
    function textoPlanoDe(h) { return norm(new DOMParser().parseFromString("<body>" + h, "text/html").body.textContent); }
    function diferencia(a0, b0) { // lo que cambió, ampliado a palabras completas
      var i = 0, j = 0;
      while (i < a0.length && i < b0.length && a0.charAt(i) === b0.charAt(i)) i++;
      while (j < a0.length - i && j < b0.length - i && a0.charAt(a0.length - 1 - j) === b0.charAt(b0.length - 1 - j)) j++;
      while (i > 0 && esLetra(a0.charAt(i - 1))) i--;
      while (j > 0 && esLetra(a0.charAt(a0.length - j))) j--;
      return { a: a0.slice(i, a0.length - j), b: b0.slice(i, b0.length - j) };
    }
    function sugerir(k, h) {
      var antes = bases[k], ahora = textoPlanoDe(h);
      bases[k] = ahora;
      if (antes == null || antes === ahora || !lienzo) return;
      var d = diferencia(antes, ahora), a = d.a.trim(), b = d.b.trim();
      if (!a || !b || a === b || a.length > 60 || !a.split("").some(esLetra)) return;
      if (b.indexOf(a) >= 0 || a.indexOf(b) >= 0) return; // agregó o quitó algo alrededor («Académico» → «Académico 2»): no es una corrección
      var lista = []; try { lista = JSON.parse(lienzo.buscar(a, JSON.stringify({ palabra: true, mayus: true, excluir: k }))); } catch (e) { }
      if (lista.length) mostrarSug({ k: k, a: a, b: b, lista: lista });
    }
    function veces(n) { return n === 1 ? "1 vez" : n + " veces"; }
    function mostrarSug(s) {
      sugActual = s; s.t = Date.now();
      var c = $(".sug"), n = s.lista.reduce(function (t, x) { return t + x.n; }, 0);
      c.innerHTML = ""; c.hidden = false;
      var p = el("p");
      p.innerHTML = "Cambiaste <b>«" + escHTML(s.a) + "»</b> por <b>«" + escHTML(s.b) + "»</b>. Aparece " + veces(n) + " más en esta página: " +
        escHTML(s.lista.slice(0, 3).map(function (x) { return x.nombre.toLowerCase() + " «" + x.muestra + "»"; }).join(", ")) + (s.lista.length > 3 ? "…" : "") + ".";
      c.appendChild(p);
      var a = el("div", "acc");
      a.appendChild(btn("Cambiar también allí", "bt pri", aplicarSug));
      a.appendChild(btn("Buscar en todo el sitio", "bt sec", function () { var x = sugActual; ocultarSug(); if (x) abrirBuscar(x.a, x.b, true); }));
      a.appendChild(btn("No, gracias", "bt sec", ocultarSug));
      c.appendChild(a);
    }
    function ocultarSug() { sugActual = null; var c = $(".sug"); if (c) { c.hidden = true; c.innerHTML = ""; } }
    function aplicarSug() {
      var s = sugActual; ocultarSug(); if (!s) return;
      var n = reemplazarAqui(s.a, s.b, { palabra: true, mayus: true, excluir: s.k });
      toast(n ? "Cambiado " + veces(n) + " más. Para publicarlo oprime «Guardar»." : "Ya no había nada que cambiar.");
    }
    function reemplazarAqui(q, r, op) { // en esta página, como un solo paso que se puede deshacer
      var mapa = {}; try { mapa = JSON.parse(lienzo.reemplazar(q, r, JSON.stringify(op))); } catch (e) { }
      var ks = Object.keys(mapa), n = 0;
      if (!ks.length) return 0;
      ks.forEach(function (k) { n += mapa[k].n; bases[k] = textoPlanoDe(mapa[k].h); });
      cambiar(function (m) { ks.forEach(function (k) { ponerTexto(m, k, mapa[k].h); }); }, null, { forzar: true });
      return n;
    }

    // ---------- Buscar y reemplazar: esta página o todo el sitio ----------
    function rutaDe(href, base) { // ruta de una página del sitio, o null
      var u; try { u = new URL(href, location.origin + base); } catch (e) { return null; }
      if (u.origin !== location.origin) return null;
      var p = u.pathname.replace(/index\.html$/, "");
      return /\/$/.test(p) && !/^\/(miembros|assets)\//.test(p) ? p : null;
    }
    function paginasConTexto(q, op) { // las otras páginas donde podría estar (en su HTML o en lo ya guardado)
      var vistas = {}, cola = PAGINAS_SITIO.slice(), con = [], bd = {};
      vistas[PAGE] = true;
      return fetch(SB + "/rest/v1/textos?select=pagina,html,estilo", { headers: { apikey: KEY }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
        .then(function (filas) {
          (Array.isArray(filas) ? filas : []).forEach(function (f) { bd[f.pagina] = (bd[f.pagina] || "") + " " + (f.html || "") + " " + JSON.stringify(f.estilo || {}); });
          function siguiente() {
            if (!cola.length || con.length > 60) return Promise.resolve(con);
            var ruta = cola.shift(); if (vistas[ruta]) return siguiente(); vistas[ruta] = true;
            return fetch(ruta, { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).catch(function () { return ""; }).then(function (html) {
              if (html.indexOf("editor.js") < 0) return siguiente();
              var doc = new DOMParser().parseFromString(html, "text/html");
              doc.querySelectorAll("a[href]").forEach(function (a) { var p = rutaDe(a.getAttribute("href"), ruta); if (p && !vistas[p] && cola.indexOf(p) < 0 && cola.length < 120) cola.push(p); });
              doc.querySelectorAll("script,style,noscript,template").forEach(function (x) { x.remove(); });
              var t = (doc.body ? doc.body.textContent : "") + " " + (bd[ruta] || "");
              if (coincidencias(t, q, { palabra: false, mayus: op.mayus }).length) con.push(ruta);
              return siguiente();
            });
          }
          return siguiente();
        });
    }
    function abrirPagina(ruta) { // la carga en un marco oculto con «simi-escaneo» y entrega su API
      return new Promise(function (ok, mal) {
        var f = document.createElement("iframe"), listo = false;
        f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.title = "Página revisada";
        f.style.cssText = "position:fixed;left:-30000px;top:0;width:1280px;height:900px;border:0;visibility:hidden;pointer-events:none";
        var u = new URL(ruta, location.origin); u.searchParams.set("simi-escaneo", "1"); u.searchParams.set("lang", "es"); if (ruta === "/") u.searchParams.set("version", "a");
        var t = setTimeout(function () { fin(null, "no respondió a tiempo"); }, 30000);
        function fin(api, err) {
          if (listo) return; listo = true; clearTimeout(t); escaneoCb = null;
          if (api) ok({ api: api, cerrar: function () { f.remove(); } });
          else { f.remove(); mal(new Error(err || "no se pudo abrir")); }
        }
        escaneoCb = function (pagina, api, err) { if (pagina === ruta) fin(api, err); };
        raiz.appendChild(f);
        f.src = u.pathname + u.search;
      });
    }
    function abrirBuscar(q, r, sitio) {
      br.q = q || ""; br.r = r || ""; br.sitio = !!sitio; br.palabra = true; br.mayus = true; br.res = null;
      tab = "pagina"; plegado["Buscar y reemplazar"] = false; pintarPanel(true); cuerpo.scrollTop = 0;
      if (br.q) buscarAhora();
    }
    function totalDe(l) { return l.reduce(function (t, x) { return t + x.n; }, 0); }
    function buscarAhora() {
      var q = br.q;
      if (lengua === "en") return toast("Buscar y reemplazar trabaja sobre el español: cambia a ES arriba.", true);
      if (!norm(q)) return toast("Escribe la palabra o frase que quieres buscar.");
      if (br.ocupado) return;
      var op = { palabra: br.palabra, mayus: br.mayus }, aqui = [];
      try { aqui = JSON.parse(lienzo.buscar(q, JSON.stringify(op))); } catch (e) { }
      var res = br.res = { q: q, op: op, sitio: br.sitio, aqui: aqui, otras: [], errores: [] };
      if (!br.sitio) return pintarResActual();
      br.ocupado = true; br.prog = "Buscando las páginas del sitio…"; pintarResActual();
      paginasConTexto(q, op).then(function (rutas) {
        var i = 0;
        return rutas.reduce(function (pr, ruta) {
          return pr.then(function () {
            if (br.res !== res) return;
            br.prog = "Revisando " + (++i) + " de " + rutas.length + (rutas.length === 1 ? " página…" : " páginas…"); pintarResActual();
            return abrirPagina(ruta).then(function (pg) {
              var l = []; try { l = JSON.parse(pg.api.buscar(q, JSON.stringify(op))); } catch (e) { }
              if (l.length) res.otras.push({ ruta: ruta, titulo: pg.api.titulo, lista: l });
              pg.cerrar();
            }, function (e) { res.errores.push(ruta + ": " + e.message); });
          });
        }, Promise.resolve());
      }).catch(function (e) { res.errores.push(e.message || String(e)); }).then(function () { br.ocupado = false; br.prog = ""; pintarResActual(); });
    }
    function reemplazarAhora() {
      var res = br.res;
      if (!res || br.ocupado) return;
      if (lengua === "en") return toast("Buscar y reemplazar trabaja sobre el español: cambia a ES arriba.", true);
      var nAqui = totalDe(res.aqui), nOtras = res.otras.reduce(function (t, p) { return t + totalDe(p.lista); }, 0);
      if (!nAqui && !nOtras) return toast("No hay nada que reemplazar.");
      var r = br.r, paginas = res.otras.length + (nAqui ? 1 : 0);
      var t = (r ? "Se cambiará «" + res.q + "» por «" + r + "» " : "Se borrará «" + res.q + "» ") + veces(nAqui + nOtras) + (paginas > 1 ? " en " + paginas + " páginas." : res.otras.length ? " en " + res.otras[0].titulo + "." : " en esta página.");
      if (res.otras.length) t += " En las otras páginas queda publicado de una vez (para deshacerlo, reemplaza al revés).";
      if (nAqui) t += " En esta página se publica cuando oprimas «Guardar».";
      modal("¿Reemplazar?", t, [["Reemplazar", "pri", function () { ejecutarReemplazo(res, r); }], ["Cancelar", "sec"]]);
    }
    function ejecutarReemplazo(res, r) {
      var q = res.q, op = res.op, aqui = res.aqui.length ? reemplazarAqui(q, r, op) : 0, hechos = 0, paginas = 0, errores = [];
      function terminar() {
        br.ocupado = false; br.prog = ""; br.res = null; pintarResActual();
        var t = [];
        if (hechos) t.push("Listo: " + veces(hechos) + " en " + (paginas === 1 ? "1 página más (ya publicada)" : paginas + " páginas más (ya publicadas)") + ".");
        if (aqui) t.push((hechos ? "Y " : "Listo: ") + veces(aqui) + " en esta página: oprime «Guardar» para publicarlo.");
        if (!t.length) t.push("No se cambió nada.");
        toast(t.join(" "), !hechos && !aqui);
        if (errores.length) modal("Algunas páginas no se pudieron cambiar", errores.join(" · "), [["Entendido", "pri"]]);
      }
      if (!res.otras.length) return terminar();
      br.ocupado = true; br.prog = "Preparando…"; pintarResActual();
      var i = 0;
      sb.auth.refreshSession().then(function (rf) {
        if (rf.error || !rf.data || !rf.data.session) throw new Error("Tu sesión se cerró o venció: entra de nuevo en simiudea.com/miembros y repite el reemplazo.");
        return res.otras.reduce(function (pr, o) {
          return pr.then(function () {
            br.prog = "Cambiando " + (++i) + " de " + res.otras.length + (res.otras.length === 1 ? " página…" : " páginas…"); pintarResActual();
            return abrirPagina(o.ruta).then(function (pg) {
              var x = { n: 0 }; try { x = JSON.parse(pg.api.reemplazar(q, r, JSON.stringify(op))); } catch (e) { }
              pg.cerrar();
              if (!x.n) return;
              return traducirModelo(x.diseno).then(function (rt) { ponerCambiosEn(x.diseno, rt.cambios); avisarFalta(rt); }, function () { }).then(function () {
              var p1 = x.vacio ? Promise.resolve({}) : sb.from("textos").upsert({ pagina: o.ruta, clave: "diseno", html: "Diseño visual de la página (editor)", orig_hash: "diseno", estilo: x.diseno }, { onConflict: "pagina,clave" });
              return p1.then(function (r1) {
                if (r1 && r1.error) throw r1.error;
                var borrar = (x.viejas || []).slice(); if (x.vacio) borrar.push("diseno");
                return borrar.length ? sb.from("textos").delete().eq("pagina", o.ruta).in("clave", borrar) : {};
              }).then(function (r2) { if (r2 && r2.error) throw r2.error; hechos += x.n; paginas++; });
              });
            }).catch(function (e) { errores.push(o.titulo + ": " + ((e && e.message) || e)); });
          });
        }, Promise.resolve());
      }).catch(function (e) { errores.push((e && e.message) || String(e)); }).then(terminar);
    }
    function grupoBuscar() {
      var q = el("input"), r = el("input");
      q.type = r.type = "text"; q.placeholder = "Palabra o frase (p. ej. Miembros)"; r.placeholder = "Texto nuevo";
      q.value = br.q; r.value = br.r;
      var f1 = el("div", "fila"); f1.appendChild(etiqueta("Buscar")); f1.appendChild(q);
      var f2 = el("div", "fila"); f2.appendChild(etiqueta("Reemplazar por")); f2.appendChild(r);
      var amb = el("div", "seg2");
      [[false, "Esta página"], [true, "Todo el sitio"]].forEach(function (o) {
        var b = btn(o[1], "op", function () { if (br.ocupado) return; br.sitio = o[0]; br.res = null; pintarRes(); });
        b.setAttribute("data-sitio", o[0] ? "1" : "0"); amb.appendChild(b);
      });
      var f3 = el("div", "fila"); f3.appendChild(etiqueta("Dónde")); f3.appendChild(amb);
      var chk = el("div", "chk");
      [["palabra", "Solo palabras completas"], ["mayus", "Respetar mayúsculas y minúsculas"]].forEach(function (o) {
        var l = el("label"), c = el("input"); c.type = "checkbox"; c.checked = !!br[o[0]]; c.setAttribute("data-op", o[0]);
        c.addEventListener("change", function () { br[o[0]] = c.checked; br.res = null; pintarRes(); });
        l.appendChild(c); l.appendChild(document.createTextNode(o[1])); chk.appendChild(l);
      });
      var acc = el("div", "acc"), bB = btn("Buscar", "bt sec", buscarAhora), bR = btn("Reemplazar todo", "bt pri", reemplazarAhora);
      acc.appendChild(bB); acc.appendChild(bR);
      var res = el("div", "res");
      q.addEventListener("input", function () { br.q = q.value; br.res = null; pintarRes(); });
      r.addEventListener("input", function () { br.r = r.value; pintarRes(); });
      q.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); buscarAhora(); } });
      r.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (br.res) reemplazarAhora(); else buscarAhora(); } });
      function pintarRes() {
        if (!res.isConnected && res.parentNode) return;
        amb.querySelectorAll(".op").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-sitio") === (br.sitio ? "1" : "0")); });
        bB.disabled = br.ocupado || !norm(br.q);
        res.innerHTML = "";
        var x = br.res;
        bR.disabled = br.ocupado || !x || !(totalDe(x.aqui) || x.otras.length);
        if (br.ocupado) { res.appendChild(el("p", "prog", br.prog)); return; }
        if (!x) return;
        var nA = totalDe(x.aqui), nO = x.otras.reduce(function (t, p) { return t + totalDe(p.lista); }, 0);
        if (!nA && !nO) res.appendChild(el("p", "tot", "«" + x.q + "» no aparece " + (x.sitio ? "en ningún texto editable del sitio." : "en los textos de esta página.")));
        else res.appendChild(el("p", "tot", "«" + x.q + "» aparece " + veces(nA + nO) + (x.sitio ? " en " + (x.otras.length + (nA ? 1 : 0)) + (x.otras.length + (nA ? 1 : 0) === 1 ? " página" : " páginas") : "") + ":"));
        function item(o, pag) {
          var f = el("div", "it"), sp = el("span");
          sp.appendChild(el("b", "", o.nombre + (o.n > 1 ? " (" + o.n + ")" : "")));
          sp.appendChild(el("small", "", o.muestra));
          f.appendChild(sp);
          if (!pag) f.appendChild(btn("Ver", "bt sec", function () { seleccionar(o.k); }));
          return f;
        }
        if (nA) { if (x.sitio) res.appendChild(el("p", "pag", "Esta página")); x.aqui.slice(0, 12).forEach(function (o) { res.appendChild(item(o)); }); if (x.aqui.length > 12) res.appendChild(nota("… y " + (x.aqui.length - 12) + " textos más.")); }
        x.otras.forEach(function (p) {
          var h = el("p", "pag"); h.appendChild(document.createTextNode(p.titulo + " · "));
          var a = el("a", "", "abrir"); a.href = p.ruta === "/" ? "/?version=a" : p.ruta; a.target = "_blank"; a.rel = "noopener"; h.appendChild(a);
          res.appendChild(h);
          p.lista.slice(0, 6).forEach(function (o) { res.appendChild(item(o, true)); });
          if (p.lista.length > 6) res.appendChild(nota("… y " + (p.lista.length - 6) + " textos más."));
        });
        if (x.errores.length) res.appendChild(nota("No se pudieron revisar: " + x.errores.join(" · ")));
      }
      pintarResActual = pintarRes;
      pintarRes();
      return grupo("Buscar y reemplazar", [f1, f2, f3, chk, acc, res, nota("«Todo el sitio» revisa también la versión A, la B, el simposio, los certificados y las páginas de ponentes. En las otras páginas el cambio se publica de una vez; en esta, cuando oprimas «Guardar».")]);
    }

    function copiar(m, de, a) {
      ["tx", "en", "st", "img", "lnk", "del"].forEach(function (map) {
        Object.keys(m[map]).forEach(function (x) {
          if (!esDesc(x, de)) return;
          var v = clonar(m[map][x]); if ((map === "tx" || map === "en") && v && typeof v === "object") delete v.o;
          m[map][remap(x, de, a)] = v;
        });
      });
      Object.keys(m.orden).forEach(function (p) {
        if (!esDesc(p, de)) return;
        m.orden[remap(p, de, a)] = m.orden[p].map(function (x) {
          if (esDesc(x, de)) return remap(x, de, a);
          if (generado(x) && raizGen(x) === x) {
            var n = nuevoId(x.charAt(1));
            if (m.dup[x]) m.dup[n] = { de: m.dup[x].de }; else if (m.nuevo[x]) { m.nuevo[n] = { t: m.nuevo[x].t }; if (m.nuevo[x].v === 2) m.nuevo[n].v = 2; } else return null;
            copiar(m, x, n); return n;
          }
          return null;
        }).filter(Boolean);
      });
    }
    function purgar(m, g) {
      delete m.dup[g]; delete m.nuevo[g];
      ["tx", "en", "st", "img", "lnk", "del", "fp"].forEach(function (map) { for (var x in m[map]) if (esDesc(x, g)) delete m[map][x]; });
      var internos = [];
      for (var p in m.orden) {
        if (esDesc(p, g)) { m.orden[p].forEach(function (x) { if (generado(x) && raizGen(x) === x) internos.push(x); }); delete m.orden[p]; }
        else m.orden[p] = m.orden[p].filter(function (x) { return x !== g; });
      }
      internos.forEach(function (x) { if (m.dup[x] || m.nuevo[x]) purgar(m, x); });
      Object.keys(m.dup).forEach(function (d) { if (m.dup[d] && esDesc(m.dup[d].de, g)) purgar(m, d); });
    }
    function duplicar(k) {
      if (!k || k === "@") return;
      var nk = nuevoId("d");
      var ok = cambiar(function (m) {
        m.dup[nk] = { de: k };
        copiar(m, k, nk);
        var p = padreEf(m, k); if (!p) { delete m.dup[nk]; return; }
        var l = hijosEf(m, p), i = l.indexOf(k);
        l.splice(i < 0 ? l.length : i + 1, 0, nk); m.orden[p] = l;
      });
      if (ok) { seleccionar(nk); toast("Duplicado. Arrástralo con ⠿ para ubicarlo donde quieras."); }
    }
    function eliminar(k) {
      if (!k || k === "@") return;
      var padre = padreEf(B, k);
      cambiar(function (m) { if (generado(k) && raizGen(k) === k) purgar(m, k); else m.del[k] = true; });
      seleccionar(padre && padre !== "@" ? padre : null);
      toast("Eliminado. También puedes recuperarlo en «Página».", false, ["Deshacer", deshacer]);
    }
    function mover(k, ref, pos) {
      if (!k || !ref || k === ref) return;
      cambiar(function (m) {
        var pViejo = padreEf(m, k);
        if (pos === "dentro") {
          if (pViejo) m.orden[pViejo] = hijosEf(m, pViejo).filter(function (x) { return x !== k; });
          var l = hijosEf(m, ref).filter(function (x) { return x !== k; }); l.push(k); m.orden[ref] = l;
          return;
        }
        var pNuevo = padreEf(m, ref); if (!pNuevo) return;
        if (pViejo) m.orden[pViejo] = hijosEf(m, pViejo).filter(function (x) { return x !== k; });
        var ln = hijosEf(m, pNuevo).filter(function (x) { return x !== k; }), i = ln.indexOf(ref);
        if (i < 0) return;
        ln.splice(pos === "antes" ? i : i + 1, 0, k); m.orden[pNuevo] = ln;
      });
      seleccionar(k);
    }
    function subirBajar(k, dir) {
      if (!k) return;
      cambiar(function (m) {
        var p = padreEf(m, k); if (!p) return;
        var l = hijosEf(m, p), i = l.indexOf(k), j = i + dir;
        if (i < 0 || j < 0 || j >= l.length) return;
        l[i] = l[j]; l[j] = k; m.orden[p] = l;
      }, "orden:" + k);
    }
    function agregar(t) {
      var ancla = sel, dentro = !!(sel && info && info.hijos > 0 && !info.texto);
      if (!ancla && lienzo) { ancla = lienzo.centro(); dentro = false; }
      if (!ancla) return toast("Haz clic primero en el lugar de la página donde lo quieres agregar.", true);
      var nk = nuevoId("n");
      var ok = cambiar(function (m) {
        m.nuevo[nk] = { t: t, v: 2 }; // v2: llega centrado y con aire
        if (dentro) { var l = hijosEf(m, ancla); l.push(nk); m.orden[ancla] = l; }
        else {
          var p = padreEf(m, ancla); if (!p) { delete m.nuevo[nk]; return; }
          var l2 = hijosEf(m, p), i = l2.indexOf(ancla); l2.splice(i < 0 ? l2.length : i + 1, 0, nk); m.orden[p] = l2;
        }
      });
      if (ok) { tab = "diseno"; seleccionar(nk); toast(t === "img" ? "Imagen agregada: oprime «Cambiar imagen» arriba." : "Agregado, centrado y con aire. Doble clic para escribir; arrástralo para moverlo."); }
    }
    function quitarCambios(k) {
      cambiar(function (m) { delete m.st[k]; delete m.tx[k]; delete m.en[k]; delete m.img[k]; delete m.lnk[k]; delete m.del[k]; });
      toast("Este elemento volvió a como era originalmente.");
    }
    function tamano(d) {
      if (!d || !d.k) return;
      cambiar(function (m) {
        if (d.w != null) {
          var pct = d.pw > 0 ? Math.min(100, Math.max(3, Math.round(d.w / d.pw * 1000) / 10)) : 0;
          ponerEn(m, d.k, "w", pct ? pct + "%" : Math.round(d.w) + "px");
          if (d.dx) ponerEn(m, d.k, "tx", Math.round((leer(d.k, "tx") || 0) + d.dx) || undefined); // tiró desde la izquierda
        }
        if (d.h != null) {
          ponerEn(m, d.k, d.img ? "h" : "mh", Math.round(d.h) + "px");
          if (d.img && !leer(d.k, "of")) ponerEn(m, d.k, "of", "cover");
        }
      });
    }
    function empujar(k, dx, dy) {
      if (!k) return;
      cambiar(function (m) {
        var x = (leer(k, "tx") || 0) + (dx || 0), y = (leer(k, "ty") || 0) + (dy || 0);
        ponerEn(m, k, "tx", x || undefined); ponerEn(m, k, "ty", y || undefined);
      }, "nudge:" + k);
    }
    function desplazar(k, dx, dy) { // lo que se arrastró con el ratón: un solo paso de «deshacer»
      if (!k || (!dx && !dy)) return;
      cambiar(function (m) {
        var x = Math.round((leer(k, "tx") || 0) + (dx || 0)), y = Math.round((leer(k, "ty") || 0) + (dy || 0));
        ponerEn(m, k, "tx", x || undefined); ponerEn(m, k, "ty", y || undefined);
      });
    }
    function ocultoAqui(k) { var st = B.st[k] || {}; return disp === "cel" ? ocultoEn(st, "cel") : !!(st.b && st.b.oc); }
    function alternarOculto(k) {
      var nuevo = !ocultoAqui(k);
      cambiar(function (m) {
        m.st[k] = m.st[k] || {};
        if (disp === "cel") {
          m.st[k].cel = m.st[k].cel || {};
          if (nuevo === !!(m.st[k].b && m.st[k].b.oc)) delete m.st[k].cel.oc; else m.st[k].cel.oc = nuevo;
        } else { m.st[k].b = m.st[k].b || {}; if (nuevo) m.st[k].b.oc = true; else delete m.st[k].b.oc; }
      });
    }
    function alternarSeccion(clave) { cambiar(function (m) { if (m.sec[clave]) delete m.sec[clave]; else m.sec[clave] = true; }); }
    function seleccionar(k) {
      sel = k || null;
      if (lienzo) lienzo.seleccionar(sel || "");
      var i = lienzo && sel ? lienzo.info(sel) : null;
      info = i ? JSON.parse(i) : null; if (!info) sel = null;
      pintarPanel(true);
    }
    function atajo(a) {
      if (a === "deshacer") deshacer();
      else if (a === "rehacer") rehacer();
      else if (a === "guardar") guardar();
      else if (a === "duplicar") duplicar(sel);
      else if (a === "eliminar") eliminar(sel);
      else if (a === "padre") seleccionar(info && info.anc.length ? info.anc[info.anc.length - 1].k : null);
      else if (a === "imagen") elegirArchivo(function (url) { if (sel) cambiar(function (m) { m.img[sel] = mezclar(m.img[sel], { src: url }); }); });
      else if (a === "subir") subirBajar(sel, -1);
      else if (a === "bajar") subirBajar(sel, 1);
      else if (a === "ayuda") ayuda();
    }

    // ---------- barra de formato (como la de Canva): cambia según lo seleccionado ----------
    function cerrarPop() { if (pop) { pop.remove(); pop = null; } }
    function abrirPop(ancla, cont) {
      cerrarPop();
      pop = el("div", "pop"); pop.appendChild(cont); raiz.querySelector(".ed").appendChild(pop);
      var r = ancla.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left)) + "px"; pop.style.top = (r.bottom + 6) + "px";
    }
    raiz.addEventListener("pointerdown", function (e) {
      if (!pop) return; var path = e.composedPath();
      if (path.indexOf(pop) < 0 && !path.some(function (n) { return n.classList && n.classList.contains("abre"); })) cerrarPop();
    }, true);
    function cb(html, title, fn, cls) { var b = el("button", "cb" + (cls ? " " + cls : "")); b.type = "button"; b.innerHTML = html; b.title = title; b.setAttribute("aria-label", title); b.addEventListener("click", fn); return b; }
    function cgr() { var g = el("div", "cg"); for (var i = 0; i < arguments.length; i++) if (arguments[i]) g.appendChild(arguments[i]); return g; }
    function enPalabras() { return escribiendo && lienzo && !!lienzo.palabrasMarcadas(); }
    function popColor(ancla, actual, alElegir, conVacio) {
      var c = el("div", "pcol");
      SWATCH.forEach(function (x) {
        if (x === "transparent" && !conVacio) return;
        var d = el("button", "pdot" + (x === "transparent" ? " tr" : "")); d.type = "button"; d.title = x === "transparent" ? "Sin color" : x;
        if (x !== "transparent") d.style.background = x;
        if ((actual || "").toLowerCase() === x.toLowerCase()) d.classList.add("on");
        d.addEventListener("click", function () { cerrarPop(); alElegir(x); });
        c.appendChild(d);
      });
      var otro = el("label", "potro"), inp = el("input"); inp.type = "color"; inp.value = hex(actual) || "#066533";
      inp.addEventListener("change", function () { cerrarPop(); alElegir(inp.value); });
      otro.appendChild(inp); otro.appendChild(document.createTextNode("Otro color"));
      c.appendChild(otro);
      c.appendChild(btn("Como era", "bt sec", function () { cerrarPop(); alElegir(undefined); }));
      abrirPop(ancla, c);
    }
    function botonColor(title, actual, alElegir, conVacio, letra) {
      var b = cb(letra ? '<span class="cA">A</span><i class="cbar"></i>' : '<i class="csw"></i>', title, function () { popColor(b, actual, alElegir, conVacio); }, "abre");
      var m = b.querySelector(letra ? ".cbar" : ".csw"); if (actual && actual !== "transparent") m.style.background = actual; else m.classList.add("tr");
      return b;
    }
    function popEnlace(ancla) {
      var c = el("div", "plink"), inp = el("input"); inp.type = "text"; inp.placeholder = "https://… o #seccion"; inp.value = info.a ? (valor("lnk") || info.href || "") : "";
      var ok = btn("Enlazar", "bt pri", function () {
        var v = inp.value.trim(); cerrarPop();
        if (info.a) cambiar(function (m) { if (v) m.lnk[sel] = v; else delete m.lnk[sel]; });
        else if (v) lienzo.formato("createLink", v);
      });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") ok.click(); });
      c.appendChild(inp); c.appendChild(ok);
      c.appendChild(nota(info.a ? "A dónde lleva este enlace o botón. Vacío = como era." : "Se enlazan las palabras que marcaste."));
      abrirPop(ancla, c); inp.focus();
    }
    function negrita() { if (enPalabras()) return lienzo.formato("bold"); var cur = valor("fw") || (info.cs && info.cs.fw) || 400; poner(sel, "fw", cur >= 600 ? 400 : 700); }
    function cursiva() { if (enPalabras()) return lienzo.formato("italic"); var cur = valor("fi"); if (cur == null) cur = !!(info.cs && info.cs.fi); poner(sel, "fi", !cur); }
    function subrayado() { if (enPalabras()) return lienzo.formato("underline"); poner(sel, "td", valor("td") === "underline" ? undefined : "underline"); }
    function colorTexto(c) { if (enPalabras() && c) return lienzo.formato("foreColor", c); poner(sel, "color", c); }
    function tamLetra(d) { var cur = valor("fs") || (info.cs && info.cs.fs) || 16; poner(sel, "fs", Math.max(6, Math.min(220, Math.round(cur + d))), "fs:" + sel); }
    var ESQ = [[0, "Rectas"], [12, "Suaves"], [28, "Redondas"], [999, "Círculo"]];
    function centrarAire() {
      if (!sel || !info) return;
      var cs = info.cs || {}, o = {}, msg, mt = Math.max(cs.mt || 0, 20), mb = Math.max(cs.mb || 0, 20), k = sel;
      var corrido = info.texto && /^(p|li|dd|blockquote)$/.test(info.tag) && lienzo.textoPlano(sel).length > 90;
      if (info.img) { o = { lay: "normal", mx: "c", mt: mt, mb: mb }; msg = "Imagen centrada y con aire arriba y abajo."; }
      else if (info.a && info.anc.length) { k = info.anc[info.anc.length - 1].k; o = { ta: "center", mt: mt, mb: mb }; msg = "Centrado dentro de su bloque, con aire."; }
      else if (info.texto) {
        if (corrido) { o = { ta: "left", mt: mt, mb: mb }; msg = "Es texto corrido: queda a la izquierda, con aire arriba y abajo."; }
        else { o = { ta: "center", mt: mt, mb: mb }; msg = "Centrado y con aire arriba y abajo."; }
      } else {
        var pv = Math.max(cs.pt || 0, cs.pb || 0, 32), ph = Math.max(cs.pl || 0, cs.pr || 0, 24);
        o = { pt: pv, pb: pv, pl: ph, pr: ph, mt: mt, mb: mb };
        if (/flex/.test(cs.display)) { if ((cs.fd || "").indexOf("column") === 0) o.ai = "center"; else o.jc = "center"; o.gap = Math.max(cs.gap || 0, 24); }
        else if (/grid/.test(cs.display)) o.gap = Math.max(cs.gap || 0, 24);
        msg = /flex/.test(cs.display) ? "Bloque centrado y con más aire." : "Bloque con más aire alrededor y entre sus partes.";
      }
      ponerVarios(k, o, "aire:" + k);
      toast(msg + " Puedes deshacerlo con Ctrl+Z.");
    }
    function pintarCtx() {
      if (!ctx) return;
      cerrarPop(); ctx.innerHTML = "";
      if (vista) { ctx.appendChild(el("span", "chint", "Vista previa: así la verá un visitante. Oprime «Vista previa» otra vez para seguir editando.")); return; }
      if (!sel || !info) {
        ctx.appendChild(el("span", "chint", "Clic en cualquier cosa para seleccionarla · Doble clic en un texto para escribir · Arrástrala para moverla"));
        ctx.appendChild(btn("¿Cómo se usa?", "bt sec", ayuda));
        return;
      }
      if (sel === "@") { ctx.appendChild(el("span", "cnom", "Toda la página")); ctx.appendChild(el("span", "chint", "Elige el color o la foto de fondo en el panel de la derecha.")); return; }
      var cs = info.cs || {}, iz = el("div", "cl"), de = el("div", "cr");
      var bas = nivel === "basico";
      if (escribiendo) iz.appendChild(el("span", "cnom esc", "Escribiendo · Esc para terminar"));
      if (info.texto || (info.conTexto && !info.img && !info.hijos)) {
        if (!escribiendo && info.texto) iz.appendChild(btn(ICO.lapiz + "<span>Escribir</span>", "bt sec lap", function () { lienzo.escribir(sel); }, "Escribir en este texto (doble clic o Enter)"));
        var f = el("select", "csel"); f.title = "Tipo de letra"; f.setAttribute("aria-label", "Tipo de letra");
        f.innerHTML = '<option value="">Letra original</option>' + Object.keys(FUENTES).map(function (x) { return '<option value="' + x + '" style="font-family:' + escHTML(FUENTES[x][1]) + '">' + escHTML(FUENTES[x][0]) + "</option>"; }).join("");
        f.value = valor("ff") || ""; f.addEventListener("change", function () { poner(sel, "ff", f.value || undefined); });
        var t = Math.round(valor("fs") || cs.fs || 16), num = el("input", "cnum"); num.type = "number"; num.min = 6; num.max = 220; num.value = t; num.title = "Tamaño de la letra"; num.setAttribute("aria-label", "Tamaño de la letra");
        num.addEventListener("change", function () { poner(sel, "fs", Math.max(6, Math.min(220, Math.round(+num.value || t)))); });
        num.addEventListener("keydown", function (e) { if (e.key === "Enter") num.blur(); });
        var fw = valor("fw") || cs.fw || 400, fi = valor("fi"); if (fi == null) fi = !!cs.fi;
        var ta = valor("ta") || cs.ta || "left";
        iz.appendChild(f);
        iz.appendChild(cgr(cb("−", "Letra más pequeña", function () { tamLetra(-2); }), num, cb("+", "Letra más grande", function () { tamLetra(2); })));
        iz.appendChild(cgr(cb("<b>B</b>", "Negrita (si marcaste palabras, solo a ellas)", negrita, fw >= 600 ? "on" : ""), cb("<i>I</i>", "Cursiva", cursiva, fi ? "on" : ""), cb("<u>U</u>", "Subrayado", subrayado, valor("td") === "underline" ? "on" : ""),
          botonColor("Color de la letra (si marcaste palabras, solo a ellas)", valor("color") || cs.color, colorTexto, false, true)));
        iz.appendChild(cgr(cb(ICO.izq, "Alinear a la izquierda (texto corrido)", function () { poner(sel, "ta", "left"); }, ta === "left" ? "on" : ""), cb(ICO.centro, "Centrar", function () { poner(sel, "ta", "center"); }, ta === "center" ? "on" : ""), cb(ICO.der, "Alinear a la derecha", function () { poner(sel, "ta", "right"); }, ta === "right" ? "on" : "")));
        if (info.a || escribiendo) iz.appendChild(cb(ICO.enlace, info.a ? "Cambiar a dónde lleva" : "Enlazar las palabras marcadas", function (e) { if (!info.a && !enPalabras()) return toast("Marca primero las palabras que quieres enlazar.", true); popEnlace(e.currentTarget); }, "abre"));
      }
      if (info.img) {
        iz.appendChild(btn(ICO.imagen + "<span>Cambiar imagen</span>", "bt sec", function () { atajo("imagen"); }, "Subir otra imagen desde el computador"));
        iz.appendChild(btn("Galería", "bt sec", function () { galeria(function (url) { if (sel) cambiar(function (m) { m.img[sel] = mezclar(m.img[sel], { src: url }); }); }); }, "Elegir una imagen ya subida"));
        var of = valor("of") || "";
        iz.appendChild(cgr(cb("Llenar", "Llena el espacio (puede recortar)", function () { poner(sel, "of", "cover"); }, of === "cover" ? "on txt" : "txt"), cb("Completa", "Se ve completa (sin recortar)", function () { poner(sel, "of", "contain"); }, of === "contain" ? "on txt" : "txt")));
      } else if (!info.texto && !bas) {
        iz.appendChild(cgr(el("span", "clab", "Fondo"), botonColor("Color de fondo", valor("bg") || cs.bg, function (c) { poner(sel, "bg", c); }, true),
          cb(ICO.imagen, valor("bgi") ? "Cambiar la foto de fondo (sus opciones están en el panel: «Fondo y borde»)" : "Poner una foto de fondo", function () { elegirArchivo(function (url) { poner(sel, "bgi", url); plegado["Fondo y borde"] = false; pintarPanel(true); }); })));
        iz.appendChild(cgr(el("span", "clab", "Aire"), cb("−", "Menos aire por dentro", function () { var p = Math.max(0, Math.round((valor("pt") != null ? valor("pt") : cs.pt || 0) - 8)); ponerVarios(sel, { pt: p, pb: p, pl: p, pr: p }, "pad:" + sel); }), cb("+", "Más aire por dentro", function () { var p = Math.round((valor("pt") != null ? valor("pt") : cs.pt || 0) + 8); ponerVarios(sel, { pt: p, pb: p, pl: p, pr: p }, "pad:" + sel); })));
      }
      if ((!info.texto || info.img) && !bas) {
        var brv = valor("br"); if (brv == null) brv = Math.round(cs.br || 0);
        var esq = el("select", "csel"); esq.title = "Esquinas"; esq.setAttribute("aria-label", "Esquinas");
        esq.innerHTML = ESQ.map(function (x) { return '<option value="' + x[0] + '">Esquinas: ' + x[1] + "</option>"; }).join("");
        esq.value = String(ESQ.reduce(function (a, x) { return Math.abs(x[0] - brv) < Math.abs(a - brv) ? x[0] : a; }, 0));
        esq.addEventListener("change", function () { poner(sel, "br", +esq.value); });
        iz.appendChild(esq);
        var sh = valor("sh") || 0;
        iz.appendChild(cb("Sombra", sh ? "Quitar la sombra" : "Poner sombra", function () { poner(sel, "sh", sh ? 0 : 2); }, sh ? "on txt" : "txt"));
      }
      if (!bas) {
        de.appendChild(cb(ICO.centro + "<span>Centrar con aire</span>", "Centrar y dar aire (el texto corrido queda a la izquierda)", centrarAire, "txt aire"));
        de.appendChild(cgr(cb(ICO.brocha + "<span>Copiar diseño</span>", "Copiar el diseño de esto (colores, letra, tamaños, bordes) para pegarlo en otro", copiarEstilo, "txt cop"),
          estiloCopiado ? cb("Pegar diseño", "Pegar aquí el diseño copiado", pegarEstilo, "txt on") : null));
        de.appendChild(cgr(cb(ICO.arriba, "Subirlo (antes del anterior)", function () { subirBajar(sel, -1); }), cb(ICO.abajo, "Bajarlo (después del siguiente)", function () { subirBajar(sel, 1); })));
      }
      de.appendChild(cgr(bas ? null : cb(ICO.duplicar, "Duplicar (Ctrl+D)", function () { duplicar(sel); }), cb(ICO.restaurar, "Volver a como era originalmente", function () { quitarCambios(sel); }), cb(ICO.basura, "Eliminar (Supr)", function () { eliminar(sel); }, "pel")));
      ctx.appendChild(iz); ctx.appendChild(de);
    }
    // ---------- borrador: nada se pierde si se cierra la pestaña o se va la luz ----------
    function guardarBorrador() {
      clearTimeout(borrT);
      if (!borradorVisto || borradorPendiente) return; // primero se ofrece recuperar lo que haya quedado, y no se toca hasta que elija
      if (!sucio()) { try { localStorage.removeItem(BORR); } catch (e) { } return; }
      borrT = setTimeout(function () {
        try { if (sucio()) localStorage.setItem(BORR, JSON.stringify({ t: Date.now(), base: huella(guardadoJSON), m: B })); else localStorage.removeItem(BORR); } catch (e) { }
      }, 600);
    }
    function ofrecerBorrador() {
      var bo = null; try { bo = JSON.parse(localStorage.getItem(BORR) || "null"); } catch (e) { }
      if (bo && bo.m && typeof bo.m === "object" && estable(podar(limpiarModelo(bo.m))) !== guardadoJSON) {
        var cuando = ""; try { cuando = new Date(bo.t).toLocaleString("es-CO", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }); } catch (e) { }
        borradorPendiente = true; // si se cierra la app sin elegir, se vuelve a ofrecer
        return modal("Tienes cambios que no se guardaron", "Quedaron de " + (cuando || "antes") + "." + (bo.base !== huella(guardadoJSON) ? " Ojo: la página se guardó después; revísalos antes de guardar." : ""), [
          ["Recuperarlos", "pri", function () { borradorPendiente = false; cambiar(function () { return podar(limpiarModelo(bo.m)); }); toast("Recuperados. Revísalos y oprime «Guardar» para publicarlos."); }],
          ["Descartarlos", "pel", function () { borradorPendiente = false; try { localStorage.removeItem(BORR); } catch (e) { } }]
        ], null, true);
      }
      var visto = null; try { visto = localStorage.getItem("simi-editor-ayuda"); } catch (e) { }
      if (visto !== "2") ayuda();
    }
    function ayuda() {
      var d = el("div", "ayuda");
      d.innerHTML = "<ol>" + [
        ["Seleccionar", "haz clic en cualquier cosa: sale un recuadro azul y, arriba, la barra para darle formato."],
        ["Escribir", "doble clic en un texto (o Enter) y escribe. Esc para terminar."],
        ["Mover", "arrastra lo que seleccionaste a donde quieras; salen guías rosadas para alinear. Con ⠿ lo cambias de lugar entre los demás bloques."],
        ["Tamaño y giro", "tira de los círculos blancos del recuadro; el círculo de abajo lo gira."],
        ["Formato", "letra, tamaño, negrita, color y alineación en la barra de arriba; «Centrar con aire» lo deja centrado y con espacio. Más opciones en el panel de la derecha."],
        ["Imágenes", "doble clic en una imagen o «Cambiar imagen» para subir otra."],
        ["Agregar", "pestaña «Agregar»: texto, título, botón, imagen… Llegan centrados y con aire."],
        ["Celular", "el botón «Celular» muestra el teléfono; lo que cambies ahí solo cambia en celulares."],
        ["Guardar", "nada se publica hasta «Guardar». Si se cierra la pestaña, al volver te ofrece recuperar lo que no guardaste."]
      ].map(function (x) { return "<li><b>" + x[0] + ":</b> " + x[1] + "</li>"; }).join("") + "</ol>";
      modal("Cómo se usa el editor", "", [["Entendido", "pri"]], d);
      try { localStorage.setItem("simi-editor-ayuda", "2"); } catch (e) { }
    }

    // ---------- guardar, descartar, salir ----------
    var avisoSinTraductor = false, faltaR = null;
    function avisarFalta(r) {
      if (!r.falta || avisoSinTraductor) return;
      avisoSinTraductor = true;
      toast("El inglés de " + (r.falta === 1 ? "un texto que cambiaste" : r.falta + " textos que cambiaste") + " no se tradujo solo: este navegador no trae el traductor (funciona en Chrome de computador). Puedes escribirlo tú en EN.", true);
    }
    function actualizarIngles(solo) { // traduce lo pendiente y lo pone en el modelo (un paso que se puede deshacer)
      return traducirModelo(B, solo).then(function (r) {
        if (r.cambios.length) cambiar(function (m) { ponerCambiosEn(m, r.cambios); }, null, { forzar: true });
        return r;
      });
    }
    function guardar() {
      flush();
      if (guardando) return;
      if (!sucio()) return toast("No hay cambios por guardar.");
      if (pendientesEn(B).length) {
        guardando = true; aviso0 = "Traduciendo al inglés…"; pintarBarra();
        var seguir = function (r) { guardando = false; aviso0 = ""; faltaR = r && r.falta ? r : null; guardarYa(); };
        return actualizarIngles().then(seguir, function () { seguir(null); });
      }
      guardarYa();
    }
    function guardarYa() {
      if (guardando || !sucio()) return;
      var pg = paraGuardar(B), m = pg.m, diseno = pg.diseno, vacio = pg.vacio;
      var upserts = [], borrar = viejas.slice();
      if (!vacio) upserts.push({ pagina: PAGE, clave: "diseno", html: "Diseño visual de la página (editor)", orig_hash: "diseno", estilo: diseno });
      else borrar.push("diseno");
      var claves = mezclar(secGuardadas, m.sec);
      Object.keys(claves).forEach(function (k) {
        if (m.sec[k] && !secGuardadas[k]) upserts.push({ pagina: PAGE, clave: k, html: "", orig_hash: "seccion", estilo: { h: true } });
        if (!m.sec[k] && secGuardadas[k]) borrar.push(k);
      });
      guardando = true; aviso0 = "Guardando…"; pintarBarra();
      var SESION = "Tu sesión se cerró o venció. Entra de nuevo en simiudea.com/miembros (puede ser en otra pestaña) y vuelve a oprimir «Guardar»: tus cambios siguen aquí.";
      function fallo(msg) { guardando = false; aviso0 = ""; pintarBarra(); toast(msg, true); }
      sb.auth.refreshSession().then(function (rf) {
        if (rf.error || !rf.data || !rf.data.session) return fallo(SESION);
        var p1 = upserts.length ? sb.from("textos").upsert(upserts, { onConflict: "pagina,clave" }) : Promise.resolve({});
        return p1.then(function (r1) {
          if (r1 && r1.error) return r1;
          return borrar.length ? sb.from("textos").delete().eq("pagina", PAGE).in("clave", borrar) : {};
        }).then(function (r) {
          if (r && r.error) {
            var msg = r.error.message || "";
            if (/row-level security|permission denied|jwt|not authenticated/i.test(msg)) return fallo(SESION);
            if (/schema cache|column .*estilo|relation .*textos/i.test(msg)) return fallo("No se pudo guardar: falta activar el panel en Supabase (archivo «SIMI - activar panel y edicion.sql»).");
            if (/textos_estilo_tamano/.test(msg)) return fallo("No se pudo guardar: el diseño es demasiado grande. Quita duplicados o imágenes que no uses.");
            return fallo("No se pudo guardar: " + msg);
          }
          guardando = false; aviso0 = "";
          GUARDADO = clonar(m); guardadoJSON = estable(B); viejas = []; VIEJAS = []; secGuardadas = clonar(m.sec);
          try { localStorage.setItem(CACHE, JSON.stringify(GUARDADO)); } catch (e) { }
          pintarBarra(); toast("Guardado. Ya lo ven todos los visitantes.");
          if (faltaR) { var fr = faltaR; faltaR = null; setTimeout(function () { avisarFalta(fr); }, 2600); }
        });
      }, function () { fallo(SESION); }).catch(function (e) { fallo("No se pudo guardar: " + (e && e.message || e)); });
    }
    function descartar() {
      if (!sucio()) return toast("No hay cambios por descartar.");
      modal("¿Descartar los cambios?", "La página vuelve a como estaba la última vez que se guardó. Puedes deshacerlo con Ctrl+Z.", [
        ["Descartar cambios", "pel", function () { cambiar(function () { return limpiarModelo(GUARDADO); }); toast("Cambios descartados."); }],
        ["Seguir editando", "sec"]
      ]);
    }
    function salir() {
      flush();
      if (sucio()) return modal("Tienes cambios sin guardar", "¿Qué quieres hacer con ellos?", [
        ["Guardar y salir", "pri", function () { var t = setInterval(function () { if (!guardando) { clearInterval(t); if (!sucio()) cerrar(); } }, 200); guardar(); }],
        ["Salir sin guardar", "pel", cerrar],
        ["Seguir editando", "sec"]
      ]);
      cerrar();
    }
    function cerrar() {
      window.removeEventListener("resize", ajustar);
      window.removeEventListener("keydown", teclas, true);
      window.removeEventListener("beforeunload", antesDeSalir);
      host.remove(); fuentesLink.remove();
      document.documentElement.style.overflow = overflowAntes;
      if (boton) boton.style.display = "";
      lienzo = null; window.SIMI_EDITOR = null; ABIERTO = false;
      render(GUARDADO, {});
    }
    function antesDeSalir(e) { if (sucio()) { e.preventDefault(); e.returnValue = ""; } }
    window.addEventListener("beforeunload", antesDeSalir);

    // ---------- imágenes (Supabase Storage, bucket «sitio») ----------
    var alElegir = null;
    function elegirArchivo(cb) { alElegir = cb; archivo.value = ""; archivo.click(); }
    archivo.addEventListener("change", function () {
      var f = archivo.files && archivo.files[0], cb = alElegir; alElegir = null;
      if (!f || !cb) return;
      subirImagen(f).then(cb, function (e) { toast(e.message || String(e), true); });
    });
    function comprimir(f) {
      if (f.type === "image/gif" || !window.createImageBitmap) return Promise.resolve(f);
      return createImageBitmap(f).then(function (bm) {
        var max = 2400, s = Math.min(1, max / Math.max(bm.width, bm.height));
        var c = document.createElement("canvas"); c.width = Math.round(bm.width * s); c.height = Math.round(bm.height * s);
        c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
        return new Promise(function (ok) {
          c.toBlob(function (b) {
            if (b && b.type === "image/webp") return ok(b.size < f.size || s < 1 ? b : f);
            c.toBlob(function (b2) { ok(b2 && (b2.size < f.size || s < 1) ? b2 : f); }, f.type === "image/png" ? "image/png" : "image/jpeg", 0.86);
          }, "image/webp", 0.86);
        });
      }).catch(function () { return f; });
    }
    function subirImagen(f) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return Promise.reject(new Error("Formato no admitido: usa JPG, PNG, WEBP o GIF."));
      if (f.size > 25 * 1024 * 1024) return Promise.reject(new Error("La imagen pesa más de 25 MB."));
      toast("Subiendo imagen…");
      return comprimir(f).then(function (b) {
        if (b.size > 10 * 1024 * 1024) throw new Error("La imagen pesa más de 10 MB incluso comprimida.");
        var ext = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif" }[b.type] || "jpg";
        var d = new Date(), pad = function (n) { return ("0" + n).slice(-2); };
        var ruta = "img/" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
        return sb.auth.refreshSession().then(function () {
          return sb.storage.from(BUCKET).upload(ruta, b, { contentType: b.type, cacheControl: "31536000", upsert: false });
        }).then(function (r) {
          if (r.error) {
            var m = r.error.message || "";
            if (/bucket not found|not found/i.test(m)) throw new Error("Falta crear el lugar de las imágenes: corre «SIMI - editor visual.sql» en Supabase.");
            if (/row-level security|unauthorized|permission/i.test(m)) throw new Error("No tienes permiso para subir imágenes (o falta correr «SIMI - editor visual.sql»).");
            throw new Error("No se pudo subir la imagen: " + m);
          }
          toast("Imagen lista.");
          return PUB + ruta;
        });
      });
    }
    function galeria(cb) {
      var caja = document.createElement("div"); caja.className = "gal";
      caja.innerHTML = '<p class="nota">Cargando imágenes…</p>';
      var usadas = []; try { usadas = JSON.parse(lienzo.imagenes() || "[]"); } catch (e) { }
      sb.storage.from(BUCKET).list("img", { limit: 120, sortBy: { column: "created_at", order: "desc" } }).then(function (r) {
        var subidas = (r && !r.error && r.data || []).filter(function (x) { return x.name && x.name.charAt(0) !== "."; }).map(function (x) { return PUB + "img/" + x.name; });
        var todas = subidas.concat(usadas.filter(function (s) { return subidas.indexOf(s) < 0; }));
        caja.innerHTML = todas.length ? "" : '<p class="nota">Todavía no hay imágenes subidas.</p>';
        todas.forEach(function (s) {
          var b = document.createElement("button"); b.type = "button"; b.title = s.split("/").pop();
          var im = document.createElement("img"); im.src = s; im.alt = ""; im.loading = "lazy"; b.appendChild(im);
          b.addEventListener("click", function () { cb(s); cerrarModal(); });
          caja.appendChild(b);
        });
      });
      modal("Elegir una imagen", "Imágenes subidas desde el editor y las que ya usa la página.", [["Cerrar", "sec"]], caja);
    }

    // ---------- panel ----------
    function pintarBarra() {
      guardarBorrador();
      raiz.querySelector('[data-a="deshacer"]').disabled = !hist.length;
      raiz.querySelector('[data-a="rehacer"]').disabled = !fut.length;
      var s = sucio();
      estado.textContent = aviso0 || (s ? "Cambios sin guardar" : "Todo guardado");
      estado.className = "estado" + (s && !aviso0 ? " sucio" : "");
      raiz.querySelector('[data-a="guardar"]').disabled = guardando;
      raiz.querySelectorAll("[data-disp]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-disp") === disp); });
      raiz.querySelectorAll("[data-lang]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-lang") === lengua); });
      raiz.querySelector('[data-a="vista"]').classList.toggle("on", vista);
      raiz.querySelectorAll("[data-tab]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-tab") === tab); });
      raiz.querySelectorAll("[data-nivel]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-nivel") === nivel); });
      $(".ed").className = "ed nv-" + nivel;
    }
    function poblarIr() {
      if (!lienzo) return;
      var l = []; try { l = JSON.parse(lienzo.secciones()); } catch (e) { }
      irSel.innerHTML = '<option value="">Elige una sección…</option><option value="@">Inicio de la página</option>' + l.map(function (s) { return '<option value="' + escHTML(s.k) + '">' + escHTML(s.n + (s.oculta ? " (oculta)" : "")) + "</option>"; }).join("");
    }
    irSel.addEventListener("focus", poblarIr);
    irSel.addEventListener("change", function () { if (lienzo && irSel.value) lienzo.irA(irSel.value === "@" ? "" : irSel.value); irSel.value = ""; });

    function toast(t, error, accion) {
      var e = $(".toast"); e.textContent = t; e.className = "toast on" + (error ? " err" : "");
      if (accion) { var b = document.createElement("button"); b.type = "button"; b.className = "tacc"; b.textContent = accion[0]; b.addEventListener("click", function () { e.className = "toast"; accion[1](); }); e.appendChild(b); }
      clearTimeout(toast.t); toast.t = setTimeout(function () { e.className = "toast"; }, error ? 7000 : accion ? 6500 : 3200);
    }
    function modal(titulo, texto, botones, extra, fijo) { // fijo: solo se cierra eligiendo un botón
      var m = $(".modal"); m.hidden = false; m.innerHTML = ""; m.dataset.fijo = fijo ? "1" : "";
      var c = document.createElement("div"); c.className = "dlg";
      c.innerHTML = "<h3>" + escHTML(titulo) + "</h3>" + (texto ? "<p>" + escHTML(texto) + "</p>" : "");
      if (extra) c.appendChild(extra);
      var f = document.createElement("div"); f.className = "acc";
      botones.forEach(function (b) {
        var x = document.createElement("button"); x.type = "button"; x.className = "bt " + (b[1] || "sec"); x.textContent = b[0];
        x.addEventListener("click", function () { cerrarModal(); if (b[2]) b[2](); });
        f.appendChild(x);
      });
      c.appendChild(f); m.appendChild(c);
      var p = f.querySelector(".pri,.pel") || f.querySelector("button"); if (p) p.focus();
    }
    function cerrarModal() { var m = $(".modal"); m.hidden = true; m.innerHTML = ""; m.dataset.fijo = ""; }
    $(".modal").addEventListener("click", function (e) { if (e.target === e.currentTarget && !e.currentTarget.dataset.fijo) cerrarModal(); });

    function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
    function btn(txt, cls, fn, title) {
      var b = el("button", cls || "ic"); b.type = "button";
      if (/^<(svg|i>)/.test(txt)) b.innerHTML = txt; else b.textContent = txt; // solo etiquetas fijas del editor
      if (title) { b.title = title; b.setAttribute("aria-label", title); }
      b.addEventListener("click", fn); return b;
    }
    function etiqueta(t, prop) {
      var l = el("label", "lab", t);
      if (prop && disp === "pc" && DISPOSICION[prop]) { var s = el("span", "solo", "solo PC"); s.title = "En celular se ajusta aparte: cambia a la vista Celular"; l.appendChild(s); }
      return l;
    }
    function valor(prop) { var v = sel ? leer(sel, prop) : undefined; return v; }
    function computado(prop) {
      var c = info && info.cs || {};
      return { color: c.color, bg: c.bg, bc: c.bc, sk: c.sk, fl: c.fl, fs: c.fs, fw: c.fw, lh: c.lh, ls: c.ls, pt: c.pt, pb: c.pb, pl: c.pl, pr: c.pr, mt: c.mt, mb: c.mb, br: c.br, bw: c.bw, op: c.op, gap: c.gap, ta: c.ta, tt: c.tt, fi: c.fi, cols: c.cols, bs: c.bs }[prop];
    }
    function hex(c) { return /^#[0-9a-f]{6}$/i.test(c || "") ? c : /^#[0-9a-f]{3}$/i.test(c || "") ? "#" + c.slice(1).split("").map(function (x) { return x + x; }).join("") : "#ffffff"; }
    function filaColor(lab, prop, extra) {
      var f = el("div", "fila col"), sw = el("div", "sw");
      f.appendChild(etiqueta(lab, prop));
      SWATCH.forEach(function (c) {
        var b = btn("", "dot" + (c === "transparent" ? " tr" : ""), function () { poner(sel, prop, c); }, c === "transparent" ? "Transparente" : c);
        if (c !== "transparent") b.style.background = c;
        b.setAttribute("data-c", c.toLowerCase()); sw.appendChild(b);
      });
      var pick = el("input", "pick"); pick.type = "color"; pick.title = "Otro color";
      pick.addEventListener("input", function () { poner(sel, prop, pick.value, "p:" + sel + ":" + prop); });
      sw.appendChild(pick);
      if (window.EyeDropper) sw.appendChild(btn(ICO.gotero, "ic mini", function () { new window.EyeDropper().open().then(function (r) { poner(sel, prop, r.sRGBHex); }, function () { }); }, "Tomar un color de la pantalla"));
      sw.appendChild(btn("×", "ic mini", function () { poner(sel, prop, undefined); }, "Quitar este color (volver al original)"));
      f.appendChild(sw);
      if (extra) f.appendChild(extra);
      CTRL.push(function () {
        var v = valor(prop), act = (v || computado(prop) || "").toLowerCase();
        sw.querySelectorAll(".dot").forEach(function (d) { d.classList.toggle("on", !!v && d.getAttribute("data-c") === act); });
        if (raiz.activeElement !== pick) pick.value = hex(v || computado(prop));
        f.classList.toggle("cambiado", v !== undefined);
      });
      return f;
    }
    function filaRango(lab, prop, min, max, paso, unidad, opciones) {
      opciones = opciones || {};
      var f = el("div", "fila rg"), r = el("input"), n = el("input", "num");
      r.type = "range"; r.min = min; r.max = max; r.step = paso;
      n.type = "number"; n.min = min; n.max = max; n.step = paso;
      f.appendChild(etiqueta(lab, prop));
      var w = el("div", "rgw"); w.appendChild(r); w.appendChild(n);
      if (unidad) w.appendChild(el("span", "u", unidad));
      w.appendChild(btn("×", "ic mini", function () { if (opciones.quitar) opciones.quitar(); else poner(sel, prop, undefined); }, "Volver al valor original"));
      f.appendChild(w);
      function enviar(v) {
        v = parseFloat(v); if (!isFinite(v)) return;
        v = Math.max(min, Math.min(max, v));
        if (opciones.poner) opciones.poner(v); else poner(sel, prop, opciones.a ? opciones.a(v) : v, "p:" + sel + ":" + prop);
      }
      r.addEventListener("input", function () { n.value = r.value; enviar(r.value); });
      n.addEventListener("change", function () { r.value = n.value; enviar(n.value); });
      CTRL.push(function () {
        var v = opciones.leer ? opciones.leer() : valor(prop), mostrado = v;
        if (mostrado === undefined) mostrado = opciones.comp ? opciones.comp() : computado(prop);
        if (opciones.de && v !== undefined) mostrado = opciones.de(v);
        if (typeof mostrado !== "number" || !isFinite(mostrado)) mostrado = opciones.def != null ? opciones.def : min;
        if (raiz.activeElement !== r) r.value = mostrado;
        if (raiz.activeElement !== n) n.value = Math.round(mostrado * 100) / 100;
        f.classList.toggle("cambiado", v !== undefined);
      });
      return f;
    }
    function filaSeg(lab, prop, ops, opciones) {
      opciones = opciones || {};
      var f = el("div", "fila"), s = el("div", "seg2");
      f.appendChild(etiqueta(lab, prop));
      ops.forEach(function (o) {
        var b = btn(o[1], "op", function () {
          if (opciones.poner) return opciones.poner(o[0]);
          var actual = valor(prop);
          poner(sel, prop, (opciones.alternar && actual === o[0]) ? undefined : o[0]);
        }, o[2] || null);
        b.setAttribute("data-v", String(o[0])); s.appendChild(b);
      });
      f.appendChild(s);
      CTRL.push(function () {
        var v = opciones.leer ? opciones.leer() : valor(prop), mostrado = v !== undefined ? v : (opciones.comp ? opciones.comp() : computado(prop));
        s.querySelectorAll(".op").forEach(function (b) { b.classList.toggle("on", String(mostrado) === b.getAttribute("data-v")); });
        f.classList.toggle("cambiado", v !== undefined);
      });
      return f;
    }
    function grupo(titulo, cont) {
      var g = el("section", "grp" + (plegado[titulo] ? " plegado" : "")), h = el("button", "gh");
      if ((NIVEL_GRUPO[titulo] || 1) > RANGO[nivel]) g.hidden = true;
      h.type = "button"; h.innerHTML = "<span>" + escHTML(titulo) + "</span>" + ICO.flecha;
      h.addEventListener("click", function () { plegado[titulo] = !plegado[titulo]; g.classList.toggle("plegado", plegado[titulo]); });
      var b = el("div", "gb"); cont.forEach(function (c) { if (c) b.appendChild(c); });
      g.appendChild(h); g.appendChild(b); return g;
    }
    function nota(t) { return el("p", "nota", t); }
    // ---------- nivel de edición: Básico (textos, fotos, enlaces, ocultar), Diseño (además mover, tamaños, colores, fondos, agregar), Avanzado (todo) ----------
    var RANGO = { basico: 1, diseno: 2, avanzado: 3 };
    var NIVEL_GRUPO = { "Texto": 2, "Ícono": 2, "Fondo y borde": 2, "Tamaño y espacio": 2, "Fondo de toda la página": 2, "Eliminados": 2, "Atajos de teclado": 2,
      "Distribución y columnas": 3, "En la cuadrícula": 3, "Posición exacta (con números)": 3, "Empezar de nuevo": 3, "Código insertado": 3 };
    function nv2(x) { if (x) x.classList.add("nv2"); return x; }
    function cambiarNivel(n) {
      if (!RANGO[n] || n === nivel) return;
      nivel = n; try { localStorage.setItem("simi-editor-nivel", n); } catch (e) { }
      if (n === "basico" && tab === "agregar") tab = "diseno";
      if (lienzo && lienzo.nivel) lienzo.nivel(n);
      pintarPanel(true);
      toast(n === "basico" ? "Nivel básico: textos, fotos, enlaces y ocultar. Nada se mueve por accidente." : n === "diseno" ? "Nivel diseño: además mover, tamaños, colores, fondos y agregar." : "Nivel avanzado: todos los detalles, columnas, números exactos y código.");
    }
    // ---------- copiar el diseño de un elemento a otro (como la brocha de Canva) ----------
    var estiloCopiado = null;
    function estiloDe(k) {
      var s0 = JSON.parse(JSON.stringify(B.st[k] || {}));
      ["b", "pc", "cel"].forEach(function (a) { if (s0[a]) { delete s0[a].tx; delete s0[a].ty; delete s0[a].rot; if (!Object.keys(s0[a]).length) delete s0[a]; } });
      return s0;
    }
    function pegarEstiloEn(m, k, s0) {
      var o = m.st[k] || {}, n = JSON.parse(JSON.stringify(s0));
      ["b", "pc", "cel"].forEach(function (a) { ["tx", "ty", "rot"].forEach(function (p) { if (o[a] && o[a][p] != null) { n[a] = n[a] || {}; n[a][p] = o[a][p]; } }); });
      if (Object.keys(n).length) m.st[k] = n; else delete m.st[k];
    }
    function copiarEstilo() { if (!sel || sel === "@") return; estiloCopiado = estiloDe(sel); pintarCtx(); toast("Diseño copiado. Selecciona otro elemento y oprime «Pegar diseño»."); }
    function pegarEstilo() { if (!sel || sel === "@" || !estiloCopiado) return; var s0 = estiloCopiado; cambiar(function (m) { pegarEstiloEn(m, sel, s0); }); toast("Diseño pegado."); }
    function parecidosDe(k) { try { return JSON.parse(lienzo.parecidos(k) || "[]"); } catch (e) { return []; } }
    function igualarParecidos() {
      if (!sel) return; var ks = parecidosDe(sel), s0 = estiloDe(sel);
      if (!ks.length) return toast("No hay otros elementos iguales a este en la página.", true);
      cambiar(function (m) { ks.forEach(function (k) { pegarEstiloEn(m, k, s0); }); });
      toast("Listo: " + ks.length + (ks.length === 1 ? " elemento quedó" : " elementos quedaron") + " con este mismo diseño. Ctrl+Z lo deshace.");
    }

    // Estado del inglés del texto elegido (solo en EN)
    function estadoEn(k) {
      var e = B.en[k];
      if (!e) return vigente(k, B.tx[k]) ? "falta" : "dicc";
      if (enDesact(k, B)) return "desact";
      return e.a ? "auto" : "mano";
    }
    function grupoIngles() {
      var k = sel, st = estadoEn(k), hay = vigente(k, B.tx[k]);
      var txt = {
        dicc: "Traducción propia del sitio. Si escribes encima, queda tu versión.",
        falta: "Cambiaste el español y este texto aún no tiene inglés. Se traduce solo al guardar (en Chrome de computador).",
        auto: "Traducido automáticamente del español. Si vuelves a cambiar el español, se traduce de nuevo solo.",
        mano: "Escrito por ti. Si luego cambias el español, no se pisa: queda marcado como desactualizado (borde amarillo).",
        desact: "Desactualizado: el español cambió después de que escribiste este inglés."
      }[st];
      var hijos = [nota(txt)];
      if (hay && st !== "auto") hijos.push(btn(st === "falta" ? "Traducir ahora" : "Traducir de nuevo desde el español", "bt sec", function () {
        aviso0 = "Traduciendo…"; pintarBarra();
        actualizarIngles(k).then(function (r) { aviso0 = ""; pintarBarra(); if (r.falta) toast("Este navegador no trae el traductor (funciona en Chrome de computador). Escribe el inglés sobre el texto.", true); pintarPanel(true); }, function () { aviso0 = ""; pintarBarra(); });
      }));
      if (!hay && B.en[k]) hijos.push(btn("Volver a la traducción del sitio", "bt sec", function () { cambiar(function (m) { delete m.en[k]; }, null, { forzar: true }); pintarPanel(true); }));
      return grupo("Inglés", hijos);
    }
    function pintarPanel(reconstruirTodo) {
      pintarBarra();
      var f = tab + "|" + disp + "|" + lengua + ":" + (sel && lengua === "en" ? estadoEn(sel) : "") + "|" + (info ? [info.k, info.texto, info.img, info.svg, info.a, info.hijos > 0, info.padreGrid, info.sec, info.oculta, !!(sel && leer(sel, "bgi"))].join(",") : "-");
      pintarCtx();
      if (!reconstruirTodo && f === firma) { CTRL.forEach(function (fn) { fn(); }); return; }
      firma = f; CTRL = [];
      var scroll = cuerpo.scrollTop;
      cuerpo.innerHTML = "";
      if (tab === "agregar") panelAgregar();
      else if (tab === "pagina") panelPagina();
      else panelDiseno();
      CTRL.forEach(function (fn) { fn(); });
      if (!reconstruirTodo) cuerpo.scrollTop = scroll;
    }
    function panelDiseno() {
      if (sel === "@" && info) return panelFondoPagina();
      var banda = el("div", "banda " + disp);
      banda.innerHTML = disp === "cel"
        ? "<b>Vista celular.</b> Todo lo que cambies aquí se aplica <b>solo en celulares</b>."
        : "<b>Vista PC.</b> Colores, letras, bordes e imágenes cambian en PC y celular. Tamaños, espacios y columnas: solo PC.";
      cuerpo.appendChild(banda);
      if (!info) {
        var v = el("div", "vacio");
        v.innerHTML = "<h3>Haz clic en cualquier parte de la página</h3><p>Puedes cambiar textos, colores, fondos, bordes, tamaños, imágenes y columnas.</p>" +
          "<ul><li><b>Clic</b>: selecciona (recuadro azul y barra de formato arriba).</li><li><b>Doble clic</b> en un texto (o Enter): escribe. <b>Esc</b> para terminar.</li><li><b>Arrastrar</b>: mueve lo seleccionado a donde quieras, con guías para alinear.</li><li><b>Círculos</b> del recuadro: tamaño; el de abajo lo gira. <b>⠿</b>: cambia el bloque de lugar entre los demás.</li><li><b>Esquinas</b> del recuadro: cambia el tamaño.</li><li><b>Esc</b>: selecciona el bloque que lo contiene.</li><li><b>Supr</b>: elimina · <b>Ctrl+D</b>: duplica · <b>Ctrl+Z</b>: deshace · <b>Flechas</b>: mueve de a poco.</li></ul>" +
          "<p>Para cambiar de sección usa «Ir a», arriba.</p>";
        cuerpo.appendChild(v);
        return;
      }
      // Encabezado: ruta y acciones
      var cab = el("div", "cab");
      var miga = el("div", "miga");
      info.anc.slice(-3).forEach(function (a) { miga.appendChild(btn(a.n, "mg", function () { seleccionar(a.k); }, "Seleccionar")); miga.appendChild(el("span", "sep", "›")); });
      miga.appendChild(el("b", "", info.nombre + (info.generado ? " (copia/nuevo)" : "")));
      cab.appendChild(miga);
      var acc = el("div", "acc");
      acc.appendChild(btn(ICO.padre, "ic", function () { atajo("padre"); }, "Seleccionar el bloque que lo contiene (Esc)"));
      acc.appendChild(nv2(btn(ICO.arriba, "ic", function () { subirBajar(sel, -1); }, "Mover antes")));
      acc.appendChild(nv2(btn(ICO.abajo, "ic", function () { subirBajar(sel, 1); }, "Mover después")));
      acc.appendChild(nv2(btn(ICO.duplicar, "ic", function () { duplicar(sel); }, "Duplicar (Ctrl+D)")));
      acc.appendChild(btn(ICO.basura, "ic peligro", function () { eliminar(sel); }, "Eliminar (Supr)"));
      acc.appendChild(btn(ICO.restaurar, "ic", function () { quitarCambios(sel); }, "Quitar todos mis cambios de este elemento"));
      cab.appendChild(acc);
      var npar = info.sec ? 0 : parecidosDe(sel).length;
      if (npar) cab.appendChild(nv2(btn(ICO.iguales + "<span>Dar este diseño a " + (npar === 1 ? "su parecido" : "sus " + npar + " parecidos") + "</span>", "bt sec ancho", igualarParecidos,
        "Copia colores, letra, tamaños, espacios y bordes a los elementos iguales a este (por ejemplo, los encabezados de todas las secciones)")));
      cuerpo.appendChild(cab);
      if (info.sec) {
        var s = el("div", "secbox" + (B.sec[info.sec] ? " off" : ""));
        s.appendChild(el("span", "", B.sec[info.sec] ? "Esta sección está OCULTA para los visitantes." : "Sección completa de la página."));
        s.appendChild(btn(B.sec[info.sec] ? "Mostrar sección" : "Ocultar sección", "bt " + (B.sec[info.sec] ? "pri" : "sec"), function () { alternarSeccion(info.sec); pintarPanel(true); }));
        cuerpo.appendChild(s);
      }
      if (info.dinamico) cuerpo.appendChild(nota("Parte de este bloque la arma la página sola (por ejemplo, las tarjetas de ponentes). Aquí cambias el bloque completo: fondo, columnas, espacio, tamaño o posición."));
      // Contenido
      var cont = [];
      if (info.texto) {
        var fx = el("div", "fila");
        fx.appendChild(etiqueta("Más formato para las palabras marcadas"));
        var bar = el("div", "seg2");
        [["strikeThrough", "<s>S</s>", "Tachado"], ["removeFormat", ICO.quitarF + "<span>Quitar formato</span>", "Quitar formato"]].forEach(function (o) {
          var b = el("button", "op"); b.type = "button"; b.innerHTML = o[1]; b.title = o[2];
          b.addEventListener("mousedown", function (e) { e.preventDefault(); });
          b.addEventListener("click", function () { lienzo.formato(o[0], null); });
          bar.appendChild(b);
        });
        fx.appendChild(bar);
        fx.appendChild(nota("Negrita, cursiva, color y enlace están en la barra de arriba; si marcas palabras mientras escribes, se aplican solo a ellas."));
        fx.appendChild(btn("Cambiar una palabra en toda la página o el sitio…", "bt sec ancho", function () { abrirBuscar(lienzo.palabrasMarcadas(), "", true); }));
        cont.push(fx);
      }
      if (info.a) {
        var fa = el("div", "fila"), ia = el("input"); ia.type = "text"; ia.value = (B.lnk[sel] || info.href || "");
        fa.appendChild(etiqueta("Enlace (a dónde lleva)"));
        var wa = el("div", "lnk"); wa.appendChild(ia);
        wa.appendChild(btn("Aplicar", "bt sec", function () {
          var v = ia.value.trim();
          if (v && (!HREF_OK.test(v) || /[\s"'<>`]/.test(v))) return toast("Escribe un enlace válido (https://…, mailto:… o /ruta).", true);
          cambiar(function (m) { if (v) m.lnk[sel] = v; else delete m.lnk[sel]; });
          toast("Enlace actualizado.");
        }));
        fa.appendChild(wa);
        cont.push(fa);
      }
      if (info.img) {
        var fi = el("div", "fila imgf"), pv = el("img", "pv"); pv.alt = ""; pv.src = (B.img[sel] && B.img[sel].src) || info.src || "";
        fi.appendChild(pv);
        var bi = el("div", "botones");
        bi.appendChild(btn("Subir imagen", "bt pri", function () { elegirArchivo(function (url) { cambiar(function (m) { m.img[sel] = mezclar(m.img[sel], { src: url }); }); }); }));
        bi.appendChild(btn("Galería", "bt sec", function () { galeria(function (url) { cambiar(function (m) { m.img[sel] = mezclar(m.img[sel], { src: url }); }); }); }));
        if (B.img[sel] && B.img[sel].src) bi.appendChild(btn("Original", "bt sec", function () { cambiar(function (m) { if (m.img[sel]) delete m.img[sel].src; }); }, "Volver a la imagen original"));
        fi.appendChild(bi);
        var alt = el("input"); alt.type = "text"; alt.placeholder = "Descripción de la imagen (para quien no la ve)"; alt.value = (B.img[sel] && B.img[sel].alt != null ? B.img[sel].alt : info.alt) || "";
        alt.addEventListener("change", function () { cambiar(function (m) { m.img[sel] = mezclar(m.img[sel], { alt: alt.value }); }); });
        fi.appendChild(alt);
        cont.push(fi);
        cont.push(filaSeg("Ajuste", "of", [["cover", "Cubrir", "Llena el espacio (recorta)"], ["contain", "Contener", "Se ve completa"], ["fill", "Estirar"]], { alternar: true }));
        cont.push(filaSeg("Proporción", "ar", [["auto", "Libre"], ["1/1", "1:1"], ["4/3", "4:3"], ["3/4", "3:4"], ["16/9", "16:9"], ["9/16", "9:16"]], { alternar: true }));
      }
      if (cont.length) cuerpo.appendChild(grupo(info.img ? "Imagen" : "Contenido", cont));
      if (info.texto && lengua === "en") cuerpo.appendChild(grupoIngles());
      // Texto
      if (info.conTexto && !info.img) {
        var ff = el("div", "fila"), sf = el("select");
        ff.appendChild(etiqueta("Fuente", "ff"));
        sf.innerHTML = '<option value="">Original</option>' + Object.keys(FUENTES).map(function (k) { return '<option value="' + k + '" style="font-family:' + escHTML(FUENTES[k][1]) + '">' + escHTML(FUENTES[k][0]) + "</option>"; }).join("");
        sf.addEventListener("change", function () { poner(sel, "ff", sf.value || undefined); });
        ff.appendChild(sf);
        CTRL.push(function () { if (raiz.activeElement !== sf) sf.value = valor("ff") || ""; ff.classList.toggle("cambiado", valor("ff") !== undefined); });
        cuerpo.appendChild(grupo("Texto", [
          ff,
          filaRango("Tamaño", "fs", 8, 140, 1, "px"),
          filaSeg("Grosor", "fw", [[400, "Normal"], [600, "Semi"], [700, "Negrita"], [800, "Extra"], [900, "Máx."]]),
          filaSeg("Estilo", "fi", [[true, "<i>Cursiva</i>", "Cursiva"], [false, "Recta"]], { alternar: true }),
          filaSeg("Mayúsculas", "tt", [["none", "Aa", "Como está escrito"], ["uppercase", "AA", "Todo en mayúsculas"], ["lowercase", "aa", "Todo en minúsculas"], ["capitalize", "Aa Bb", "Cada palabra con mayúscula"]], { alternar: true }),
          filaSeg("Alinear", "ta", [["left", ICO.izq, "Izquierda"], ["center", ICO.centro, "Centrar"], ["right", ICO.der, "Derecha"], ["justify", ICO.just, "Justificar"]], { alternar: true }),
          filaColor("Color del texto", "color"),
          filaRango("Interlineado", "lh", 0.8, 3, 0.05, "", { def: 1.4 }),
          filaRango("Espacio entre letras", "ls", -3, 20, 0.5, "px", { def: 0 })
        ]));
      }
      if (info.svg) cuerpo.appendChild(grupo("Ícono", [filaColor("Color del trazo", "sk"), filaColor("Relleno", "fl"), filaRango("Tamaño", "w", 10, 300, 1, "px", { a: function (v) { return v + "px"; }, de: function (v) { return parseFloat(v); }, comp: function () { return info.cs.w; } })]));
      // Fondo y borde
      if (!info.svg) {
        var fondoImg = el("div", "botones");
        fondoImg.appendChild(btn("Imagen de fondo", "bt sec", function () { elegirArchivo(function (url) { poner(sel, "bgi", url); }); }));
        fondoImg.appendChild(btn("Galería", "bt sec", function () { galeria(function (url) { poner(sel, "bgi", url); }); }));
        fondoImg.appendChild(btn("Quitar foto", "bt sec", function () { ponerVarios(sel, { bgi: undefined, bgo: undefined, bgs: undefined, bga: undefined, bgc: undefined, bgp: undefined, bgf: undefined }); }));
        var g = [filaColor("Color de fondo", "bg", fondoImg)];
        if (valor("bgi")) {
          g.push(filaRango("Transparencia de la foto", "bga", 0, 95, 1, "%", { a: function (v) { return v / 100; }, de: function (v) { return Math.round(v * 100); }, def: 0 }));
          g.push(nota("Solo la foto se vuelve transparente y deja ver el color de fondo de arriba; los textos no cambian."));
          g.push(filaColor("Color encima de la foto", "bgc"));
          g.push(filaRango("Intensidad del color encima", "bgo", 0, 85, 1, "%", { a: function (v) { return v / 100; }, de: function (v) { return Math.round(v * 100); }, def: 0 }));
          g.push(filaSeg("Encuadre de la foto", "bgp", [["top", "Arriba"], ["center", "Centro"], ["bottom", "Abajo"], ["left", "Izq."], ["right", "Der."]], { alternar: true }));
          g.push(filaSeg("Tamaño de la foto", "bgs", [["cover", "Cubrir todo"], ["contain", "Completa"]], { alternar: true }));
          g.push(filaSeg("Al desplazar", "bgf", [[true, "Foto fija (efecto ventana)"]], { alternar: true }));
        }
        g.push(filaRango("Grosor del borde", "bw", 0, 12, 1, "px", { def: 0 }));
        g.push(filaSeg("Tipo de borde", "bs", [["solid", "Continuo"], ["dashed", "Rayas"], ["dotted", "Puntos"], ["none", "Ninguno"]], { alternar: true }));
        g.push(filaColor("Color del borde", "bc"));
        g.push(filaRango("Esquinas redondeadas", "br", 0, 80, 1, "px", { def: 0 }));
        g.push(filaSeg("Sombra", "sh", [[0, "Sin"], [1, "Suave"], [2, "Media"], [3, "Fuerte"]], { alternar: true }));
        g.push(filaRango("Opacidad del bloque entero (también sus textos)", "op", 0, 100, 1, "%", { a: function (v) { return v / 100; }, de: function (v) { return v * 100; }, comp: function () { return (info.cs.op != null ? info.cs.op : 1) * 100; } }));
        var gF = grupo(sel === "@" ? "Fondo de toda la página" : "Fondo y borde", g); gF.classList.add("fondo"); cuerpo.appendChild(gF);
      }
      // Tamaño y espacio
      var t = [];
      t.push(filaRango("Ancho", "w", 5, 100, 1, "%", {
        a: function (v) { return v + "%"; },
        de: function (v) { return /%$/.test(v) ? parseFloat(v) : (info.cs.pw ? parseFloat(v) / info.cs.pw * 100 : 100); },
        comp: function () { return info.cs.pw ? Math.round(info.cs.w / info.cs.pw * 100) : 100; }
      }));
      if (info.img) t.push(filaRango("Alto", "h", 40, 1400, 1, "px", { a: function (v) { return v + "px"; }, de: function (v) { return parseFloat(v); }, comp: function () { return info.cs.h; } }));
      else t.push(filaRango("Alto mínimo", "mh", 0, 1400, 1, "px", { a: function (v) { return v + "px"; }, de: function (v) { return parseFloat(v); }, comp: function () { return 0; } }));
      t.push(filaSeg("Ubicar el bloque", "mx", [["l", ICO.izq, "A la izquierda"], ["c", ICO.centro, "Centrado"], ["r", ICO.der, "A la derecha"]], { alternar: true }));
      t.push(filaRango("Relleno arriba y abajo", "pt", 0, 200, 1, "px", { leer: function () { return valor("pt"); }, comp: function () { return info.cs.pt; }, poner: function (v) { ponerVarios(sel, { pt: v, pb: v }, "pad-v:" + sel); }, quitar: function () { ponerVarios(sel, { pt: undefined, pb: undefined }); } }));
      t.push(filaRango("Relleno a los lados", "pl", 0, 200, 1, "px", { leer: function () { return valor("pl"); }, comp: function () { return info.cs.pl; }, poner: function (v) { ponerVarios(sel, { pl: v, pr: v }, "pad-h:" + sel); }, quitar: function () { ponerVarios(sel, { pl: undefined, pr: undefined }); } }));
      t.push(filaRango("Espacio arriba", "mt", -100, 300, 1, "px"));
      t.push(filaRango("Espacio abajo", "mb", -100, 300, 1, "px"));
      cuerpo.appendChild(grupo("Tamaño y espacio", t));
      // Distribución
      if (info.hijos > 0 && !info.texto) {
        var d = [];
        d.push(filaSeg("Distribución", "lay", [["normal", "Normal", "Como un texto corrido"], ["apilar", "Apilado", "Uno debajo del otro"], ["cols", "Columnas", "En cuadrícula"], ["fila", "Fila", "Uno al lado del otro"]], {
          comp: function () { var dd = info.cs.display || ""; return dd.indexOf("grid") >= 0 ? "cols" : dd.indexOf("flex") >= 0 ? (info.cs.fd === "column" ? "apilar" : "fila") : "normal"; },
          poner: function (v) { var o = { lay: v }; if (v === "cols" && !valor("cols")) o.cols = Math.max(2, Math.min(4, info.hijos)); poner_multi(o); }
        }));
        d.push(filaSeg("Columnas", "cols", [[1, "1"], [2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6"]], { poner: function (v) { poner_multi({ lay: "cols", cols: v }); } }));
        d.push(filaRango("Separación", "gap", 0, 80, 1, "px", { def: 0 }));
        d.push(filaSeg("Alinear elementos", "ai", [["start", "Inicio"], ["center", "Centro"], ["end", "Final"], ["stretch", "Estirar"]], { alternar: true }));
        d.push(filaSeg("Repartir (en fila)", "jc", [["start", "Inicio"], ["center", "Centro"], ["end", "Final"], ["space-between", "Separados"]], { alternar: true }));
        d.push(nota("Las columnas se ajustan por pantalla: en la vista Celular puedes dejar 1 columna y en PC 3."));
        cuerpo.appendChild(grupo("Distribución y columnas", d));
      }
      if (info.padreGrid > 1) cuerpo.appendChild(grupo("En la cuadrícula", [filaSeg("Ocupar columnas", "span", Array.apply(null, Array(Math.min(6, info.padreGrid))).map(function (_, i) { return [i + 1, String(i + 1)]; }), { alternar: true, comp: function () { return 1; } })]));
      // Posición
      var po = [];
      var pn = [];
      pn.push(nota("Lo normal es moverlo arrastrándolo con el ratón y girarlo con el círculo de abajo del recuadro. Aquí lo ajustas con números."));
      var vl = el("div", "fila"); vl.appendChild(btn("Volver a su lugar", "bt sec", function () { poner_multi({ tx: undefined, ty: undefined, rot: undefined }); })); po.push(vl);
      CTRL.push(function () { vl.style.display = valor("tx") || valor("ty") || valor("rot") ? "" : "none"; });
      pn.push(filaRango("Mover horizontal", "tx", -400, 400, 1, "px", { def: 0 }));
      pn.push(filaRango("Mover vertical", "ty", -400, 400, 1, "px", { def: 0 }));
      pn.push(filaRango("Girar", "rot", -180, 180, 1, "°", { def: 0 }));
      po.push(filaSeg("Capa", "z", [[10, "Al frente"], [-1, "Atrás"]], { alternar: true, poner: function (v) { var act = valor("z"); poner_multi(act === v ? { z: undefined, zp: undefined } : { z: v, zp: info.cs.pos === "static" ? true : undefined }); } }));
      var oc = el("div", "fila");
      oc.appendChild(btn(ocultoAqui(sel) ? (disp === "cel" ? "Mostrar en celular" : "Mostrar") : (disp === "cel" ? "Ocultar solo en celular" : "Ocultar en todas las pantallas"), "bt sec", function () { alternarOculto(sel); pintarPanel(true); }));
      oc.appendChild(nota(disp === "cel" ? "Ocultar aquí no lo quita del computador." : "Para ocultarlo solo en celular, cambia a la vista Celular."));
      po.push(oc);
      cuerpo.appendChild(grupo("Posición y visibilidad", po));
      if (plegado["Posición exacta (con números)"] === undefined) plegado["Posición exacta (con números)"] = true;
      cuerpo.appendChild(grupo("Posición exacta (con números)", pn));
    }
    function poner_multi(o) { ponerVarios(sel, o); }
    function panelFondoPagina() { // «@» = toda la página: solo color y foto de fondo
      var c = el("div", "vacio"); c.innerHTML = "<h3>Fondo de toda la página</h3><p>Se ve donde las secciones no tienen fondo propio.</p>";
      cuerpo.appendChild(c);
      var fondoImg = el("div", "botones");
      fondoImg.appendChild(btn("Foto de fondo", "bt sec", function () { elegirArchivo(function (url) { poner(sel, "bgi", url); pintarPanel(true); }); }));
      fondoImg.appendChild(btn("Galería", "bt sec", function () { galeria(function (url) { poner(sel, "bgi", url); pintarPanel(true); }); }));
      fondoImg.appendChild(btn("Quitar foto", "bt sec", function () { ponerVarios(sel, { bgi: undefined, bgo: undefined, bgs: undefined, bga: undefined, bgc: undefined, bgp: undefined, bgf: undefined }); pintarPanel(true); }));
      var g = [filaColor("Color de fondo", "bg", fondoImg)];
      if (valor("bgi")) {
        g.push(filaRango("Transparencia de la foto", "bga", 0, 95, 1, "%", { a: function (v) { return v / 100; }, de: function (v) { return Math.round(v * 100); }, def: 0 }));
        g.push(filaColor("Color encima de la foto", "bgc"));
        g.push(filaRango("Intensidad del color encima", "bgo", 0, 85, 1, "%", { a: function (v) { return v / 100; }, de: function (v) { return Math.round(v * 100); }, def: 0 }));
        g.push(filaSeg("Encuadre de la foto", "bgp", [["top", "Arriba"], ["center", "Centro"], ["bottom", "Abajo"]], { alternar: true }));
        g.push(filaSeg("Tamaño de la foto", "bgs", [["cover", "Cubrir todo"], ["contain", "Completa"]], { alternar: true }));
        g.push(filaSeg("Al desplazar", "bgf", [[true, "Foto fija"]], { alternar: true }));
      }
      var gF = grupo("Fondo de toda la página", g); gF.classList.add("fondo"); cuerpo.appendChild(gF);
      cuerpo.appendChild(btn("Listo", "bt pri ancho", function () { seleccionar(null); }));
    }
    function fondoDe(k) { // selecciona la sección (o toda la página, «@») y abre su fondo
      tab = "diseno"; plegado["Fondo y borde"] = false;
      if (k === "@") { sel = "@"; info = lienzo ? JSON.parse(lienzo.info("@") || "null") : null; if (lienzo) lienzo.seleccionar(""); pintarPanel(true); }
      else seleccionar(k);
      var gr = cuerpo.querySelector(".grp.fondo"); if (gr) gr.scrollIntoView({ block: "start" });
    }
    function panelAgregar() {
      var p = el("div", "agr");
      p.appendChild(el("p", "nota", sel ? "Se agrega dentro del bloque seleccionado (al final) o justo después del elemento seleccionado." : "Primero haz clic en la página donde lo quieres agregar."));
      var g = el("div", "agrg");
      [["p", ICO.texto, "Texto"], ["h", ICO.titulo, "Título"], ["btn", ICO.boton, "Botón"], ["img", ICO.imagen, "Imagen"], ["caja", ICO.caja, "Caja"], ["esp", ICO.espacio, "Espacio"], ["hr", ICO.linea, "Línea"]].forEach(function (o) {
        var b = el("button", "agb"); b.type = "button"; b.innerHTML = o[1] + "<span>" + o[2] + "</span>";
        b.addEventListener("click", function () { agregar(o[0]); });
        g.appendChild(b);
      });
      if (nivel === "avanzado" && (puedeCod || codSinSQL)) {
        var bc = el("button", "agb"); bc.type = "button"; bc.innerHTML = ICO.codigo + "<span>Código</span>"; bc.title = "Insertar HTML, CSS o JS (solo administración)";
        bc.addEventListener("click", nuevoCodigo); g.appendChild(bc);
      }
      p.appendChild(g);
      if (sel) p.appendChild(btn("Duplicar lo seleccionado (" + (info ? info.nombre : "") + ")", "bt sec ancho", function () { duplicar(sel); }));
      p.appendChild(nota("Para agregar más tarjetas o elementos de una lista, selecciona uno y duplícalo: la copia queda con el mismo diseño y la puedes editar."));
      cuerpo.appendChild(p);
    }
    function nuevoCodigo() {
      if (!puedeCod) return modal("Falta activar «Insertar código»", "Corre en Supabase (SQL Editor) el archivo «SIMI - insertar codigo.sql» y vuelve a abrir el editor.", [["Entendido", "pri"]]);
      var k = sel && sel !== "@" ? sel : "";
      codEd = { id: "c" + Date.now().toString(36), n: "Código " + (CODIGO.length + 1), html: "", css: "", js: "", donde: k ? "despues" : "final", k: k, on: true, nuevo: true };
      codProbado = false; tab = "pagina"; pintarPanel(true);
    }
    function filaDe(t, c) { var d = el("div", "fila"); d.appendChild(etiqueta(t)); d.appendChild(c); return d; }
    function deshacerPrueba() {
      if (!codEd || !codProbado || !lienzo) return;
      lienzo.codigo(JSON.stringify({ id: codEd.id, quitar: true }));
      var orig = CODIGO.filter(function (b) { return b.id === codEd.id; })[0];
      if (orig && orig.on) lienzo.codigo(JSON.stringify(orig));
      codProbado = false;
    }
    function publicarCodigo(c, borrar, leido) {
      if (!borrar && c.js) { try { new Function(c.js); } catch (e) { return toast("El JS tiene un error: " + e.message, true); } }
      // se lee otra vez lo guardado justo antes de publicar: así no se pierde ningún bloque (otra pestaña, otra persona o ?sin-codigo=1)
      if (!leido) return leerCodigo().then(function () { if (!codigoCargado) return toast("No se pudo leer el código que ya tiene la página. Revisa la conexión e intenta de nuevo.", true); publicarCodigo(c, borrar, true); });
      var b = { id: c.id, n: String(c.n || "Código").slice(0, 80), html: c.html || "", css: c.css || "", js: c.js || "", donde: c.donde || "final", k: c.k || "", on: c.on !== false };
      var lista = CODIGO.map(function (x) { return x.id === b.id ? b : x; });
      if (!CODIGO.some(function (x) { return x.id === b.id; })) lista.push(b);
      if (borrar) lista = lista.filter(function (x) { return x.id !== b.id; });
      sb.auth.refreshSession().catch(function () { }).then(function () { return sb.rpc("guardar_codigo", { p_pagina: PAGE, p_bloques: lista }); }).then(function (r) {
        if (r.error) return toast(/does not exist|PGRST202|schema cache|codigo_pagina/i.test(r.error.message || "") ? "Falta correr «SIMI - insertar codigo.sql» en Supabase." : "No se pudo publicar: " + r.error.message, true);
        CODIGO = lista;
        if (lienzo) { lienzo.codigo(JSON.stringify({ id: b.id, quitar: true })); if (!borrar && b.on) lienzo.codigo(JSON.stringify(b)); }
        codEd = null; codProbado = false;
        toast(borrar ? "Código eliminado de la página." : b.on ? "Código publicado: ya lo ven los visitantes." : "Código guardado, pero apagado.");
        pintarPanel(true);
      }, function (e) { toast("No se pudo publicar: " + ((e && e.message) || e), true); });
    }
    function panelCodigo() {
      var c = codEd, f = [];
      var nom = el("input"); nom.type = "text"; nom.value = c.n; nom.addEventListener("input", function () { c.n = nom.value; });
      f.push(filaDe("Nombre (para reconocerlo)", nom));
      var dn = el("select");
      dn.innerHTML = '<option value="despues">Después del elemento elegido</option><option value="antes">Antes del elemento elegido</option><option value="dentro">Dentro del elemento, al final</option><option value="final">Al final de la página</option>';
      dn.value = c.donde; dn.addEventListener("change", function () { c.donde = dn.value; });
      f.push(filaDe("Dónde va", dn));
      var nomEl = ""; if (c.k && lienzo) { try { var ii = JSON.parse(lienzo.info(c.k) || "null"); nomEl = ii ? ii.nombre : ""; } catch (e) { } }
      f.push(nota(c.k ? "Elemento elegido: " + (nomEl || "uno de la página") + ". Para cambiarlo, haz clic en otro y oprime «Usar lo seleccionado»." : "Haz clic en un elemento de la página y oprime «Usar lo seleccionado» para ponerlo junto a él."));
      f.push(btn("Usar lo seleccionado", "bt sec ancho", function () { if (!sel || sel === "@") return toast("Primero haz clic en un elemento de la página.", true); c.k = sel; if (c.donde === "final") c.donde = "despues"; pintarPanel(true); }));
      [["html", "HTML (lo que se ve)", 7, "<div>…</div>"], ["css", "CSS (estilos)", 5, ".mi-clase { … }"], ["js", "JS (se ejecuta al abrir la página)", 5, "// por ejemplo: document.querySelector('…')"]].forEach(function (o) {
        var t = el("textarea", "cod"); t.rows = o[2]; t.spellcheck = false; t.value = c[o[0]] || ""; t.placeholder = o[3];
        t.addEventListener("input", function () { c[o[0]] = t.value; });
        f.push(filaDe(o[1], t));
      });
      var chk = el("label", "chk1"), ch = el("input"); ch.type = "checkbox"; ch.checked = c.on !== false;
      ch.addEventListener("change", function () { c.on = ch.checked; });
      chk.appendChild(ch); chk.appendChild(document.createTextNode("Encendido (lo ven los visitantes)")); f.push(chk);
      var ac = el("div", "botones");
      ac.appendChild(btn("Probar aquí", "bt sec", function () {
        if (c.js) { try { new Function(c.js); } catch (e) { return toast("El JS tiene un error: " + e.message, true); } }
        var err = lienzo ? lienzo.codigo(JSON.stringify(Object.assign({}, c, { on: true }))) : "sin lienzo";
        codProbado = true; toast(err ? "No se pudo probar: " + err : "Así se ve en la página (aún no está publicado).", !!err);
      }, "Lo muestra en el lienzo sin publicarlo"));
      ac.appendChild(btn("Publicar", "bt pri", function () { publicarCodigo(c); }));
      ac.appendChild(btn("Cancelar", "bt sec", function () { deshacerPrueba(); codEd = null; pintarPanel(true); }));
      if (!c.nuevo) ac.appendChild(btn("Eliminar", "bt pel", function () { publicarCodigo(c, true); }));
      f.push(ac);
      f.push(nota("Lo que publiques corre en la página para todos los visitantes. Si algo se daña, abre la página con ?sin-codigo=1 al final de la dirección, entra al editor y apaga o corrige el bloque."));
      cuerpo.appendChild(grupo(c.nuevo ? "Insertar código" : "Editar código", f));
    }
    function grupoCodigo() {
      var cl = el("div", "lista");
      CODIGO.forEach(function (b) {
        var it = el("div", "it" + (b.on ? "" : " off")); it.appendChild(el("span", "", (b.n || b.id) + (b.on ? "" : " · apagado")));
        it.appendChild(btn("Editar", "bt sec", function () { codEd = JSON.parse(JSON.stringify(b)); codProbado = false; pintarPanel(true); }));
        it.appendChild(btn(b.on ? "Apagar" : "Encender", "bt sec", function () { var c = JSON.parse(JSON.stringify(b)); c.on = !b.on; publicarCodigo(c); }));
        cl.appendChild(it);
      });
      if (!CODIGO.length) cl.appendChild(nota("Todavía no hay código en esta página."));
      return grupo("Código insertado", [cl, btn(ICO.codigo + "<span>Insertar código nuevo</span>", "bt sec ancho", nuevoCodigo),
        nota("Solo la administración y la Coordinación General pueden usarlo. Para apagar todo de una vez si algo se daña, abre la página con ?sin-codigo=1.")]);
    }
    function panelPagina() {
      if (codEd) return panelCodigo();
      if (puedeCod || codSinSQL) cuerpo.appendChild(grupoCodigo());
      cuerpo.appendChild(grupoBuscar());
      var l = []; try { l = JSON.parse(lienzo.secciones()); } catch (e) { }
      var s = el("div", "lista");
      l.forEach(function (x) {
        var f = el("div", "it" + (B.sec[x.k] ? " off" : ""));
        f.appendChild(el("span", "", x.n));
        f.appendChild(btn("Ir", "bt sec", function () { lienzo.irA(x.k); }));
        if (x.ek) f.appendChild(nv2(btn("Fondo", "bt sec", function () { lienzo.irA(x.k); fondoDe(x.ek); }, "Color o foto de fondo de esta sección")));
        f.appendChild(btn(B.sec[x.k] ? "Mostrar" : "Ocultar", "bt " + (B.sec[x.k] ? "pri" : "sec"), function () { alternarSeccion(x.k); pintarPanel(true); }));
        s.appendChild(f);
      });
      if (!l.length) s.appendChild(nota("Esta página no tiene secciones."));
      cuerpo.appendChild(grupo("Fondo de toda la página", [btn("Elegir color o foto de fondo de toda la página", "bt sec ancho", function () { fondoDe("@"); }), nota("Se ve donde las secciones no tienen fondo propio. Para una sola sección usa «Fondo» en la lista de abajo.")]));
      cuerpo.appendChild(grupo("Secciones", [s]));
      var del = Object.keys(B.del), e = el("div", "lista");
      if (del.length) {
        var nombres = {}; try { nombres = JSON.parse(lienzo.nombres(JSON.stringify(del))); } catch (x) { }
        del.forEach(function (k) {
          var f = el("div", "it");
          f.appendChild(el("span", "", nombres[k] || k));
          f.appendChild(btn("Recuperar", "bt sec", function () { cambiar(function (m) { delete m.del[k]; }); pintarPanel(true); }));
          e.appendChild(f);
        });
      } else e.appendChild(nota("No hay elementos eliminados."));
      cuerpo.appendChild(grupo("Eliminados", [e]));
      var v = el("div", "lista");
      v.appendChild(btn("Ver versiones guardadas", "bt sec ancho", function () { versiones(v); }));
      cuerpo.appendChild(grupo("Versiones anteriores", [v, nota("Cada vez que guardas queda una versión. Puedes volver a cualquiera y luego guardar.")]));
      cuerpo.appendChild(grupo("Empezar de nuevo", [btn("Volver la página a su diseño original", "bt pel ancho", function () {
        modal("¿Volver al diseño original?", "Se quitan todos los cambios de esta página (textos, estilos, imágenes, orden). Las secciones ocultas se mantienen. Puedes deshacerlo con Ctrl+Z y no se guarda hasta que oprimas «Guardar».", [
          ["Sí, volver al original", "pel", function () { cambiar(function (m) { var n = modeloVacio(); n.sec = m.sec; return n; }); }], ["Cancelar", "sec"]]);
      })]));
      cuerpo.appendChild(grupo("Atajos de teclado", [el("div", "atajos")]));
      cuerpo.lastChild.querySelector(".atajos").innerHTML = "<p><kbd>Ctrl</kbd>+<kbd>Z</kbd> deshacer · <kbd>Ctrl</kbd>+<kbd>Y</kbd> rehacer · <kbd>Ctrl</kbd>+<kbd>S</kbd> guardar</p><p><kbd>Ctrl</kbd>+<kbd>D</kbd> duplicar · <kbd>Supr</kbd> eliminar · <kbd>Esc</kbd> bloque que lo contiene</p><p><kbd>Flechas</kbd> mover 1 px · <kbd>Mayús</kbd>+<kbd>Flechas</kbd> mover 10 px · <kbd>Ctrl</kbd>+clic en un enlace: seguirlo</p>";
    }
    function versiones(caja) {
      caja.innerHTML = ""; caja.appendChild(nota("Cargando…"));
      sb.rpc("textos_versiones", { p_pagina: PAGE }).then(function (r) {
        caja.innerHTML = "";
        if (r.error) return caja.appendChild(nota(/textos_versiones|does not exist|schema cache|function/i.test(r.error.message || "") ? "Para ver versiones falta correr «SIMI - editor visual.sql» en Supabase." : "No se pudieron cargar: " + r.error.message));
        if (!r.data || !r.data.length) return caja.appendChild(nota("Todavía no hay versiones guardadas con este editor."));
        r.data.forEach(function (v) {
          var f = el("div", "it"), d = new Date(v.cambiado_en);
          f.appendChild(el("span", "", d.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }) + " · " + (v.por || "")));
          f.appendChild(btn("Usar esta", "bt sec", function () { cambiar(function (m) { var n = podar(limpiarModelo(v.diseno)); n.sec = m.sec; return n; }, null, { forzar: true }); toast("Versión cargada. Revísala y oprime «Guardar» para publicarla."); }));
          caja.appendChild(f);
        });
      });
    }

    // ---------- barra superior y teclado ----------
    raiz.querySelector(".top").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var a = b.getAttribute("data-a"), d = b.getAttribute("data-disp"), lg = b.getAttribute("data-lang"), nv = b.getAttribute("data-nivel");
      if (nv) { cambiarNivel(nv); return; }
      if (lg) {
        if (lg !== lengua && lienzo) {
          flush(); lengua = lg; sel = null; info = null;
          var ir = function (r) { cargarLienzo(); pintarPanel(true); toast(lg === "en" ? "Editas el inglés: escribe sobre los textos para corregir la traducción." : "Editas el español."); if (r) setTimeout(function () { avisarFalta(r); }, 1600); };
          if (lg === "en" && pendientesEn(B).length) { lienzo = null; $(".cargando").hidden = false; actualizarIngles().then(ir, function () { ir(null); }); }
          else ir(null);
        }
        return;
      }
      if (d && d !== disp) { flush(); disp = d; ajustar(); setTimeout(function () { refrescar({}); pintarPanel(true); }, 60); }
      else if (a === "deshacer") deshacer();
      else if (a === "rehacer") rehacer();
      else if (a === "vista") { flush(); vista = !vista; if (vista) { sel = null; info = null; } refrescar({ forzar: true }); pintarPanel(true); }
      else if (a === "guardar") guardar();
      else if (a === "ayuda") ayuda();
      else if (a === "descartar") descartar();
      else if (a === "salir") salir();
    });
    raiz.querySelector(".tabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-tab]"); if (!b) return;
      tab = b.getAttribute("data-tab"); if (nivel === "basico" && tab === "agregar") tab = "diseno"; pintarPanel(true);
    });
    function teclas(e) {
      if (!ABIERTO) return;
      var mod = e.ctrlKey || e.metaKey, k = (e.key || "").toLowerCase();
      var enCampo = (function () { var a = raiz.activeElement; return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName); })();
      if (mod && k === "s") { e.preventDefault(); guardar(); return; }
      if (enCampo) return;
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) rehacer(); else deshacer(); return; }
      if (mod && k === "y") { e.preventDefault(); rehacer(); return; }
      if (!$(".modal").hidden && e.key === "Escape") { if (!$(".modal").dataset.fijo) cerrarModal(); return; }
      if (!sel) return;
      if (mod && k === "d") { e.preventDefault(); duplicar(sel); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); eliminar(sel); }
      else if (e.key === "Escape") { e.preventDefault(); atajo("padre"); }
      else if (/^Arrow/.test(e.key)) {
        e.preventDefault();
        var s = e.shiftKey ? 10 : 1;
        empujar(sel, e.key === "ArrowLeft" ? -s : e.key === "ArrowRight" ? s : 0, e.key === "ArrowUp" ? -s : e.key === "ArrowDown" ? s : 0);
      }
    }
    window.addEventListener("keydown", teclas, true);
    pintarBarra();
    pintarPanel(true);
  }

  // ===================== 8. Lienzo (dentro del marco) =====================
  function iniciarLienzo() {
    var P = window.parent.SIMI_EDITOR;
    var M = modeloVacio(), VISTA = false, TXT = new Set();
    var selEl = null, hovEl = null, drag = null, armado = null, rs = null, txEl = null, txTimer = null, rango0 = null, editado = null, libre = null, tragar = 0;
    var edEl = null, selT = 0, gir = null; // edEl: el texto en el que se está escribiendo (los demás solo se seleccionan)
    var css = document.createElement("style");
    // :where() = sin especificidad: anula el «overflow-wrap:break-word» que el navegador pone a lo editable
    // (partía palabras como «MEN-Ú» solo en el editor) sin pisar lo que defina la página
    // en el lienzo <simi-t> sí tiene caja (para seleccionarlo y escribir); min-width:auto lo hace medir como el texto suelto
    css.textContent = "html simi-t{display:inline;min-width:auto}" +
      "[data-simi-txt]{cursor:default}[data-simi-txt][contenteditable]{cursor:text}[data-simi-txt]:focus{outline:none}:where([data-simi-txt]){overflow-wrap:inherit}" +
      // como en Canva: un clic selecciona (no marca texto); se escribe con doble clic
      "html.simi-ed body{-webkit-user-select:none;user-select:none}html.simi-ed [contenteditable=true],html.simi-ed [contenteditable=true] *{-webkit-user-select:text;user-select:text}" +
      "html.simi-arrastre,html.simi-arrastre *{cursor:grabbing!important;user-select:none!important}" +
      ".simi-arrastrando{opacity:.35!important}" +
      // en inglés: texto editado en español que el diccionario no sabe traducir (escríbelo en inglés)
      "[data-simi-falta-en]{outline:2px dashed #2b6cb0!important;outline-offset:2px}" +
      // en inglés: escrito a mano y luego cambió el español (no se pisa solo)
      "[data-simi-desact-en]{outline:2px dashed #c58a00!important;outline-offset:2px}" +
      ".simi-moviendo{opacity:.92;filter:drop-shadow(0 10px 18px rgba(0,0,0,.22))}" +
      // vista Celular: los teléfonos no reservan espacio para la barra de desplazamiento
      "@media (max-width:1023.98px){html{scrollbar-width:none}html::-webkit-scrollbar{display:none}}";
    document.head.appendChild(css);
    var host = document.createElement("simi-lienzo");
    host.id = "simi-lz"; host.setAttribute("data-no-edit", "");
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646;display:block";
    var sr = host.attachShadow({ mode: "open" });
    sr.innerHTML = "<style>" +
      ".b{position:fixed;pointer-events:none;box-sizing:border-box;display:none}" +
      ".hov{border:1px solid #2563eb;border-radius:2px;box-shadow:0 0 0 1px rgba(255,255,255,.55)}" +
      ".sel{border:2px solid #2563eb;border-radius:2px;box-shadow:0 0 0 1px rgba(255,255,255,.85),0 0 0 4px rgba(37,99,235,.16)}" +
      ".lbl{position:absolute;left:-2px;bottom:100%;margin-bottom:6px;display:flex;align-items:center;gap:1px;height:26px;background:#2563eb;color:#fff;border-radius:6px;padding:0 2px;pointer-events:auto;font:600 11.5px/1 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;white-space:nowrap;box-shadow:0 4px 12px rgba(16,24,40,.22)}" +
      ".sel.abajo .lbl{bottom:auto;top:100%;margin:6px 0 0}" +
      ".lbl span{padding:0 6px}" +
      ".lbl button{border:0;background:transparent;color:#fff;width:24px;height:22px;border-radius:4px;cursor:pointer;display:grid;place-items:center;padding:0;touch-action:none}" +
      ".lbl button:hover{background:rgba(255,255,255,.2)}.lbl button svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}" +
      ".lbl .mv{cursor:grab}" +
      ".h{position:absolute;background:#fff;border:1.5px solid #2563eb;pointer-events:auto;touch-action:none;box-sizing:border-box;box-shadow:0 1px 3px rgba(16,24,40,.25)}.h::before{content:'';position:absolute;inset:-6px}" +
      ".h.se,.h.sw{width:12px;height:12px;border-radius:50%}.h.se{right:-7px;bottom:-7px;cursor:nwse-resize}.h.sw{left:-7px;bottom:-7px;cursor:nesw-resize}" +
      ".h.e,.h.w{width:7px;height:20px;border-radius:4px;top:50%;margin-top:-10px;cursor:ew-resize}.h.e{right:-4.5px}.h.w{left:-4.5px}" +
      ".h.s{width:20px;height:7px;border-radius:4px;bottom:-4.5px;left:50%;margin-left:-10px;cursor:ns-resize}" +
      ".gir{position:absolute;left:50%;bottom:-38px;margin-left:-13px;width:26px;height:26px;border-radius:50%;background:#fff;color:#57606a;display:grid;place-items:center;cursor:grab;pointer-events:auto;touch-action:none;box-shadow:0 1px 4px rgba(16,24,40,.3)}" +
      ".gir svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.gir:hover{color:#2563eb}" +
      ".sel.chico .h.s,.sel.chico .h.w,.sel.chico .h.sw,.sel.chico .gir{display:none}" +
      ".sel.esc{box-shadow:0 0 0 1px rgba(255,255,255,.85),0 0 0 5px rgba(37,99,235,.22)}.sel.esc .gir{display:none}" +
      ".sel.basico .h,.sel.basico .gir,.sel.basico .lbl .mv,.sel.basico .lbl [data-a=duplicar]{display:none}" +
      ".dim{position:absolute;right:0;top:100%;margin-top:8px;background:#1f2328;color:#fff;font:500 11px/1 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding:5px 7px;border-radius:5px;display:none}" +
      ".drop{background:#2563eb;border-radius:2px;box-shadow:0 0 0 2px #fff}.drop.dentro{background:rgba(37,99,235,.1);border:2px dashed #2563eb}" +
      ".ghost{position:fixed;display:none;pointer-events:none;background:#1f2328;color:#fff;font:500 12px/1 Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding:7px 10px;border-radius:6px;box-shadow:0 8px 20px rgba(16,24,40,.3);white-space:nowrap}" +
      ".guia{background:#f43f5e;box-shadow:0 0 0 .5px rgba(255,255,255,.8)}" +
      "</style>" +
      '<div class="b hov"></div>' +
      '<div class="b sel"><div class="lbl"><button class="mv" title="Arrastra para cambiarlo de lugar entre los otros bloques">' + ICO.mover + '</button><span></span>' +
      '<button data-a="padre" title="Seleccionar el bloque que lo contiene (Esc)">' + ICO.padre + '</button>' +
      '<button data-a="duplicar" title="Duplicar (Ctrl+D)">' + ICO.duplicar + '</button>' +
      '<button data-a="eliminar" title="Eliminar (Supr)">' + ICO.basura + '</button></div>' +
      '<i class="h e" data-h="e" title="Arrastra para cambiar el ancho"></i><i class="h w" data-h="w" title="Arrastra para cambiar el ancho"></i><i class="h s" data-h="s" title="Arrastra para cambiar el alto"></i><i class="h se" data-h="se" title="Arrastra para cambiar el tamaño"></i><i class="h sw" data-h="sw" title="Arrastra para cambiar el tamaño"></i>' +
      '<span class="gir" title="Arrastra para girar (Shift: de 15 en 15)"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg></span><span class="dim"></span></div>' +
      '<div class="b drop"></div><div class="b guia gv"></div><div class="b guia gh"></div><div class="ghost"></div>';
    document.body.appendChild(host);
    var cajaHov = sr.querySelector(".hov"), cajaSel = sr.querySelector(".sel"), lbl = sr.querySelector(".lbl span"), dim = sr.querySelector(".dim"), cajaDrop = sr.querySelector(".drop"), ghost = sr.querySelector(".ghost");

    function editando() { return !VISTA; }
    function clasificar() {
      document.querySelectorAll("[data-simi-txt]").forEach(function (e) { e.removeAttribute("data-simi-txt"); e.removeAttribute("contenteditable"); e.removeAttribute("spellcheck"); });
      TXT = bloquesTexto();
      document.documentElement.classList.toggle("simi-ed", editando());
      if (editando()) TXT.forEach(function (c) { c.setAttribute("data-simi-txt", ""); });
      if (edEl && (!edEl.isConnected || !TXT.has(edEl) || !editando())) edEl = null;
      if (edEl) { edEl.setAttribute("contenteditable", "true"); edEl.setAttribute("spellcheck", "true"); }
    }
    function enNoEditable(t) { for (var e = t; e && e !== document.body; e = e.parentElement) if (e.nodeType === 1 && e.matches(NOEDIT)) return true; return false; }
    function seleccionable(t) {
      if (!t || t.nodeType !== 1) t = t && t.parentElement;
      // dentro de una zona que arma la página (tarjetas de ponentes, botones…): se toma el bloque que la contiene
      for (var z = t; z && z !== document.body; z = z.parentElement) if (z.matches(NOEDIT)) t = z.parentElement;
      if (!t) return null;
      var cerca = null, txt = null;
      for (var e = t; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
        if (!cerca && E2K.has(e)) cerca = e;
        if (TXT.has(e)) txt = e;
      }
      return txt || cerca;
    }
    function dentroDeTexto(e) { for (var a = e.parentElement; a && a !== document.body; a = a.parentElement) if (TXT.has(a)) return true; return false; }
    function seleccionableEl(e) { return E2K.has(e) && e !== document.body && !dentroDeTexto(e); }
    function nombre(e) { return nombreEl(e, TXT); }
    function aHex(c) {
      var m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return c || "";
      var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
      if (p.length > 3 && p[3] === 0) return "transparent";
      if (p.length > 3 && p[3] < 1) return "rgba(" + p.slice(0, 3).map(Math.round).join(",") + "," + p[3] + ")";
      return "#" + p.slice(0, 3).map(function (x) { return ("0" + Math.round(x).toString(16)).slice(-2); }).join("");
    }
    function px(v) { return parseFloat(v) || 0; }
    function columnas(cs) { var g = cs.gridTemplateColumns; return g && g !== "none" ? g.trim().split(/\s+/).length : 0; }
    function anchoContenido(pe, hijo) {
      if (!pe) return 0;
      var cs = getComputedStyle(pe);
      if (cs.display.indexOf("grid") >= 0 && hijo) { var w = pistas(cs, hijo); if (w) return w; }
      return pe.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
    }
    function pistas(cs, hijo) {
      var t = (cs.gridTemplateColumns || "").trim().split(/\s+/).map(parseFloat).filter(isFinite);
      if (!t.length) return 0;
      var m = /span\s+(\d+)/.exec(getComputedStyle(hijo).gridColumnEnd || ""), n = Math.min(m ? +m[1] : 1, t.length), w = 0;
      for (var i = 0; i < n; i++) w += t[i];
      return w + px(cs.columnGap) * (n - 1);
    }
    function info(e) {
      var cs = getComputedStyle(e), k = E2K.get(e), tag = e.tagName.toLowerCase(), r = e.getBoundingClientRect();
      var pe = e.parentElement, pcs = pe ? getComputedStyle(pe) : null;
      var hijos = 0; for (var c = e.firstElementChild; c; c = c.nextElementSibling) if (E2K.has(c)) hijos++;
      var anc = []; for (var a = e.parentElement; a && a !== document.body; a = a.parentElement) if (seleccionableEl(a)) anc.unshift({ k: E2K.get(a), n: nombre(a) });
      var esSec = secciones().indexOf(e) >= 0, din = false;
      for (c = e.firstElementChild; c && !din; c = c.nextElementSibling) din = c.matches(DINAMICO);
      return {
        k: k, tag: tag, nombre: nombre(e), texto: TXT.has(e), img: tag === "img", svg: tag === "svg", a: tag === "a",
        href: tag === "a" ? e.getAttribute("href") : null, src: tag === "img" ? e.getAttribute("src") : null, alt: tag === "img" ? (e.getAttribute("alt") || "") : null,
        hijos: TXT.has(e) ? 0 : hijos, conTexto: !!norm(e.textContent),
        padreGrid: pcs && pcs.display.indexOf("grid") >= 0 ? columnas(pcs) : 0,
        generado: generado(k), sec: esSec ? claveSec(e) : null, oculta: !!(esSec && M.sec[claveSec(e)]), dinamico: din,
        anc: anc,
        cs: {
          color: aHex(cs.color), bg: aHex(cs.backgroundColor), bc: aHex(cs.borderTopColor), sk: aHex(cs.stroke), fl: aHex(cs.fill),
          fs: px(cs.fontSize), fw: +cs.fontWeight || 400, fi: cs.fontStyle === "italic", tt: cs.textTransform, ta: { start: "left", end: "right", "-webkit-left": "left", "-webkit-center": "center", "-webkit-right": "right" }[cs.textAlign] || cs.textAlign,
          lh: cs.lineHeight === "normal" ? 1.2 : Math.round(px(cs.lineHeight) / (px(cs.fontSize) || 16) * 100) / 100, ls: px(cs.letterSpacing),
          pt: px(cs.paddingTop), pr: px(cs.paddingRight), pb: px(cs.paddingBottom), pl: px(cs.paddingLeft), mt: px(cs.marginTop), mb: px(cs.marginBottom),
          br: px(cs.borderTopLeftRadius), bw: px(cs.borderTopWidth), bs: cs.borderTopStyle, op: +cs.opacity,
          w: Math.round(r.width), h: Math.round(r.height), pw: Math.round(anchoContenido(pe, e)),
          display: cs.display, fd: cs.flexDirection, cols: columnas(cs), gap: px(cs.columnGap), pos: cs.position
        }
      };
    }
    // ---------- recuadros ----------
    function poner(caja, r) { caja.style.display = "block"; caja.style.left = r.left + "px"; caja.style.top = r.top + "px"; caja.style.width = r.width + "px"; caja.style.height = r.height + "px"; }
    var NIVEL = "diseno";
    window.SIMI_CODIGO_ERR = function (id, e) { P.evento("coderr", JSON.stringify({ id: id, m: String((e && e.message) || e) })); };
    function dibujar() {
      if (selEl && !selEl.isConnected) selEl = null;
      if (selEl && editando()) {
        var r = selEl.getBoundingClientRect();
        poner(cajaSel, r);
        cajaSel.classList.toggle("abajo", r.top < 34);
        cajaSel.classList.toggle("chico", r.width < 44 || r.height < 30);
        cajaSel.classList.toggle("esc", selEl === edEl);
        cajaSel.classList.toggle("basico", NIVEL === "basico");
        var oc = selEl.getAttribute("data-sk") && getComputedStyle(selEl).outlineStyle === "dashed";
        lbl.textContent = nombre(selEl) + (selEl === edEl ? " · escribiendo" : oc ? " · oculto" : "");
      } else cajaSel.style.display = "none";
      if (hovEl && hovEl !== selEl && hovEl.isConnected && editando() && !drag && !rs && !libre && !gir) poner(cajaHov, hovEl.getBoundingClientRect());
      else cajaHov.style.display = "none";
    }
    (function bucle() { if (selEl || hovEl) dibujar(); requestAnimationFrame(bucle); })();

    function seleccionar(e, avisar) {
      if (edEl && e !== edEl) salirTexto();
      if ((e || null) !== selEl) selT = Date.now();
      selEl = e || null;
      dibujar();
      if (avisar !== false) P.evento("sel", JSON.stringify({ k: selEl ? E2K.get(selEl) : null, info: selEl ? info(selEl) : null }));
    }
    function bloqueTexto(t) { for (var e = t && (t.nodeType === 1 ? t : t.parentElement); e && e !== document.body; e = e.parentElement) if (TXT.has(e)) return e; return null; }
    function enviarTexto(fin) {
      clearTimeout(txTimer);
      if (!txEl) return;
      var b = txEl; txEl = null;
      var k = E2K.get(b); if (!k) return;
      reRegistrar(b);
      R.tx[k] = 1; // el texto cambió aquí: si luego se deshace, el próximo dibujo debe restaurarlo
      var h = limpiar(b.innerHTML), igual = false;
      if (EN && M.en[k] && norm(h) === norm(M.en[k].h)) return; // no cambió nada
      if (EN) { // en inglés: «igual» si coincide con lo que ya daría la traducción automática (no se guarda nada)
        var t = M.tx[k], p = pristineOf(k, M, 0), es = vigente(k, t) ? t.h : (p ? limpiar(p.innerHTML) : null);
        if (es != null) { var auto = I18N.html(es); igual = norm(h) === norm(auto != null ? auto : es); }
      }
      P.evento("texto", JSON.stringify({ k: k, h: h, lang: EN ? "en" : "es", igual: igual, fin: !!fin }));
    }
    function atajo(a) { enviarTexto(); P.evento("atajo", JSON.stringify({ a: a })); }
    function entrarTexto(b, x, y, palabra) { // doble clic (o clic sobre el texto ya seleccionado): escribir
      if (!b || !TXT.has(b) || !editando()) return;
      if (edEl && edEl !== b) salirTexto();
      if (b !== selEl) seleccionar(b);
      edEl = b; b.setAttribute("contenteditable", "true"); b.setAttribute("spellcheck", "true");
      try { b.focus({ preventScroll: true }); } catch (z) { b.focus(); }
      var s = document.getSelection(), r = x != null && document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
      if (!r || !b.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(b); r.collapse(false); }
      s.removeAllRanges(); s.addRange(r);
      if (palabra && s.modify) { s.modify("move", "backward", "word"); s.modify("extend", "forward", "word"); }
      P.evento("modo", JSON.stringify({ escribiendo: true, k: E2K.get(b) }));
      dibujar();
    }
    function salirTexto() {
      var b = edEl; if (!b) return;
      edEl = null; rango0 = null;
      if (document.activeElement === b || b.contains(document.activeElement)) b.blur(); // «focusout» guarda lo escrito
      else enviarTexto();
      b.removeAttribute("contenteditable"); b.removeAttribute("spellcheck");
      try { document.getSelection().removeAllRanges(); } catch (z) { }
      P.evento("modo", JSON.stringify({ escribiendo: false }));
      dibujar();
    }

    // ---------- ratón y toque ----------
    function enOverlay(e) { return e.composedPath && e.composedPath().indexOf(host) >= 0; }
    document.addEventListener("pointermove", function (e) {
      if (libre) { e.preventDefault(); return moverLibre(e.clientX, e.clientY, e); }
      if (gir) { e.preventDefault(); return moverGiro(e.clientX, e.clientY, e); }
      if (drag) return moverArrastre(e.clientX, e.clientY);
      if (rs) return moverTam(e.clientX, e.clientY, e);
      if (armado && NIVEL !== "basico" && (Math.abs(e.clientX - armado.x) > 4 || Math.abs(e.clientY - armado.y) > 4)) { var a = armado; armado = null; iniciarLibre(a.el, a.x, a.y); moverLibre(e.clientX, e.clientY, e); return; }
      if (!editando() || enOverlay(e)) return;
      var h = seleccionable(e.target);
      if (h !== hovEl) { hovEl = h; dibujar(); }
    }, true);
    document.addEventListener("pointerdown", function (e) {
      if (!editando() || e.button !== 0 || enOverlay(e)) return;
      if (edEl && edEl.contains(e.target)) return; // escribiendo: el navegador pone el cursor y marca palabras
      var c = seleccionable(e.target);
      e.preventDefault();
      try { window.focus(); } catch (x) { } // que el teclado (flechas, Supr, Enter) llegue al lienzo
      if (!c) { if (edEl) salirTexto(); return; }
      var otraVez = c === selEl && TXT.has(c) && Date.now() - selT > 350; // clic sobre el texto ya seleccionado
      if (c !== selEl) seleccionar(c); else if (edEl) salirTexto();
      armado = { el: c, x: e.clientX, y: e.clientY, editar: otraVez };
    }, true);
    // sin esto, el navegador marcaría texto o pondría el cursor con el primer clic
    document.addEventListener("mousedown", function (e) { if (editando() && !enOverlay(e) && !(edEl && edEl.contains(e.target))) e.preventDefault(); }, true);
    document.addEventListener("pointerup", function (e) {
      var a = armado; armado = null;
      if (a && a.editar && a.el.isConnected) entrarTexto(a.el, e.clientX, e.clientY);
      if (libre) soltarLibre(); if (gir) finGiro(); if (drag) soltar(); if (rs) finTam();
    }, true);
    document.addEventListener("pointercancel", function () { armado = null; if (libre) soltarLibre(true); if (gir) finGiro(true); if (drag) cancelarArrastre(); if (rs) finTam(); }, true);
    // después de soltar, el navegador manda un «click»: que no abra el enlace ni cambie de sección
    window.addEventListener("click", function (e) { if (Date.now() - tragar < 450) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener("selectstart", function (e) { if (libre) e.preventDefault(); }, true);
    // arrastrar dentro de un enlace activaba el «arrastrar y soltar» del navegador, que pegaba el enlace dentro del texto
    document.addEventListener("dragstart", function (e) { if (editando()) e.preventDefault(); }, true);
    window.addEventListener("keydown", function (e) {
      if (!libre) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); soltarLibre(true); }
      else if (e.key === "Shift" || e.key === "Alt") { e.preventDefault(); moverLibre(libre.ux, libre.uy, { shiftKey: e.shiftKey, altKey: e.altKey }); }
    }, true);
    window.addEventListener("keyup", function (e) { if (libre && (e.key === "Shift" || e.key === "Alt")) moverLibre(libre.ux, libre.uy, { shiftKey: e.shiftKey, altKey: e.altKey }); }, true);
    window.addEventListener("scroll", function () { if (libre) moverLibre(libre.ux, libre.uy, libre.ev); }, true);
    document.addEventListener("click", function (e) {
      if (enOverlay(e)) return;
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a) return;
      var href = a.getAttribute("href") || "", hash = href.charAt(0) === "#";
      if (VISTA || enNoEditable(a) || e.ctrlKey || e.metaKey) {
        if (hash) return; // navegar dentro de la página sí
        e.preventDefault(); return;
      }
      e.preventDefault();
    }, true);
    document.addEventListener("submit", function (e) { e.preventDefault(); }, true);
    document.addEventListener("dblclick", function (e) {
      if (!editando() || enOverlay(e) || !selEl) return;
      if (selEl.tagName === "IMG") return atajo("imagen");
      if (TXT.has(selEl) && selEl !== edEl) { e.preventDefault(); entrarTexto(selEl, e.clientX, e.clientY, true); }
    }, true);
    document.addEventListener("input", function (e) {
      var b = bloqueTexto(e.target); if (!b) return;
      if (txEl && txEl !== b) enviarTexto();
      txEl = b; editado = b; clearTimeout(txTimer); txTimer = setTimeout(enviarTexto, 350);
    }, true);
    // al salir de un texto que se editó se avisa «fin»: el panel revisa si ese texto se repite en la página
    document.addEventListener("focusout", function (e) {
      var b = bloqueTexto(e.target); if (!b) return;
      if (b === editado) { editado = null; txEl = b; enviarTexto(true); } else enviarTexto();
    }, true);
    window.addEventListener("blur", enviarTexto);
    document.addEventListener("paste", function (e) {
      if (!editando() || !bloqueTexto(e.target)) return;
      e.preventDefault();
      document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain"));
    }, true);
    document.addEventListener("selectionchange", function () {
      var s = document.getSelection();
      if (s && s.rangeCount && bloqueTexto(s.anchorNode)) rango0 = s.getRangeAt(0).cloneRange();
    });
    document.addEventListener("keydown", function (e) {
      if (!editando()) return;
      var mod = e.ctrlKey || e.metaKey, k = (e.key || "").toLowerCase();
      var b = bloqueTexto(e.target), escribiendo = !!(b && document.activeElement && document.activeElement.isContentEditable);
      if (mod && k === "z") { e.preventDefault(); atajo(e.shiftKey ? "rehacer" : "deshacer"); return; }
      if (mod && k === "y") { e.preventDefault(); atajo("rehacer"); return; }
      if (mod && k === "s") { e.preventDefault(); atajo("guardar"); return; }
      if (escribiendo) {
        if (e.key === "Escape") { e.preventDefault(); var b2 = b; salirTexto(); if (b2 !== selEl) seleccionar(b2); return; }
        if (e.key === "Enter" && !e.shiftKey && !/^(P|LI|TD|DD|BLOCKQUOTE)$/.test(b.tagName)) e.preventDefault();
        return;
      }
      if (!selEl) return;
      if ((e.key === "Enter" || e.key === "F2") && TXT.has(selEl)) { e.preventDefault(); entrarTexto(selEl); return; }
      if (mod && k === "d") { e.preventDefault(); atajo("duplicar"); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); atajo("eliminar"); }
      else if (e.key === "Escape") { e.preventDefault(); atajo("padre"); }
      else if (/^Arrow/.test(e.key) && NIVEL !== "basico") {
        e.preventDefault();
        var s = e.shiftKey ? 10 : 1;
        P.evento("nudge", JSON.stringify({ k: E2K.get(selEl), dx: e.key === "ArrowLeft" ? -s : e.key === "ArrowRight" ? s : 0, dy: e.key === "ArrowUp" ? -s : e.key === "ArrowDown" ? s : 0 }));
      }
    }, true);
    // botones de la barra del recuadro
    sr.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-a]"); if (!b) return;
      atajo(b.getAttribute("data-a"));
    });
    sr.addEventListener("pointerdown", function (e) {
      if (NIVEL === "basico") return;
      var mv = e.target.closest(".mv"), h = e.target.closest("[data-h]"), g = e.target.closest(".gir");
      if (g && selEl) { e.preventDefault(); e.stopPropagation(); iniciarGiro(selEl, e.clientX, e.clientY); }
      else if (mv && selEl) { e.preventDefault(); e.stopPropagation(); iniciarArrastre(selEl, e.clientX, e.clientY); }
      else if (h && selEl) { e.preventDefault(); e.stopPropagation(); iniciarTam(h.getAttribute("data-h"), e.clientX, e.clientY); }
    });

    // ---------- arrastrar para mover ----------
    function mismoTipo(a, b) {
      if (a.tagName !== b.tagName) return false;
      var ca = (a.getAttribute("class") || "").split(/\s+/).filter(Boolean), cb = (b.getAttribute("class") || "").split(/\s+/).filter(Boolean);
      if (!ca.length && !cb.length) return true;
      return ca.some(function (x) { return cb.indexOf(x) >= 0 && !/^(on|in|simi-|rv)/.test(x); });
    }
    function horizontal(pe) {
      var cs = getComputedStyle(pe);
      if (cs.display.indexOf("flex") >= 0) return cs.flexDirection.indexOf("row") === 0;
      if (cs.display.indexOf("grid") >= 0) return columnas(cs) > 1;
      return /inline/.test(cs.display);
    }
    function vacioCont(e) {
      if (TXT.has(e) || /^(IMG|HR)$/.test(e.tagName) || e.tagName.toLowerCase() === "svg") return false;
      for (var c = e.firstElementChild; c; c = c.nextElementSibling) if (E2K.has(c)) return false;
      if (e.classList.contains("simi-ncaja")) return true;
      var r = e.getBoundingClientRect();
      return r.width > 80 && r.height > 40 && !norm(e.textContent);
    }
    function candidato(t, d, x, y) {
      for (var e = t; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
        if (e === host) return null;
        if (!seleccionableEl(e)) continue;
        if (e === d || d.contains(e)) return null;
        if (vacioCont(e)) return { el: e, pos: "dentro" };
        if (e.parentElement && (e.parentElement === d.parentElement || mismoTipo(e, d))) {
          var r = e.getBoundingClientRect(), hz = horizontal(e.parentElement);
          return { el: e, pos: (hz ? x < r.left + r.width / 2 : y < r.top + r.height / 2) ? "antes" : "despues", hz: hz };
        }
      }
      return null;
    }
    var autoScroll = 0;
    function iniciarArrastre(e, x, y) {
      drag = { el: e, k: E2K.get(e), cand: null };
      e.classList.add("simi-arrastrando");
      document.documentElement.classList.add("simi-arrastre");
      ghost.textContent = "Moviendo: " + nombre(e); ghost.style.display = "block";
      cajaHov.style.display = "none";
      moverArrastre(x, y);
    }
    function moverArrastre(x, y) {
      ghost.style.left = (x + 14) + "px"; ghost.style.top = (y + 14) + "px";
      var t = document.elementFromPoint(x, y);
      var c = t ? candidato(t, drag.el, x, y) : null;
      drag.cand = c;
      if (!c) cajaDrop.style.display = "none";
      else {
        var r = c.el.getBoundingClientRect();
        cajaDrop.classList.toggle("dentro", c.pos === "dentro");
        if (c.pos === "dentro") poner(cajaDrop, r);
        else if (c.hz) poner(cajaDrop, { left: (c.pos === "antes" ? r.left : r.right) - 2, top: r.top, width: 4, height: r.height });
        else poner(cajaDrop, { left: r.left, top: (c.pos === "antes" ? r.top : r.bottom) - 2, width: r.width, height: 4 });
      }
      autoScroll = y < 60 ? -14 : y > innerHeight - 60 ? 14 : 0;
      if (autoScroll && !moverArrastre.t) moverArrastre.t = setInterval(function () { if (!drag || !autoScroll) { clearInterval(moverArrastre.t); moverArrastre.t = null; return; } scrollBy(0, autoScroll); }, 30);
    }
    function limpiarArrastre() {
      if (drag) drag.el.classList.remove("simi-arrastrando");
      document.documentElement.classList.remove("simi-arrastre");
      ghost.style.display = "none"; cajaDrop.style.display = "none"; autoScroll = 0; drag = null;
    }
    function soltar() {
      var d = drag; limpiarArrastre(); tragar = Date.now();
      if (d && d.cand) P.evento("mover", JSON.stringify({ k: d.k, ref: E2K.get(d.cand.el), pos: d.cand.pos }));
    }
    function cancelarArrastre() { limpiarArrastre(); }

    // ---------- mover libremente (clic sostenido y arrastrar) ----------
    // el elemento sigue al ratón (se guarda como «Mover horizontal/vertical»), con imanes a su lugar original,
    // al centro y bordes del bloque que lo contiene y a los de sus vecinos. Shift: en línea recta. Alt: sin imanes. Esc: cancela.
    var guiaV = sr.querySelector(".gv"), guiaH = sr.querySelector(".gh");
    function lineasGuia(e) { // en coordenadas de la página
      var xs = [], ys = [], sx = scrollX, sy = scrollY, n = 0;
      function de(x) {
        var r = x.getBoundingClientRect(); if (!r.width || !r.height) return;
        [r.left, r.left + r.width / 2, r.right].forEach(function (v) { xs.push({ v: v + sx, a: r.top + sy, b: r.bottom + sy }); });
        [r.top, r.top + r.height / 2, r.bottom].forEach(function (v) { ys.push({ v: v + sy, a: r.left + sx, b: r.right + sx }); });
      }
      for (var p = e.parentElement, i = 0; p && p !== document.body && p !== document.documentElement && i < 2; p = p.parentElement, i++) de(p);
      if (e.parentElement) for (var c = e.parentElement.firstElementChild; c && n < 40; c = c.nextElementSibling) if (c !== e && E2K.has(c)) { n++; de(c); }
      return { xs: xs, ys: ys };
    }
    function iniciarLibre(e, x, y) {
      if (libre || !e || !e.isConnected) return;
      if (document.activeElement && document.activeElement.isContentEditable) { enviarTexto(); document.activeElement.blur(); }
      try { document.getSelection().removeAllRanges(); } catch (z) { }
      if (e !== selEl) seleccionar(e);
      var inl = enLinea(e), cs = getComputedStyle(e), t = cs.translate && cs.translate !== "none" ? cs.translate.split(" ") : [];
      var L = libre = { el: e, k: E2K.get(e), x0: x + scrollX, y0: y + scrollY, tx0: parseFloat(t[0]) || 0, ty0: parseFloat(t[1]) || 0, inl: inl,
        pd: [e.style.getPropertyValue("display"), e.style.getPropertyPriority("display")], pt: [e.style.getPropertyValue("translate"), e.style.getPropertyPriority("translate")] };
      L.tx = L.tx0; L.ty = L.ty0; L.ux = x; L.uy = y; L.ev = {};
      if (inl) e.style.setProperty("display", "inline-block", "important");
      var r = e.getBoundingClientRect(); L.r = { l: r.left + scrollX, t: r.top + scrollY, w: r.width, h: r.height };
      L.g = lineasGuia(e);
      e.classList.add("simi-moviendo");
      document.documentElement.classList.add("simi-arrastre");
      cajaHov.style.display = "none";
      ghost.textContent = "Muévelo y suelta donde quieras · Shift: en línea recta · Esc: cancelar";
      ghost.style.display = "block"; ghost.style.left = (x + 14) + "px"; ghost.style.top = (y + 14) + "px";
    }
    function iman(bordes, lineas) {
      var m = null;
      bordes.forEach(function (v) { lineas.forEach(function (g) { var d = g.v - v; if (Math.abs(d) <= 6 && (!m || Math.abs(d) < Math.abs(m.d))) m = { d: d, g: g }; }); });
      return m;
    }
    function moverLibre(x, y, ev) {
      var L = libre; if (!L) return;
      ev = ev || {}; L.ux = x; L.uy = y; L.ev = { shiftKey: !!ev.shiftKey, altKey: !!ev.altKey };
      var dx = x + scrollX - L.x0, dy = y + scrollY - L.y0;
      if (ev.shiftKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
      var tx = L.tx0 + dx, ty = L.ty0 + dy, gx = null, gy = null;
      if (!ev.altKey) {
        var l = L.r.l + dx, t = L.r.t + dy;
        var mx = ev.shiftKey && !dx ? null : iman([l, l + L.r.w / 2, l + L.r.w], L.g.xs), my = ev.shiftKey && !dy ? null : iman([t, t + L.r.h / 2, t + L.r.h], L.g.ys);
        if (Math.abs(tx) <= 6 && (!mx || Math.abs(tx) <= Math.abs(mx.d))) tx = 0; else if (mx) { tx += mx.d; gx = mx.g; }
        if (Math.abs(ty) <= 6 && (!my || Math.abs(ty) <= Math.abs(my.d))) ty = 0; else if (my) { ty += my.d; gy = my.g; }
      }
      L.tx = Math.round(tx); L.ty = Math.round(ty);
      if (L.tx !== L.tx0 || L.ty !== L.ty0) L.movido = true;
      L.el.style.setProperty("translate", L.tx + "px " + L.ty + "px", "important");
      var l2 = L.r.l + (L.tx - L.tx0) - scrollX, t2 = L.r.t + (L.ty - L.ty0) - scrollY;
      if (gx) { var a = Math.min(gx.a - scrollY, t2), b = Math.max(gx.b - scrollY, t2 + L.r.h); poner(guiaV, { left: gx.v - scrollX - 0.5, top: a, width: 1, height: b - a }); } else guiaV.style.display = "none";
      if (gy) { var a2 = Math.min(gy.a - scrollX, l2), b2 = Math.max(gy.b - scrollX, l2 + L.r.w); poner(guiaH, { left: a2, top: gy.v - scrollY - 0.5, width: b2 - a2, height: 1 }); } else guiaH.style.display = "none";
      if (L.movido) ghost.textContent = L.tx || L.ty ? "↔ " + L.tx + " px · ↕ " + L.ty + " px" : "En su lugar original";
      var gw = ghost.offsetWidth; // cerca del borde derecho, la etiqueta va a la izquierda del ratón
      ghost.style.left = (x + 14 + gw > innerWidth - 4 ? Math.max(4, x - 14 - gw) : x + 14) + "px"; ghost.style.top = (y + 14) + "px";
      dibujar();
      L.as = y < 50 ? -12 : y > innerHeight - 50 ? 12 : 0;
      if (L.as && !L.timer) L.timer = setInterval(function () { if (libre !== L || !L.as) { clearInterval(L.timer); L.timer = null; return; } scrollBy(0, L.as); }, 30);
    }
    function soltarLibre(cancelar) {
      var L = libre; if (!L) return;
      libre = null; clearInterval(L.timer); tragar = Date.now();
      L.el.classList.remove("simi-moviendo");
      document.documentElement.classList.remove("simi-arrastre");
      ghost.style.display = guiaV.style.display = guiaH.style.display = "none";
      var dx = L.tx - L.tx0, dy = L.ty - L.ty0;
      if (!cancelar && (dx || dy)) P.evento("libre", JSON.stringify({ k: L.k, dx: dx, dy: dy })); // el panel lo guarda y vuelve a dibujar
      function volver(prop, v) { if (v[0]) L.el.style.setProperty(prop, v[0], v[1]); else L.el.style.removeProperty(prop); }
      volver("translate", L.pt); if (L.inl) volver("display", L.pd);
      dibujar();
    }

    // ---------- redimensionar ----------
    function iniciarTam(modo, x, y) {
      var e = selEl, r = e.getBoundingClientRect(), pe = e.parentElement, inl = enLinea(e);
      var cs = getComputedStyle(e), t = cs.translate && cs.translate !== "none" ? cs.translate.split(" ") : [];
      rs = { el: e, k: E2K.get(e), modo: modo, x0: x, y0: y, w0: r.width, h0: r.height, img: e.tagName === "IMG", inl: inl, tx0: parseFloat(t[0]) || 0, ty0: parseFloat(t[1]) || 0,
        pv: ["width", "height", "min-height", "object-fit", "translate", "display"].map(function (p) { return [p, e.style.getPropertyValue(p), e.style.getPropertyPriority(p)]; }) };
      if (pe) { // centrado (márgenes iguales): crece hacia los dos lados, así el tirador sigue al ratón
        var pr = pe.getBoundingClientRect(), pcs = getComputedStyle(pe), izq = r.left - pr.left - px(pcs.paddingLeft), der = pr.right - px(pcs.paddingRight) - r.right;
        rs.centrado = izq > 1 && Math.abs(izq - der) <= 2;
      }
      if (inl) e.style.setProperty("display", "inline-block", "important");
      dim.style.display = "block";
    }
    function moverTam(x, y, ev) {
      var dx = x - rs.x0, dy = y - rs.y0, izq = /w/.test(rs.modo), ancho = rs.modo !== "s", alto = /s/.test(rs.modo);
      if (rs.img && rs.modo.length === 2 && !(ev && ev.shiftKey)) dy = (izq ? -dx : dx) * rs.h0 / rs.w0; // esquina de una imagen: sin deformarla
      var dw = (izq ? -dx : dx) * (rs.centrado ? 2 : 1), w = Math.max(16, Math.round(rs.w0 + dw)), h = Math.max(8, Math.round(rs.h0 + dy));
      if (ancho) {
        rs.el.style.setProperty("width", w + "px", "important"); rs.w = w;
        if (izq && !rs.centrado) { rs.dx = rs.w0 - w; rs.el.style.setProperty("translate", (rs.tx0 + rs.dx) + "px " + rs.ty0 + "px", "important"); } // el borde derecho queda quieto
      }
      if (alto) { rs.el.style.setProperty(rs.img ? "height" : "min-height", h + "px", "important"); rs.h = h; if (rs.img) rs.el.style.setProperty("object-fit", "cover", "important"); }
      var r = rs.el.getBoundingClientRect();
      dim.textContent = Math.round(r.width) + " × " + Math.round(r.height) + " px";
      dibujar();
    }
    function finTam() {
      var d = rs; rs = null; dim.style.display = "none";
      if (!d) return;
      var pw = anchoContenido(d.el.parentElement, d.el);
      if (d.w != null || d.h != null) P.evento("tam", JSON.stringify({ k: d.k, w: d.w != null ? d.w : null, h: d.h != null ? d.h : null, pw: pw, img: d.img, dx: d.dx || 0 }));
      d.pv.forEach(function (v) { if (v[1]) d.el.style.setProperty(v[0], v[1], v[2]); else d.el.style.removeProperty(v[0]); });
      dibujar();
    }
    // ---------- girar con el ratón ----------
    function iniciarGiro(e, x, y) {
      var r = e.getBoundingClientRect(), cs = getComputedStyle(e), inl = enLinea(e);
      gir = { el: e, k: E2K.get(e), cx: r.left + r.width / 2, cy: r.top + r.height / 2, r0: parseFloat(cs.rotate) || 0, inl: inl,
        pv: ["rotate", "display"].map(function (p) { return [p, e.style.getPropertyValue(p), e.style.getPropertyPriority(p)]; }) };
      gir.a0 = Math.atan2(y - gir.cy, x - gir.cx) * 180 / Math.PI; gir.r = gir.r0;
      if (inl) e.style.setProperty("display", "inline-block", "important");
      document.documentElement.classList.add("simi-arrastre");
      ghost.style.display = "block";
      moverGiro(x, y, {});
    }
    function moverGiro(x, y, ev) {
      var a = Math.atan2(y - gir.cy, x - gir.cx) * 180 / Math.PI, r = gir.r0 + a - gir.a0;
      r = ((r + 180) % 360 + 360) % 360 - 180;
      if (ev.shiftKey) r = Math.round(r / 15) * 15;
      else { var m = Math.round(r / 45) * 45; if (Math.abs(r - m) < 4) r = m; } // imán en 0°, 45°, 90°…
      gir.r = Math.round(r) === -180 ? 180 : Math.round(r);
      gir.el.style.setProperty("rotate", gir.r + "deg", "important");
      ghost.textContent = gir.r ? "Girado " + gir.r + "°" : "Recto (0°)";
      ghost.style.left = (x + 14) + "px"; ghost.style.top = (y + 14) + "px";
      dibujar();
    }
    function finGiro(cancelar) {
      var g = gir; gir = null; tragar = Date.now();
      document.documentElement.classList.remove("simi-arrastre"); ghost.style.display = "none";
      if (!cancelar && g.r !== g.r0) P.evento("girar", JSON.stringify({ k: g.k, rot: g.r }));
      g.pv.forEach(function (v) { if (v[1]) g.el.style.setProperty(v[0], v[1], v[2]); else g.el.style.removeProperty(v[0]); });
      dibujar();
    }

    // ---------- API para el panel ----------
    var reclasificar = null;
    function programarClasificar() { clearTimeout(reclasificar); reclasificar = setTimeout(function () { clasificar(); dibujar(); }, 150); }
    if (window.ResizeObserver) new ResizeObserver(programarClasificar).observe(document.documentElement);
    window.SIMI_LIENZO = {
      render: function (json, opJson) {
        var op = {}; try { op = JSON.parse(opJson || "{}"); } catch (e) { }
        M = limpiarModelo(JSON.parse(json));
        VISTA = !!op.vista;
        if (VISTA) { selEl = null; hovEl = null; }
        render(M, { editando: !VISTA, forzarTexto: !!op.forzar });
        clasificar();
        if (selEl && !selEl.isConnected) { var k = E2K.get(selEl); selEl = k && K2E[k] && K2E[k].isConnected ? K2E[k] : null; }
        dibujar();
      },
      seleccionar: function (k) { var e = k ? K2E[k] : null; seleccionar(e && e.isConnected ? e : null, false); if (selEl) { var r = selEl.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) selEl.scrollIntoView({ block: "center", behavior: "smooth" }); } },
      info: function (k) { var e = k ? K2E[k] : selEl; return e && e.isConnected ? JSON.stringify(info(e)) : ""; },
      flush: enviarTexto,
      formato: function (cmd, val) {
        var b = rango0 && bloqueTexto(rango0.startContainer);
        if (!b) return;
        b.focus();
        var s = document.getSelection(); s.removeAllRanges(); s.addRange(rango0);
        document.execCommand("styleWithCSS", false, cmd === "foreColor");
        document.execCommand(cmd, false, val);
        txEl = b; enviarTexto();
      },
      irA: function (k) {
        // URL absoluta: si fuera relativa («#id»), el navegador la resolvería contra la página del panel y recargaría el marco
        var aqui = location.href.split("#")[0];
        if (!k) { if (window.SIMI_IR) window.SIMI_IR(""); else if (location.hash) location.replace(aqui + "#"); scrollTo(0, 0); return; }
        var e = K2E[k] || (k.indexOf(SEC + "#") === 0 ? document.getElementById(k.slice(SEC.length + 1)) : null);
        if (!e && k.indexOf(SEC) === 0) e = K2E[k.slice(SEC.length)];
        if (!e) return;
        if (e.id && window.SIMI_IR) { window.SIMI_IR(e.id); e.scrollIntoView({ block: "start" }); }
        else if (e.id) { if (location.hash !== "#" + e.id) location.replace(aqui + "#" + e.id); else e.scrollIntoView({ block: "start" }); }
        else e.scrollIntoView({ block: "start" });
      },
      secciones: function () { return JSON.stringify(secciones().map(function (s) { return { k: claveSec(s), ek: E2K.get(s), n: nombreSec(s), oculta: !!M.sec[claveSec(s)] }; })); },
      nombres: function (j) {
        var r = {}; JSON.parse(j || "[]").forEach(function (k) { var e = K2E[k]; if (e) r[k] = nombre(e) + (norm(e.textContent) ? ": «" + norm(e.textContent).slice(0, 48) + "»" : ""); });
        return JSON.stringify(r);
      },
      centro: function () {
        var e = seleccionable(document.elementFromPoint(innerWidth / 2, innerHeight / 2));
        while (e && !seleccionableEl(e)) e = e.parentElement;
        return e ? E2K.get(e) : "";
      },
      imagenes: function () {
        var s = {}; document.querySelectorAll("img").forEach(function (i) { var u = i.getAttribute("src") || ""; if (/^\/assets\//.test(u) || u.indexOf(PUB) === 0) s[u] = 1; });
        return JSON.stringify(Object.keys(s));
      },
      buscar: function (q, opJson) {
        var op = JSON.parse(opJson || "{}"), out = [];
        TXT.forEach(function (e) {
          var k = E2K.get(e); if (!k || k === op.excluir || !e.isConnected) return;
          var n = contarEn(e, q, op); if (n) out.push({ k: k, n: n, nombre: nombre(e), muestra: muestraDe(e, q, op) });
        });
        return JSON.stringify(out);
      },
      reemplazar: function (q, r, opJson) {
        var op = JSON.parse(opJson || "{}"), out = {};
        TXT.forEach(function (e) {
          var k = E2K.get(e); if (!k || k === op.excluir || !e.isConnected) return;
          var x = reemplazarEn(e, q, r, op); if (x.n) out[k] = x;
        });
        return JSON.stringify(out);
      },
      textoPlano: function (k) { var e = k ? K2E[k] : null; return e ? norm(e.textContent) : ""; },
      palabrasMarcadas: function () {
        if (!edEl) return "";
        try { var s = document.getSelection(), t = s && s.rangeCount && !s.isCollapsed ? s.toString() : (rango0 ? rango0.toString() : ""); return norm(t).slice(0, 80); } catch (e) { return ""; }
      },
      escribir: function (k) { var e = k ? K2E[k] : selEl; if (e && TXT.has(e)) entrarTexto(e); },
      dejarDeEscribir: function () { salirTexto(); },
      nivel: function (n) { NIVEL = n; armado = null; dibujar(); },
      codigo: function (j) { try { var b = JSON.parse(j); if (b.quitar) quitarCodigo(idCodigo(b)); else ponerCodigo(b); return ""; } catch (e) { return String((e && e.message) || e); } },
      // elementos que se ven igual (misma etiqueta y clases, en el mismo tipo de caja): p. ej. los encabezados de cada sección
      parecidos: function (k) {
        var e = K2E[k]; if (!e) return "[]";
        var cl = function (y) { return (y.getAttribute("class") || "").split(/\s+/).filter(function (z) { return z && z.indexOf("simi-") !== 0; }); };
        // misma etiqueta y clases; la caja que lo contiene, con la misma etiqueta y su primera clase (las demás suelen cambiar, p. ej. «sección activa»)
        var f = function (x) { var pa = x.parentElement, ab = pa && pa.parentElement; return x.tagName + "." + cl(x).sort().join(".") + "<" + (pa ? pa.tagName + "." + (cl(pa)[0] || "") : "") + "<" + (ab ? ab.tagName : ""); };
        var fe = f(e), r = [];
        Object.keys(K2E).forEach(function (q) { var x = K2E[q]; if (q !== k && x && x !== e && x.isConnected && !x.closest(DINAMICO) && f(x) === fe) r.push(q); });
        return JSON.stringify(r.length > 40 ? [] : r); // si son demasiados (p. ej. todos los párrafos), no es un componente repetido
      }
    };
    P.listo(window.SIMI_LIENZO, PAGE);
  }

  // ===================== 8b. Otra página del sitio abierta a escondidas (buscar y reemplazar en todo el sitio) =====================
  // La abre el editor de otra página en un marco oculto. Lee lo guardado de ESTA página, lo aplica igual que para
  // un visitante y responde búsquedas; para reemplazar devuelve el diseño completo listo para guardar (no guarda nada).
  function iniciarEscaneo() {
    var P = window.parent.SIMI_EDITOR;
    fetch(SB + "/rest/v1/textos?select=clave,html,orig_hash,estilo&pagina=eq." + encodeURIComponent(PAGE), { headers: { apikey: KEY }, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("no se pudo leer lo guardado (" + r.status + ")"); return r.json(); })
      .then(function (filas) {
        if (!Array.isArray(filas)) throw new Error("respuesta inesperada de la base");
        var m = desdeFilas(filas), viejas = VIEJAS.slice();
        render(m, {});
        var TX = bloquesTexto();
        function cada(fn) { TX.forEach(function (e) { var k = E2K.get(e); if (k && e.isConnected) fn(e, k); }); }
        P.escaneo(PAGE, {
          titulo: tituloPagina(),
          buscar: function (q, opJson) {
            var op = JSON.parse(opJson || "{}"), out = [];
            cada(function (e, k) { var n = contarEn(e, q, op); if (n) out.push({ k: k, n: n, nombre: nombreEl(e, TX), muestra: muestraDe(e, q, op) }); });
            return JSON.stringify(out);
          },
          reemplazar: function (q, r, opJson) {
            var op = JSON.parse(opJson || "{}"), n = 0, m2 = clonar(m);
            cada(function (e, k) { var x = reemplazarEn(e, q, r, op); if (x.n) { n += x.n; ponerTexto(m2, k, x.h); } });
            var pg = paraGuardar(m2);
            return JSON.stringify({ n: n, diseno: pg.diseno, vacio: pg.vacio, viejas: viejas });
          }
        }, null);
      })
      .catch(function (e) { P.escaneo(PAGE, null, (e && e.message) || String(e)); });
  }

  // ===================== 9. Estilos del panel =====================
  function CSS_PANEL() {
    var F = "Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
    return [
      ":host{all:initial}*{box-sizing:border-box}",
      ".ed{--ink:#1f2328;--ink2:#57606a;--ink3:#8b949e;--line:#e6e8eb;--line2:#d3d8dd;--soft:#f4f5f7;--hov:#eceef1;--acc:#066533;--acch:#054f28;--accbg:#e8f3ec;--ring:0 0 0 3px rgba(6,101,51,.18);--warn:#b45309;--danger:#c62828;--sh3:0 18px 44px rgba(16,24,40,.18);",
      "position:fixed;inset:0;display:grid;grid-template-columns:minmax(0,1fr) 320px;grid-template-rows:52px auto minmax(0,1fr);background:#eceef1;font:400 13px/1.45 " + F + ";color:var(--ink);-webkit-font-smoothing:antialiased}",
      "svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;flex:none}",
      "button{font:inherit;color:inherit}button:focus-visible,select:focus-visible,input:focus-visible,textarea:focus-visible{outline:none;box-shadow:var(--ring)}",
      // cabecera
      ".top{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:0 12px;background:#fff;border-bottom:1px solid var(--line);z-index:3;min-width:0}",
      ".marca{display:flex;align-items:center;gap:10px;min-width:0;flex:none;margin-right:4px}.marca .logo{display:grid;place-items:center;width:30px;height:30px;border-radius:8px;background:var(--acc);color:#fff}.marca .logo svg{width:17px;height:17px}",
      ".marca b{display:block;font-size:13.5px;font-weight:600;line-height:1.2;white-space:nowrap}.marca small{display:block;font-size:11.5px;color:var(--ink3);white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis}",
      ".div{width:1px;height:24px;background:var(--line);flex:none}",
      ".seg{display:flex;background:var(--soft);border-radius:8px;padding:2px;gap:2px;flex:none}",
      ".seg button,.tg{display:flex;align-items:center;gap:6px;height:30px;border:0;background:transparent;border-radius:6px;padding:0 10px;cursor:pointer;font-weight:500;font-size:12.5px;color:var(--ink2);white-space:nowrap}",
      ".seg button:hover,.tg:hover{color:var(--ink);background:var(--hov)}.seg button.on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(16,24,40,.1),0 0 0 1px rgba(16,24,40,.04)}.seg.nivel button.on{color:var(--acc)}",
      ".seg button:disabled{opacity:.35;cursor:default;background:transparent}.seg.hist{background:transparent;padding:0}.seg.hist button{width:32px;padding:0;justify-content:center}",
      ".tg{height:32px;border:1px solid var(--line2);background:#fff}.tg.on{background:var(--accbg);border-color:transparent;color:var(--acc)}",
      ".ib{display:grid;place-items:center;width:32px;height:32px;border:0;border-radius:6px;background:transparent;color:var(--ink2);cursor:pointer;flex:none}.ib:hover{background:var(--hov);color:var(--ink)}",
      ".ir{display:flex;align-items:center;gap:6px;font-weight:500;font-size:12.5px;color:var(--ink2);white-space:nowrap;min-width:0}.ir select{width:170px}",
      ".estado{margin-left:auto;display:flex;align-items:center;gap:6px;font-weight:500;font-size:12.5px;color:var(--ink2);white-space:nowrap}.estado::before{content:'';width:7px;height:7px;border-radius:50%;background:#22a05b}.estado.sucio{color:var(--warn)}.estado.sucio::before{background:#f59e0b}",
      ".bt{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;border:1px solid transparent;border-radius:6px;padding:0 14px;font-weight:500;font-size:13px;cursor:pointer;white-space:nowrap;line-height:1}",
      ".bt.pri{background:var(--acc);color:#fff}.bt.pri:hover{background:var(--acch)}.bt.sec{background:#fff;color:var(--ink);border-color:var(--line2)}.bt.sec:hover{background:var(--soft)}.bt.pel{background:var(--danger);color:#fff}.bt.pel:hover{background:#a51f1f}.bt:disabled{opacity:.5;cursor:default}",
      ".bt.ancho{width:100%;margin-top:4px;white-space:normal;height:auto;min-height:32px;padding:7px 12px;line-height:1.3}.bt svg{width:16px;height:16px}",
      // lienzo
      ".area{grid-row:3;grid-column:1;position:relative;overflow:hidden;overflow:clip;display:flex;align-items:flex-start;justify-content:center;padding:16px}",
      ".marco{position:relative;background:#fff;box-shadow:0 1px 3px rgba(16,24,40,.08),0 12px 32px -8px rgba(16,24,40,.18);border-radius:4px;overflow:hidden;overflow:clip;flex:none}",
      ".marco.cel{background:#16191d;border-radius:36px;align-self:center;box-shadow:0 20px 50px -10px rgba(16,24,40,.35)}.marco.cel::before{content:'';position:absolute;top:9px;left:50%;width:84px;height:10px;margin-left:-42px;border-radius:6px;background:#2b3036}",
      ".marco iframe{display:block;border:0;background:#fff;transform-origin:0 0}.marco.cel iframe{border-radius:4px 4px 26px 26px}",
      ".cargando{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:12px;font-weight:500;color:var(--ink2)}.cargando::before{content:'';width:26px;height:26px;border-radius:50%;border:3px solid #d9dde2;border-top-color:var(--acc);animation:gira .8s linear infinite}.cargando[hidden]{display:none}@keyframes gira{to{transform:rotate(360deg)}}",
      ".sug{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:6;width:min(620px,calc(100% - 32px));background:#1f2328;color:#fff;border-radius:12px;padding:14px 16px;box-shadow:var(--sh3);display:grid;gap:10px;font-size:13px;line-height:1.5}.sug[hidden]{display:none}.sug p{margin:0}.sug b{color:#86efac;font-weight:600}",
      ".sug .acc{display:flex;gap:8px;flex-wrap:wrap}.sug .bt.sec{background:transparent;color:#fff;border-color:rgba(255,255,255,.28)}.sug .bt.sec:hover{background:rgba(255,255,255,.08)}",
      ".chk{display:grid;gap:8px;font-size:12.5px}.chk label,.chk1{display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px}.chk input,.chk1 input{accent-color:var(--acc);width:15px;height:15px;margin:0}",
      ".res{display:grid;gap:6px}.res .tot{margin:2px 0;font-weight:600;font-size:12.5px}.res .pag{margin:8px 0 0;font-weight:600;font-size:12px;color:var(--ink2)}.res .pag a{color:var(--acc)}.res .it b{display:block;font-size:12px;font-weight:600}.res .it small{display:block;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.prog{margin:4px 0;font-weight:500;color:var(--acc);font-size:12.5px}",
      // panel
      ".panel{grid-row:2/4;grid-column:2;background:#fff;border-left:1px solid var(--line);display:flex;flex-direction:column;min-height:0}",
      ".tabs{display:flex;gap:4px;padding:0 12px;border-bottom:1px solid var(--line)}.tabs button{flex:1;border:0;background:transparent;height:44px;font-weight:500;font-size:13px;cursor:pointer;color:var(--ink2);border-bottom:2px solid transparent;margin-bottom:-1px}.tabs button:hover{color:var(--ink)}.tabs button.on{color:var(--ink);font-weight:600;border-bottom-color:var(--acc)}",
      ".cuerpo{flex:1;overflow:auto;padding:14px 16px 40px}",
      ".banda{font-size:12px;line-height:1.45;border-radius:8px;padding:8px 10px;margin-bottom:12px;background:var(--soft);color:var(--ink2)}.banda b{color:var(--ink);font-weight:600}.banda.cel{background:#fff7e6;color:#8a5300}.banda.cel b{color:#6b3f00}",
      ".vacio h3{font-size:14px;font-weight:600;margin:6px 0 8px}.vacio p,.vacio li{color:var(--ink2);font-size:12.5px;line-height:1.55}.vacio ul{padding-left:18px;margin:8px 0}.vacio b{color:var(--ink);font-weight:600}",
      ".cab{display:flex;flex-direction:column;gap:10px;padding-bottom:12px;border-bottom:1px solid var(--line);margin-bottom:4px}",
      ".miga{display:flex;flex-wrap:wrap;align-items:center;gap:2px;font-size:12px;color:var(--ink3)}.miga b{font-size:14px;font-weight:600;color:var(--ink);margin-left:2px}.mg{border:0;background:transparent;border-radius:4px;padding:2px 4px;cursor:pointer;font-size:12px;color:var(--ink2)}.mg:hover{background:var(--soft);color:var(--ink)}.sep{color:#c3c9cf}",
      ".acc{display:flex;gap:4px;flex-wrap:wrap}",
      ".ic{display:inline-grid;place-items:center;border:1px solid var(--line2);background:#fff;border-radius:6px;min-width:32px;height:32px;padding:0 6px;cursor:pointer;font-weight:500;font-size:13px;color:var(--ink2)}.ic:hover{background:var(--soft);color:var(--ink)}.ic.peligro:hover{background:#fdecec;border-color:#f3c4c4;color:var(--danger)}.ic svg{width:16px;height:16px}",
      ".ic.mini{min-width:24px;height:24px;padding:0;border-radius:5px;font-size:13px}.ic.mini svg{width:13px;height:13px}",
      ".secbox{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--soft);border-radius:8px;padding:10px 12px;margin:10px 0;font-weight:500;font-size:12.5px}.secbox.off{background:#fff7e6;color:#8a5300}",
      ".grp{border-bottom:1px solid var(--line)}.grp[hidden]{display:none}.gh{display:flex;align-items:center;justify-content:space-between;width:100%;border:0;background:transparent;padding:13px 0;cursor:pointer;font-weight:600;font-size:13px;color:var(--ink)}.gh svg{width:16px;height:16px;color:var(--ink3);transition:transform .15s}",
      ".plegado .gh svg{transform:rotate(-90deg)}.plegado .gb{display:none}.gb{padding-bottom:16px;display:grid;gap:14px}",
      ".fila{display:grid;gap:6px}.lab{display:flex;align-items:center;gap:6px;font-weight:500;font-size:12px;color:var(--ink2)}.cambiado>.lab::after{content:'';width:6px;height:6px;border-radius:50%;background:var(--acc)}",
      ".solo{font-size:10.5px;font-weight:500;color:var(--ink3);background:var(--soft);border-radius:4px;padding:1px 6px}",
      ".sw{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.dot{width:22px;height:22px;border-radius:50%;border:0;box-shadow:inset 0 0 0 1px rgba(16,24,40,.14);cursor:pointer;padding:0}.dot:hover{transform:scale(1.08)}.dot.on{box-shadow:inset 0 0 0 1px rgba(16,24,40,.14),0 0 0 2px #fff,0 0 0 4px var(--acc)}",
      ".dot.tr{background:repeating-conic-gradient(#dfe3e8 0 25%,#fff 0 50%) 0 0/10px 10px}.pick{width:30px;height:26px;border:1px solid var(--line2);border-radius:6px;padding:2px;background:#fff;cursor:pointer}",
      ".rgw{display:flex;align-items:center;gap:8px}.rgw input[type=range]{flex:1;accent-color:var(--acc);min-width:0}.num{width:60px;height:30px;border:1px solid var(--line2);border-radius:6px;padding:0 6px;font:500 12.5px " + F + ";color:var(--ink);background:#fff}.u{font-size:11.5px;color:var(--ink3);min-width:14px}",
      ".seg2{display:flex;flex-wrap:wrap;gap:2px;background:var(--soft);border-radius:8px;padding:2px}.op{flex:1 1 auto;border:0;background:transparent;border-radius:6px;min-height:28px;padding:0 8px;cursor:pointer;font-weight:500;font-size:12px;color:var(--ink2);display:inline-flex;align-items:center;justify-content:center;gap:5px}.op:hover{color:var(--ink)}",
      ".op.on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(16,24,40,.1),0 0 0 1px rgba(16,24,40,.04)}.op svg{width:16px;height:16px}",
      "select,input[type=text],input[type=url],input[type=search],textarea{width:100%;height:32px;border:1px solid var(--line2);border-radius:6px;padding:0 10px;font:400 13px " + F + ";background:#fff;color:var(--ink)}select{padding-right:6px}",
      "select:focus,input:focus,textarea:focus{outline:none;border-color:var(--acc);box-shadow:var(--ring)}textarea{height:auto;padding:8px 10px;line-height:1.5;resize:vertical}",
      "textarea.cod{font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;min-height:84px;white-space:pre;tab-size:2;background:#fbfbfc}",
      ".lnk{display:flex;gap:6px}.lnk input{flex:1}.nota{font-size:12px;color:var(--ink3);margin:0;line-height:1.5}",
      ".imgf .pv{width:100%;max-height:170px;object-fit:contain;background:repeating-conic-gradient(#f0f2f4 0 25%,#fff 0 50%) 0 0/16px 16px;border-radius:8px;border:1px solid var(--line)}.botones{display:flex;flex-wrap:wrap;gap:6px}",
      ".agrg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}.agb{display:flex;flex-direction:column;align-items:center;gap:8px;border:1px solid var(--line);border-radius:10px;background:#fff;padding:16px 6px 12px;cursor:pointer;font-weight:500;font-size:12px;color:var(--ink2)}.agb:hover{border-color:var(--acc);color:var(--acc);background:#f7fbf8}.agb svg{width:22px;height:22px}",
      ".lista{display:grid;gap:6px}.it{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:8px;padding:6px 8px 6px 10px;font-size:12.5px;font-weight:500}.it span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.it.off{background:#fff7e6;border-color:#f6e1b5}.it .bt{height:28px;padding:0 10px;font-size:12px}",
      ".atajos p{font-size:12.5px;margin:6px 0;color:var(--ink2)}kbd{background:var(--soft);border:1px solid var(--line2);border-bottom-width:2px;border-radius:4px;padding:0 5px;font:500 11px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--ink)}",
      ".toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,16px);opacity:0;pointer-events:none;display:flex;align-items:center;background:#1f2328;color:#fff;padding:10px 14px;border-radius:8px;font-weight:500;font-size:13px;max-width:min(560px,90vw);box-shadow:var(--sh3);transition:.18s;z-index:9}.toast.on{opacity:1;transform:translate(-50%,0)}.toast.err{background:#b42318}",
      ".modal{position:fixed;inset:0;background:rgba(16,24,40,.42);display:grid;place-items:center;z-index:10;backdrop-filter:blur(2px)}.modal[hidden]{display:none}",
      ".dlg{background:#fff;border-radius:12px;padding:24px;width:min(520px,92vw);max-height:86vh;overflow:auto;box-shadow:var(--sh3)}.dlg h3{margin:0 0 8px;font-size:16px;font-weight:600}.dlg p{margin:0 0 12px;color:var(--ink2);line-height:1.55}.dlg .acc{justify-content:flex-end;margin-top:18px;gap:8px}",
      ".gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;max-height:52vh;overflow:auto}.gal button{border:1px solid var(--line);border-radius:8px;padding:0;background:#fff;cursor:pointer;aspect-ratio:1;overflow:hidden}.gal button:hover{border-color:var(--acc);box-shadow:var(--ring)}.gal img{width:100%;height:100%;object-fit:cover;display:block}",
      // barra de formato
      ".ctx{grid-row:2;grid-column:1;display:flex;align-items:center;justify-content:space-between;gap:8px;height:48px;padding:0 12px;background:#fff;border-bottom:1px solid var(--line);flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;z-index:2;container:ctx/inline-size}",
      ".ctx .cl,.ctx .cr{display:flex;align-items:center;gap:4px;flex-wrap:nowrap;min-width:0}.ctx .cl{flex:1 1 0}.ctx .cr{flex:none}.ctx .chint{color:var(--ink3);font-size:12.5px;margin-right:8px}",
      ".cnom{font-weight:600;font-size:12.5px;color:var(--ink);padding:0 6px;white-space:nowrap}.cnom.esc{color:var(--acc);background:var(--accbg);border-radius:6px;padding:6px 10px;font-weight:500}",
      ".cg{display:flex;align-items:center;gap:2px;padding:0 6px;border-left:1px solid var(--line)}.clab{font-size:12px;font-weight:500;color:var(--ink3);padding:0 4px}",
      ".cb{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:32px;height:32px;padding:0 7px;border:0;border-radius:6px;background:transparent;cursor:pointer;font-size:14px;color:var(--ink2);white-space:nowrap}.cb:hover{background:var(--hov);color:var(--ink)}.cb.on{background:var(--accbg);color:var(--acc)}",
      ".cb.txt{font-size:12.5px;font-weight:500}.cb.aire{color:var(--ink)}.cb.pel:hover{background:#fdecec;color:var(--danger)}.cb svg{width:17px;height:17px}",
      ".cA{font-weight:600;font-size:14px;line-height:1}.cbar{display:block;width:16px;height:3px;border-radius:2px;margin-top:2px;background:#1f2328}.csw{display:block;width:18px;height:18px;border-radius:5px;box-shadow:inset 0 0 0 1px rgba(16,24,40,.18)}",
      ".tr{background:repeating-linear-gradient(45deg,#fff 0 4px,#e7d6d6 4px 8px)!important}",
      ".cnum{width:44px;height:30px;border:0;background:transparent;text-align:center;font:500 13px " + F + ";color:var(--ink)}.cnum:focus{outline:none;background:#fff;box-shadow:var(--ring);border-radius:4px}",
      ".csel{height:32px;border:1px solid var(--line2);border-radius:6px;background:#fff;padding:0 6px;font:400 13px " + F + ";color:var(--ink);max-width:150px;width:auto}",
      ".pop{position:fixed;z-index:8;background:#fff;border-radius:10px;padding:12px;box-shadow:var(--sh3);border:1px solid var(--line)}",
      ".pcol{display:grid;grid-template-columns:repeat(6,26px);gap:8px;align-items:center}.pdot{width:26px;height:26px;border-radius:50%;border:0;box-shadow:inset 0 0 0 1px rgba(16,24,40,.16);cursor:pointer;padding:0}.pdot:hover{transform:scale(1.08)}.pdot.on{box-shadow:inset 0 0 0 1px rgba(16,24,40,.16),0 0 0 2px #fff,0 0 0 4px var(--acc)}",
      ".potro{grid-column:1/-1;display:flex;align-items:center;gap:8px;font-weight:500;font-size:12.5px;cursor:pointer;color:var(--ink2)}.potro input{width:30px;height:24px;border:0;padding:0;background:none;cursor:pointer}.pcol .bt{grid-column:1/-1}",
      ".plink{display:grid;gap:8px;width:300px}.plink input{height:34px}",
      ".tacc{pointer-events:auto;margin-left:14px;border:0;border-radius:6px;background:transparent;color:#86efac;font:600 13px " + F + ";padding:4px 6px;cursor:pointer}.tacc:hover{background:rgba(255,255,255,.08)}",
      ".ayuda ol{margin:4px 0 16px;padding-left:20px;display:grid;gap:10px;line-height:1.55;color:var(--ink2)}.ayuda b{color:var(--ink);font-weight:600}",
      // niveles de edición
      ".ed.nv-basico .nv2,.ed.nv-basico [data-tab=agregar]{display:none!important}",
      "@media (max-width:1560px){.disp button span,.tg span{display:none}.disp button{padding:0 8px}}",
      "@media (max-width:1366px){.ir span,.marca small{display:none}.ir select{width:150px}}",
      "@media (max-width:1240px){.marca .mt{display:none}.ir select{width:120px}}",
      "@container ctx (max-width:1100px){.cb.aire span,.bt.lap span,.cb.cop span{display:none}}",
      "@container ctx (max-width:880px){.csel{max-width:110px}}",
      "@media (max-width:900px){.ed{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) 40vh}.top{flex-wrap:wrap;padding:6px 8px;gap:6px}.area{grid-row:3}.panel{grid-column:1;grid-row:4;border-left:0;border-top:1px solid var(--line)}.estado{order:9;width:100%;margin:0}.seg button span{display:none}.div{display:none}.ctx{height:auto;min-height:48px;flex-wrap:wrap;padding:6px 8px}.ctx .cl,.ctx .cr{flex-wrap:wrap}}"
    ].join("");
  }
})();
