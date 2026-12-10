/* SIMI · Edición del sitio para la coordinación.
   - Para todos los visitantes: aplica los textos y formatos guardados en Supabase (tabla "textos").
   - Para quien tiene el permiso «textos» y sesión iniciada en /miembros: botón «Editar página» (textos y secciones).
   Cada cambio se guarda con una huella del texto original: si la página cambia y ese texto ya no
   coincide, el cambio no se aplica (así nunca cae en el lugar equivocado).
   Secciones: cada <section> de la página se puede ocultar o volver a mostrar desde el modo edición.
   Se guarda en la misma tabla con clave «seccion:#id» (o «seccion:<ruta>» si no tiene id) y estilo {h:true}. */
(function () {
  "use strict";
  var URL = "https://rxtptnjesbvxnqnulgqo.supabase.co";
  var KEY = "sb_publishable_wiGxtkGgCsDMos9mDTIQgQ_9xCEAM0V";
  var LS = "sb-rxtptnjesbvxnqnulgqo-auth-token";
  var CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  var PAGE = (location.pathname.replace(/index\.html$/, "") || "/");
  var INLINE = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, A: 1, SPAN: 1, SMALL: 1, SUP: 1, SUB: 1, MARK: 1 };
  var SKIP = "script,style,noscript,svg,canvas,iframe,video,audio,select,textarea,input,button,form,[data-no-edit],#simi-ed,#simi-sec";
  var SEC = "seccion:";
  var LSS = "simi-secciones:" + PAGE;
  var COLORES = { v: "#066533", o: "#9a7400", n: "#1d241f", g: "#5a625c", b: "#ffffff", r: "#D9661A" };
  var ALIN = { l: "left", c: "center", r: "right", j: "justify" };

  // ---------- utilidades ----------
  function norm(t) { return String(t || "").replace(/\s+/g, " ").trim(); }
  function huella(t) {
    var s = norm(t), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function ruta(el) {
    var partes = [];
    while (el && el !== document.body) {
      var i = 1, s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName) i++;
      partes.unshift(el.tagName.toLowerCase() + (i > 1 ? ":" + i : ""));
      el = el.parentElement;
    }
    return partes.join(">");
  }
  function ubicar(r) {
    var el = document.body, ps = r.split(">");
    for (var k = 0; k < ps.length && el; k++) {
      var m = ps[k].split(":"), tag = m[0].toUpperCase(), n = +(m[1] || 1), hit = null;
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === tag && --n === 0) { hit = c; break; }
      el = hit;
    }
    return el;
  }
  function esBloqueDeTexto(el) {
    if (!norm(el.textContent)) return false;
    var hijos = el.getElementsByTagName("*");
    for (var i = 0; i < hijos.length; i++) if (!INLINE[hijos[i].tagName]) return false;
    return true;
  }
  function candidatos() {
    var out = [];
    (function visitar(n) {
      for (var c = n.firstElementChild; c; c = c.nextElementSibling) {
        if (c.matches(SKIP)) continue;
        if (esBloqueDeTexto(c)) out.push(c); else visitar(c);
      }
    })(document.body);
    return out;
  }
  function limpiar(html) {
    var t = document.createElement("template"); t.innerHTML = html;
    (function pasar(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || !INLINE[c.tagName]) {
          if (c.nodeType === 1 && !c.matches("script,style,iframe,object,embed")) { pasar(c); while (c.firstChild) n.insertBefore(c.firstChild, c); }
          n.removeChild(c); return;
        }
        var href = c.tagName === "A" ? (c.getAttribute("href") || "") : null;
        var target = c.tagName === "A" ? c.getAttribute("target") : null;
        Array.prototype.slice.call(c.attributes).forEach(function (a) { c.removeAttribute(a.name); });
        if (href !== null && /^(https?:|mailto:|tel:|#|\/|\.\.?\/|[\w-]+\/|[\w-]+\.html)/i.test(href.trim())) {
          c.setAttribute("href", href.trim());
          if (target === "_blank") { c.setAttribute("target", "_blank"); c.setAttribute("rel", "noopener"); }
        }
        pasar(c);
      });
    })(t.content);
    return t.innerHTML;
  }
  function limpiarEstilo(e) { // solo valores permitidos
    e = e || {}; var o = {};
    if (ALIN[e.a]) o.a = e.a;
    if (typeof e.s === "number" && e.s >= 0.5 && e.s <= 3 && Math.abs(e.s - 1) > 0.001) o.s = Math.round(e.s * 100) / 100;
    if (COLORES[e.c]) o.c = e.c;
    if (e.h === true) o.h = true;
    if (typeof e.mt === "number" && e.mt >= -80 && e.mt <= 240 && e.mt !== 0) o.mt = Math.round(e.mt);
    if (typeof e.mb === "number" && e.mb >= -80 && e.mb <= 240 && e.mb !== 0) o.mb = Math.round(e.mb);
    return o;
  }
  function aplicarEstilo(el, base, e, editando) {
    e = limpiarEstilo(e);
    el.style.textAlign = e.a ? ALIN[e.a] : "";
    el.style.fontSize = e.s ? (base.fs * e.s).toFixed(1) + "px" : "";
    el.style.color = e.c ? COLORES[e.c] : "";
    el.style.marginTop = e.mt ? (base.mt + e.mt) + "px" : "";
    el.style.marginBottom = e.mb ? (base.mb + e.mb) + "px" : "";
    el.style.display = e.h && !editando ? "none" : "";
    el.classList.toggle("simi-oculto", !!(e.h && editando));
  }

  // ---------- secciones ocultas ----------
  var OCULTAS = {}; // "seccion:…" -> true
  (function () {
    var css = document.createElement("style");
    css.textContent = ".simi-sec-off{display:none!important}";
    document.head.appendChild(css);
  })();
  function secciones() {
    return Array.prototype.filter.call(document.querySelectorAll("section"), function (el) {
      return !el.closest("#simi-ed,#simi-sec") && !(el.parentElement && el.parentElement.closest("section"));
    });
  }
  function claveSec(el) { return SEC + (el.id ? "#" + el.id : ruta(el)); }
  function nombreSec(el) {
    var h = el.querySelector("h1,h2,h3");
    return norm(el.getAttribute("aria-label") || (h && h.textContent) || el.id || "Sección sin título").slice(0, 70);
  }
  function aplicarSecciones(editando) {
    secciones().forEach(function (el) {
      var oc = !!OCULTAS[claveSec(el)];
      el.classList.toggle("simi-sec-off", oc && !editando);
      el.classList.toggle("simi-sec-oculta", oc && !!editando);
      if (el.id) document.querySelectorAll('nav a[href="#' + el.id + '"]').forEach(function (a) { a.classList.toggle("simi-sec-off", oc && !editando); });
    });
  }
  try { (JSON.parse(localStorage.getItem(LSS) || "[]") || []).forEach(function (k) { OCULTAS[k] = true; }); } catch (e) { }
  aplicarSecciones(false);
  function recordarSecciones() { try { localStorage.setItem(LSS, JSON.stringify(Object.keys(OCULTAS))); } catch (e) { } }

  // ---------- 1. estado original y aplicación de lo guardado ----------
  var ORIG = {};   // ruta -> { html, h, base }
  var ESTILO = {}; // ruta -> estilo guardado
  function registrar() {
    candidatos().forEach(function (el) {
      var r = ruta(el);
      if (ORIG[r]) return;
      var cs = getComputedStyle(el);
      ORIG[r] = { html: el.innerHTML, h: huella(el.textContent), base: { fs: parseFloat(cs.fontSize) || 16, mt: parseFloat(cs.marginTop) || 0, mb: parseFloat(cs.marginBottom) || 0 } };
    });
  }
  registrar();
  fetch(URL + "/rest/v1/textos?select=clave,html,orig_hash,estilo&pagina=eq." + encodeURIComponent(PAGE), { headers: { apikey: KEY } })
    .then(function (r) {
      if (r.ok) return r.json();
      return fetch(URL + "/rest/v1/textos?select=clave,html,orig_hash&pagina=eq." + encodeURIComponent(PAGE), { headers: { apikey: KEY } })
        .then(function (r2) { return r2.ok ? r2.json() : []; });
    })
    .then(function (filas) {
      if (!Array.isArray(filas)) return;
      OCULTAS = {};
      filas.forEach(function (f) { if (f.clave.indexOf(SEC) === 0 && f.estilo && f.estilo.h === true) OCULTAS[f.clave] = true; });
      if (!document.querySelector("#simi-ed .simi-bar")) aplicarSecciones(false);
      recordarSecciones();
      filas.forEach(function (f) {
        if (f.clave.indexOf(SEC) === 0) return;
        var el = ubicar(f.clave), o = ORIG[f.clave];
        if (!el || !o || o.h !== f.orig_hash) return;
        el.innerHTML = limpiar(f.html);
        if (f.estilo) { ESTILO[f.clave] = limpiarEstilo(f.estilo); aplicarEstilo(el, o.base, ESTILO[f.clave], false); }
      });
    })
    .catch(function () { });

  // ---------- 2. modo edición ----------
  var tieneSesion = false;
  try { tieneSesion = !!localStorage.getItem(LS); } catch (e) { }
  if (!tieneSesion) return;

  function cargarSDK(cb) {
    if (window.supabase) return cb();
    var s = document.createElement("script"); s.src = CDN; s.onload = cb; document.head.appendChild(s);
  }
  cargarSDK(function () {
    var sb = window.supabase.createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    sb.auth.getSession().then(function (res) {
      if (!res.data.session) return;
      sb.rpc("tiene_permiso", { p: "textos" }).then(function (r) {
        if (r.data === true) return montar(sb);
        if (r.error) sb.rpc("es_admin").then(function (r2) { if (r2.data === true) montar(sb); });
      });
    });
  });

  function montar(sb) {
    var css = document.createElement("style");
    css.textContent =
      "#simi-ed{position:fixed;z-index:2147483000;right:18px;bottom:18px;font:600 14px Montserrat,Arial,sans-serif;color:#1d241f;text-transform:none;letter-spacing:0}" +
      "#simi-ed .bt{border:0;border-radius:999px;padding:10px 16px;font:800 12px Montserrat,Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;cursor:pointer;color:#fff;background:#D9661A;box-shadow:0 6px 20px rgba(0,0,0,.18)}" +
      "#simi-ed .bt.g{background:#3b864e}#simi-ed .bt.l{background:#fff;color:#1d241f;border:2px solid #dfe8e1;box-shadow:none}" +
      "#simi-ed .ic{border:1.5px solid #dfe8e1;background:#fff;border-radius:10px;min-width:34px;height:34px;padding:0 8px;font:800 13px Montserrat,Arial,sans-serif;cursor:pointer;color:#1d241f;text-transform:none;letter-spacing:0}" +
      "#simi-ed .ic:hover{border-color:#D9661A}#simi-ed .ic.on{background:#fbe9dc;border-color:#D9661A}" +
      "#simi-ed .dot{width:24px;height:24px;border-radius:50%;border:2px solid #dfe8e1;cursor:pointer;padding:0}" +
      "#simi-ed .simi-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#fff;border:2px solid #D9661A;border-radius:18px;padding:10px 12px;box-shadow:0 10px 30px rgba(0,0,0,.18);max-width:min(94vw,760px)}" +
      "#simi-ed .simi-st{padding:0 6px;font:700 13px/1.35 Montserrat,Arial,sans-serif;flex:1 1 220px}#simi-ed .simi-st span{display:block;font-weight:500;color:#5a625c;font-size:12px}" +
      "#simi-ed .simi-fmt{display:flex;gap:6px;align-items:center;flex-wrap:wrap;width:100%;padding-top:8px;border-top:1px solid #eef1ef}" +
      "#simi-ed .simi-fmt b{font:800 10.5px Montserrat,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#5a625c;margin:0 2px 0 6px}" +
      "[data-simi-ed]{outline:1.5px dashed rgba(217,102,26,.55);outline-offset:3px;border-radius:3px;cursor:text}" +
      "[data-simi-ed]:hover{outline-color:#D9661A;background:rgba(242,201,76,.12)}" +
      "[data-simi-ed]:focus{outline:2px solid #D9661A;background:rgba(242,201,76,.18)}" +
      "[data-simi-ed].simi-cambio{outline:2px solid #3b864e}" +
      ".simi-oculto{opacity:.35}" +
      "section.simi-sec-oculta{opacity:.38!important;outline:3px dashed #D9661A;outline-offset:-3px;background-image:repeating-linear-gradient(135deg,rgba(217,102,26,.07) 0 14px,transparent 14px 28px)!important}" +
      "#simi-sec{position:absolute;left:0;top:0;width:0;height:0;z-index:2147482990}" +
      "#simi-sec .tab{position:absolute;display:flex;align-items:center;gap:8px;background:#fff;border:2px solid #D9661A;border-radius:999px;padding:4px 4px 4px 12px;box-shadow:0 6px 18px rgba(0,0,0,.16);font:700 12px Montserrat,Arial,sans-serif;color:#1d241f;white-space:nowrap;max-width:min(92vw,560px);text-transform:none;letter-spacing:0}" +
      "#simi-sec .tab span{overflow:hidden;text-overflow:ellipsis}#simi-sec .tab em{font-style:normal;color:#D9661A;font-weight:800}" +
      "#simi-sec .tab button{border:0;border-radius:999px;padding:6px 12px;font:800 11px Montserrat,Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;cursor:pointer;color:#fff;background:#D9661A}" +
      "#simi-sec .tab.off{background:#fbe9dc}#simi-sec .tab.off button{background:#3b864e}#simi-sec .tab.cambio{border-color:#3b864e}";
    document.head.appendChild(css);
    var caja = document.createElement("div"); caja.id = "simi-ed"; document.body.appendChild(caja);
    var editando = false, cambios = {}, foco = null, previo = {}, estPrevio = {}, secPrevio = {}, capa = null;

    function nCambios() { return Object.keys(cambios).length + Object.keys(secPrevio).length; }
    function pintarSecciones() {
      if (!capa) return;
      capa.innerHTML = "";
      secciones().forEach(function (el) {
        var k = claveSec(el), oc = !!OCULTAS[k], r = el.getBoundingClientRect();
        if (!r.height) return;
        var t = document.createElement("div"); t.className = "tab" + (oc ? " off" : "") + ((k in secPrevio) ? " cambio" : "");
        t.style.left = Math.max(8, r.left + window.scrollX + 12) + "px";
        t.style.top = (r.top + window.scrollY + 10) + "px";
        var n = document.createElement("span");
        n.innerHTML = "Sección: <b></b>" + (oc ? " · <em>oculta</em>" : "");
        n.querySelector("b").textContent = nombreSec(el);
        t.appendChild(n);
        t.appendChild(boton(oc ? "Mostrar sección" : "Ocultar sección", "", function () {
          if (k in secPrevio) { if (secPrevio[k] === !oc) delete secPrevio[k]; } else secPrevio[k] = oc;
          if (oc) delete OCULTAS[k]; else OCULTAS[k] = true;
          aplicarSecciones(true); pintarSecciones();
          dibujar(oc ? "La sección volverá a verse al guardar." : "La sección se ocultará a los visitantes al guardar.");
        }, false, oc ? "Volver a mostrar esta sección a los visitantes" : "Ocultar toda esta sección a los visitantes"));
        capa.appendChild(t);
      });
    }
    var reubicar = null;
    function programarPintado() { clearTimeout(reubicar); reubicar = setTimeout(pintarSecciones, 120); }
    window.addEventListener("resize", programarPintado);
    if (window.ResizeObserver) new ResizeObserver(programarPintado).observe(document.body);
    function est(r) { return ESTILO[r] || (ESTILO[r] = {}); }
    function marcar(el) { cambios[el.getAttribute("data-simi-ed")] = el; el.classList.add("simi-cambio"); }
    function boton(t, cls, fn, dis, title) {
      var b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = t;
      if (title) b.title = title;
      if (dis) { b.disabled = true; b.style.opacity = ".5"; }
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", fn); return b;
    }
    function formato(fn) {
      return function () {
        if (!foco) return;
        var r = foco.getAttribute("data-simi-ed");
        if (!(r in estPrevio)) estPrevio[r] = JSON.parse(JSON.stringify(est(r)));
        fn(est(r)); ESTILO[r] = limpiarEstilo(ESTILO[r]);
        aplicarEstilo(foco, ORIG[r].base, ESTILO[r], true); marcar(foco); dibujar();
      };
    }
    function dibujar(aviso) {
      caja.innerHTML = "";
      if (!editando) { caja.appendChild(boton("✎ Editar página", "bt", entrar)); return; }
      var bar = document.createElement("div"); bar.className = "simi-bar";
      var st = document.createElement("div"); st.className = "simi-st";
      st.textContent = "Modo edición · " + nCambios() + (nCambios() === 1 ? " cambio" : " cambios");
      var sm = document.createElement("span");
      sm.textContent = aviso || (foco ? "Escribe sobre el texto o usa los controles de formato." : "Haz clic en un texto para editarlo. Para ocultar o mostrar una sección completa, usa su etiqueta naranja.");
      st.appendChild(sm); bar.appendChild(st);
      bar.appendChild(boton("Guardar", "bt g", guardar, !nCambios()));
      bar.appendChild(boton("Descartar", "bt l", descartar, !nCambios()));
      bar.appendChild(boton("Salir", "bt l", salir));
      if (foco) {
        var r = foco.getAttribute("data-simi-ed"), e = est(r);
        var f = document.createElement("div"); f.className = "simi-fmt";
        var lab = function (t) { var x = document.createElement("b"); x.textContent = t; f.appendChild(x); };
        lab("Alinear");
        [["l", "⟸", "Izquierda"], ["c", "≡", "Centrar"], ["r", "⟹", "Derecha"], ["j", "☰", "Justificar"]].forEach(function (a) {
          f.appendChild(boton(a[1], "ic" + (e.a === a[0] ? " on" : ""), formato(function (s) { s.a = s.a === a[0] ? undefined : a[0]; }), false, a[2]));
        });
        lab("Tamaño");
        f.appendChild(boton("A−", "ic", formato(function (s) { s.s = Math.max(0.5, (s.s || 1) - 0.1); }), false, "Más pequeño"));
        f.appendChild(boton("A+", "ic", formato(function (s) { s.s = Math.min(3, (s.s || 1) + 0.1); }), false, "Más grande"));
        lab("Color");
        Object.keys(COLORES).forEach(function (k) {
          var d = boton("", "dot", formato(function (s) { s.c = s.c === k ? undefined : k; }), false, "Color");
          d.style.background = COLORES[k]; if (e.c === k) d.style.borderColor = "#D9661A"; f.appendChild(d);
        });
        lab("Mover");
        f.appendChild(boton("▲", "ic", formato(function (s) { s.mt = (s.mt || 0) - 8; }), false, "Subir (menos espacio arriba)"));
        f.appendChild(boton("▼", "ic", formato(function (s) { s.mt = (s.mt || 0) + 8; }), false, "Bajar (más espacio arriba)"));
        f.appendChild(boton("↕+", "ic", formato(function (s) { s.mb = (s.mb || 0) + 8; }), false, "Más espacio debajo"));
        f.appendChild(boton("↕−", "ic", formato(function (s) { s.mb = (s.mb || 0) - 8; }), false, "Menos espacio debajo"));
        f.appendChild(boton(e.h ? "Mostrar" : "Ocultar", "ic", formato(function (s) { s.h = !s.h; }), false, "Ocultar este texto para los visitantes"));
        f.appendChild(boton("Restaurar", "ic", restaurarUno, false, "Volver al texto y formato originales"));
        bar.appendChild(f);
      }
      caja.appendChild(bar);
    }
    function entrar() {
      registrar();
      candidatos().forEach(function (el) {
        var r = ruta(el);
        el.setAttribute("data-simi-ed", r); el.setAttribute("contenteditable", "true"); el.setAttribute("spellcheck", "true");
        if (ESTILO[r] && ORIG[r]) aplicarEstilo(el, ORIG[r].base, ESTILO[r], true);
      });
      editando = true; aplicarSecciones(true);
      capa = document.createElement("div"); capa.id = "simi-sec"; document.body.appendChild(capa);
      pintarSecciones(); dibujar();
    }
    function salir() {
      if (nCambios() && !confirm("Tienes cambios sin guardar. ¿Salir y descartarlos?")) return;
      descartar(true);
      document.querySelectorAll("[data-simi-ed]").forEach(function (el) {
        var r = el.getAttribute("data-simi-ed");
        el.removeAttribute("contenteditable"); el.removeAttribute("data-simi-ed"); el.removeAttribute("spellcheck"); el.classList.remove("simi-cambio");
        if (ORIG[r]) aplicarEstilo(el, ORIG[r].base, ESTILO[r], false);
      });
      editando = false; foco = null; aplicarSecciones(false);
      if (capa) { capa.remove(); capa = null; }
      dibujar();
    }
    document.addEventListener("focusin", function (e) {
      var el = e.target.closest && e.target.closest("[data-simi-ed]");
      if (!editando || !el) return;
      var r = el.getAttribute("data-simi-ed");
      if (!(r in previo)) previo[r] = el.innerHTML;
      foco = el; dibujar();
    });
    document.addEventListener("input", function (e) {
      var el = e.target.closest && e.target.closest("[data-simi-ed]");
      if (!editando || !el) return;
      marcar(el); dibujar();
    });
    document.addEventListener("click", function (e) {
      if (editando && e.target.closest && e.target.closest("[data-simi-ed]")) e.preventDefault();
    }, true);
    document.addEventListener("paste", function (e) {
      if (!editando || !(e.target.closest && e.target.closest("[data-simi-ed]"))) return;
      e.preventDefault();
      document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain"));
    });
    document.addEventListener("keydown", function (e) {
      if (!editando) return;
      var el = e.target.closest && e.target.closest("[data-simi-ed]");
      if (el && e.key === "Enter" && !e.shiftKey && !/^(P|LI|TD|DD|BLOCKQUOTE)$/.test(el.tagName)) e.preventDefault();
      if (el && e.key === "Escape") el.blur();
    });
    window.addEventListener("beforeunload", function (e) { if (editando && nCambios()) { e.preventDefault(); e.returnValue = ""; } });

    function restaurarUno() {
      if (!foco) return;
      var r = foco.getAttribute("data-simi-ed");
      if (!(r in estPrevio)) estPrevio[r] = JSON.parse(JSON.stringify(est(r)));
      foco.innerHTML = ORIG[r].html; ESTILO[r] = {}; aplicarEstilo(foco, ORIG[r].base, {}, true);
      marcar(foco); dibujar("Se guardará con el texto y formato originales.");
    }
    function descartar(silencio) {
      Object.keys(cambios).forEach(function (r) {
        var el = cambios[r];
        if (r in previo) el.innerHTML = previo[r];
        if (r in estPrevio) ESTILO[r] = estPrevio[r];
        if (ORIG[r]) aplicarEstilo(el, ORIG[r].base, ESTILO[r], editando);
        el.classList.remove("simi-cambio");
      });
      Object.keys(secPrevio).forEach(function (k) { if (secPrevio[k]) OCULTAS[k] = true; else delete OCULTAS[k]; });
      cambios = {}; previo = {}; estPrevio = {}; secPrevio = {};
      aplicarSecciones(editando); pintarSecciones();
      if (silencio !== true) dibujar("Cambios descartados.");
    }
    function guardar() {
      var upserts = [], borrar = [];
      Object.keys(cambios).forEach(function (r) {
        var el = cambios[r], html = limpiar(el.innerHTML), o = ORIG[r], e = limpiarEstilo(ESTILO[r]);
        if (!o) return;
        if (norm(html) === norm(limpiar(o.html)) && !Object.keys(e).length) borrar.push(r);
        else upserts.push({ pagina: PAGE, clave: r, html: html, orig_hash: o.h, estilo: e });
      });
      Object.keys(secPrevio).forEach(function (k) {
        if (OCULTAS[k]) upserts.push({ pagina: PAGE, clave: k, html: "", orig_hash: "seccion", estilo: { h: true } });
        else borrar.push(k);
      });
      dibujar("Guardando…");
      var SESION = "Tu sesión se cerró o venció. Entra de nuevo en simiudea.com/miembros (puede ser en otra pestaña) y vuelve a oprimir «Guardar»: tus cambios siguen aquí.";
      // Antes de guardar se renueva la sesión: si la pestaña estuvo abierta mucho tiempo, el permiso pudo vencer.
      sb.auth.refreshSession().then(function (rf) {
        if (rf.error || !rf.data || !rf.data.session) return dibujar(SESION);
        var tareas = [];
        if (upserts.length) tareas.push(sb.from("textos").upsert(upserts, { onConflict: "pagina,clave" }));
        if (borrar.length) tareas.push(sb.from("textos").delete().eq("pagina", PAGE).in("clave", borrar));
        return Promise.all(tareas).then(fin);
      }, function () { dibujar(SESION); });
      function fin(rs) {
        var err = rs.filter(function (x) { return x && x.error; })[0];
        if (err) {
          var m = err.error.message || "";
          if (/row-level security|permission denied|jwt|not authenticated/i.test(m)) return dibujar(SESION);
          if (/schema cache|column .*estilo|relation .*textos/i.test(m)) return dibujar("No se pudo guardar: falta activar el panel en Supabase (archivo «SIMI - activar panel y edicion.sql»).");
          return dibujar("No se pudo guardar: " + m);
        }
        Object.keys(cambios).forEach(function (r) { cambios[r].classList.remove("simi-cambio"); });
        cambios = {}; previo = {}; estPrevio = {}; secPrevio = {};
        recordarSecciones(); pintarSecciones();
        dibujar("Guardado. Ya lo ven todos los visitantes.");
      }
    }
    dibujar();
  }
})();
