/* SIMI · Idioma del sitio (español / inglés)

   - Español es el idioma original de todas las páginas y el predeterminado.
   - El botón ES | EN (<simi-idioma>) guarda la elección en este navegador (localStorage «simi-lang»)
     y recarga la página. «?lang=en» o «?lang=es» en la dirección también la fija.
   - En inglés se carga el diccionario del área (i18n/en-sitio.js o i18n/en-miembros.js) y se traduce
     la página en el navegador: textos, bloques con negritas o enlaces, títulos de botones, textos
     alternativos, título de la pestaña, avisos (alert/confirm) y fechas. Lo que la página agregue
     después (asistente, resultados, el portal de miembros) se traduce al aparecer.
   - Lo que alguien escribió (tareas, cartas, nombres) se deja tal cual.
   - El editor visual («✎ Editar página») permite corregir el inglés de cada texto: ver editor.js.

   Diccionario: SIMI_I18N.add({ "texto en español": "English text", "Hola, {0}.": "Hi, {0}." }).
   Las claves se comparan sin importar espacios repetidos. {0}, {1}… capturan una parte variable,
   que a su vez se traduce si está en el diccionario. */
(function () {
  "use strict";
  if (window.SIMI_I18N) return;

  var LS = "simi-lang", lang = "es", q = null, lienzo = false;
  try { var sp = new URLSearchParams(location.search); q = sp.get("lang"); lienzo = sp.get("simi-lienzo") === "1" || sp.get("simi-escaneo") === "1"; } catch (e) { }
  try {
    if (q === "en" || q === "es") { lang = q; if (!lienzo) localStorage.setItem(LS, q); }
    else lang = localStorage.getItem(LS) === "en" ? "en" : "es";
  } catch (e) { lang = q === "en" ? "en" : "es"; }

  var D = Object.create(null), P = [];
  var SKIP = "script,style,noscript,template,textarea,code,pre,[data-i18n-no],[translate=no],simi-editor,simi-lienzo,simi-idioma";
  var INLINE = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, BR: 1, A: 1, SPAN: 1, SMALL: 1, SUP: 1, SUB: 1, MARK: 1, ABBR: 1, TIME: 1, "SIMI-T": 1 };
  var ATTRS = ["placeholder", "title", "aria-label", "alt"];

  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  var api = window.SIMI_I18N = {
    lang: lang,
    add: function (dic) {
      for (var k in dic) {
        var n = norm(k), v = dic[k];
        if (typeof v !== "string" || !n) continue;
        if (/\{\d\}/.test(n)) {
          var orden = [], re = "^" + esc(n).replace(/\\\{(\d)\\\}/g, function (_, d) { orden.push(+d); return "(.+?)"; }) + "$";
          P.push({ re: new RegExp(re), en: v, orden: orden });
        } else D[n] = v;
      }
    },
    // Texto suelto → inglés (o el mismo texto si no está en el diccionario). Respeta los espacios de los bordes.
    t: function (s) {
      if (lang !== "en" || s == null) return s;
      s = String(s);
      var n = norm(s); if (!n) return s;
      var v = buscar(n, 0);
      if (v == null || v === n) return s;
      var a = /^\s*/.exec(s)[0], z = /\s*$/.exec(s)[0];
      return a + v + z;
    },
    // HTML de un bloque → inglés, o null si nada cambió
    html: function (h) {
      if (lang !== "en" || !h) return null;
      var v = D[norm(h)];
      if (v != null) return v;
      var d = document.createElement("div"); d.innerHTML = h;
      var antes = d.innerHTML; trEl(d, true);
      return d.innerHTML !== antes ? d.innerHTML : null;
    },
    // Varias líneas que forman un solo rótulo (p. ej. las cajas del organigrama): se traducen juntas
    lineas: function (arr) {
      if (lang !== "en" || !Array.isArray(arr)) return arr;
      var v = D[norm(arr.join(" | "))];
      return v ? v.split(" | ") : arr.map(function (x) { return api.t(x); });
    },
    traducir: function (raiz) { if (lang === "en" && raiz) { if (raiz.nodeType === 3) trText(raiz); else trEl(raiz, false); } },
    cambiar: function (l) {
      l = l === "en" ? "en" : "es";
      try { localStorage.setItem(LS, l); } catch (e) { }
      var u = new URL(location.href);
      if (u.searchParams.has("lang")) { u.searchParams.delete("lang"); location.replace(u.pathname + u.search + u.hash); }
      else location.reload();
    },
    onBloque: null // el editor lo usa para volver a registrar un bloque traducido
  };

  function buscar(n, prof) {
    var v = D[n];
    if (v != null) return v;
    for (var i = 0; i < P.length; i++) {
      var m = P[i].re.exec(n);
      if (!m) continue;
      var p = P[i];
      return p.en.replace(/\{(\d)\}/g, function (_, d) {
        var x = m[p.orden.indexOf(+d) + 1]; if (x == null) return "";
        var y = prof < 2 ? buscar(norm(x), prof + 1) : null;
        return y != null ? y : x;
      });
    }
    // Listas «A · B · C»: se traduce cada parte
    if (prof < 2 && n.indexOf(" · ") > 0) {
      var cambio = false, partes = n.split(" · ").map(function (x) { var y = buscar(x, prof + 1); if (y != null && y !== x) { cambio = true; return y; } return x; });
      if (cambio) return partes.join(" · ");
    }
    return null;
  }

  // ---------- Traducción del DOM ----------
  function omitir(el) { return el.nodeType === 1 && (el.matches(SKIP) || (el.isContentEditable && el === document.activeElement)); }
  function esBloque(el) {
    var inl = false;
    for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) { if (!INLINE[c.tagName]) return false; if (c.tagName !== "BR") inl = true; }
    if (!inl) return false;
    var t = el.getElementsByTagName("*");
    for (var i = 0; i < t.length; i++) if (!INLINE[t[i].tagName]) return false;
    return true;
  }
  function trText(n) {
    var p = n.parentElement; if (!p || omitir(p)) return;
    var v = api.t(n.nodeValue);
    if (v !== n.nodeValue) n.nodeValue = v;
  }
  function trAttr(el, a) {
    var v = el.getAttribute(a); if (!v) return;
    var w = api.t(v); if (w !== v) el.setAttribute(a, w);
  }
  function trEl(el, suelto) {
    if (!suelto && omitir(el)) return;
    if (el.nodeType === 1) {
      for (var i = 0; i < ATTRS.length; i++) if (el.hasAttribute(ATTRS[i])) trAttr(el, ATTRS[i]);
      if (el.tagName === "INPUT" && /^(button|submit|reset)$/i.test(el.type) && el.value) { var w = api.t(el.value); if (w !== el.value) el.value = w; }
      if (el.firstElementChild && esBloque(el)) {
        var v = D[norm(el.innerHTML)];
        if (v != null) { if (el.innerHTML !== v) { el.innerHTML = v; if (api.onBloque) try { api.onBloque(el); } catch (e) { } } return; }
      }
    }
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { if (c.nodeValue && /\S/.test(c.nodeValue)) { var t = api.t(c.nodeValue); if (t !== c.nodeValue) c.nodeValue = t; } }
      else if (c.nodeType === 1 && !omitir(c)) trEl(c, suelto);
    }
  }
  function dentroDeOmitido(n) {
    var e = n.nodeType === 1 ? n.parentElement : n.parentElement && n.parentElement.parentElement;
    if (n.nodeType === 3) e = n.parentElement;
    for (; e && e !== document.documentElement; e = e.parentElement) if (omitir(e)) return true;
    return false;
  }

  // ---------- Selector ES | EN ----------
  var CSS = ":host{display:inline-flex;vertical-align:middle;flex:none}" +
    ".s{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:#fff;border:1.5px solid #cfe0d4;box-shadow:0 2px 8px rgba(6,101,51,.08);font:800 12px/1 Montserrat,system-ui,-apple-system,'Segoe UI',sans-serif;letter-spacing:.06em}" +
    ".s svg{width:15px;height:15px;margin:0 3px 0 5px;fill:none;stroke:#066533;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}" +
    "button{all:unset;cursor:pointer;min-width:30px;height:26px;padding:0 8px;border-radius:999px;text-align:center;color:#1d241f;box-sizing:border-box;display:inline-grid;place-items:center}" +
    "button:hover{background:#eef6f0}button:focus-visible{outline:2px solid #D9661A;outline-offset:1px}" +
    "button[aria-pressed=true]{background:#066533;color:#fff;cursor:default}" +
    ":host([tono=oscuro]) .s{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.55);box-shadow:none}" +
    ":host([tono=oscuro]) .s svg{stroke:#fff}:host([tono=oscuro]) button{color:#fff}:host([tono=oscuro]) button:hover{background:rgba(255,255,255,.18)}" +
    ":host([tono=oscuro]) button[aria-pressed=true]{background:#fff;color:#066533}" +
    ":host([compacto]) .s svg{display:none}:host([compacto]) button{min-width:26px;height:24px;padding:0 6px}:host([compacto]) .s{font-size:11px}" +
    ":host([flotante]){position:fixed;top:calc(10px + env(safe-area-inset-top,0px));right:12px;z-index:9990}" +
    ":host([hidden]){display:none!important}" + // sin esto «:host{display}» le gana a [hidden] y el flotante quedaba encima del menú
    "@media print{:host{display:none}}";
  function montar(host) {
    if (host.shadowRoot) return;
    var sr = host.attachShadow({ mode: "open" });
    sr.innerHTML = "<style>" + CSS + "</style>" +
      '<div class="s" role="group" aria-label="' + (lang === "en" ? "Language" : "Idioma") + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 2.6 15.3 0 18M12 3c-2.6 2.7-2.6 15.3 0 18"/></svg>' +
      '<button type="button" lang="es" aria-pressed="' + (lang === "es") + '" title="Ver en español">ES</button>' +
      '<button type="button" lang="en" aria-pressed="' + (lang === "en") + '" title="View in English">EN</button></div>';
    sr.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () { if (b.getAttribute("lang") !== lang) api.cambiar(b.getAttribute("lang")); });
    });
  }
  if (window.customElements && !customElements.get("simi-idioma")) {
    customElements.define("simi-idioma", class extends HTMLElement { connectedCallback() { montar(this); } });
  }
  var flot = null;
  function revisarFlotante() {
    if (lienzo || !document.body) return;
    // un selector cuenta como visible si está dentro de la pantalla (p. ej. el menú de A se esconde arriba al inicio)
    var fijos = [].filter.call(document.querySelectorAll("simi-idioma:not([flotante])"), function (e) {
      var r = e.getBoundingClientRect();
      return r.width > 0 && r.bottom > 4 && r.top < innerHeight - 4 && r.right > 0 && r.left < innerWidth;
    });
    if (!fijos.length && !flot) { flot = document.createElement("simi-idioma"); flot.setAttribute("flotante", ""); document.body.appendChild(flot); }
    if (flot) flot.hidden = fijos.length > 0;
  }

  // ---------- Arranque ----------
  document.documentElement.lang = lang;
  if (lienzo) {
    // dentro del editor visual el selector no se muestra (el editor tiene el suyo)
    var cs0 = document.createElement("style"); cs0.textContent = "simi-idioma{display:none!important}"; document.head.appendChild(cs0);
  }
  if (lang === "en") {
    document.documentElement.classList.add("simi-en", "simi-i18n-pend");
    var st = document.createElement("style");
    st.textContent = "html.simi-i18n-pend body{opacity:0!important}";
    document.head.appendChild(st);
    var listo = function () { document.documentElement.classList.remove("simi-i18n-pend"); };
    setTimeout(listo, 2500); // nunca dejar la página en blanco

    // Diccionario del área (misma versión que este archivo)
    var yo = document.currentScript, ver = "";
    if (yo && yo.src) { var mv = /[?&]v=([\w.-]+)/.exec(yo.src); if (mv) ver = "?v=" + mv[1]; }
    var area = /^\/miembros(\/|$)/.test(location.pathname) ? "miembros" : "sitio";
    document.write('<script src="/i18n/en-' + area + ".js" + ver + '"><\/script>');

    // Fechas y números con formato en inglés
    ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"].forEach(function (f) {
      var o = Date.prototype[f];
      // «es-CO-u-…» (con extensión) no se cambia: lo usan los documentos que siempre van en español (cartas)
      Date.prototype[f] = function (l, op) { if (typeof l === "string" && /^es/i.test(l) && l.indexOf("-u-") < 0) l = "en-US"; return o.call(this, l, op); };
    });
    if (window.Intl && Intl.DateTimeFormat) {
      var DTF = Intl.DateTimeFormat;
      var NDTF = function (l, op) { if (typeof l === "string" && /^es/i.test(l) && l.indexOf("-u-") < 0) l = "en-US"; return new DTF(l, op); };
      NDTF.prototype = DTF.prototype; NDTF.supportedLocalesOf = DTF.supportedLocalesOf;
      Intl.DateTimeFormat = NDTF;
    }
    // Avisos del navegador
    ["alert", "confirm"].forEach(function (f) { var o = window[f]; if (o) window[f] = function (m) { return o.call(window, api.t(m)); }; });
    var op0 = window.prompt; if (op0) window.prompt = function (m, d) { return op0.call(window, api.t(m), d); };

    var arrancar = function () {
      var t = document.querySelector("title"); if (t) trEl(t, true);
      document.querySelectorAll('meta[name="description"],meta[property="og:title"],meta[property="og:description"]').forEach(function (m) { var c = m.getAttribute("content"); if (c) { var w = api.t(c); if (w !== c) m.setAttribute("content", w); } });
      trEl(document.body, false);
      new MutationObserver(function (lista) {
        lista.forEach(function (mu) {
          if (mu.type === "childList") {
            mu.addedNodes.forEach(function (n) {
              if (n.nodeType === 3) { if (!dentroDeOmitido(n)) trText(n); }
              else if (n.nodeType === 1 && !dentroDeOmitido(n)) trEl(n, false);
            });
            if (mu.target.tagName === "TITLE") trEl(mu.target, true);
          } else if (mu.type === "characterData") { if (!dentroDeOmitido(mu.target)) trText(mu.target); }
          else if (mu.type === "attributes" && !dentroDeOmitido(mu.target) && !omitir(mu.target)) trAttr(mu.target, mu.attributeName);
        });
      }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      listo();
    };
    // DOMContentLoaded llega después de editor.js (defer): el editor ya guardó su copia del original en español
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();
  }
  var fl = function () { revisarFlotante(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fl); else fl();
  addEventListener("load", fl);
  addEventListener("resize", function () { clearTimeout(fl.t); fl.t = setTimeout(fl, 150); });
  addEventListener("hashchange", function () { setTimeout(fl, 50); });
  addEventListener("popstate", function () { setTimeout(fl, 50); });
  addEventListener("simi-vista", function () { setTimeout(fl, 50); });
  // Una barra con selector que entra o sale deslizándose (la barra de A): mientras se mueve se esconde el flotante,
  // y al terminar se decide cuál queda, para que nunca se vean los dos ni uno encima del otro.
  function conSelector(t) { return flot && t && t.nodeType === 1 && t !== flot && t.querySelector && t.querySelector("simi-idioma:not([flotante])"); }
  addEventListener("transitionrun", function (e) { if (conSelector(e.target)) flot.hidden = true; }, true);
  addEventListener("transitionend", function (e) { if (conSelector(e.target)) fl(); }, true);
  addEventListener("transitioncancel", function (e) { if (conSelector(e.target)) fl(); }, true);
  var pend = false;
  addEventListener("scroll", function () { if (pend) return; pend = true; setTimeout(function () { pend = false; fl(); }, 500); }, { passive: true });
})();
